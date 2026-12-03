-- Move evaluation scheduling from one global date to a date on each job posting.
alter table public.job_postings
  add column evaluation_scheduled_at timestamptz;

-- Preserve a previously configured global date as the starting schedule for existing postings.
update public.job_postings posting
set evaluation_scheduled_at = schedule.scheduled_at,
    updated_at = now()
from private.global_evaluation_schedule schedule
where schedule.singleton and schedule.scheduled_at is not null;

create function private.application_evaluation_schedule_is_set(p_application_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.applications application
    join public.job_postings posting on posting.id = application.job_id
    where application.id = p_application_id
      and posting.evaluation_scheduled_at is not null
  )
$$;
revoke all on function private.application_evaluation_schedule_is_set(uuid)
  from public, anon;
grant execute on function private.application_evaluation_schedule_is_set(uuid)
  to authenticated;

create function public.set_job_evaluation_schedule(
  p_job_id uuid,
  p_scheduled_at timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  previous_scheduled_at timestamptz;
  target_job_title text;
  formatted_date text;
begin
  if auth.uid() is null or not (select private.is_role('HR'::public.user_role)) then
    raise exception 'Human resources access is required.' using errcode = '42501';
  end if;
  if p_scheduled_at is not null and p_scheduled_at <= now() then
    raise exception 'Choose a future evaluation date and time.' using errcode = '22023';
  end if;

  select posting.evaluation_scheduled_at, posting.title
  into previous_scheduled_at, target_job_title
  from public.job_postings posting
  where posting.id = p_job_id
  for update;

  if not found then
    raise exception 'Job posting was not found.' using errcode = 'P0002';
  end if;
  if previous_scheduled_at is not distinct from p_scheduled_at then
    return false;
  end if;

  update public.job_postings
  set evaluation_scheduled_at = p_scheduled_at,
      updated_at = now()
  where id = p_job_id;

  formatted_date := case
    when p_scheduled_at is null then null
    else to_char(p_scheduled_at at time zone 'Asia/Manila', 'FMMonth FMDD, YYYY at FMHH12:MI AM')
  end;

  if p_scheduled_at is null then
    insert into public.notifications (user_id, type, title, body, link)
    select distinct applicant.profile_id,
      'EVALUATION_SCHEDULED',
      'Evaluation schedule removed',
      'HR removed the evaluation start for ' || target_job_title || '. Contact HR for an updated schedule.',
      '/applicant/applications'
    from public.applications application
    join public.applicants applicant on applicant.id = application.applicant_id
    where application.job_id = p_job_id
      and application.status not in (
        'HIRED'::public.application_status,
        'NOT_SELECTED'::public.application_status,
        'REJECTED'::public.application_status,
        'NOT_QUALIFIED'::public.application_status
      );

    insert into public.notifications (user_id, type, title, body, link)
    select distinct application.assigned_evaluator_id,
      'EVALUATION_SCHEDULED',
      'Evaluation schedule removed',
      'HR removed the evaluation start for ' || target_job_title || '. Evaluator actions for this posting are paused until a new date is set.',
      '/evaluator/evaluation-schedules'
    from public.applications application
    where application.job_id = p_job_id
      and application.assigned_evaluator_id is not null
      and application.status not in (
        'HIRED'::public.application_status,
        'NOT_SELECTED'::public.application_status,
        'REJECTED'::public.application_status,
        'NOT_QUALIFIED'::public.application_status
      );
  else
    insert into public.notifications (user_id, type, title, body, link)
    select distinct applicant.profile_id,
      'EVALUATION_SCHEDULED',
      case when previous_scheduled_at is null then 'Evaluation schedule set' else 'Evaluation schedule updated' end,
      'The evaluation start for ' || target_job_title || ' is ' || formatted_date || '. The schedule applies across all schools evaluating this posting.',
      '/applicant/applications'
    from public.applications application
    join public.applicants applicant on applicant.id = application.applicant_id
    where application.job_id = p_job_id
      and application.status not in (
        'HIRED'::public.application_status,
        'NOT_SELECTED'::public.application_status,
        'REJECTED'::public.application_status,
        'NOT_QUALIFIED'::public.application_status
      );

    insert into public.notifications (user_id, type, title, body, link)
    select distinct application.assigned_evaluator_id,
      'EVALUATION_SCHEDULED',
      case when previous_scheduled_at is null then 'Evaluation schedule set' else 'Evaluation schedule updated' end,
      'The evaluation start for ' || target_job_title || ' is ' || formatted_date || '. The schedule applies across all schools evaluating this posting.',
      '/evaluator/evaluation-schedules'
    from public.applications application
    where application.job_id = p_job_id
      and application.assigned_evaluator_id is not null
      and application.status not in (
        'HIRED'::public.application_status,
        'NOT_SELECTED'::public.application_status,
        'REJECTED'::public.application_status,
        'NOT_QUALIFIED'::public.application_status
      );
  end if;

  return true;
end;
$$;
revoke all on function public.set_job_evaluation_schedule(uuid, timestamptz)
  from public, anon;
grant execute on function public.set_job_evaluation_schedule(uuid, timestamptz)
  to authenticated;

create or replace function public.save_application_assessment_scores(
  p_application_id uuid,
  p_scores jsonb
)
returns void language plpgsql security definer set search_path = '' as $$
declare target_job_id uuid; target_position_id uuid; target_status public.application_status;
  expected_count integer; score_count integer;
begin
  if not (select private.is_role('EVALUATOR'::public.user_role)) then
    raise exception 'Evaluator access is required.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_scores) <> 'array' then
    raise exception 'Submit a score for every configured criterion.' using errcode = '22023';
  end if;
  select application.job_id, application.position_id, application.status
    into target_job_id, target_position_id, target_status
  from public.applications application
  where application.id = p_application_id and application.assigned_evaluator_id = (select auth.uid())
  for update;
  if not found then raise exception 'This application is no longer assigned to you.' using errcode = '42501'; end if;
  if not (select private.application_evaluation_schedule_is_set(p_application_id)) then
    raise exception 'HR must set the evaluation schedule for this job posting before an evaluator can act.' using errcode = '42501';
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
  if not (select private.application_evaluation_schedule_is_set(p_application_id)) then
    raise exception 'HR must set the evaluation schedule for this job posting before an evaluator can act.' using errcode = '42501';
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

drop policy if exists application_evaluations_add_evaluator_result
  on public.application_evaluations;
create policy application_evaluations_add_evaluator_result
on public.application_evaluations for insert to authenticated
with check (
  (select private.is_role('EVALUATOR'::public.user_role))
  and evaluator_id = (select auth.uid())
  and (select private.is_current_evaluator_assigned_to_application(application_id))
  and (select private.application_evaluation_schedule_is_set(application_id))
);

drop function public.get_global_evaluation_schedule();
drop function public.set_global_evaluation_schedule(timestamptz);
drop function private.global_evaluation_schedule_is_set();
drop table private.global_evaluation_schedule;
