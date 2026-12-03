-- Scheduling is HR-managed metadata. It no longer changes application status.
-- PostgreSQL enum labels cannot be dropped in place, so the legacy label stays in
-- the database type for compatibility while application rows and code stop using it.
drop trigger if exists preserve_assessment_scheduled_status on public.applications;
drop function if exists private.preserve_assessment_scheduled_status();
drop trigger if exists notify_scheduled_application_pds_change on public.applications;
drop function if exists private.notify_scheduled_application_pds_change();

update public.applications
set status = 'UNDER_EVALUATION'::public.application_status
where status::text = 'ASSESSMENT_SCHEDULED';

create or replace function public.save_application_assessment_scores(
  p_application_id uuid,
  p_scores jsonb
)
returns void language plpgsql security definer set search_path = '' as $$
declare target_job_id uuid; target_position_id uuid; target_status public.application_status;
  target_scheduled_at timestamptz;
  expected_count integer; score_count integer;
begin
  if not (select private.is_role('EVALUATOR'::public.user_role)) then
    raise exception 'Evaluator access is required.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_scores) <> 'array' then
    raise exception 'Submit a score for every configured criterion.' using errcode = '22023';
  end if;
  select application.job_id, application.position_id, application.status,
    application.scheduled_assessment_at
    into target_job_id, target_position_id, target_status, target_scheduled_at
  from public.applications application
  where application.id = p_application_id and application.assigned_evaluator_id = (select auth.uid())
  for update;
  if not found then raise exception 'This application is no longer assigned to you.' using errcode = '42501'; end if;
  if target_scheduled_at is null then
    raise exception 'HR must schedule this evaluation before an evaluator can act.' using errcode = '42501';
  end if;
  if target_status not in ('SUBMITTED', 'UNDER_EVALUATION', 'ASSESSMENT_SCORED') then
    raise exception 'This application is not available for evaluator scoring.' using errcode = '22023';
  end if;
  if target_position_id is null then raise exception 'A position must be selected before criterion scores can be entered.' using errcode = '22023'; end if;

  select count(*)::integer into expected_count
  from public.job_posting_positions job_position
  join public.position_criterion_weights weight on weight.profile_id = job_position.weight_profile_id
  join public.position_criteria criterion on criterion.id = weight.criterion_id
  where job_position.job_id = target_job_id and job_position.position_id = target_position_id
    and criterion.criterion_key not in ('EDUCATION', 'TRAINING', 'EXPERIENCE');
  select count(*)::integer into score_count from jsonb_array_elements(p_scores);
  if expected_count = 0 or score_count <> expected_count
    or (select count(distinct (item.value ->> 'criterion_id')::uuid) from jsonb_array_elements(p_scores) item) <> expected_count then
    raise exception 'Submit one score for every configured assessment criterion.' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_scores) item
    left join public.position_criteria criterion on criterion.id = (item.value ->> 'criterion_id')::uuid
    left join public.job_posting_positions job_position on job_position.job_id = target_job_id and job_position.position_id = target_position_id
    left join public.position_criterion_weights weight on weight.profile_id = job_position.weight_profile_id and weight.criterion_id = criterion.id
    where criterion.id is null or weight.criterion_id is null
      or criterion.criterion_key in ('EDUCATION', 'TRAINING', 'EXPERIENCE')
      or nullif(item.value ->> 'points', '') is null
      or (item.value ->> 'points')::numeric < 0
      or (item.value ->> 'points')::numeric > weight.points
      or abs((item.value ->> 'points')::numeric * 100 - round((item.value ->> 'points')::numeric * 100)) >= 0.00000001
  ) then
    raise exception 'A score is missing, invalid, or above its configured criterion maximum.' using errcode = '22023';
  end if;
  insert into public.application_criterion_scores (application_id, criterion_id, evaluator_id, points, updated_at)
  select p_application_id, (item.value ->> 'criterion_id')::uuid, (select auth.uid()), (item.value ->> 'points')::numeric, now()
  from jsonb_array_elements(p_scores) item
  on conflict (application_id, criterion_id) do update
    set evaluator_id = excluded.evaluator_id, points = excluded.points, updated_at = excluded.updated_at;
  update public.applications set status = 'ASSESSMENT_SCORED'::public.application_status
    where id = p_application_id and status in ('SUBMITTED', 'UNDER_EVALUATION', 'ASSESSMENT_SCORED');
  perform private.apply_minimum_score_result(p_application_id);
end;
$$;
revoke all on function public.save_application_assessment_scores(uuid, jsonb) from public, anon;
grant execute on function public.save_application_assessment_scores(uuid, jsonb) to authenticated;

drop policy if exists application_evaluations_add_evaluator_result
  on public.application_evaluations;
create policy application_evaluations_add_evaluator_result
on public.application_evaluations for insert to authenticated
with check (
  (select private.is_role('EVALUATOR'::public.user_role))
  and evaluator_id = (select auth.uid())
  and (select private.is_current_evaluator_assigned_to_application(application_id))
  and exists (
    select 1 from public.applications application
    where application.id = application_evaluations.application_id
      and application.scheduled_assessment_at is not null
  )
);

create or replace function public.record_application_document_authenticity_finding(
  p_application_id uuid,
  p_document_id uuid,
  p_finding text,
  p_remarks text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.is_role('EVALUATOR'::public.user_role))
    or not (select private.is_current_evaluator_assigned_to_application(p_application_id)) then
    raise exception 'This application is not assigned to you.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.applications application
    where application.id = p_application_id
      and application.scheduled_assessment_at is not null
  ) then
    raise exception 'HR must schedule this evaluation before an evaluator can act.' using errcode = '42501';
  end if;
  if p_finding is null or p_finding not in ('LEGITIMATE', 'CONCERN')
    or length(coalesce(p_remarks, '')) > 2000 then
    raise exception 'Choose a valid finding and keep remarks within 2,000 characters.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.applications application
    join public.documents document on document.applicant_id = application.applicant_id
    where application.id = p_application_id and document.id = p_document_id
  ) then
    raise exception 'The document is not part of this application.' using errcode = '23514';
  end if;
  insert into public.application_document_authenticity_reviews (
    application_id, document_id, evaluator_id, finding, remarks, reviewed_at
  ) values (
    p_application_id, p_document_id, (select auth.uid()), p_finding, nullif(btrim(p_remarks), ''), now()
  ) on conflict (application_id, document_id) do update
    set evaluator_id = excluded.evaluator_id,
        finding = excluded.finding,
        remarks = excluded.remarks,
        reviewed_at = excluded.reviewed_at;
  return true;
end;
$$;
revoke all on function public.record_application_document_authenticity_finding(uuid, uuid, text, text)
  from public, anon;
grant execute on function public.record_application_document_authenticity_finding(uuid, uuid, text, text)
  to authenticated;

drop view if exists public.v_evaluator_review_queue_with_scored_summary;
drop view if exists public.v_evaluator_review_queue_with_scored;
drop view if exists public.v_evaluator_review_queue_summary;
drop view if exists public.v_evaluator_review_queue;

create function public.get_hr_evaluation_schedule_applications()
returns table (
  application_id uuid,
  applicant_number text,
  job_title text,
  position_title text,
  position_track text,
  school_name text,
  iad integer,
  district text,
  scheduled_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not (select private.is_role('HR'::public.user_role)) then
    raise exception 'Human resources access is required.' using errcode = '42501';
  end if;

  return query
  select application.id,
    applicant.applicant_number,
    job.title,
    position.title,
    case application_type.name
      when 'teaching' then 'TEACHING'
      when 'non-teaching' then 'NON_TEACHING'
      else ''
    end,
    coalesce(school.name, 'School not recorded'),
    school.iad::integer,
    coalesce(school.district, 'Unassigned district'),
    application.scheduled_assessment_at
  from public.applications application
  join public.applicants applicant on applicant.id = application.applicant_id
  join public.job_postings job on job.id = application.job_id
  left join public.positions position on position.id = application.position_id
  left join public.application_type on application_type.id = position.application_type_id
  left join public.schools school on school.id = application.school_id
  where application.status in ('SUBMITTED', 'UNDER_EVALUATION')
  order by application.applied_at desc, application.id;
end;
$$;
revoke all on function public.get_hr_evaluation_schedule_applications()
  from public, anon;
grant execute on function public.get_hr_evaluation_schedule_applications()
  to authenticated;

create function public.set_application_evaluation_schedule(
  p_application_id uuid,
  p_scheduled_at timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_status public.application_status;
  target_applicant_id uuid;
  target_evaluator_id uuid;
  target_applicant_number text;
  target_job_title text;
  target_position_title text;
  previous_scheduled_at timestamptz;
begin
  if auth.uid() is null or not (select private.is_role('HR'::public.user_role)) then
    raise exception 'Human resources access is required.' using errcode = '42501';
  end if;

  if p_scheduled_at is not null and p_scheduled_at <= now() then
    raise exception 'Choose a future evaluation date and time.' using errcode = '22023';
  end if;

  select application.status, application.applicant_id, application.assigned_evaluator_id,
    application.scheduled_assessment_at, applicant.applicant_number,
    job.title, position.title
  into target_status, target_applicant_id, target_evaluator_id,
    previous_scheduled_at, target_applicant_number, target_job_title, target_position_title
  from public.applications application
  join public.applicants applicant on applicant.id = application.applicant_id
  join public.job_postings job on job.id = application.job_id
  left join public.positions position on position.id = application.position_id
  where application.id = p_application_id
  for update of application;

  if not found then
    raise exception 'Application was not found.' using errcode = 'P0002';
  end if;
  if target_status not in ('SUBMITTED', 'UNDER_EVALUATION') then
    raise exception 'Only applications awaiting evaluation can be scheduled.' using errcode = '22023';
  end if;
  if previous_scheduled_at is not distinct from p_scheduled_at then
    return false;
  end if;

  update public.applications
  set scheduled_assessment_at = p_scheduled_at
  where id = p_application_id;

  if p_scheduled_at is null then
    insert into public.notifications (user_id, type, title, body, link)
    select applicant.profile_id,
      'EVALUATION_SCHEDULE_UPDATED',
      'Evaluation schedule changed',
      'The evaluation schedule for ' || coalesce(target_position_title, 'the position') || ' at ' || target_job_title
        || ' was removed. Contact HR for an updated time.',
      '/applicant/applications/' || p_application_id::text
    from public.applicants applicant
    where applicant.id = target_applicant_id;
  else
    insert into public.notifications (user_id, type, title, body, link)
    select applicant.profile_id,
      'EVALUATION_SCHEDULED',
      case when previous_scheduled_at is null then 'Evaluation scheduled' else 'Evaluation schedule updated' end,
      'The evaluation for ' || coalesce(target_position_title, 'the position') || ' at ' || target_job_title
        || ' is scheduled for ' || to_char(p_scheduled_at at time zone 'Asia/Manila', 'FMMonth FMDD, YYYY at FMHH12:MI AM') || '.',
      '/applicant/applications/' || p_application_id::text
    from public.applicants applicant
    where applicant.id = target_applicant_id;

    if target_evaluator_id is not null then
      insert into public.notifications (user_id, type, title, body, link)
      values (
        target_evaluator_id,
        'EVALUATION_SCHEDULED',
        'Evaluation schedule updated',
        'Applicant ' || target_applicant_number || ' is scheduled for ' || target_job_title || '.',
        '/evaluator/applications/' || p_application_id::text
      );
    end if;
  end if;

  return true;
end;
$$;
revoke all on function public.set_application_evaluation_schedule(uuid, timestamptz)
  from public, anon;
grant execute on function public.set_application_evaluation_schedule(uuid, timestamptz)
  to authenticated;
