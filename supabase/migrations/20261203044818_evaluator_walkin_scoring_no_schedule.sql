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
  if target_status not in ('SUBMITTED', 'UNDER_EVALUATION', 'ASSESSMENT_SCHEDULED', 'ASSESSMENT_SCORED') then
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
    where id = p_application_id and status in ('SUBMITTED', 'UNDER_EVALUATION', 'ASSESSMENT_SCHEDULED', 'ASSESSMENT_SCORED');
  perform private.apply_minimum_score_result(p_application_id);
end;
$$;
revoke all on function public.save_application_assessment_scores(uuid, jsonb) from public, anon;
grant execute on function public.save_application_assessment_scores(uuid, jsonb) to authenticated;

drop function public.schedule_application_assessment(uuid, timestamptz);
