alter table public.applications add column if not exists assessment_destination text;

update public.applications set assessment_destination = 'SCHOOL' where school_id is not null and assessment_destination is null;

alter table public.applications add constraint applications_assessment_destination_check
  check (assessment_destination is null or
    (assessment_destination = 'SCHOOL' and school_id is not null) or
    (assessment_destination = 'DIVISION_OFFICE' and school_id is null));

create or replace function private.assign_application_on_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare selected_school_id uuid;
begin
  if current_setting('app.division_office_submission', true) = 'true' then
    if new.school_id is not null then raise exception 'Division applications cannot select a school.' using errcode = '23514'; end if;
    new.assessment_destination := 'DIVISION_OFFICE';
    new.assigned_evaluator_id := null;
    return new;
  end if;
  if new.school_id is null then
    selected_school_id := nullif(current_setting('app.selected_school_id', true), '')::uuid;
    if selected_school_id is not null then new.school_id := selected_school_id; end if;
  end if;
  if new.school_id is not null then new.assessment_destination := 'SCHOOL'; end if;
  if new.status = 'SUBMITTED' and new.assigned_evaluator_id is null then
    if new.school_id is not null then
      select assignment.evaluator_id into new.assigned_evaluator_id
      from public.school_evaluator_assignments assignment where assignment.school_id = new.school_id;
    else
      new.assigned_evaluator_id := private.next_evaluator_for_assignment();
    end if;
  end if;
  return new;
end;
$$;

create function private.enforce_application_destination()
returns trigger language plpgsql security definer set search_path = '' as $$
declare track text;
begin
  if new.position_id is null then return new; end if;
  select application_type.name into track
  from public.positions position
  join public.application_type application_type on application_type.id = position.application_type_id
  where position.id = new.position_id;
  if track = 'non-teaching' and (new.school_id is not null or new.assessment_destination is distinct from 'DIVISION_OFFICE') then
    raise exception 'Non-teaching applications must go to the division office.' using errcode = '23514';
  end if;
  if track = 'teaching' and new.assessment_destination is not null and
    (new.assessment_destination <> 'SCHOOL' or new.school_id is null) then
    raise exception 'Teaching applications must select a school.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.enforce_application_destination() from public, anon, authenticated;
create constraint trigger applications_enforce_destination
after insert or update of school_id, position_id, assessment_destination on public.applications
deferrable initially deferred for each row execute function private.enforce_application_destination();

create function public.apply_to_job_positions_for_division(p_job_id uuid, p_position_ids uuid[])
returns uuid[] language plpgsql security definer set search_path = '' as $$
declare target_applicant_id uuid; application_ids uuid[];
begin
  if (select auth.uid()) is null or not private.is_role('APPLICANT'::public.user_role) then
    raise exception 'Only applicants can apply to a job.' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_position_ids), 0) = 0 then
    raise exception 'Select at least one position.' using errcode = '22023';
  end if;
  if exists (
    select 1 from unnest(p_position_ids) selected(position_id)
    left join public.job_posting_positions link on link.job_id = p_job_id and link.position_id = selected.position_id
    left join public.positions position on position.id = link.position_id
    left join public.application_type type on type.id = position.application_type_id
    where selected.position_id is null or link.position_id is null or type.name is distinct from 'non-teaching'
  ) then raise exception 'Choose only non-teaching positions in this posting.' using errcode = '22023'; end if;
  select applicant.id into target_applicant_id from public.applicants applicant
  where applicant.profile_id = (select auth.uid());
  if target_applicant_id is null then raise exception 'Applicant profile was not found.' using errcode = 'P0002'; end if;
  if exists (select 1 from public.applications application
    where application.job_id = p_job_id and application.applicant_id = target_applicant_id
      and application.school_id is not null) then
    raise exception 'A school application already exists for this posting.' using errcode = '23514';
  end if;
  perform set_config('app.division_office_submission', 'true', true);
  application_ids := public.apply_to_job_positions_with_review_status(p_job_id, p_position_ids);
  update public.applications application set assessment_destination = 'DIVISION_OFFICE', assigned_evaluator_id = null
  where application.id = any(application_ids) and application.applicant_id = target_applicant_id
    and application.school_id is null;
  perform set_config('app.division_office_submission', '', true);
  return application_ids;
end;
$$;
revoke all on function public.apply_to_job_positions_for_division(uuid, uuid[]) from public, anon;
grant execute on function public.apply_to_job_positions_for_division(uuid, uuid[]) to authenticated;

create or replace function public.apply_to_job_positions_for_school(p_job_id uuid, p_school_id uuid, p_position_ids uuid[])
returns uuid[] language plpgsql security definer set search_path = '' as $$
declare target_applicant_id uuid; application_ids uuid[];
begin
  if (select auth.uid()) is null or not private.is_role('APPLICANT'::public.user_role) then
    raise exception 'Only applicants can apply to a job.' using errcode = '42501'; end if;
  if p_school_id is null then raise exception 'Select a school for this application.' using errcode = '22023'; end if;
  if not exists (select 1 from public.schools school where school.id = p_school_id and school.is_active) then
    raise exception 'Choose an active school.' using errcode = '22023'; end if;
  if coalesce(cardinality(p_position_ids), 0) = 0 then raise exception 'Select at least one position.' using errcode = '22023'; end if;
  if exists (
    select 1 from unnest(p_position_ids) selected(position_id)
    left join public.job_posting_positions link on link.job_id = p_job_id and link.position_id = selected.position_id
    left join public.positions position on position.id = link.position_id
    left join public.application_type type on type.id = position.application_type_id
    where selected.position_id is null or link.position_id is null or type.name is distinct from 'teaching'
  ) then raise exception 'Choose only teaching positions in this posting.' using errcode = '22023'; end if;
  select applicant.id into target_applicant_id from public.applicants applicant where applicant.profile_id = (select auth.uid());
  if target_applicant_id is null then raise exception 'Applicant profile was not found.' using errcode = 'P0002'; end if;
  if exists (select 1 from public.applications application where application.job_id = p_job_id
    and application.applicant_id = target_applicant_id and application.school_id is not null
    and application.school_id <> p_school_id) then
    raise exception 'Choose the school already selected for your applications to this posting.' using errcode = '23514'; end if;
  perform set_config('app.selected_school_id', p_school_id::text, true);
  perform set_config('app.assignment_source', 'SCHOOL', true);
  update public.applications application set school_id = p_school_id, assessment_destination = 'SCHOOL',
    assigned_evaluator_id = assignment.evaluator_id
  from (select evaluator_id from public.school_evaluator_assignments where school_id = p_school_id) assignment
  where application.job_id = p_job_id and application.applicant_id = target_applicant_id
    and application.school_id is null and application.assessment_destination is distinct from 'DIVISION_OFFICE'
    and application.status not in ('HIRED','NOT_SELECTED','REJECTED');
  if not found then
    update public.applications application set school_id = p_school_id, assessment_destination = 'SCHOOL', assigned_evaluator_id = null
    where application.job_id = p_job_id and application.applicant_id = target_applicant_id
      and application.school_id is null and application.assessment_destination is distinct from 'DIVISION_OFFICE'
      and application.status not in ('HIRED','NOT_SELECTED','REJECTED');
  end if;
  application_ids := public.apply_to_job_positions_with_review_status(p_job_id, p_position_ids);
  update public.applications application set assessment_destination = 'SCHOOL'
  where application.id = any(application_ids) and application.applicant_id = target_applicant_id and application.school_id = p_school_id;
  perform set_config('app.selected_school_id', '', true);
  perform set_config('app.assignment_source', '', true);
  return application_ids;
end;
$$;
