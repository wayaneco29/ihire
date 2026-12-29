-- Keep the applicant-facing score API authorization-checked while allowing
-- private workflow status refreshes to calculate score completeness safely.
create or replace function private.application_scoring_internal(p_application_id uuid)
returns table(
  criterion_key text,
  applicant_level integer,
  minimum_level integer,
  maximum_points numeric,
  points numeric,
  matched_threshold integer
)
language plpgsql stable security definer set search_path = '' as $$
declare app public.applications; education integer; training numeric; experience integer;
begin
  select * into app from public.applications where id = p_application_id;
  if not found then
    return;
  end if;

  select max(qualification_level) into education
  from public.pds_education
  where pds_version_id = app.pds_version_id;

  select coalesce(
    (
      select sum(coalesce(linked_certificate.training_hours, learning.hours))
      from public.pds_learning_development as learning
      left join lateral (
        select coalesce(
          case when latest_review.status = 'VERIFIED'
            then latest_review.confirmed_training_hours end,
          certificate.training_hours,
          certificate.ocr_training_hours
        ) as training_hours
        from public.documents as certificate
        join public.document_types as document_type
          on document_type.id = certificate.document_type_id
        left join lateral (
          select review.status, review.confirmed_training_hours
          from public.document_reviews as review
          where review.document_id = certificate.id
          order by review.reviewed_at desc, review.id desc
          limit 1
        ) as latest_review on true
        where certificate.applicant_id = app.applicant_id
          and certificate.pds_learning_development_id = learning.id
          and document_type.name = 'Training and Seminar Certificates'
          and not exists (
            select 1 from public.documents as replacement
            where replacement.replaces_document_id = certificate.id
          )
          and coalesce(
            case when latest_review.status = 'VERIFIED'
              then latest_review.confirmed_training_hours end,
            certificate.training_hours,
            certificate.ocr_training_hours
          ) is not null
        order by certificate.uploaded_at desc, certificate.version desc
        limit 1
      ) as linked_certificate on true
      where learning.pds_version_id = app.pds_version_id
    ),
    0
  ) + coalesce(
    (
      select sum(coalesce(
        case when latest_review.status = 'VERIFIED'
          then latest_review.confirmed_training_hours end,
        certificate.training_hours,
        certificate.ocr_training_hours
      ))
      from public.documents as certificate
      join public.document_types as document_type
        on document_type.id = certificate.document_type_id
      left join lateral (
        select review.status, review.confirmed_training_hours
        from public.document_reviews as review
        where review.document_id = certificate.id
        order by review.reviewed_at desc, review.id desc
        limit 1
      ) as latest_review on true
      where certificate.applicant_id = app.applicant_id
        and certificate.pds_learning_development_id is null
        and document_type.name = 'Training and Seminar Certificates'
        and not exists (
          select 1 from public.documents as replacement
          where replacement.replaces_document_id = certificate.id
        )
        and coalesce(
          case when latest_review.status = 'VERIFIED'
            then latest_review.confirmed_training_hours end,
          certificate.training_hours,
          certificate.ocr_training_hours
        ) is not null
    ),
    0
  ) into training;

  experience := least(
    31,
    floor(private.public_teaching_months(app.pds_version_id) / 6)::integer + 1
  );

  return query
  select
    criterion.criterion_key,
    levels.level,
    weight.minimum_level::integer,
    weight.points,
    public.scoring_band_points(
      weight.minimum_level::integer,
      weight.points,
      weight.bands,
      levels.level
    ),
    (
      select band.threshold
      from jsonb_to_recordset(weight.bands) as band(threshold integer, points numeric)
      where levels.level >= weight.minimum_level
        and band.threshold <= levels.level
      order by band.threshold desc
      limit 1
    )
  from public.job_posting_positions as job_position
  join public.position_criterion_weights as weight
    on weight.profile_id = job_position.weight_profile_id
  join public.position_criteria as criterion
    on criterion.id = weight.criterion_id
  cross join lateral (
    select case criterion.criterion_key
      when 'EDUCATION' then education
      when 'TRAINING' then least(31, floor(training / 8)::integer + 1)
      when 'EXPERIENCE' then experience
    end as level
  ) as levels
  where job_position.job_id = app.job_id
    and job_position.position_id = coalesce(
      app.position_id,
      (
        select min(position_id::text)::uuid
        from public.job_posting_positions
        where job_id = app.job_id
        having count(*) = 1
      )
    )
    and criterion.criterion_key in ('EDUCATION', 'TRAINING', 'EXPERIENCE');
end;
$$;
revoke all on function private.application_scoring_internal(uuid)
  from public, anon, authenticated, service_role;

-- Existing databases may have a different OUT row type for this function.
-- PostgreSQL cannot change a function's return row type with CREATE OR REPLACE.
-- These views call the function directly, so save their definitions by
-- recreating them below after the function and its score summary are restored.
-- Keep DROP's default RESTRICT behavior for any other unexpected dependencies.
drop view if exists public.v_staff_application_scores;
drop view if exists public.v_school_application_score_summary;
drop function if exists private.application_scoring(uuid);

create function private.application_scoring(p_application_id uuid)
returns table(
  criterion_key text,
  applicant_level integer,
  minimum_level integer,
  maximum_points numeric,
  points numeric,
  matched_threshold integer
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not (
    private.owns_application(p_application_id)
    or exists (
      select 1
      from private.authorized_anonymized_applications
      where application_id = p_application_id
    )
  ) then
    raise exception 'Application unavailable.' using errcode = '42501';
  end if;

  return query
  select scoring.criterion_key, scoring.applicant_level, scoring.minimum_level,
    scoring.maximum_points, scoring.points, scoring.matched_threshold
  from private.application_scoring_internal(p_application_id) as scoring;
end;
$$;
revoke all on function private.application_scoring(uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.application_scoring(uuid) to authenticated;

-- This private summary is used by access-controlled workflows and views. It
-- may also run from the central document status trigger, where the reviewer
-- cannot read an applicant's score directly.
create or replace function private.application_score_summary(p_application_id uuid)
returns table(is_complete boolean, total_points numeric)
language sql stable security definer set search_path = '' as $$
  with application_data as (
    select application.job_id, application.position_id, application.status
    from public.applications as application
    where application.id = p_application_id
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
          and not exists (
            select 1 from public.application_role_assignments assignment
            where assignment.application_id = p_application_id
          ) then legacy.points
        else rated.points
      end as points,
      case
        when criterion.criterion_key in ('EDUCATION', 'TRAINING', 'EXPERIENCE')
          then document_readiness.required_documents_verified and automatic.points is not null
        when application.status in ('QUALIFIED', 'NOT_QUALIFIED', 'HIRED', 'NOT_SELECTED', 'REJECTED')
          and not exists (
            select 1 from public.application_role_assignments assignment
            where assignment.application_id = p_application_id
          ) then legacy.points is not null
        else rated.is_complete
      end as criterion_complete
    from application_data as application
    cross join document_readiness
    join public.job_posting_positions as job_position
      on job_position.job_id = application.job_id
      and job_position.position_id = application.position_id
    join public.position_criterion_weights as weight
      on weight.profile_id = job_position.weight_profile_id
    join public.position_criteria as criterion
      on criterion.id = weight.criterion_id
    left join lateral private.application_scoring_internal(p_application_id) as automatic
      on automatic.criterion_key = criterion.criterion_key
    left join lateral (
      select round(avg(score.points), 2) as points
      from public.application_criterion_scores as score
      where score.application_id = p_application_id
        and score.criterion_id = criterion.id
    ) as legacy on true
    left join lateral (
      select round(avg(score.points), 2) as points,
        count(distinct assignment.assignee_profile_id) > 0
          and count(distinct assignment.assignee_profile_id)
            = count(distinct score.evaluator_id) as is_complete
      from public.application_role_assignments as assignment
      left join public.application_criterion_scores as score
        on score.application_id = assignment.application_id
        and score.criterion_id = criterion.id
        and score.evaluator_id = assignment.assignee_profile_id
      where assignment.application_id = p_application_id
        and assignment.school_role = case
          when criterion.criterion_key = 'CLASSROOM_OBSERVATION' then 'DEMO_TEACHING_SCORER'
          when criterion.criterion_key = 'TEACHER_REFLECTION' then 'NCOI_SCORER'
          else 'ASSESSMENT_SCORER'
        end
    ) as rated on true
  )
  select count(*) > 0 and bool_and(criterion_complete), coalesce(sum(points), 0)
  from configured
$$;
revoke all on function private.application_score_summary(uuid)
  from public, anon, authenticated, service_role;

create view public.v_staff_application_scores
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

create view public.v_school_application_score_summary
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

notify pgrst, 'reload schema';
