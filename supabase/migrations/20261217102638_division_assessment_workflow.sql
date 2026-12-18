create table public.division_assessment_leads (
  job_id uuid primary key references public.job_postings(id) on delete cascade,
  lead_profile_id uuid not null references public.profiles(id) on delete restrict,
  assigned_by uuid not null references public.profiles(id) on delete restrict,
  assigned_at timestamptz not null default now()
);
alter table public.division_assessment_leads enable row level security;
revoke all on public.division_assessment_leads from public, anon, authenticated;

create table public.division_criterion_scores (
  application_id uuid not null references public.applications(id) on delete cascade,
  criterion_id uuid not null references public.position_criteria(id) on delete restrict,
  points numeric(5,2) not null check (points >= 0),
  remarks text not null default '' check (length(remarks) <= 2000),
  scored_by uuid not null references public.profiles(id) on delete restrict,
  scored_at timestamptz not null default now(),
  primary key (application_id, criterion_id)
);
alter table public.division_criterion_scores enable row level security;
revoke all on public.division_criterion_scores from public, anon, authenticated;

create table public.division_score_changes (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  criterion_id uuid not null references public.position_criteria(id) on delete restrict,
  old_points numeric(5,2),
  new_points numeric(5,2) not null,
  old_remarks text,
  new_remarks text not null,
  changed_by uuid not null references public.profiles(id) on delete restrict,
  changed_at timestamptz not null default now()
);
create index division_score_changes_application_idx on public.division_score_changes(application_id, changed_at desc);
alter table public.division_score_changes enable row level security;
revoke all on public.division_score_changes from public, anon, authenticated;

create table public.division_assessment_results (
  application_id uuid primary key references public.applications(id) on delete cascade,
  result text not null check (result in ('QUALIFIED', 'NOT_QUALIFIED')),
  remarks text not null default '' check (length(remarks) <= 2000),
  finalized_by uuid not null references public.profiles(id) on delete restrict,
  finalized_at timestamptz not null default now(),
  total_points numeric(6,2) not null,
  weight_profile_id uuid not null references public.position_weight_profiles(id) on delete restrict
);
alter table public.division_assessment_results enable row level security;
revoke all on public.division_assessment_results from public, anon, authenticated;

create table public.division_application_administration (
  application_id uuid primary key references public.applications(id) on delete cascade,
  background_investigation text not null default '' check (length(background_investigation) <= 1000),
  appointment_notes text not null default '' check (length(appointment_notes) <= 1000),
  probation_notes text not null default '' check (length(probation_notes) <= 1000),
  district text not null default '' check (length(district) <= 200),
  updated_by uuid not null references public.profiles(id) on delete restrict,
  updated_at timestamptz not null default now()
);
alter table public.division_application_administration enable row level security;
revoke all on public.division_application_administration from public, anon, authenticated;

create function private.is_division_assessment_lead(p_application_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null
    and private.is_role('DIVISION_ASSESSOR'::public.user_role)
    and exists (
      select 1 from public.applications application
      join public.division_assessment_leads lead on lead.job_id = application.job_id
      join public.profiles profile on profile.id = lead.lead_profile_id and profile.is_active
      join public.applicants applicant on applicant.id = application.applicant_id
      where application.id = p_application_id
        and application.assessment_destination = 'DIVISION_OFFICE'
        and lead.lead_profile_id = (select auth.uid())
        and applicant.profile_id <> (select auth.uid())
    );
$$;
revoke all on function private.is_division_assessment_lead(uuid) from public, anon;
grant execute on function private.is_division_assessment_lead(uuid) to authenticated;

create function private.can_read_division_assessment(p_application_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.can_assess_division_application(p_application_id)
    or private.is_division_assessment_lead(p_application_id)
    or (private.is_role('HR'::public.user_role) and private.hr_owns_application(p_application_id));
$$;
revoke all on function private.can_read_division_assessment(uuid) from public, anon;
grant execute on function private.can_read_division_assessment(uuid) to authenticated;

grant select on public.division_criterion_scores, public.division_score_changes,
  public.division_assessment_results, public.division_application_administration to authenticated;
create policy division_scores_read on public.division_criterion_scores for select to authenticated
  using (private.can_read_division_assessment(application_id) or private.owns_application(application_id));
create policy division_score_changes_read on public.division_score_changes for select to authenticated
  using (private.can_read_division_assessment(application_id));
create policy division_results_read on public.division_assessment_results for select to authenticated
  using (private.can_read_division_assessment(application_id) or private.owns_application(application_id));
create policy division_administration_read on public.division_application_administration for select to authenticated
  using (private.can_read_division_assessment(application_id));
create policy division_scores_read_sds_asds on public.division_criterion_scores for select to authenticated
  using ((private.is_role('SDS'::public.user_role) or private.is_role('ASDS'::public.user_role))
    and exists (select 1 from public.applications application where application.id = division_criterion_scores.application_id
      and application.assessment_destination = 'DIVISION_OFFICE'));
create policy division_results_read_sds_asds on public.division_assessment_results for select to authenticated
  using ((private.is_role('SDS'::public.user_role) or private.is_role('ASDS'::public.user_role))
    and exists (select 1 from public.applications application where application.id = division_assessment_results.application_id
      and application.assessment_destination = 'DIVISION_OFFICE'));

create function public.set_division_assessment_lead(p_job_id uuid, p_lead_profile_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not private.is_role('HR'::public.user_role)
    or not exists (select 1 from public.job_postings posting where posting.id = p_job_id and posting.hr_id = (select auth.uid())) then
    raise exception 'HR access to this posting is required.' using errcode = '42501'; end if;
  if p_lead_profile_id is null then
    delete from public.division_assessment_leads where job_id = p_job_id;
    return true;
  end if;
  if not exists (select 1 from public.profile_roles membership join public.profiles profile
    on profile.id = membership.profile_id and profile.is_active
    where membership.profile_id = p_lead_profile_id and membership.role = 'DIVISION_ASSESSOR'::public.user_role) then
    raise exception 'Choose an active Division Office assessor as lead.' using errcode = '22023'; end if;
  insert into public.division_assessment_leads(job_id, lead_profile_id, assigned_by)
    values (p_job_id, p_lead_profile_id, (select auth.uid()))
    on conflict(job_id) do update set lead_profile_id = excluded.lead_profile_id,
      assigned_by = excluded.assigned_by, assigned_at = now();
  return true;
end;
$$;
revoke all on function public.set_division_assessment_lead(uuid, uuid) from public, anon;
grant execute on function public.set_division_assessment_lead(uuid, uuid) to authenticated;

create function public.get_division_assessment_lead(p_job_id uuid)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare result uuid;
begin
  if (select auth.uid()) is null or not private.is_role('HR'::public.user_role)
    or not exists (select 1 from public.job_postings posting where posting.id = p_job_id and posting.hr_id = (select auth.uid())) then
    raise exception 'HR access to this posting is required.' using errcode = '42501'; end if;
  select lead_profile_id into result from public.division_assessment_leads where job_id = p_job_id;
  return result;
end;
$$;
revoke all on function public.get_division_assessment_lead(uuid) from public, anon;
grant execute on function public.get_division_assessment_lead(uuid) to authenticated;

create function private.division_score_summary(p_application_id uuid)
returns table(is_complete boolean, total_points numeric, weight_profile_id uuid)
language sql stable security definer set search_path = '' as $$
  select count(weight.criterion_id) > 0
      and bool_and(score.criterion_id is not null and score.scored_by = assignment.assessor_profile_id),
    coalesce(sum(case when score.scored_by = assignment.assessor_profile_id then score.points else 0 end), 0),
    link.weight_profile_id
  from public.applications application
  join public.job_posting_positions link on link.job_id = application.job_id and link.position_id = application.position_id
  left join public.division_application_assignments assignment on assignment.application_id = application.id
  join public.position_criterion_weights weight on weight.profile_id = link.weight_profile_id
  left join public.division_criterion_scores score on score.application_id = application.id and score.criterion_id = weight.criterion_id
  where application.id = p_application_id and application.assessment_destination = 'DIVISION_OFFICE'
  group by link.weight_profile_id;
$$;
revoke all on function private.division_score_summary(uuid) from public, anon, authenticated;
grant execute on function private.division_score_summary(uuid) to postgres, supabase_admin;

create function private.division_required_documents_verified(p_application_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (
    select 1 from public.applications application
    left join public.non_teaching_posting_requirements requirement
      on requirement.job_id = application.job_id and requirement.position_id = application.position_id
    join public.document_types type on type.is_required
      or type.id = any(coalesce(requirement.required_document_type_ids, '{}'::uuid[]))
    left join public.application_document_evidence evidence
      on evidence.application_id = application.id and evidence.document_type_id = type.id
    left join public.documents document on document.id = evidence.document_id
    where application.id = p_application_id and (document.id is null or document.status <> 'VERIFIED')
  );
$$;
revoke all on function private.division_required_documents_verified(uuid) from public, anon, authenticated;
grant execute on function private.division_required_documents_verified(uuid) to postgres, supabase_admin;

create function public.save_division_criterion_score(
  p_application_id uuid, p_criterion_id uuid, p_points numeric, p_remarks text default ''
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare application_row public.applications; maximum_points numeric; old_score public.division_criterion_scores; summary record;
begin
  select * into application_row from public.applications where id = p_application_id for update;
  if not found or not private.can_assess_division_application(p_application_id) then
    raise exception 'This application is not assigned to you.' using errcode = '42501'; end if;
  if application_row.status not in ('SUBMITTED', 'UNDER_EVALUATION', 'ASSESSMENT_SCORED') then
    raise exception 'This application is closed for scoring.' using errcode = '23514'; end if;
  select weight.points into maximum_points from public.job_posting_positions link
    join public.position_criterion_weights weight on weight.profile_id = link.weight_profile_id
    where link.job_id = application_row.job_id and link.position_id = application_row.position_id
      and weight.criterion_id = p_criterion_id;
  if maximum_points is null then raise exception 'Criterion is not in the published profile.' using errcode = '22023'; end if;
  if p_points is null or p_points < 0 or p_points > maximum_points
    or abs(p_points * 100 - round(p_points * 100)) >= 0.00000001
    or p_remarks is null or length(p_remarks) > 2000 then
    raise exception 'Enter points within the criterion maximum and remarks under 2,000 characters.' using errcode = '22023'; end if;
  select * into old_score from public.division_criterion_scores
    where application_id = p_application_id and criterion_id = p_criterion_id for update;
  if not found or old_score.points is distinct from p_points or old_score.remarks is distinct from btrim(p_remarks) then
    insert into public.division_score_changes(application_id, criterion_id, old_points, new_points,
      old_remarks, new_remarks, changed_by)
      values (p_application_id, p_criterion_id, old_score.points, p_points,
        old_score.remarks, btrim(p_remarks), (select auth.uid()));
    insert into public.division_criterion_scores(application_id, criterion_id, points, remarks, scored_by)
      values (p_application_id, p_criterion_id, p_points, btrim(p_remarks), (select auth.uid()))
      on conflict(application_id, criterion_id) do update set points = excluded.points,
        remarks = excluded.remarks, scored_by = excluded.scored_by, scored_at = now();
  end if;
  select * into summary from private.division_score_summary(p_application_id);
  update public.applications set status = case when summary.is_complete then 'ASSESSMENT_SCORED'::public.application_status
      else 'UNDER_EVALUATION'::public.application_status end
    where id = p_application_id and status is distinct from
      (case when summary.is_complete then 'ASSESSMENT_SCORED'::public.application_status else 'UNDER_EVALUATION'::public.application_status end);
  return true;
end;
$$;
revoke all on function public.save_division_criterion_score(uuid, uuid, numeric, text) from public, anon;
grant execute on function public.save_division_criterion_score(uuid, uuid, numeric, text) to authenticated;

create function private.invalidate_division_scores_on_reassignment()
returns trigger language plpgsql security definer set search_path = '' as $$
declare target_id uuid;
begin
  if tg_op = 'DELETE' then
    target_id := old.application_id;
  else
    target_id := new.application_id;
  end if;
  if tg_op = 'DELETE' or old.assessor_profile_id is distinct from new.assessor_profile_id then
    update public.applications set status = 'UNDER_EVALUATION' where id = target_id
      and status = 'ASSESSMENT_SCORED';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function private.invalidate_division_scores_on_reassignment() from public, anon, authenticated;
create trigger division_assignment_invalidates_scores after update of assessor_profile_id
on public.division_application_assignments for each row execute function private.invalidate_division_scores_on_reassignment();
create trigger division_assignment_removed_invalidates_scores after delete
on public.division_application_assignments for each row execute function private.invalidate_division_scores_on_reassignment();

create function private.protect_finalized_division_assignment()
returns trigger language plpgsql security definer set search_path = '' as $$
declare target_id uuid;
begin
  target_id := case when tg_op = 'DELETE' then old.application_id else new.application_id end;
  if exists (select 1 from public.division_assessment_results result
    where result.application_id = target_id) then
    raise exception 'Finalized Division Office assignments cannot be changed.' using errcode = '23514';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function private.protect_finalized_division_assignment() from public, anon, authenticated;
create trigger division_assignment_protect_finalized before insert or update or delete
on public.division_application_assignments for each row execute function private.protect_finalized_division_assignment();

create or replace function private.capture_application_qualification()
returns trigger language plpgsql security definer set search_path = '' as $$
declare qualification_source text; summary record;
begin
  if new.status = 'QUALIFIED'::public.application_status and old.status is distinct from new.status then
    if new.assessment_destination = 'DIVISION_OFFICE' then
      if not private.is_division_assessment_lead(new.id)
        or current_setting('app.division_result_finalization', true) is distinct from 'true' then
        raise exception 'The designated Division Office lead must finalize qualification.' using errcode = '42501'; end if;
      select * into summary from private.division_score_summary(new.id);
      if not coalesce(summary.is_complete, false) then
        raise exception 'Complete all Division Office criterion scores first.' using errcode = '23514'; end if;
      if not private.division_required_documents_verified(new.id) then
        raise exception 'All attached required documents must be verified before qualification.' using errcode = '23514'; end if;
      new.qualification_method := 'MANUAL';
      new.qualified_at := now();
      new.qualified_by := (select auth.uid());
    else
      perform private.require_application_evaluation_started(new.id);
      if not private.is_school_head(new.school_id) then
        raise exception 'School Head access is required for qualification.' using errcode = '42501'; end if;
      select * into summary from private.application_score_summary(new.id);
      if not coalesce(summary.is_complete, false) then
        raise exception 'Complete every assigned criterion score before qualification.' using errcode = '23514'; end if;
      if not private.application_has_verified_required_documents(new.id) then
        raise exception 'All required central documents must be verified before qualification.' using errcode = '23514'; end if;
      if not private.application_has_legitimate_required_physical_documents(new.id) then
        raise exception 'All required physical originals must be legitimate before qualification.' using errcode = '23514'; end if;
      qualification_source := current_setting('app.qualification_method', true);
      if coalesce(qualification_source, '') not in ('MANUAL', 'CRON') then qualification_source := 'MANUAL'; end if;
      new.qualification_method := qualification_source;
      new.qualified_at := now();
      new.qualified_by := case when qualification_source = 'MANUAL' then (select auth.uid()) else null end;
    end if;
  end if;
  return new;
end;
$$;

create or replace function private.prevent_qualification_below_minimum()
returns trigger language plpgsql security definer set search_path = '' as $$
declare threshold numeric; summary record;
begin
  if new.status = 'QUALIFIED'::public.application_status and old.status is distinct from new.status then
    select minimum_total_points into threshold from public.job_posting_positions
      where job_id = new.job_id and position_id = new.position_id;
    if threshold is not null then
      if new.assessment_destination = 'DIVISION_OFFICE' then
        select * into summary from private.division_score_summary(new.id);
      else
        select * into summary from private.application_score_summary(new.id);
      end if;
      if not coalesce(summary.is_complete, false) then
        raise exception 'All configured criterion points must be rated before qualification.' using errcode = '23514';
      end if;
      if summary.total_points < threshold then
        raise exception 'This applicant is below the minimum total score.' using errcode = '23514';
      end if;
    end if;
  end if;
  return new;
end;
$$;

create function public.finalize_division_assessment(p_application_id uuid, p_result text, p_remarks text default '')
returns boolean language plpgsql security definer set search_path = '' as $$
declare application_row public.applications; summary record; minimum_points numeric; scorer_id uuid;
begin
  select * into application_row from public.applications where id = p_application_id for update;
  if not found or not private.is_division_assessment_lead(p_application_id) then
    raise exception 'Only the designated Division Office assessment lead may finalize this result.' using errcode = '42501'; end if;
  if application_row.status <> 'ASSESSMENT_SCORED' then
    raise exception 'Complete scoring before finalizing this assessment.' using errcode = '23514'; end if;
  if p_result not in ('QUALIFIED', 'NOT_QUALIFIED') or p_remarks is null or length(p_remarks) > 2000
    or (p_result = 'NOT_QUALIFIED' and btrim(p_remarks) = '') then
    raise exception 'Choose a result and provide a reason for Not Qualified.' using errcode = '22023'; end if;
  select assessor_profile_id into scorer_id from public.division_application_assignments where application_id = p_application_id;
  if scorer_id = (select auth.uid()) then
    raise exception 'The scorer cannot finalize their own assessment.' using errcode = '42501'; end if;
  select * into summary from private.division_score_summary(p_application_id);
  if not coalesce(summary.is_complete, false) then raise exception 'Complete all criterion scores first.' using errcode = '23514'; end if;
  select link.minimum_total_points into minimum_points from public.job_posting_positions link
    where link.job_id = application_row.job_id and link.position_id = application_row.position_id;
  if p_result = 'QUALIFIED' and summary.total_points < minimum_points then
    raise exception 'The total is below the position minimum.' using errcode = '23514'; end if;
  if p_result = 'QUALIFIED' and not private.division_required_documents_verified(p_application_id) then
    raise exception 'All attached required documents must be verified before qualification.' using errcode = '23514'; end if;
  insert into public.division_assessment_results(application_id, result, remarks, finalized_by,
    total_points, weight_profile_id)
    values (p_application_id, p_result, btrim(p_remarks), (select auth.uid()), summary.total_points, summary.weight_profile_id);
  perform set_config('app.division_result_finalization', 'true', true);
  update public.applications set status = p_result::public.application_status,
    status_reason = case when p_result = 'NOT_QUALIFIED' then btrim(p_remarks) else null end
    where id = p_application_id;
  perform set_config('app.division_result_finalization', '', true);
  return true;
end;
$$;
revoke all on function public.finalize_division_assessment(uuid, text, text) from public, anon;
grant execute on function public.finalize_division_assessment(uuid, text, text) to authenticated;

create function public.save_division_application_administration(p_application_id uuid,
  p_background_investigation text, p_appointment_notes text, p_probation_notes text, p_district text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not private.is_role('HR'::public.user_role)
    or not private.hr_owns_application(p_application_id)
    or not exists (select 1 from public.applications where id = p_application_id and assessment_destination = 'DIVISION_OFFICE') then
    raise exception 'HR access to this Division Office application is required.' using errcode = '42501'; end if;
  if p_background_investigation is null or length(p_background_investigation) > 1000
    or p_appointment_notes is null or length(p_appointment_notes) > 1000
    or p_probation_notes is null or length(p_probation_notes) > 1000
    or p_district is null or length(p_district) > 200 then
    raise exception 'Administrative notes are too long.' using errcode = '22023'; end if;
  insert into public.division_application_administration(application_id, background_investigation,
    appointment_notes, probation_notes, district, updated_by)
    values (p_application_id, btrim(p_background_investigation), btrim(p_appointment_notes),
      btrim(p_probation_notes), btrim(p_district), (select auth.uid()))
    on conflict(application_id) do update set background_investigation = excluded.background_investigation,
      appointment_notes = excluded.appointment_notes, probation_notes = excluded.probation_notes,
      district = excluded.district, updated_by = excluded.updated_by, updated_at = now();
  return true;
end;
$$;
revoke all on function public.save_division_application_administration(uuid, text, text, text, text) from public, anon;
grant execute on function public.save_division_application_administration(uuid, text, text, text, text) to authenticated;

create function public.get_my_division_assessment_queue()
returns table(application_id uuid, job_id uuid, job_title text, position_id uuid,
  position_title text, applicant_number text, application_status text,
  assigned_assessor_id uuid, is_lead boolean, score_complete boolean, total_points numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not private.is_role('DIVISION_ASSESSOR'::public.user_role)
    or not exists (select 1 from public.profiles profile where profile.id = (select auth.uid()) and profile.is_active) then
    raise exception 'Active Division Office assessor access is required.' using errcode = '42501'; end if;
  return query select application.id, posting.id, posting.title, position.id, position.title,
    applicant.applicant_number, application.status::text, assignment.assessor_profile_id,
    lead.lead_profile_id = (select auth.uid()), coalesce(summary.is_complete, false), summary.total_points
  from public.applications application
  join public.applicants applicant on applicant.id = application.applicant_id
  join public.job_postings posting on posting.id = application.job_id
  join public.positions position on position.id = application.position_id
  left join public.division_application_assignments assignment on assignment.application_id = application.id
  left join public.division_assessment_leads lead on lead.job_id = application.job_id
  left join lateral private.division_score_summary(application.id) summary on true
  where application.assessment_destination = 'DIVISION_OFFICE'
    and applicant.profile_id <> (select auth.uid())
    and (assignment.assessor_profile_id = (select auth.uid()) or lead.lead_profile_id = (select auth.uid()))
  order by posting.title, position.title, applicant.applicant_number;
end;
$$;
revoke all on function public.get_my_division_assessment_queue() from public, anon;
grant execute on function public.get_my_division_assessment_queue() to authenticated;

create function public.get_division_assessment_case(p_application_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if (select auth.uid()) is null or not private.can_read_division_assessment(p_application_id) then
    raise exception 'Division Office case is unavailable.' using errcode = '42501'; end if;
  select jsonb_build_object(
    'applicationId', application.id, 'jobId', application.job_id, 'jobTitle', posting.title,
    'positionId', application.position_id, 'positionTitle', position.title,
    'applicantNumber', applicant.applicant_number, 'status', application.status,
    'pdsVersion', pds.version_no, 'minimumPoints', link.minimum_total_points,
    'scoreComplete', coalesce(summary.is_complete, false), 'totalPoints', summary.total_points,
    'canScore', private.can_assess_division_application(application.id),
    'canFinalize', private.is_division_assessment_lead(application.id)
      and assignment.assessor_profile_id is distinct from (select auth.uid()),
    'qualificationNotes', requirement.qualification_notes,
    'criteria', coalesce((select jsonb_agg(jsonb_build_object('id', criterion.id,
      'key', criterion.criterion_key, 'title', criterion.title,
      'description', weight.description_snapshot, 'maximum', weight.points,
      'points', case when score.scored_by = assignment.assessor_profile_id then score.points else null end,
      'remarks', case when score.scored_by = assignment.assessor_profile_id then score.remarks else '' end)
      order by criterion.display_order)
      from public.position_criterion_weights weight
      join public.position_criteria criterion on criterion.id = weight.criterion_id
      left join public.division_criterion_scores score on score.application_id = application.id
        and score.criterion_id = criterion.id
      where weight.profile_id = link.weight_profile_id), '[]'::jsonb),
    'documents', coalesce((select jsonb_agg(jsonb_build_object('name', type.name,
      'version', document.version, 'status', document.status, 'documentId', document.id)
      order by type.name)
      from public.application_document_evidence evidence
      join public.document_types type on type.id = evidence.document_type_id
      join public.documents document on document.id = evidence.document_id
      where evidence.application_id = application.id), '[]'::jsonb),
    'education', coalesce((select jsonb_agg(jsonb_build_object('level', education.level,
      'school', education.school_name, 'degree', education.degree_course, 'year', education.year_graduated)
      order by education.sort_order) from public.pds_education education
      where education.pds_version_id = application.pds_version_id), '[]'::jsonb),
    'training', coalesce((select jsonb_agg(jsonb_build_object('title', training.title,
      'hours', training.hours, 'dateFrom', training.date_from)
      order by training.sort_order) from public.pds_learning_development training
      where training.pds_version_id = application.pds_version_id), '[]'::jsonb),
    'experience', coalesce((select jsonb_agg(jsonb_build_object('position', experience.position_title,
      'organization', experience.agency_company, 'dateFrom', experience.date_from,
      'dateTo', experience.date_to)
      order by experience.sort_order) from public.pds_work_experience experience
      where experience.pds_version_id = application.pds_version_id), '[]'::jsonb),
    'result', result_record.result, 'resultRemarks', result_record.remarks,
    'administration', jsonb_build_object('backgroundInvestigation', coalesce(administration.background_investigation, ''),
      'appointmentNotes', coalesce(administration.appointment_notes, ''),
      'probationNotes', coalesce(administration.probation_notes, ''),
      'district', coalesce(administration.district, ''))
  ) into result
  from public.applications application
  join public.applicants applicant on applicant.id = application.applicant_id
  join public.job_postings posting on posting.id = application.job_id
  join public.positions position on position.id = application.position_id
  join public.pds_versions pds on pds.id = application.pds_version_id
  join public.job_posting_positions link on link.job_id = application.job_id and link.position_id = application.position_id
  left join public.non_teaching_posting_requirements requirement
    on requirement.job_id = application.job_id and requirement.position_id = application.position_id
  left join public.division_application_assignments assignment on assignment.application_id = application.id
  left join public.division_assessment_results result_record on result_record.application_id = application.id
  left join public.division_application_administration administration on administration.application_id = application.id
  left join lateral private.division_score_summary(application.id) summary on true
  where application.id = p_application_id and application.assessment_destination = 'DIVISION_OFFICE';
  return result;
end;
$$;
revoke all on function public.get_division_assessment_case(uuid) from public, anon;
grant execute on function public.get_division_assessment_case(uuid) to authenticated;

create function public.get_division_car(p_job_id uuid, p_position_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare car_result jsonb;
begin
  if (select auth.uid()) is null or not (
    (private.is_role('HR'::public.user_role) and exists (select 1 from public.job_postings posting
      where posting.id = p_job_id and posting.hr_id = (select auth.uid())))
    or private.is_role('SDS'::public.user_role)
    or private.is_role('ASDS'::public.user_role)
    or (private.is_role('DIVISION_ASSESSOR'::public.user_role)
      and exists (select 1 from public.division_assessment_leads lead
        join public.profiles profile on profile.id = lead.lead_profile_id and profile.is_active
        where lead.job_id = p_job_id and lead.lead_profile_id = (select auth.uid())))
  ) then raise exception 'CAR access is unavailable.' using errcode = '42501'; end if;
  if not exists (select 1 from public.job_posting_positions link
    join public.positions position on position.id = link.position_id
    join public.application_type type on type.id = position.application_type_id
    where link.job_id = p_job_id and link.position_id = p_position_id and type.name = 'non-teaching') then
    raise exception 'Choose a non-teaching position in this posting.' using errcode = '22023'; end if;
  with rows as (
    select application.id, applicant.applicant_number,
      concat_ws(' ', personal.first_name, nullif(personal.middle_name, ''), personal.surname,
        nullif(personal.name_extension, '')) as applicant_name,
      application.status::text as status,
      summary.total_points, summary.is_complete, summary.weight_profile_id,
      result_record.result, result_record.remarks as result_remarks, result_record.finalized_at,
      administration.background_investigation, administration.appointment_notes,
      administration.probation_notes, administration.district,
      case when summary.is_complete then dense_rank() over (
        partition by summary.weight_profile_id, summary.is_complete
        order by summary.total_points desc) end as rank,
      (select coalesce(jsonb_object_agg(criterion.criterion_key, score.points), '{}'::jsonb)
        from public.division_criterion_scores score
        join public.position_criteria criterion on criterion.id = score.criterion_id
        join public.division_application_assignments assignment on assignment.application_id = application.id
          and assignment.assessor_profile_id = score.scored_by
        where score.application_id = application.id) as criterion_points
    from public.applications application
    join public.applicants applicant on applicant.id = application.applicant_id
    left join public.pds_personal_info personal on personal.pds_version_id = application.pds_version_id
    left join lateral private.division_score_summary(application.id) summary on true
    left join public.division_assessment_results result_record on result_record.application_id = application.id
    left join public.division_application_administration administration on administration.application_id = application.id
    where application.job_id = p_job_id and application.position_id = p_position_id
      and application.assessment_destination = 'DIVISION_OFFICE'
      and applicant.profile_id <> (select auth.uid())
  )
  select coalesce(jsonb_agg(jsonb_build_object('applicationId', id, 'applicantNumber', applicant_number,
    'applicantName', applicant_name,
    'status', status, 'totalPoints', case when is_complete then total_points else null end,
    'profileId', weight_profile_id, 'rank', rank, 'criteria', criterion_points,
    'result', result, 'resultRemarks', result_remarks, 'finalizedAt', finalized_at,
    'backgroundInvestigation', background_investigation, 'appointmentNotes', appointment_notes,
    'probationNotes', probation_notes, 'district', district)
    order by is_complete desc, total_points desc, applicant_number), '[]'::jsonb) into car_result from rows;
  return car_result;
end;
$$;
revoke all on function public.get_division_car(uuid, uuid) from public, anon;
grant execute on function public.get_division_car(uuid, uuid) to authenticated;

create policy division_assessment_read_evidence_file on storage.objects for select to authenticated
using (
  bucket_id = 'applicant-documents' and exists (
    select 1 from public.documents document
    join public.application_document_evidence evidence on evidence.document_id = document.id
    where document.file_path = name and private.can_read_division_assessment(evidence.application_id)
  )
);
create policy division_assessment_read_evidence on public.application_document_evidence for select to authenticated
using (private.can_read_division_assessment(application_id));
create policy division_assessment_read_evidence_document on public.documents for select to authenticated
using (exists (select 1 from public.application_document_evidence evidence
  where evidence.document_id = documents.id and private.can_read_division_assessment(evidence.application_id)));

create or replace function private.posting_hiring_readiness(p_job_id uuid)
returns table(intake_closed boolean, pending_applications integer, pending_required_documents integer,
  pending_document_corrections integer, hired_count integer, slot_count integer, can_hire boolean)
language sql security definer set search_path = '' as $$
  with posting as (
    select job.id, job.status, job.deadline, job.slots from public.job_postings job where job.id = p_job_id
  ), counts as (
    select
      (select count(*)::integer from public.applications application
        where application.job_id = posting.id and application.status::text not in
          ('QUALIFIED', 'HIRED', 'NOT_SELECTED', 'NOT_QUALIFIED', 'REJECTED')) as pending_applications,
      (select count(*)::integer from public.applications application
        left join public.non_teaching_posting_requirements requirement
          on requirement.job_id = application.job_id and requirement.position_id = application.position_id
        join public.document_types required_type on required_type.is_required
          or (application.assessment_destination = 'DIVISION_OFFICE'
            and required_type.id = any(coalesce(requirement.required_document_type_ids, '{}'::uuid[])))
        left join public.application_document_evidence evidence
          on evidence.application_id = application.id and evidence.document_type_id = required_type.id
        left join public.documents attached on attached.id = evidence.document_id
        where application.job_id = posting.id and application.status::text not in
          ('HIRED', 'NOT_SELECTED', 'NOT_QUALIFIED', 'REJECTED')
          and case when application.assessment_destination = 'DIVISION_OFFICE'
            then attached.status is distinct from 'VERIFIED'::public.document_status
            else private.effective_document_status(application.applicant_id, required_type.id)
              is distinct from 'VERIFIED'::public.document_status end) as pending_required_documents,
      (select count(*)::integer from public.document_reviews request
        join public.documents original on original.id = request.document_id
        join public.document_types required_type on required_type.id = original.document_type_id
        where request.status = 'FOR_RESUBMISSION' and required_type.is_required
          and request.resubmission_submitted_at is null
          and private.effective_document_status(original.applicant_id, original.document_type_id)
            is distinct from 'VERIFIED'::public.document_status
          and exists (select 1 from public.applications application
            where application.job_id = posting.id and application.applicant_id = original.applicant_id
              and application.status::text not in ('HIRED', 'NOT_SELECTED', 'NOT_QUALIFIED', 'REJECTED')
              and (application.assessment_destination is distinct from 'DIVISION_OFFICE'
                or not private.division_required_documents_verified(application.id)))
          and not exists (select 1 from public.document_reviews newer_request
            join public.documents newer_document on newer_document.id = newer_request.document_id
            where newer_document.applicant_id = original.applicant_id
              and newer_document.document_type_id = original.document_type_id
              and newer_request.status = 'FOR_RESUBMISSION'
              and (newer_request.reviewed_at, newer_request.id) > (request.reviewed_at, request.id)))
        as pending_document_corrections,
      (select count(*)::integer from public.applications application
        where application.job_id = posting.id and application.status = 'HIRED'::public.application_status)
        as hired_count
    from posting
  )
  select (posting.status = 'CLOSED' or coalesce(posting.deadline <= now(), false)),
    counts.pending_applications, counts.pending_required_documents, counts.pending_document_corrections,
    counts.hired_count, posting.slots,
    (posting.status = 'CLOSED' or coalesce(posting.deadline <= now(), false))
      and counts.pending_applications = 0 and counts.pending_required_documents = 0
      and counts.pending_document_corrections = 0 and counts.hired_count < posting.slots
  from posting cross join counts;
$$;

create or replace function public.handle_submitted_pds_version_for_document_workflow()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.status = 'SUBMITTED' or new.status <> 'SUBMITTED' then return new; end if;
  -- A Division Office application continues to use the PDS version attached
  -- when it was submitted. A later PDS submission belongs to future applications.
  update public.applications
  set pds_version_id = new.id, status = 'UNDER_EVALUATION'
  where applicant_id = new.applicant_id
    and assessment_destination is distinct from 'DIVISION_OFFICE'
    and status in ('SUBMITTED', 'UNDER_EVALUATION', 'QUALIFIED', 'NOT_QUALIFIED');
  insert into public.notifications(user_id, type, title, body, link)
  select application.assigned_evaluator_id, 'PDS_FOR_REVIEW', 'Updated PDS ready for review',
    'Applicant ' || applicant.applicant_number || ' submitted an updated PDS.',
    '/evaluator/applications/' || application.id::text
  from public.applications application
  join public.applicants applicant on applicant.id = application.applicant_id
  where application.applicant_id = new.applicant_id
    and application.pds_version_id = new.id
    and application.status = 'UNDER_EVALUATION'
    and application.assigned_evaluator_id is not null;
  return new;
end;
$$;

create function private.reject_division_application_for_required_document()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status not in ('REJECTED'::public.document_status, 'FOR_RESUBMISSION'::public.document_status)
    or old.status is not distinct from new.status then return new; end if;
  update public.applications application set status = 'REJECTED'::public.application_status,
    status_reason = 'Required document "' || type.name || '" needs a corrected version before this application can continue.'
  from public.application_document_evidence evidence
  join public.document_types type on type.id = evidence.document_type_id and not type.is_required
  join public.non_teaching_posting_requirements requirement
    on type.id = any(requirement.required_document_type_ids)
  where evidence.document_id = new.id and evidence.application_id = application.id
    and requirement.job_id = application.job_id and requirement.position_id = application.position_id
    and application.assessment_destination = 'DIVISION_OFFICE'
    and application.status in ('SUBMITTED', 'UNDER_EVALUATION', 'ASSESSMENT_SCORED');
  return new;
end;
$$;
revoke all on function private.reject_division_application_for_required_document() from public, anon, authenticated;
create trigger division_required_document_status after update of status on public.documents
for each row execute function private.reject_division_application_for_required_document();

-- A correction can be submitted in the same transaction in which the original
-- application was created. In that case now() leaves applied_at unchanged.
-- The REJECTED -> SUBMITTED transition must still replace the pinned evidence.
create or replace function private.capture_application_document_evidence()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status <> 'SUBMITTED' then return new; end if;
  if tg_op = 'UPDATE' and new.applied_at is not distinct from old.applied_at
    and old.status = 'SUBMITTED' then return new; end if;

  delete from public.application_document_evidence where application_id = new.id;
  insert into public.application_document_evidence(application_id, document_type_id, document_id)
  select new.id, required_type.id, selected_document.id
  from public.document_types required_type
  left join public.non_teaching_posting_requirements requirement
    on requirement.job_id = new.job_id and requirement.position_id = new.position_id
    and new.assessment_destination = 'DIVISION_OFFICE'
  join lateral (
    select document.id from public.documents document
    where document.applicant_id = new.applicant_id and document.document_type_id = required_type.id
      and document.status in ('FOR_REVIEW'::public.document_status, 'VERIFIED'::public.document_status)
    order by
      case when required_type.name in ('Transcript of Records', 'Diploma or Certificate of Graduation')
        and document.status = 'VERIFIED'::public.document_status then 0 else 1 end,
      document.version desc
    limit 1
  ) selected_document on true
  where required_type.is_required or required_type.id = any(coalesce(requirement.required_document_type_ids, '{}'::uuid[]));
  return new;
end;
$$;

notify pgrst, 'reload schema';
