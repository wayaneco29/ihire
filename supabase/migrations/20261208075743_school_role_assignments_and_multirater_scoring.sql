-- School assignment and scoring now belong to the assigned School Head and
-- the School Head's school-scoped review roster. Keep legacy evaluator rows
-- and completed evaluations as history, but remove the old live assignment.

create table public.school_head_assignments (
  school_id uuid primary key references public.schools (id) on delete cascade,
  head_profile_id uuid not null references public.profiles (id) on delete restrict,
  assigned_at timestamptz not null default now(),
  assigned_by uuid references public.profiles (id) on delete set null
);
create index school_head_assignments_head_idx
  on public.school_head_assignments (head_profile_id, school_id);
alter table public.school_head_assignments enable row level security;
revoke all on public.school_head_assignments from public, anon, authenticated;

create or replace function private.notify_new_hr_of_school_coverage_gaps()
returns trigger language plpgsql security definer set search_path = '' as $$
declare uncovered_count integer; school_list text;
begin
  if new.role <> 'HR'::public.user_role then return new; end if;
  select count(*)::integer,
    string_agg(school.name || ' (' || school.district || ')', ', ' order by school.district, school.name)
  into uncovered_count, school_list
  from public.schools school
  left join public.school_head_assignments assignment on assignment.school_id = school.id
  where school.is_active and assignment.head_profile_id is null;
  if uncovered_count > 0 then
    insert into public.notifications (user_id, type, title, body, link)
    values (
      new.profile_id,
      'SCHOOL_HEAD_GAP_DIGEST',
      'School Head coverage needed',
      'No School Head is assigned to ' || uncovered_count::text
        || ' schools. Assign School Heads for: ' || school_list,
      '/hr/schools?coverage=unassigned'
    );
  end if;
  return new;
end;
$$;
revoke all on function private.notify_new_hr_of_school_coverage_gaps() from public, anon, authenticated;

drop trigger if exists applications_notify_school_evaluator_gap on public.applications;

create function private.protect_assigned_school_head_role()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.role = 'SCHOOL_HEAD'::public.user_role
    and exists (
      select 1 from public.school_head_assignments assignment
      where assignment.head_profile_id = old.profile_id
    ) then
    raise exception 'Reassign the School Head from HR before removing this role.' using errcode = '23514';
  end if;
  if old.role = 'DEPED_EMPLOYEE'::public.user_role and (
    exists (select 1 from public.school_head_assignments assignment
      where assignment.head_profile_id = old.profile_id)
    or exists (select 1 from public.school_role_memberships membership
      where membership.profile_id = old.profile_id)
  ) then
    raise exception 'Remove this account from its school head and review rosters before revoking the DepEd employee role.'
      using errcode = '23514';
  end if;
  return old;
end;
$$;
revoke all on function private.protect_assigned_school_head_role() from public, anon, authenticated;
create table public.school_role_memberships (
  school_id uuid not null references public.schools (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  school_role text not null check (school_role in (
    'DOCUMENT_REVIEWER', 'DEMO_TEACHING_SCORER', 'NCOI_SCORER', 'ASSESSMENT_SCORER'
  )),
  assigned_at timestamptz not null default now(),
  assigned_by uuid references public.profiles (id) on delete set null,
  primary key (school_id, profile_id, school_role)
);
create index school_role_memberships_profile_idx
  on public.school_role_memberships (profile_id, school_id, school_role);
alter table public.school_role_memberships enable row level security;
revoke all on public.school_role_memberships from public, anon, authenticated;
create trigger profile_roles_protect_assigned_school_head
before delete on public.profile_roles
for each row execute function private.protect_assigned_school_head_role();

create table public.application_role_assignments (
  application_id uuid not null references public.applications (id) on delete cascade,
  school_role text not null check (school_role in (
    'DOCUMENT_REVIEWER', 'DEMO_TEACHING_SCORER', 'NCOI_SCORER', 'ASSESSMENT_SCORER'
  )),
  assignee_profile_id uuid not null references public.profiles (id) on delete restrict,
  display_name_snapshot text not null check (length(btrim(display_name_snapshot)) between 1 and 120),
  assigned_at timestamptz not null default now(),
  submitted_at timestamptz,
  primary key (application_id, school_role, assignee_profile_id)
);
create unique index application_role_assignments_single_assignee_idx
  on public.application_role_assignments (application_id, school_role)
  where school_role <> 'DEMO_TEACHING_SCORER';
create index application_role_assignments_assignee_idx
  on public.application_role_assignments (assignee_profile_id, school_role, application_id);
alter table public.application_role_assignments enable row level security;
revoke all on public.application_role_assignments from public, anon, authenticated;

-- Keep completed legacy score rows and allow multiple individually attributed
-- Classroom Observation ratings for the same application and criterion.
alter table public.application_criterion_scores
  drop constraint application_criterion_scores_pkey;
alter table public.application_criterion_scores
  add constraint application_criterion_scores_pkey
  primary key (application_id, criterion_id, evaluator_id);

-- Retire every live legacy evaluator assignment while leaving assignment and
-- scoring history intact. The new application trigger never chooses an evaluator.
update public.applications
set assigned_evaluator_id = null
where assigned_evaluator_id is not null;
alter table public.applications
  add constraint applications_assigned_evaluator_retired
  check (assigned_evaluator_id is null);
delete from public.school_evaluator_assignments;

create or replace function private.is_role(required_role public.user_role)
returns boolean
language sql stable security definer set search_path = '' as $$
  select required_role <> 'EVALUATOR'::public.user_role
    and exists (
      select 1 from public.profile_roles membership
      where membership.profile_id = (select auth.uid())
        and membership.role = required_role
    )
$$;
revoke all on function private.is_role(public.user_role) from public, anon;
grant execute on function private.is_role(public.user_role) to authenticated;

create function private.is_school_head(target_school_id uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.school_head_assignments assignment
    where assignment.school_id = target_school_id
      and assignment.head_profile_id = (select auth.uid())
  )
$$;
revoke all on function private.is_school_head(uuid) from public, anon;
grant execute on function private.is_school_head(uuid) to authenticated;

create function private.has_school_role(target_school_id uuid, target_school_role text)
returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_school_head(target_school_id)
    or exists (
      select 1 from public.school_role_memberships membership
      where membership.school_id = target_school_id
        and membership.profile_id = (select auth.uid())
        and membership.school_role = target_school_role
    )
$$;
revoke all on function private.has_school_role(uuid, text) from public, anon;
grant execute on function private.has_school_role(uuid, text) to authenticated;

create function private.can_access_school_application(target_application_id uuid)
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
          where assignment.application_id = application.id
            and assignment.assignee_profile_id = (select auth.uid())
        )
      )
  )
$$;
revoke all on function private.can_access_school_application(uuid) from public, anon;
grant execute on function private.can_access_school_application(uuid) to authenticated;

-- Staff display names come from the most recently submitted PDS. Keep the
-- unrestricted lookup private for trusted security-definer workflows, and
-- expose an authorization-checked lookup to the review views.
create function private.school_staff_display_name(target_profile_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select nullif(btrim(concat_ws(' ',
    nullif(btrim(personal.first_name), ''),
    nullif(btrim(personal.middle_name), ''),
    nullif(btrim(personal.surname), ''),
    nullif(btrim(personal.name_extension), '')
  )), '')
  from public.applicants applicant
  join public.pds_versions pds on pds.applicant_id = applicant.id
    and pds.status = 'SUBMITTED'::public.pds_status
  join public.pds_personal_info personal on personal.pds_version_id = pds.id
  where applicant.profile_id = target_profile_id
  order by pds.submitted_at desc, pds.version_no desc
  limit 1
$$;
revoke all on function private.school_staff_display_name(uuid) from public, anon, authenticated;

create function private.authorized_school_staff_display_name(target_profile_id uuid)
returns text language plpgsql stable security definer set search_path = '' as $$
begin
  if target_profile_id is null or (select auth.uid()) is null then return null; end if;
  if private.is_role('HR'::public.user_role) then
    return private.school_staff_display_name(target_profile_id);
  end if;
  if exists (
    select 1 from public.profiles profile
    where profile.id = target_profile_id
      and private.is_school_head(profile.work_school_id)
  ) then
    return private.school_staff_display_name(target_profile_id);
  end if;
  if exists (
    select 1 from public.application_role_assignments assignment
    join public.applications application on application.id = assignment.application_id
    where assignment.assignee_profile_id = target_profile_id
      and ((select private.owns_application(application.id))
        or (select private.can_access_school_application(application.id)))
  ) or exists (
    select 1 from public.application_criterion_scores score
    join public.applications application on application.id = score.application_id
    where score.evaluator_id = target_profile_id
      and ((select private.owns_application(application.id))
        or (select private.can_access_school_application(application.id)))
  ) or exists (
    select 1 from public.application_document_authenticity_reviews review
    join public.applications application on application.id = review.application_id
    where review.evaluator_id = target_profile_id
      and ((select private.owns_application(application.id))
        or (select private.can_access_school_application(application.id)))
  ) then
    return private.school_staff_display_name(target_profile_id);
  end if;
  return null;
end;
$$;
revoke all on function private.authorized_school_staff_display_name(uuid) from public, anon, authenticated;
grant execute on function private.authorized_school_staff_display_name(uuid) to authenticated;

create or replace function private.assign_application_on_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.school_id is null then
    new.school_id := nullif(current_setting('app.selected_school_id', true), '')::uuid;
  end if;
  new.assigned_evaluator_id := null;
  return new;
end;
$$;
revoke all on function private.assign_application_on_insert() from public, anon, authenticated;

create or replace function public.apply_to_job_positions_for_school(
  p_job_id uuid, p_school_id uuid, p_position_ids uuid[]
)
returns uuid[] language plpgsql security definer set search_path = '' as $$
declare target_applicant_id uuid; application_ids uuid[];
begin
  if not private.is_role('APPLICANT'::public.user_role) then
    raise exception 'Only applicants can apply to a job.' using errcode = '42501';
  end if;
  if p_school_id is null or not exists (
    select 1 from public.schools school where school.id = p_school_id and school.is_active
  ) then
    raise exception 'Choose an active school.' using errcode = '22023';
  end if;
  select applicant.id into target_applicant_id
  from public.applicants applicant
  where applicant.profile_id = (select auth.uid()) for update;
  if target_applicant_id is null then
    raise exception 'Applicant profile was not found.' using errcode = 'P0002';
  end if;
  if exists (
    select 1 from public.applications application
    where application.job_id = p_job_id
      and application.applicant_id = target_applicant_id
      and application.school_id is not null
      and application.school_id <> p_school_id
  ) then
    raise exception 'Choose the school already selected for your applications to this posting.'
      using errcode = '23514';
  end if;

  perform set_config('app.selected_school_id', p_school_id::text, true);
  perform set_config('app.assignment_source', 'SCHOOL', true);
  update public.applications application
  set school_id = p_school_id, assigned_evaluator_id = null
  where application.job_id = p_job_id
    and application.applicant_id = target_applicant_id
    and application.school_id is null
    and application.status not in (
      'HIRED'::public.application_status,
      'NOT_SELECTED'::public.application_status,
      'REJECTED'::public.application_status
    );
  application_ids := public.apply_to_job_positions_with_review_status(p_job_id, p_position_ids);
  perform set_config('app.selected_school_id', '', true);
  perform set_config('app.assignment_source', '', true);
  return application_ids;
end;
$$;
revoke all on function public.apply_to_job_positions_for_school(uuid, uuid, uuid[]) from public, anon;
grant execute on function public.apply_to_job_positions_for_school(uuid, uuid, uuid[]) to authenticated;

create function private.assign_school_application_roles(target_application_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare target_school_id uuid; target_position_id uuid; target_job_id uuid; target_status public.application_status;
begin
  select application.school_id, application.position_id, application.job_id, application.status
    into target_school_id, target_position_id, target_job_id, target_status
  from public.applications application where application.id = target_application_id;
  if target_school_id is null or target_status not in (
    'SUBMITTED'::public.application_status,
    'UNDER_EVALUATION'::public.application_status,
    'ASSESSMENT_SCORED'::public.application_status
  ) then return; end if;

  with selected as (
    select membership.profile_id, private.school_staff_display_name(profile.id) as staff_display_name
    from public.school_role_memberships membership
    join public.profiles profile on profile.id = membership.profile_id
    where membership.school_id = target_school_id
      and membership.school_role = 'DOCUMENT_REVIEWER'
      and private.school_staff_display_name(profile.id) is not null
    order by random()
    limit 1
  )
  insert into public.application_role_assignments (
    application_id, school_role, assignee_profile_id, display_name_snapshot
  )
  select target_application_id, 'DOCUMENT_REVIEWER', profile_id, staff_display_name
  from selected
  on conflict do nothing;

  if target_position_id is null then return; end if;

  if exists (
    select 1 from public.job_posting_positions job_position
    join public.position_criterion_weights weight on weight.profile_id = job_position.weight_profile_id
    join public.position_criteria criterion on criterion.id = weight.criterion_id
    where job_position.job_id = target_job_id and job_position.position_id = target_position_id
      and criterion.criterion_key = 'CLASSROOM_OBSERVATION'
  ) then
    insert into public.application_role_assignments (
      application_id, school_role, assignee_profile_id, display_name_snapshot
    )
    select target_application_id, 'DEMO_TEACHING_SCORER', membership.profile_id,
      private.school_staff_display_name(profile.id)
    from public.school_role_memberships membership
    join public.profiles profile on profile.id = membership.profile_id
    where membership.school_id = target_school_id
      and membership.school_role = 'DEMO_TEACHING_SCORER'
      and private.school_staff_display_name(profile.id) is not null
    on conflict do nothing;
  end if;

  if exists (
    select 1 from public.job_posting_positions job_position
    join public.position_criterion_weights weight on weight.profile_id = job_position.weight_profile_id
    join public.position_criteria criterion on criterion.id = weight.criterion_id
    where job_position.job_id = target_job_id and job_position.position_id = target_position_id
      and criterion.criterion_key = 'TEACHER_REFLECTION'
  ) then
    with selected as (
      select membership.profile_id, private.school_staff_display_name(profile.id) as staff_display_name
      from public.school_role_memberships membership
      join public.profiles profile on profile.id = membership.profile_id
      where membership.school_id = target_school_id
        and membership.school_role = 'NCOI_SCORER'
        and private.school_staff_display_name(profile.id) is not null
      order by random()
      limit 1
    )
    insert into public.application_role_assignments (
      application_id, school_role, assignee_profile_id, display_name_snapshot
    )
    select target_application_id, 'NCOI_SCORER', profile_id, staff_display_name
    from selected
    on conflict do nothing;
  end if;

  if exists (
    select 1 from public.job_posting_positions job_position
    join public.position_criterion_weights weight on weight.profile_id = job_position.weight_profile_id
    join public.position_criteria criterion on criterion.id = weight.criterion_id
    where job_position.job_id = target_job_id and job_position.position_id = target_position_id
      and criterion.criterion_key not in (
        'EDUCATION', 'TRAINING', 'EXPERIENCE', 'CLASSROOM_OBSERVATION', 'TEACHER_REFLECTION'
      )
  ) then
    with selected as (
      select membership.profile_id, private.school_staff_display_name(profile.id) as staff_display_name
      from public.school_role_memberships membership
      join public.profiles profile on profile.id = membership.profile_id
      where membership.school_id = target_school_id
        and membership.school_role = 'ASSESSMENT_SCORER'
        and private.school_staff_display_name(profile.id) is not null
      order by random()
      limit 1
    )
    insert into public.application_role_assignments (
      application_id, school_role, assignee_profile_id, display_name_snapshot
    )
    select target_application_id, 'ASSESSMENT_SCORER', profile_id, staff_display_name
    from selected
    on conflict do nothing;
  end if;
end;
$$;
revoke all on function private.assign_school_application_roles(uuid)
  from public, anon, authenticated, service_role;

create function private.assign_roles_after_application_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (
    old.school_id is distinct from new.school_id
    or old.position_id is distinct from new.position_id
    or old.job_id is distinct from new.job_id
  ) then
    delete from public.application_role_assignments assignment
    where assignment.application_id = new.id and assignment.submitted_at is null;
  end if;
  perform private.assign_school_application_roles(new.id);
  perform private.refresh_school_assessment_status(new.id);
  return new;
end;
$$;
revoke all on function private.assign_roles_after_application_change() from public, anon, authenticated;
create trigger applications_assign_school_roles_after_insert
after insert on public.applications
for each row execute function private.assign_roles_after_application_change();
create trigger applications_assign_school_roles_after_school_change
after update of school_id, position_id, job_id on public.applications
for each row execute function private.assign_roles_after_application_change();

create function private.reconcile_school_roles_after_membership_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare target_school_id uuid; target_profile_id uuid; target_role text; application record;
begin
  target_school_id := coalesce(new.school_id, old.school_id);
  target_profile_id := coalesce(new.profile_id, old.profile_id);
  target_role := coalesce(new.school_role, old.school_role);
  if tg_op = 'DELETE' then
    delete from public.application_role_assignments assignment
    using public.applications application
    where assignment.application_id = application.id
      and assignment.assignee_profile_id = target_profile_id
      and assignment.school_role = target_role
      and assignment.submitted_at is null
      and application.school_id = target_school_id;
  end if;
  for application in
    select item.id from public.applications item
    where item.school_id = target_school_id
      and item.status in (
        'SUBMITTED'::public.application_status,
        'UNDER_EVALUATION'::public.application_status,
        'ASSESSMENT_SCORED'::public.application_status
      )
  loop
    perform private.assign_school_application_roles(application.id);
    perform private.refresh_school_assessment_status(application.id);
  end loop;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function private.reconcile_school_roles_after_membership_change() from public, anon, authenticated;
create trigger school_role_memberships_reconcile_after_insert
after insert on public.school_role_memberships
for each row execute function private.reconcile_school_roles_after_membership_change();
create trigger school_role_memberships_reconcile_after_delete
after delete on public.school_role_memberships
for each row execute function private.reconcile_school_roles_after_membership_change();

create function public.get_my_school_workspace()
returns table(school_id uuid, school_name text, is_head boolean, school_roles text[])
language sql stable security definer set search_path = '' as $$
  select school.id, school.name,
    private.is_school_head(school.id),
    case when private.is_school_head(school.id) then array[
      'DOCUMENT_REVIEWER', 'DEMO_TEACHING_SCORER', 'NCOI_SCORER', 'ASSESSMENT_SCORER'
    ]::text[] else coalesce(array_agg(distinct membership.school_role)
      filter (where membership.school_role is not null), '{}'::text[]) end
  from public.profiles profile
  join public.schools school on school.id = profile.work_school_id and school.is_active
  left join public.school_role_memberships membership
    on membership.school_id = school.id and membership.profile_id = profile.id
  where profile.id = (select auth.uid())
    and (private.is_school_head(school.id) or membership.profile_id is not null)
  group by school.id, school.name
$$;
revoke all on function public.get_my_school_workspace() from public, anon;
grant execute on function public.get_my_school_workspace() to authenticated;

create function public.assign_school_head(p_school_id uuid, p_head_profile_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare previous_head_id uuid;
begin
  if not private.is_role('HR'::public.user_role) then
    raise exception 'Human resources access is required.' using errcode = '42501';
  end if;
  if p_head_profile_id is null then
    select head_profile_id into previous_head_id
    from public.school_head_assignments where school_id = p_school_id for update;
    delete from public.school_head_assignments where school_id = p_school_id;
    if previous_head_id is not null
      and not exists (select 1 from public.school_head_assignments where head_profile_id = previous_head_id) then
      delete from public.profile_roles where profile_id = previous_head_id
        and role = 'SCHOOL_HEAD'::public.user_role;
    end if;
    return previous_head_id is not null;
  end if;
  if not exists (
    select 1 from public.schools school
    join public.profiles profile on profile.work_school_id = school.id
    join public.profile_roles membership on membership.profile_id = profile.id
      and membership.role = 'DEPED_EMPLOYEE'::public.user_role
    where school.id = p_school_id and school.is_active
      and profile.id = p_head_profile_id and profile.is_deped_employee
      and private.school_staff_display_name(profile.id) is not null
  ) then
    raise exception 'Choose an active DepEd employee assigned to this school with a submitted PDS.' using errcode = '23514';
  end if;
  select head_profile_id into previous_head_id
  from public.school_head_assignments where school_id = p_school_id for update;
  insert into public.school_head_assignments (school_id, head_profile_id, assigned_by)
  values (p_school_id, p_head_profile_id, (select auth.uid()))
  on conflict (school_id) do update set
    head_profile_id = excluded.head_profile_id,
    assigned_by = excluded.assigned_by,
    assigned_at = now();
  insert into public.profile_roles (profile_id, role, granted_by)
  values (p_head_profile_id, 'SCHOOL_HEAD'::public.user_role, (select auth.uid()))
  on conflict do nothing;
  if previous_head_id is not null and previous_head_id <> p_head_profile_id
    and not exists (select 1 from public.school_head_assignments where head_profile_id = previous_head_id) then
    delete from public.profile_roles where profile_id = previous_head_id
      and role = 'SCHOOL_HEAD'::public.user_role;
  end if;
  return true;
end;
$$;
revoke all on function public.assign_school_head(uuid, uuid) from public, anon;
grant execute on function public.assign_school_head(uuid, uuid) to authenticated;

create function public.set_school_role_member(p_profile_id uuid, p_school_role text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare target_school_id uuid;
begin
  select school.id into target_school_id
  from public.profiles profile
  join public.schools school on school.id = profile.work_school_id and school.is_active
  where profile.id = (select auth.uid())
    and private.is_school_head(school.id);
  if target_school_id is null then
    raise exception 'School Head access is required.' using errcode = '42501';
  end if;
  if p_school_role is null
    or p_school_role not in ('DOCUMENT_REVIEWER', 'DEMO_TEACHING_SCORER', 'NCOI_SCORER', 'ASSESSMENT_SCORER') then
    raise exception 'Choose a school role.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.profiles profile
    join public.profile_roles membership on membership.profile_id = profile.id
      and membership.role = 'DEPED_EMPLOYEE'::public.user_role
    where profile.id = p_profile_id and profile.work_school_id = target_school_id
      and profile.is_deped_employee
      and private.school_staff_display_name(profile.id) is not null
  ) then
    raise exception 'Choose an active DepEd employee from your school with a submitted PDS.' using errcode = '23514';
  end if;
  insert into public.school_role_memberships (school_id, profile_id, school_role, assigned_by)
  values (target_school_id, p_profile_id, p_school_role, (select auth.uid()))
  on conflict do nothing;
  return found;
end;
$$;
revoke all on function public.set_school_role_member(uuid, text) from public, anon;
grant execute on function public.set_school_role_member(uuid, text) to authenticated;

create function public.remove_school_role_member(p_profile_id uuid, p_school_role text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare target_school_id uuid;
begin
  select school.id into target_school_id
  from public.profiles profile
  join public.schools school on school.id = profile.work_school_id and school.is_active
  where profile.id = (select auth.uid()) and private.is_school_head(school.id);
  if target_school_id is null then
    raise exception 'School Head access is required.' using errcode = '42501';
  end if;
  delete from public.school_role_memberships
  where school_id = target_school_id and profile_id = p_profile_id and school_role = p_school_role;
  return found;
end;
$$;
revoke all on function public.remove_school_role_member(uuid, text) from public, anon;
grant execute on function public.remove_school_role_member(uuid, text) to authenticated;

create or replace function private.application_score_summary(p_application_id uuid)
returns table(is_complete boolean, total_points numeric)
language sql stable security definer set search_path = '' as $$
  with application_data as (
    select application.job_id, application.position_id, application.status
    from public.applications application where application.id = p_application_id
  ), configured as (
    select criterion.id as criterion_id, criterion.criterion_key,
      case
        when criterion.criterion_key in ('EDUCATION', 'TRAINING', 'EXPERIENCE') then automatic.points
        when application.status in ('QUALIFIED', 'NOT_QUALIFIED', 'HIRED', 'NOT_SELECTED', 'REJECTED')
          and not exists (select 1 from public.application_role_assignments assignment
            where assignment.application_id = p_application_id) then legacy.points
        else rated.points
      end as points,
      case
        when criterion.criterion_key in ('EDUCATION', 'TRAINING', 'EXPERIENCE')
          then automatic.points is not null
        when application.status in ('QUALIFIED', 'NOT_QUALIFIED', 'HIRED', 'NOT_SELECTED', 'REJECTED')
          and not exists (select 1 from public.application_role_assignments assignment
            where assignment.application_id = p_application_id) then legacy.points is not null
        else rated.is_complete
      end as criterion_complete
    from application_data application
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

create function private.refresh_school_assessment_status(target_application_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare summary record; current_status public.application_status;
begin
  select * into summary from private.application_score_summary(target_application_id);
  select status into current_status from public.applications where id = target_application_id;
  if coalesce(summary.is_complete, false) then
    update public.applications set status = 'ASSESSMENT_SCORED'::public.application_status
    where id = target_application_id
      and status in ('SUBMITTED', 'UNDER_EVALUATION', 'ASSESSMENT_SCORED');
  elsif current_status = 'ASSESSMENT_SCORED'::public.application_status then
    update public.applications set status = 'UNDER_EVALUATION'::public.application_status
    where id = target_application_id and status = 'ASSESSMENT_SCORED'::public.application_status;
  end if;
end;
$$;
revoke all on function private.refresh_school_assessment_status(uuid)
  from public, anon, authenticated, service_role;

create or replace function private.apply_minimum_score_result(p_application_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  -- The School Head now makes the final Qualified / Not Qualified decision.
  -- The minimum remains enforced by the qualification guard below.
  return;
end;
$$;

create or replace function private.qualify_ready_applications_daily()
returns integer language plpgsql security definer set search_path = '' as $$
begin
  -- Qualification is recorded explicitly by the School Head after reviewing
  -- completed scores; scheduled cron invocations no longer make that decision.
  return 0;
end;
$$;

create or replace view public.v_staff_application_scores
with (security_barrier = true) as
select authorized.application_id, criterion.criterion_key,
  criterion.title as criterion_title, weight.points as maximum_points,
  case when criterion.criterion_key in ('EDUCATION', 'TRAINING', 'EXPERIENCE')
    then automatic.points else manual.points end as points,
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
  case when criterion.criterion_key in ('EDUCATION', 'TRAINING', 'EXPERIENCE')
    then automatic.points else manual.points end as points,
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

create function public.save_school_criterion_score(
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

  select * into summary from private.application_score_summary(p_application_id);
  if coalesce(summary.is_complete, false) then
    update public.applications set status = 'ASSESSMENT_SCORED'::public.application_status
    where id = p_application_id and status in ('SUBMITTED', 'UNDER_EVALUATION', 'ASSESSMENT_SCORED');
  end if;
  return true;
end;
$$;
revoke all on function public.save_school_criterion_score(uuid, uuid, numeric) from public, anon;
grant execute on function public.save_school_criterion_score(uuid, uuid, numeric) to authenticated;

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
  update public.application_role_assignments assignment
  set submitted_at = now()
  where assignment.application_id = p_application_id
    and assignment.school_role = 'DOCUMENT_REVIEWER'
    and assignment.assignee_profile_id = (select auth.uid())
    and not exists (
      select 1 from public.documents document
      join public.applications application on application.applicant_id = document.applicant_id
      where application.id = p_application_id
        and not exists (
          select 1 from public.application_document_authenticity_reviews review
          where review.application_id = p_application_id and review.document_id = document.id
        )
    );
  return true;
end;
$$;
revoke all on function public.record_application_document_authenticity_finding(uuid, uuid, text, text)
  from public, anon;
grant execute on function public.record_application_document_authenticity_finding(uuid, uuid, text, text)
  to authenticated;

create function public.record_school_head_decision(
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
  if p_result = 'QUALIFIED' and not private.application_has_verified_required_documents(p_application_id) then
    raise exception 'All required central document reviews must be complete before qualification.' using errcode = '23514';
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

-- Replace evaluator-only read rules with school-scoped assignments. Direct
-- score writes remain available only through the validated RPC above.
drop policy if exists applications_read_by_role on public.applications;
create policy applications_read_by_role on public.applications for select to authenticated
using (
  ((select private.is_role('APPLICANT'::public.user_role)) and (select private.owns_application(id)))
  or ((select private.is_role('HR'::public.user_role)) and (select private.hr_owns_application(id)))
  or (select private.can_access_school_application(id))
);

drop policy if exists application_criterion_scores_read_by_role on public.application_criterion_scores;
drop policy if exists application_criterion_scores_read_by_superintendent on public.application_criterion_scores;
create policy application_criterion_scores_read_by_role on public.application_criterion_scores
for select to authenticated using (
  (select private.owns_application(application_id))
  or ((select private.is_role('HR'::public.user_role)) and (select private.hr_owns_application(application_id)))
  or (select private.can_access_school_application(application_id))
  or (select private.is_role('SDS'::public.user_role))
  or (select private.is_role('ASDS'::public.user_role))
);

drop policy if exists application_evaluations_add_evaluator_result on public.application_evaluations;
create policy application_evaluations_add_school_head_result on public.application_evaluations
for insert to authenticated with check (
  evaluator_id = (select auth.uid())
  and exists (
    select 1 from public.applications application
    where application.id = application_evaluations.application_id
      and private.is_school_head(application.school_id)
  )
);
create policy application_evaluations_read_school_head on public.application_evaluations
for select to authenticated using (
  exists (select 1 from public.applications application
    where application.id = application_evaluations.application_id
      and private.is_school_head(application.school_id))
);

drop policy if exists application_document_authenticity_reviews_read_authorized
  on public.application_document_authenticity_reviews;
create policy application_document_authenticity_reviews_read_authorized
on public.application_document_authenticity_reviews for select to authenticated using (
  (select private.owns_application(application_id))
  or ((select private.is_role('HR'::public.user_role)) and (select private.hr_owns_application(application_id)))
  or (select private.can_access_school_application(application_id))
);

create or replace view private.authorized_anonymized_applications
with (security_barrier = true) as
select application.id as application_id, application.job_id,
  application.status as application_status, application.applied_at,
  applicant.applicant_number, application.pds_version_id, application.applicant_id
from public.applications application
join public.job_postings job on job.id = application.job_id
join public.applicants applicant on applicant.id = application.applicant_id
join public.pds_versions pds on pds.id = application.pds_version_id
where pds.status = 'SUBMITTED'
  and (
    (application.assigned_evaluator_id = (select auth.uid())
      and (select private.is_role('EVALUATOR'::public.user_role)))
    or ((select private.is_role('HR'::public.user_role)) and job.hr_id = (select auth.uid()))
    or (select private.can_access_school_application(application.id))
  );

create or replace view public.v_anonymized_documents
with (security_barrier = true) as
select application.id as application_id, job.id as job_id,
  applicant.applicant_number, document.id as document_id,
  document.file_path as storage_key, document_type.name as document_type,
  document.status as document_status, document.uploaded_at
from public.documents document
join public.applicants applicant on applicant.id = document.applicant_id
join public.document_types document_type on document_type.id = document.document_type_id
join public.applications application on application.applicant_id = applicant.id
join public.pds_versions pds on pds.id = application.pds_version_id
join public.job_postings job on job.id = application.job_id
where pds.status = 'SUBMITTED'
  and (
    (application.assigned_evaluator_id = (select auth.uid())
      and (select private.is_role('EVALUATOR'::public.user_role)))
    or ((select private.is_role('HR'::public.user_role)) and job.hr_id = (select auth.uid()))
    or (select private.can_access_school_application(application.id))
  );
revoke all on public.v_anonymized_documents from public, anon, authenticated;
grant select on public.v_anonymized_documents to authenticated;

create or replace function private.can_access_document_path(target_file_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.documents document
    join public.applicants applicant on applicant.id = document.applicant_id
    where document.file_path = target_file_path and (
      ((select private.is_role('APPLICANT'::public.user_role)) and applicant.profile_id = (select auth.uid()))
      or (
        (select private.is_role('HR'::public.user_role))
        and exists (select 1 from public.applications application
          join public.job_postings job on job.id = application.job_id
          where application.applicant_id = applicant.id and job.hr_id = (select auth.uid()))
      )
      or exists (select 1 from public.applications application
        join public.pds_versions pds on pds.id = application.pds_version_id
        where application.applicant_id = applicant.id and pds.status = 'SUBMITTED'
          and private.can_access_school_application(application.id))
    )
  )
$$;
revoke all on function private.can_access_document_path(text) from public, anon;
grant execute on function private.can_access_document_path(text) to authenticated;

create view public.v_school_application_queue
with (security_barrier = true) as
select assignment.application_id, applicant.applicant_number,
  application.job_id, job.title as job_title, position.title as position_title,
  application.status as application_status, application.applied_at,
  assignment.school_role, false as is_head_review
from public.application_role_assignments assignment
join public.applications application on application.id = assignment.application_id
join public.applicants applicant on applicant.id = application.applicant_id
join public.pds_versions pds on pds.id = application.pds_version_id and pds.status = 'SUBMITTED'
join public.job_postings job on job.id = application.job_id
left join public.positions position on position.id = application.position_id
where assignment.assignee_profile_id = (select auth.uid())
  and private.can_access_school_application(application.id)
  and application.status not in ('HIRED', 'NOT_SELECTED', 'REJECTED', 'NOT_QUALIFIED')
union all
select application.id, applicant.applicant_number, application.job_id,
  job.title, position.title, application.status, application.applied_at,
  'SCHOOL_HEAD'::text, true
from public.applications application
join public.applicants applicant on applicant.id = application.applicant_id
join public.pds_versions pds on pds.id = application.pds_version_id and pds.status = 'SUBMITTED'
join public.job_postings job on job.id = application.job_id
left join public.positions position on position.id = application.position_id
where application.school_id is not null
  and private.is_school_head(application.school_id)
  and application.status not in ('HIRED', 'NOT_SELECTED', 'REJECTED', 'NOT_QUALIFIED');
revoke all on public.v_school_application_queue from public, anon;
grant select on public.v_school_application_queue to authenticated;

create view public.v_school_application_role_assignments
with (security_barrier = true) as
select assignment.application_id, assignment.school_role,
  assignment.assignee_profile_id, assignment.display_name_snapshot,
  assignment.assigned_at, assignment.submitted_at
from public.application_role_assignments assignment
where private.can_access_school_application(assignment.application_id);
revoke all on public.v_school_application_role_assignments from public, anon;
grant select on public.v_school_application_role_assignments to authenticated;

create view public.v_school_application_document_findings
with (security_barrier = true) as
select review.application_id, review.document_id, review.finding, review.remarks,
  review.reviewed_at,
  coalesce(private.authorized_school_staff_display_name(reviewer.id), 'School reviewer') as reviewer_name
from public.application_document_authenticity_reviews review
join public.profiles reviewer on reviewer.id = review.evaluator_id
where private.can_access_school_application(review.application_id);
revoke all on public.v_school_application_document_findings from public, anon;
grant select on public.v_school_application_document_findings to authenticated;

create view public.v_application_criterion_raters
with (security_barrier = true) as
select application.id as application_id, criterion.id as criterion_id,
  criterion.criterion_key, assignment.school_role,
  assignment.display_name_snapshot as scorer_name,
  score.points, assignment.submitted_at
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
  score.points, score.updated_at as submitted_at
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

create view public.v_school_head_staff_accounts
with (security_barrier = true) as
select profile.id as profile_id, profile.email,
  private.authorized_school_staff_display_name(profile.id) as staff_display_name,
  coalesce(array_agg(distinct membership.school_role)
    filter (where membership.school_role is not null), '{}'::text[]) as school_roles
from public.profiles profile
join public.schools school on school.id = profile.work_school_id and school.is_active
join public.school_head_assignments head on head.school_id = school.id
  and head.head_profile_id = (select auth.uid())
join public.profile_roles employee_role on employee_role.profile_id = profile.id
  and employee_role.role = 'DEPED_EMPLOYEE'::public.user_role
  left join public.school_role_memberships membership
    on membership.school_id = school.id and membership.profile_id = profile.id
where private.authorized_school_staff_display_name(profile.id) is not null
group by profile.id, profile.email;
revoke all on public.v_school_head_staff_accounts from public, anon;
grant select on public.v_school_head_staff_accounts to authenticated;

create view public.v_hr_school_head_accounts
with (security_barrier = true) as
select profile.id as head_id, profile.email,
  private.authorized_school_staff_display_name(profile.id) as staff_display_name,
  profile.work_school_id
from public.profiles profile
join public.profile_roles membership on membership.profile_id = profile.id
  and membership.role = 'DEPED_EMPLOYEE'::public.user_role
join public.schools school on school.id = profile.work_school_id and school.is_active
where profile.is_deped_employee and private.is_role('HR'::public.user_role)
  and private.authorized_school_staff_display_name(profile.id) is not null;
revoke all on public.v_hr_school_head_accounts from public, anon;
grant select on public.v_hr_school_head_accounts to authenticated;

drop view if exists public.v_hr_school_directory;
create view public.v_hr_school_directory
with (security_barrier = true) as
select school.id as school_id, school.iad, school.district, school.school_code,
  school.name, school.level, school.sector, school.latitude, school.longitude,
  school.coordinate_precision, school.is_active,
  head.head_profile_id as school_head_id,
  private.authorized_school_staff_display_name(profile.id) as school_head_name,
  profile.email as school_head_email
from public.schools school
left join public.school_head_assignments head on head.school_id = school.id
left join public.profiles profile on profile.id = head.head_profile_id
where private.is_role('HR'::public.user_role);
revoke all on public.v_hr_school_directory from public, anon;
grant select on public.v_hr_school_directory to authenticated;

drop view if exists public.v_hr_school_evaluator_accounts;
drop view if exists public.v_super_admin_evaluator_accounts;

create or replace function public.assign_school_evaluator(p_school_id uuid, p_evaluator_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  raise exception 'School evaluator assignments are retired. Assign a School Head from the school directory.'
    using errcode = '0A000';
end;
$$;
revoke all on function public.assign_school_evaluator(uuid, uuid) from public, anon, authenticated;

create or replace function public.reassign_application_evaluator(p_application_id uuid, p_evaluator_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  raise exception 'Evaluator assignments are retired. School Heads manage school review rosters.'
    using errcode = '0A000';
end;
$$;
revoke all on function public.reassign_application_evaluator(uuid, uuid) from public, anon, authenticated;

create or replace function public.grant_profile_role(p_profile_id uuid, p_role public.user_role)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_role('SUPER_ADMIN'::public.user_role) then
    raise exception 'Super Administrator access is required.' using errcode = '42501';
  end if;
  if p_profile_id is null or p_role is null or p_role in (
    'ADMIN'::public.user_role, 'EVALUATOR'::public.user_role, 'SCHOOL_HEAD'::public.user_role
  ) then
    raise exception 'Choose an account and a role that can be granted directly.' using errcode = '22023';
  end if;
  if p_role = 'DEPED_EMPLOYEE'::public.user_role and not exists (
    select 1 from public.profiles profile where profile.id = p_profile_id
      and profile.is_deped_employee and profile.work_school_id is not null
  ) then raise exception 'Only registered DepEd employees can receive this role.' using errcode = '23514'; end if;
  insert into public.profile_roles (profile_id, role, granted_by)
  values (p_profile_id, p_role, (select auth.uid())) on conflict do nothing;
  if not found then return false; end if;
  if p_role in ('APPLICANT'::public.user_role, 'DEPED_EMPLOYEE'::public.user_role) then
    insert into public.applicants (profile_id) values (p_profile_id) on conflict (profile_id) do nothing;
  end if;
  return true;
end;
$$;
revoke all on function public.grant_profile_role(uuid, public.user_role) from public, anon;
grant execute on function public.grant_profile_role(uuid, public.user_role) to authenticated;

alter table public.invitations drop constraint if exists invitations_role_check;
update public.invitations set revoked_at = now()
where role = 'EVALUATOR' and accepted_at is null and revoked_at is null;
alter table public.invitations add constraint invitations_role_check check (
  role in ('HR', 'DOCUMENT_REVIEWER', 'SDS', 'ASDS', 'SUPER_ADMIN')
  or (role = 'EVALUATOR' and (accepted_at is not null or revoked_at is not null))
);

notify pgrst, 'reload schema';
