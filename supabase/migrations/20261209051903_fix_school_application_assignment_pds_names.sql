-- School reviewer assignments must use the submitted PDS name source. The
-- original allocator still read the retired profiles.staff_display_name
-- column, which can leave an eligible reviewer without any applications.
create or replace function private.assign_school_application_roles(
  target_application_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_school_id uuid;
  target_position_id uuid;
  target_job_id uuid;
  target_status public.application_status;
begin
  select application.school_id, application.position_id,
    application.job_id, application.status
  into target_school_id, target_position_id, target_job_id, target_status
  from public.applications application
  where application.id = target_application_id;

  if target_school_id is null or target_status not in (
    'SUBMITTED'::public.application_status,
    'UNDER_EVALUATION'::public.application_status,
    'ASSESSMENT_SCORED'::public.application_status
  ) then
    return;
  end if;

  with selected as (
    select
      membership.profile_id,
      private.school_staff_display_name(profile.id) as staff_display_name
    from public.school_role_memberships membership
    join public.profiles profile on profile.id = membership.profile_id
    where membership.school_id = target_school_id
      and membership.school_role = 'DOCUMENT_REVIEWER'
      and private.school_staff_display_name(profile.id) is not null
    order by random()
    limit 1
  )
  insert into public.application_role_assignments (
    application_id,
    school_role,
    assignee_profile_id,
    display_name_snapshot
  )
  select
    target_application_id,
    'DOCUMENT_REVIEWER',
    profile_id,
    staff_display_name
  from selected
  on conflict do nothing;

  if target_position_id is null then
    return;
  end if;

  if exists (
    select 1
    from public.job_posting_positions job_position
    join public.position_criterion_weights weight
      on weight.profile_id = job_position.weight_profile_id
    join public.position_criteria criterion
      on criterion.id = weight.criterion_id
    where job_position.job_id = target_job_id
      and job_position.position_id = target_position_id
      and criterion.criterion_key = 'CLASSROOM_OBSERVATION'
  ) then
    insert into public.application_role_assignments (
      application_id,
      school_role,
      assignee_profile_id,
      display_name_snapshot
    )
    select
      target_application_id,
      'DEMO_TEACHING_SCORER',
      membership.profile_id,
      private.school_staff_display_name(profile.id)
    from public.school_role_memberships membership
    join public.profiles profile on profile.id = membership.profile_id
    where membership.school_id = target_school_id
      and membership.school_role = 'DEMO_TEACHING_SCORER'
      and private.school_staff_display_name(profile.id) is not null
    on conflict do nothing;
  end if;

  if exists (
    select 1
    from public.job_posting_positions job_position
    join public.position_criterion_weights weight
      on weight.profile_id = job_position.weight_profile_id
    join public.position_criteria criterion
      on criterion.id = weight.criterion_id
    where job_position.job_id = target_job_id
      and job_position.position_id = target_position_id
      and criterion.criterion_key = 'TEACHER_REFLECTION'
  ) then
    with selected as (
      select
        membership.profile_id,
        private.school_staff_display_name(profile.id) as staff_display_name
      from public.school_role_memberships membership
      join public.profiles profile on profile.id = membership.profile_id
      where membership.school_id = target_school_id
        and membership.school_role = 'NCOI_SCORER'
        and private.school_staff_display_name(profile.id) is not null
      order by random()
      limit 1
    )
    insert into public.application_role_assignments (
      application_id,
      school_role,
      assignee_profile_id,
      display_name_snapshot
    )
    select
      target_application_id,
      'NCOI_SCORER',
      profile_id,
      staff_display_name
    from selected
    on conflict do nothing;
  end if;

  if exists (
    select 1
    from public.job_posting_positions job_position
    join public.position_criterion_weights weight
      on weight.profile_id = job_position.weight_profile_id
    join public.position_criteria criterion
      on criterion.id = weight.criterion_id
    where job_position.job_id = target_job_id
      and job_position.position_id = target_position_id
      and criterion.criterion_key not in (
        'EDUCATION',
        'TRAINING',
        'EXPERIENCE',
        'CLASSROOM_OBSERVATION',
        'TEACHER_REFLECTION'
      )
  ) then
    with selected as (
      select
        membership.profile_id,
        private.school_staff_display_name(profile.id) as staff_display_name
      from public.school_role_memberships membership
      join public.profiles profile on profile.id = membership.profile_id
      where membership.school_id = target_school_id
        and membership.school_role = 'ASSESSMENT_SCORER'
        and private.school_staff_display_name(profile.id) is not null
      order by random()
      limit 1
    )
    insert into public.application_role_assignments (
      application_id,
      school_role,
      assignee_profile_id,
      display_name_snapshot
    )
    select
      target_application_id,
      'ASSESSMENT_SCORER',
      profile_id,
      staff_display_name
    from selected
    on conflict do nothing;
  end if;
end;
$$;
revoke all on function private.assign_school_application_roles(uuid)
  from public, anon, authenticated, service_role;

-- Reconcile applications that became active after creation as well.
drop trigger if exists applications_assign_school_roles_after_status_change
  on public.applications;
create trigger applications_assign_school_roles_after_status_change
after update of status on public.applications
for each row
when (
  old.status not in (
    'SUBMITTED'::public.application_status,
    'UNDER_EVALUATION'::public.application_status,
    'ASSESSMENT_SCORED'::public.application_status
  )
  and new.status in (
    'SUBMITTED'::public.application_status,
    'UNDER_EVALUATION'::public.application_status,
    'ASSESSMENT_SCORED'::public.application_status
  )
)
execute function private.assign_roles_after_application_change();

-- Backfill missing role assignments for active school applications.
do $$
declare
  target_application_id uuid;
begin
  for target_application_id in
    select application.id
    from public.applications application
    where application.school_id is not null
      and application.status in (
        'SUBMITTED'::public.application_status,
        'UNDER_EVALUATION'::public.application_status,
        'ASSESSMENT_SCORED'::public.application_status
      )
  loop
    perform private.assign_school_application_roles(target_application_id);
  end loop;
end;
$$;
