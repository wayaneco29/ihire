-- Let school ratings and physical checks proceed while central online review is
-- pending. Automatic document-based scores and qualification remain gated.

create or replace function private.application_score_summary(p_application_id uuid)
returns table(is_complete boolean, total_points numeric)
language sql stable security definer set search_path = '' as $$
  with application_data as (
    select application.job_id, application.position_id, application.status
    from public.applications application where application.id = p_application_id
  ), document_readiness as (
    select private.application_has_verified_required_documents(p_application_id)
      as required_documents_verified
  ), configured as (
    select criterion.id as criterion_id, criterion.criterion_key,
      case
        when criterion.criterion_key in ('EDUCATION', 'TRAINING', 'EXPERIENCE')
          and not document_readiness.required_documents_verified then null
        when criterion.criterion_key in ('EDUCATION', 'TRAINING', 'EXPERIENCE') then automatic.points
        when application.status in ('QUALIFIED', 'NOT_QUALIFIED', 'HIRED', 'NOT_SELECTED', 'REJECTED')
          and not exists (select 1 from public.application_role_assignments assignment
            where assignment.application_id = p_application_id) then legacy.points
        else rated.points
      end as points,
      case
        when criterion.criterion_key in ('EDUCATION', 'TRAINING', 'EXPERIENCE')
          then document_readiness.required_documents_verified and automatic.points is not null
        when application.status in ('QUALIFIED', 'NOT_QUALIFIED', 'HIRED', 'NOT_SELECTED', 'REJECTED')
          and not exists (select 1 from public.application_role_assignments assignment
            where assignment.application_id = p_application_id) then legacy.points is not null
        else rated.is_complete
      end as criterion_complete
    from application_data application
    cross join document_readiness
    join public.job_posting_positions job_position
      on job_position.job_id = application.job_id and job_position.position_id = application.position_id
    join public.position_criterion_weights weight on weight.profile_id = job_position.weight_profile_id
    join public.position_criteria criterion on criterion.id = weight.criterion_id
    left join lateral private.application_scoring(p_application_id) automatic
      on automatic.criterion_key = criterion.criterion_key
    left join lateral (
      select round(avg(score.points), 2) as points
      from public.application_criterion_scores score
      where score.application_id = p_application_id and score.criterion_id = criterion.id
    ) legacy on true
    left join lateral (
      select round(avg(score.points), 2) as points,
        count(distinct assignment.assignee_profile_id) > 0
          and count(distinct assignment.assignee_profile_id) = count(distinct score.evaluator_id) as is_complete
      from public.application_role_assignments assignment
      left join public.application_criterion_scores score
        on score.application_id = assignment.application_id
        and score.criterion_id = criterion.id
        and score.evaluator_id = assignment.assignee_profile_id
      where assignment.application_id = p_application_id
        and assignment.school_role = case
          when criterion.criterion_key = 'CLASSROOM_OBSERVATION' then 'DEMO_TEACHING_SCORER'
          when criterion.criterion_key = 'TEACHER_REFLECTION' then 'NCOI_SCORER'
          else 'ASSESSMENT_SCORER' end
    ) rated on true
  )
  select count(*) > 0 and bool_and(criterion_complete), coalesce(sum(points), 0)
  from configured
$$;

create or replace view public.v_staff_application_scores
with (security_barrier = true) as
select authorized.application_id, criterion.criterion_key,
  criterion.title as criterion_title, weight.points as maximum_points,
  case
    when criterion.criterion_key in ('EDUCATION', 'TRAINING', 'EXPERIENCE')
      and not private.application_has_verified_required_documents(application.id) then null
    when criterion.criterion_key in ('EDUCATION', 'TRAINING', 'EXPERIENCE') then automatic.points
    else manual.points
  end as points,
  job_position.minimum_total_points, summary.is_complete, summary.total_points
from private.authorized_staff_applications authorized
join public.applications application on application.id = authorized.application_id
join public.job_posting_positions job_position
  on job_position.job_id = application.job_id and job_position.position_id = application.position_id
join public.position_criterion_weights weight on weight.profile_id = job_position.weight_profile_id
join public.position_criteria criterion on criterion.id = weight.criterion_id
left join lateral private.application_scoring(application.id) automatic
  on automatic.criterion_key = criterion.criterion_key
cross join lateral private.application_score_summary(application.id) summary
left join lateral (
  select case
    when application.status in ('QUALIFIED', 'NOT_QUALIFIED', 'HIRED', 'NOT_SELECTED', 'REJECTED')
      and not exists (select 1 from public.application_role_assignments assignment
        where assignment.application_id = application.id)
      then (select round(avg(score.points), 2) from public.application_criterion_scores score
        where score.application_id = application.id and score.criterion_id = criterion.id)
    else (select round(avg(score.points), 2)
      from public.application_role_assignments assignment
      join public.application_criterion_scores score
        on score.application_id = assignment.application_id
        and score.criterion_id = criterion.id
        and score.evaluator_id = assignment.assignee_profile_id
      where assignment.application_id = application.id
        and assignment.school_role = case
          when criterion.criterion_key = 'CLASSROOM_OBSERVATION' then 'DEMO_TEACHING_SCORER'
          when criterion.criterion_key = 'TEACHER_REFLECTION' then 'NCOI_SCORER'
          else 'ASSESSMENT_SCORER' end)
  end as points
) manual on true;
revoke all on public.v_staff_application_scores from public, anon;
grant select on public.v_staff_application_scores to authenticated;

create or replace view public.v_school_application_score_summary
with (security_barrier = true) as
select application.id as application_id, criterion.id as criterion_id,
  criterion.criterion_key, criterion.title as criterion_title,
  weight.points as maximum_points,
  case
    when criterion.criterion_key in ('EDUCATION', 'TRAINING', 'EXPERIENCE')
      and not private.application_has_verified_required_documents(application.id) then null
    when criterion.criterion_key in ('EDUCATION', 'TRAINING', 'EXPERIENCE') then automatic.points
    else manual.points
  end as points,
  summary.is_complete, summary.total_points, job_position.minimum_total_points
from public.applications application
join public.job_posting_positions job_position
  on job_position.job_id = application.job_id and job_position.position_id = application.position_id
join public.position_criterion_weights weight on weight.profile_id = job_position.weight_profile_id
join public.position_criteria criterion on criterion.id = weight.criterion_id
left join lateral private.application_scoring(application.id) automatic
  on automatic.criterion_key = criterion.criterion_key
cross join lateral private.application_score_summary(application.id) summary
left join lateral (
  select case
    when application.status in ('QUALIFIED', 'NOT_QUALIFIED', 'HIRED', 'NOT_SELECTED', 'REJECTED')
      and not exists (select 1 from public.application_role_assignments assignment
        where assignment.application_id = application.id)
      then (select round(avg(score.points), 2) from public.application_criterion_scores score
        where score.application_id = application.id and score.criterion_id = criterion.id)
    else (select round(avg(score.points), 2)
      from public.application_role_assignments assignment
      join public.application_criterion_scores score
        on score.application_id = assignment.application_id
        and score.criterion_id = criterion.id
        and score.evaluator_id = assignment.assignee_profile_id
      where assignment.application_id = application.id
        and assignment.school_role = case
          when criterion.criterion_key = 'CLASSROOM_OBSERVATION' then 'DEMO_TEACHING_SCORER'
          when criterion.criterion_key = 'TEACHER_REFLECTION' then 'NCOI_SCORER'
          else 'ASSESSMENT_SCORER' end)
  end as points
) manual on true
where private.can_access_school_application(application.id);
revoke all on public.v_school_application_score_summary from public, anon;
grant select on public.v_school_application_score_summary to authenticated;

create or replace function private.application_has_legitimate_required_physical_documents(
  p_application_id uuid
)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.applications application where application.id = p_application_id
  ) and not exists (
    select 1
    from public.document_types required_type
    left join lateral (
      select document.id as document_id
      from public.documents document
      join public.applications application on application.applicant_id = document.applicant_id
      where application.id = p_application_id
        and document.document_type_id = required_type.id
      order by
        case
          when required_type.name in (
            'Transcript of Records', 'Diploma or Certificate of Graduation'
          ) and document.status = 'VERIFIED'::public.document_status then 0
          else 1
        end,
        document.version desc
      limit 1
    ) effective_document on true
    where required_type.is_required
      and not exists (
        select 1
        from public.application_document_authenticity_reviews review
        where review.application_id = p_application_id
          and review.document_id = effective_document.document_id
          and review.finding = 'LEGITIMATE'
      )
  )
$$;
revoke all on function private.application_has_legitimate_required_physical_documents(uuid)
  from public, anon, authenticated, service_role;

create or replace function private.capture_application_qualification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare qualification_source text;
begin
  if new.status = 'QUALIFIED'::public.application_status
    and old.status is distinct from new.status then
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
revoke all on function private.capture_application_qualification() from public, anon, authenticated;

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
revoke all on function public.record_school_head_decision(uuid, text, text) from public, anon;
grant execute on function public.record_school_head_decision(uuid, text, text) to authenticated;

-- Recalculate school score completion when a central document status changes.
create or replace function private.refresh_school_scores_after_document_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare target_application_id uuid;
begin
  for target_application_id in
    select application.id
    from public.applications application
    where application.applicant_id = new.applicant_id
      and exists (
        select 1 from public.application_role_assignments assignment
        where assignment.application_id = application.id
          and assignment.school_role in (
            'DEMO_TEACHING_SCORER', 'NCOI_SCORER', 'ASSESSMENT_SCORER'
          )
      )
  loop
    perform private.refresh_school_assessment_status(target_application_id);
  end loop;
  return new;
end;
$$;
revoke all on function private.refresh_school_scores_after_document_change()
  from public, anon, authenticated, service_role;

drop trigger if exists documents_refresh_school_scores_after_insert on public.documents;
create trigger documents_refresh_school_scores_after_insert
after insert on public.documents
for each row execute function private.refresh_school_scores_after_document_change();

drop trigger if exists documents_refresh_school_scores_after_status_update on public.documents;
create trigger documents_refresh_school_scores_after_status_update
after update of status on public.documents
for each row when (old.status is distinct from new.status)
execute function private.refresh_school_scores_after_document_change();

-- Score recalculation uses private.application_scoring, which requires an
-- authenticated application viewer. The triggers above recalculate when an
-- online document is uploaded or its central review status changes.

