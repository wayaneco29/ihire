begin;
create or replace function private.can_access_school_application(target_application_id uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.applications application
    where application.id = target_application_id
      and application.school_id is not null
      and (
        private.is_school_head(application.school_id)
        or exists (
          select 1 from public.application_role_assignments assignment
          join public.profiles profile
            on profile.id = (select auth.uid())
            and profile.work_school_id = application.school_id
            and profile.is_deped_employee
          join public.profile_roles employee_role
            on employee_role.profile_id = profile.id
            and employee_role.role = 'DEPED_EMPLOYEE'::public.user_role
          join public.school_role_memberships membership
            on membership.school_id = application.school_id
            and membership.profile_id = assignment.assignee_profile_id
            and membership.school_role = assignment.school_role
          where application.status <> 'ASSESSMENT_SCORED' and assignment.application_id = application.id
            and assignment.assignee_profile_id = (select auth.uid())
        )
      )
  )
$$;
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
  if target_status not in ('SUBMITTED', 'UNDER_EVALUATION') then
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
    update public.applications set status = case when summary.total_points < (select jp.minimum_total_points from public.job_posting_positions jp where jp.job_id = target_job_id and jp.position_id = target_position_id) then 'NOT_QUALIFIED'::public.application_status else 'ASSESSMENT_SCORED'::public.application_status end
    where id = p_application_id and status in ('SUBMITTED', 'UNDER_EVALUATION', 'ASSESSMENT_SCORED');
  end if;
  return true;
end;
$$;

commit;
