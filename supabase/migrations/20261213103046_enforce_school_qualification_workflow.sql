begin;
create or replace function private.require_application_evaluation_started(p_application_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare starts_at timestamptz;
begin
  select posting.evaluation_scheduled_at into starts_at
  from public.applications application
  join public.job_postings posting on posting.id = application.job_id
  where application.id = p_application_id;
  if starts_at is null then
    raise exception 'HR must set an evaluation start date before review.' using errcode = '23514';
  end if;
  if starts_at > now() then
    raise exception 'The evaluation start date has not been reached.' using errcode = '23514';
  end if;
end;
$$;
revoke all on function private.require_application_evaluation_started(uuid) from public, anon, authenticated, service_role;

create or replace function public.save_school_criterion_score(
  p_application_id uuid, p_criterion_id uuid, p_points numeric
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare target_job_id uuid; target_position_id uuid; target_status public.application_status;
  target_key text; target_role text; maximum_points numeric; summary record;
begin
  select application.job_id, application.position_id, application.status
  into target_job_id, target_position_id, target_status
  from public.applications application
  where application.id = p_application_id and private.can_access_school_application(application.id)
  for update;
  if not found then raise exception 'This application is not assigned to you.' using errcode = '42501'; end if;
  if target_status not in ('SUBMITTED', 'UNDER_EVALUATION', 'ASSESSMENT_SCORED') then
    raise exception 'This application is closed for scoring.' using errcode = '22023';
  end if;
  perform private.require_application_evaluation_started(p_application_id);
  select criterion.criterion_key, weight.points into target_key, maximum_points
  from public.job_posting_positions job_position
  join public.position_criterion_weights weight on weight.profile_id = job_position.weight_profile_id
  join public.position_criteria criterion on criterion.id = weight.criterion_id
  where job_position.job_id = target_job_id and job_position.position_id = target_position_id
    and criterion.id = p_criterion_id;
  if not found or target_key in ('EDUCATION', 'TRAINING', 'EXPERIENCE') then
    raise exception 'This criterion is not available for school scoring.' using errcode = '22023';
  end if;
  target_role := case
    when target_key = 'CLASSROOM_OBSERVATION' then 'DEMO_TEACHING_SCORER'
    when target_key = 'TEACHER_REFLECTION' then 'NCOI_SCORER'
    else 'ASSESSMENT_SCORER' end;
  if not exists (
    select 1 from public.application_role_assignments assignment
    where assignment.application_id = p_application_id
      and assignment.school_role = target_role
      and assignment.assignee_profile_id = (select auth.uid())
  ) then raise exception 'This criterion is not assigned to your school role.' using errcode = '42501'; end if;
  if p_points is null or p_points < 0 or p_points > maximum_points
    or abs(p_points * 100 - round(p_points * 100)) >= 0.00000001 then
    raise exception 'Enter a score within the criterion maximum, using up to two decimal places.' using errcode = '22023';
  end if;

  insert into public.application_criterion_scores (
    application_id, criterion_id, evaluator_id, points, updated_at
  ) values (p_application_id, p_criterion_id, (select auth.uid()), p_points, now())
  on conflict (application_id, criterion_id, evaluator_id) do update
    set points = excluded.points, updated_at = excluded.updated_at;

  if target_role in ('DEMO_TEACHING_SCORER', 'NCOI_SCORER') then
    update public.application_role_assignments assignment
    set submitted_at = now()
    where assignment.application_id = p_application_id
      and assignment.school_role = target_role
      and assignment.assignee_profile_id = (select auth.uid());
  else
    update public.application_role_assignments assignment
    set submitted_at = case when not exists (
      select 1 from public.job_posting_positions job_position
      join public.position_criterion_weights weight on weight.profile_id = job_position.weight_profile_id
      join public.position_criteria criterion on criterion.id = weight.criterion_id
      where job_position.job_id = target_job_id and job_position.position_id = target_position_id
        and criterion.criterion_key not in (
          'EDUCATION', 'TRAINING', 'EXPERIENCE', 'CLASSROOM_OBSERVATION', 'TEACHER_REFLECTION'
        )
        and not exists (
          select 1 from public.application_criterion_scores score
          where score.application_id = p_application_id and score.criterion_id = criterion.id
            and score.evaluator_id = assignment.assignee_profile_id
        )
    ) then now() else null end
    where assignment.application_id = p_application_id
      and assignment.school_role = 'ASSESSMENT_SCORER'
      and assignment.assignee_profile_id = (select auth.uid());
  end if;

  update public.applications set status = 'UNDER_EVALUATION' where id = p_application_id and status = 'SUBMITTED';
  select * into summary from private.application_score_summary(p_application_id);
  if coalesce(summary.is_complete, false) then
    update public.applications set status = 'ASSESSMENT_SCORED'::public.application_status
    where id = p_application_id and status in ('SUBMITTED', 'UNDER_EVALUATION', 'ASSESSMENT_SCORED');
  end if;
  return true;
end;
$$;

create or replace function public.record_application_document_authenticity_finding(
  p_application_id uuid, p_document_id uuid, p_finding text, p_remarks text default null
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare target_school_id uuid; target_status public.application_status;
begin
  select application.school_id, application.status into target_school_id, target_status
  from public.applications application where application.id = p_application_id;
  if target_school_id is null or not (
    private.is_school_head(target_school_id)
    or private.has_school_role(target_school_id, 'DOCUMENT_REVIEWER')
  ) then raise exception 'School Document Reviewer access is required.' using errcode = '42501'; end if;
  if not exists (
    select 1 from public.application_role_assignments assignment
    where assignment.application_id = p_application_id
      and assignment.school_role = 'DOCUMENT_REVIEWER'
      and assignment.assignee_profile_id = (select auth.uid())
  ) and not private.is_school_head(target_school_id) then
    raise exception 'This document review is not assigned to you.' using errcode = '42501';
  end if;
  if target_status not in ('SUBMITTED', 'UNDER_EVALUATION', 'ASSESSMENT_SCORED') then
    raise exception 'This application is closed for physical document review.' using errcode = '22023';
  end if;
  perform private.require_application_evaluation_started(p_application_id);
  if p_finding is null or p_finding not in ('LEGITIMATE', 'NEEDS_CLOSER_LOOK', 'NOT_LEGITIMATE')
    or length(coalesce(p_remarks, '')) > 2000 then
    raise exception 'Choose a valid physical document finding and keep remarks within 2,000 characters.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.applications application
    join public.documents document on document.applicant_id = application.applicant_id
    where application.id = p_application_id and document.id = p_document_id
  ) then raise exception 'The document is not part of this application.' using errcode = '23514'; end if;
  insert into public.application_document_authenticity_reviews (
    application_id, document_id, evaluator_id, finding, remarks, reviewed_at
  ) values (
    p_application_id, p_document_id, (select auth.uid()), p_finding,
    nullif(btrim(p_remarks), ''), now()
  ) on conflict (application_id, document_id) do update set
    evaluator_id = excluded.evaluator_id, finding = excluded.finding,
    remarks = excluded.remarks, reviewed_at = excluded.reviewed_at;

  update public.application_role_assignments
  set submitted_at = case when private.application_has_legitimate_required_physical_documents(p_application_id) then now() else null end
  where application_id = p_application_id and school_role = 'DOCUMENT_REVIEWER';
  update public.applications set status = 'UNDER_EVALUATION'
  where id = p_application_id and status = 'SUBMITTED';
  return true;
end;
$$;

create or replace function public.record_school_head_decision(
  p_application_id uuid, p_result text, p_remarks text default null
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare target_school_id uuid; target_status public.application_status; summary record;
begin
  select application.school_id, application.status into target_school_id, target_status
  from public.applications application where application.id = p_application_id for update;
  if not found or target_school_id is null or not private.is_school_head(target_school_id) then
    raise exception 'School Head access is required for this application.' using errcode = '42501';
  end if;
  perform private.require_application_evaluation_started(p_application_id);
  if p_result is null or p_result not in ('QUALIFIED', 'NOT_QUALIFIED')
    or length(coalesce(p_remarks, '')) > 2000 then
    raise exception 'Choose Qualified or Not Qualified and keep remarks within 2,000 characters.' using errcode = '22023';
  end if;
  if target_status not in ('ASSESSMENT_SCORED', 'QUALIFIED', 'NOT_QUALIFIED') then
    raise exception 'All assigned school scoring must be complete before the School Head decision.' using errcode = '23514';
  end if;
  select * into summary from private.application_score_summary(p_application_id);
  if not coalesce(summary.is_complete, false) then
    raise exception 'Complete every assigned criterion score before making a decision.' using errcode = '23514';
  end if;
  if p_result = 'QUALIFIED'
    and not private.application_has_verified_required_documents(p_application_id) then
    raise exception 'All required central document reviews must be complete before qualification.' using errcode = '23514';
  end if;
  if p_result = 'QUALIFIED'
    and not private.application_has_legitimate_required_physical_documents(p_application_id) then
    raise exception 'All required school physical document findings must be legitimate before qualification.' using errcode = '23514';
  end if;
  insert into public.application_evaluations (application_id, evaluator_id, result, remarks)
  values (p_application_id, (select auth.uid()), p_result, nullif(btrim(p_remarks), ''));
  update public.applications
  set status = p_result::public.application_status, status_reason = null
  where id = p_application_id;
  return true;
end;
$$;

create or replace function private.capture_application_qualification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare qualification_source text; summary record;
begin
  if new.status = 'QUALIFIED'::public.application_status
    and old.status is distinct from new.status then
    perform private.require_application_evaluation_started(new.id);
    if not private.is_school_head(new.school_id) then
      raise exception 'School Head access is required for qualification.' using errcode = '42501';
    end if;
    select * into summary from private.application_score_summary(new.id);
    if not coalesce(summary.is_complete, false) then
      raise exception 'Complete every assigned criterion score before qualification.' using errcode = '23514';
    end if;
    if not private.application_has_verified_required_documents(new.id) then
      raise exception 'All required central documents must be verified before qualification.'
        using errcode = '23514';
    end if;
    if not private.application_has_legitimate_required_physical_documents(new.id) then
      raise exception 'All required physical originals must be legitimate before qualification.'
        using errcode = '23514';
    end if;
    qualification_source := current_setting('app.qualification_method', true);
    if coalesce(qualification_source, '') not in ('MANUAL', 'CRON') then
      qualification_source := 'MANUAL';
    end if;
    new.qualification_method := qualification_source;
    new.qualified_at := now();
    new.qualified_by := case when qualification_source = 'MANUAL' then (select auth.uid()) else null end;
  end if;
  return new;
end;
$$;


create or replace function private.refresh_physical_review_completion()
returns trigger language plpgsql security definer set search_path = '' as $$
declare target_id uuid;
begin
  for target_id in select id from public.applications where applicant_id = new.applicant_id
    and status in ('SUBMITTED', 'UNDER_EVALUATION', 'ASSESSMENT_SCORED')
  loop
    update public.application_role_assignments
    set submitted_at = case when private.application_has_legitimate_required_physical_documents(target_id)
      then coalesce(submitted_at, now()) else null end
    where application_id = target_id and school_role = 'DOCUMENT_REVIEWER';
  end loop;
  return new;
end;
$$;
revoke all on function private.refresh_physical_review_completion() from public, anon, authenticated, service_role;
drop trigger if exists documents_refresh_physical_completion on public.documents;
create trigger documents_refresh_physical_completion
after insert or update of status on public.documents
for each row execute function private.refresh_physical_review_completion();

-- Decisions must pass the authenticated, school-scoped RPC.
revoke insert on public.application_evaluations from authenticated, anon;
drop policy if exists application_evaluations_add_school_head_result on public.application_evaluations;


-- Repair progress markers for active applications using the same readiness rule.
update public.application_role_assignments assignment
set submitted_at = case
  when private.application_has_legitimate_required_physical_documents(assignment.application_id)
    then coalesce(assignment.submitted_at, now()) else null end
from public.applications application
where application.id = assignment.application_id
  and assignment.school_role = 'DOCUMENT_REVIEWER'
  and application.status in ('SUBMITTED', 'UNDER_EVALUATION', 'ASSESSMENT_SCORED');

update public.applications application set status = 'UNDER_EVALUATION'
where application.status = 'SUBMITTED'
  and (exists (select 1 from public.application_criterion_scores score where score.application_id = application.id)
    or exists (select 1 from public.application_document_authenticity_reviews review where review.application_id = application.id));

commit;
