create or replace function private.school_head_has_review_assignment(target_application_id uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.applications application
    join public.school_head_assignments head_assignment
      on head_assignment.school_id = application.school_id
      and head_assignment.head_profile_id = (select auth.uid())
    join public.application_role_assignments review_assignment
      on review_assignment.application_id = application.id
      and review_assignment.assignee_profile_id = (select auth.uid())
    where application.id = target_application_id
  )
$$;
revoke all on function private.school_head_has_review_assignment(uuid)
  from public, anon;
grant execute on function private.school_head_has_review_assignment(uuid)
  to authenticated;

-- PostgreSQL cannot replace a function whose OUT row type differs. The
-- applicant scoring view depends on this function, so recreate that view too.
drop view if exists public.v_application_scoring;
drop function if exists public.application_scoring(uuid);

create function public.application_scoring(p_application_id uuid)
returns table(
  criterion_key text,
  applicant_level integer,
  minimum_level integer,
  maximum_points numeric,
  points numeric,
  matched_threshold integer
)
language sql stable set search_path = '' as $$
  select scoring.criterion_key,
    case when private.can_access_school_application(application.id)
      and not private.owns_application(application.id)
      and not (
        private.is_school_head(application.school_id)
        and not private.school_head_has_review_assignment(application.id)
      )
      then null::integer else scoring.applicant_level end as applicant_level,
    scoring.minimum_level,
    scoring.maximum_points,
    case when private.can_access_school_application(application.id)
      and not private.owns_application(application.id)
      and not (
        private.is_school_head(application.school_id)
        and not private.school_head_has_review_assignment(application.id)
      )
      then null::numeric else scoring.points end as points,
    case when private.can_access_school_application(application.id)
      and not private.owns_application(application.id)
      and not (
        private.is_school_head(application.school_id)
        and not private.school_head_has_review_assignment(application.id)
      )
      then null::integer else scoring.matched_threshold end as matched_threshold
  from public.applications application
  cross join lateral private.application_scoring(application.id) scoring
  where application.id = p_application_id;
$$;
revoke all on function public.application_scoring(uuid)
  from public, anon, authenticated;
grant execute on function public.application_scoring(uuid) to authenticated;

create view public.v_application_scoring with (security_invoker = true) as
select application.id as application_id, scoring.*
from public.applications as application
cross join lateral public.application_scoring(application.id) as scoring;
grant select on public.v_application_scoring to authenticated;

create or replace view public.v_school_application_score_summary
with (security_barrier = true) as
select application.id as application_id, criterion.id as criterion_id,
  criterion.criterion_key, criterion.title as criterion_title,
  weight.points as maximum_points,
  case when (
      (select private.is_school_head(application.school_id))
      and not (select private.school_head_has_review_assignment(application.id))
    ) or (select private.owns_application(application.id)) then
    case
      when criterion.criterion_key in ('EDUCATION', 'TRAINING', 'EXPERIENCE')
        and not private.application_has_verified_required_documents(application.id) then null
      when criterion.criterion_key in ('EDUCATION', 'TRAINING', 'EXPERIENCE') then automatic.points
      else manual.points
    end
  end as points,
  summary.is_complete,
  case when summary.is_complete and (
      ((select private.is_school_head(application.school_id))
        and not (select private.school_head_has_review_assignment(application.id)))
      or (select private.owns_application(application.id))
    ) then summary.total_points end as total_points,
  case when (
      (select private.is_school_head(application.school_id))
      and not (select private.school_head_has_review_assignment(application.id))
    ) or (select private.owns_application(application.id))
    then job_position.minimum_total_points end::numeric(5, 2) as minimum_total_points,
  case when (select private.is_school_head(application.school_id)) then
    summary.is_complete and (
      job_position.minimum_total_points is null
      or summary.total_points >= job_position.minimum_total_points
    )
  end as meets_minimum_score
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
    else (select case
        when count(distinct assignment.assignee_profile_id) > 0
          and count(distinct assignment.assignee_profile_id) = count(distinct score.evaluator_id)
          then round(avg(score.points), 2)
      end
      from public.application_role_assignments assignment
      left join public.application_criterion_scores score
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

create or replace view public.v_application_criterion_raters
with (security_barrier = true) as
select application.id as application_id, criterion.id as criterion_id,
  criterion.criterion_key, assignment.school_role,
  assignment.display_name_snapshot as scorer_name,
  case
    when (select private.owns_application(application.id))
      or ((select private.is_school_head(application.school_id))
        and not (select private.school_head_has_review_assignment(application.id))) then score.points
  end::numeric(5, 2) as points,
  assignment.submitted_at
from public.applications application
join public.job_posting_positions job_position
  on job_position.job_id = application.job_id and job_position.position_id = application.position_id
join public.position_criterion_weights weight on weight.profile_id = job_position.weight_profile_id
join public.position_criteria criterion on criterion.id = weight.criterion_id
join public.application_role_assignments assignment
  on assignment.application_id = application.id
  and assignment.school_role = case
    when criterion.criterion_key = 'CLASSROOM_OBSERVATION' then 'DEMO_TEACHING_SCORER'
    when criterion.criterion_key = 'TEACHER_REFLECTION' then 'NCOI_SCORER'
    when criterion.criterion_key in ('EDUCATION', 'TRAINING', 'EXPERIENCE') then ''
    else 'ASSESSMENT_SCORER' end
left join public.application_criterion_scores score
  on score.application_id = application.id and score.criterion_id = criterion.id
  and score.evaluator_id = assignment.assignee_profile_id
where (select private.owns_application(application.id))
  or (select private.can_access_school_application(application.id))
union all
select application.id as application_id, criterion.id as criterion_id,
  criterion.criterion_key, 'LEGACY_REVIEWER'::text as school_role,
  coalesce(private.authorized_school_staff_display_name(profile.id), 'Previous reviewer') as scorer_name,
  case
    when (select private.owns_application(application.id))
      or ((select private.is_school_head(application.school_id))
        and not (select private.school_head_has_review_assignment(application.id))) then score.points
  end::numeric(5, 2) as points,
  score.updated_at as submitted_at
from public.applications application
join public.application_criterion_scores score on score.application_id = application.id
join public.position_criteria criterion on criterion.id = score.criterion_id
join public.profiles profile on profile.id = score.evaluator_id
where not exists (
  select 1 from public.application_role_assignments assignment
  where assignment.application_id = application.id
)
  and ((select private.owns_application(application.id))
    or (select private.can_access_school_application(application.id)));
revoke all on public.v_application_criterion_raters from public, anon;
grant select on public.v_application_criterion_raters to authenticated;

drop policy if exists application_criterion_scores_read_by_role
  on public.application_criterion_scores;
drop policy if exists application_criterion_scores_read_by_superintendent
  on public.application_criterion_scores;
drop policy if exists application_criterion_scores_read_own_application
  on public.application_criterion_scores;
create policy application_criterion_scores_read_by_role
on public.application_criterion_scores for select to authenticated
using (
  (select private.owns_application(application_id))
  or ((select private.is_role('HR'::public.user_role))
    and (select private.hr_owns_application(application_id)))
  or ((select private.can_access_school_application(application_id)) and (
    evaluator_id = (select auth.uid())
    or exists (
      select 1 from public.applications application
      where application.id = application_criterion_scores.application_id
        and (select private.is_school_head(application.school_id))
        and not (select private.school_head_has_review_assignment(application.id))
    )
  ))
  or (select private.is_role('SDS'::public.user_role))
  or (select private.is_role('ASDS'::public.user_role))
);

notify pgrst, 'reload schema';
