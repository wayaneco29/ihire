-- Recover school affiliation recorded in Auth metadata before the profile
-- affiliation migration was applied. Only active, known schools are imported.
update public.profiles as profile
set is_deped_employee = true,
    work_school_id = school.id
from auth.users as auth_user
join public.schools as school
  on school.id::text = auth_user.raw_app_meta_data ->> 'work_school_id'
  and school.is_active
where profile.id = auth_user.id
  and auth_user.raw_app_meta_data ->> 'is_deped_employee' = 'true';

insert into public.profile_roles (profile_id, role)
select profile.id, 'DEPED_EMPLOYEE'::public.user_role
from public.profiles as profile
where profile.role = 'APPLICANT'::public.user_role
  and profile.is_deped_employee
  and profile.work_school_id is not null
on conflict (profile_id, role) do nothing;

create or replace function private.sync_deped_employee_role_from_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role = 'APPLICANT'::public.user_role
    and new.is_deped_employee
    and new.work_school_id is not null then
    insert into public.profile_roles (profile_id, role)
    values (new.id, 'DEPED_EMPLOYEE'::public.user_role)
    on conflict (profile_id, role) do nothing;
  else
    delete from public.profile_roles
    where profile_id = new.id
      and role = 'DEPED_EMPLOYEE'::public.user_role;
  end if;
  return new;
end;
$$;
revoke all on function private.sync_deped_employee_role_from_profile()
  from public, anon, authenticated;

create trigger profiles_sync_deped_employee_role
after insert or update of role, is_deped_employee, work_school_id
on public.profiles
for each row execute function private.sync_deped_employee_role_from_profile();

create policy school_evaluator_assignments_read_assigned_deped_employee
on public.school_evaluator_assignments for select to authenticated
using (
  evaluator_id = (select auth.uid())
  and (select private.is_role('DEPED_EMPLOYEE'::public.user_role))
);

create or replace function private.is_role(required_role public.user_role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profile_roles as membership
    where membership.profile_id = (select auth.uid())
      and (
        membership.role = required_role
        or (required_role = 'ADMIN'::public.user_role
          and membership.role = 'SUPER_ADMIN'::public.user_role)
        or (required_role = 'SUPER_ADMIN'::public.user_role
          and membership.role = 'ADMIN'::public.user_role)
        or (
          required_role = 'EVALUATOR'::public.user_role
          and membership.role = 'DEPED_EMPLOYEE'::public.user_role
          and exists (
            select 1 from public.school_evaluator_assignments as assignment
            where assignment.evaluator_id = (select auth.uid())
          )
        )
      )
  )
$$;

create or replace function public.assign_school_evaluator(
  p_school_id uuid,
  p_evaluator_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare previous_evaluator_id uuid; alerted_school_id uuid;
begin
  if not (select private.is_role('HR'::public.user_role)) then
    raise exception 'Human resources access is required.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.schools where id = p_school_id and is_active) then
    raise exception 'The selected school is unavailable.' using errcode = 'P0002';
  end if;
  select assignment.evaluator_id into previous_evaluator_id
  from public.school_evaluator_assignments as assignment
  where assignment.school_id = p_school_id for update;
  if p_evaluator_id is not null and not exists (
    select 1 from public.profile_roles as membership
    where membership.profile_id = p_evaluator_id
      and membership.role in (
        'EVALUATOR'::public.user_role,
        'DEPED_EMPLOYEE'::public.user_role
      )
  ) then
    raise exception 'The selected account does not have a school evaluator or DepEd employee role.'
      using errcode = '23514';
  end if;
  if p_evaluator_id is not null and not exists (
    select 1 from public.profiles as profile
    where profile.id = p_evaluator_id
      and profile.is_deped_employee
      and profile.work_school_id = p_school_id
  ) then
    raise exception 'The selected account is not registered as working at this school.'
      using errcode = '23514';
  end if;

  if p_evaluator_id is null then
    delete from public.school_evaluator_assignments where school_id = p_school_id;
    if previous_evaluator_id is null then return false; end if;
    perform set_config('app.assignment_source', 'SCHOOL', true);
    update public.applications as application
    set assigned_evaluator_id = null
    where application.school_id = p_school_id
      and application.status not in (
        'HIRED'::public.application_status,
        'NOT_SELECTED'::public.application_status,
        'REJECTED'::public.application_status,
        'NOT_QUALIFIED'::public.application_status
      );
    insert into private.school_evaluator_coverage_alert_state (school_id)
    values (p_school_id) on conflict (school_id) do nothing
    returning school_id into alerted_school_id;
    if alerted_school_id is not null then
      insert into public.notifications (user_id, type, title, body, link)
      select membership.profile_id, 'SCHOOL_EVALUATOR_GAP', 'School needs an evaluator',
        school.name || ' no longer has an assigned evaluator. Assign an evaluator to keep its applications moving.',
        '/hr/schools?coverage=unassigned'
      from public.profile_roles as membership
      cross join public.schools as school
      where membership.role = 'HR'::public.user_role and school.id = p_school_id;
    end if;
  else
    insert into public.school_evaluator_assignments (school_id, evaluator_id, assigned_by)
    values (p_school_id, p_evaluator_id, (select auth.uid()))
    on conflict (school_id) do update
      set evaluator_id = excluded.evaluator_id,
          assigned_by = excluded.assigned_by,
          assigned_at = now();
    delete from private.school_evaluator_coverage_alert_state where school_id = p_school_id;
    perform set_config('app.assignment_source', 'SCHOOL', true);
    update public.applications as application
    set assigned_evaluator_id = p_evaluator_id
    where application.school_id = p_school_id
      and application.status not in (
        'HIRED'::public.application_status,
        'NOT_SELECTED'::public.application_status,
        'REJECTED'::public.application_status,
        'NOT_QUALIFIED'::public.application_status
      );
    insert into public.notifications (user_id, type, title, body, link)
    select p_evaluator_id, 'APPLICATION_FOR_EVALUATION', 'School applications assigned',
      count(*)::text || ' current applications are now in your school review queue.',
      '/evaluator/reviews'
    from public.applications as application
    where application.school_id = p_school_id
      and application.assigned_evaluator_id = p_evaluator_id
      and application.status not in (
        'HIRED'::public.application_status,
        'NOT_SELECTED'::public.application_status,
        'REJECTED'::public.application_status,
        'NOT_QUALIFIED'::public.application_status
      )
    having count(*) > 0;
  end if;
  return true;
end;
$$;
revoke all on function public.assign_school_evaluator(uuid, uuid) from public, anon;
grant execute on function public.assign_school_evaluator(uuid, uuid) to authenticated;

create or replace view public.v_hr_school_evaluator_accounts
with (security_barrier = true)
as
select distinct profile.id as evaluator_id, profile.email, profile.work_school_id
from public.profiles as profile
join public.profile_roles as membership on membership.profile_id = profile.id
join public.schools as school
  on school.id = profile.work_school_id and school.is_active
where membership.role in (
    'EVALUATOR'::public.user_role,
    'DEPED_EMPLOYEE'::public.user_role
  )
  and profile.is_deped_employee
  and profile.work_school_id is not null
  and (select private.is_role('HR'::public.user_role));
revoke all on public.v_hr_school_evaluator_accounts from public, anon;
grant select on public.v_hr_school_evaluator_accounts to authenticated;
