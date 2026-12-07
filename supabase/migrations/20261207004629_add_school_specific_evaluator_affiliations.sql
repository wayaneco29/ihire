alter table public.profiles
  add column is_deped_employee boolean not null default false,
  add column work_school_id uuid references public.schools (id) on delete restrict,
  add constraint profiles_deped_school_consistency check (
    (is_deped_employee and work_school_id is not null)
    or (not is_deped_employee and work_school_id is null)
  );

create index profiles_work_school_id_idx
  on public.profiles (work_school_id)
  where is_deped_employee;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  assigned_role public.user_role;
  current_auth_user auth.users%rowtype;
  is_deped_employee boolean := false;
  work_school_id uuid;
begin
  select * into current_auth_user
  from auth.users
  where id = new.id;
  if not found then return new; end if;

  assigned_role := case current_auth_user.raw_app_meta_data ->> 'role'
    when 'HR' then 'HR'::public.user_role
    when 'EVALUATOR' then 'EVALUATOR'::public.user_role
    when 'DOCUMENT_REVIEWER' then 'DOCUMENT_REVIEWER'::public.user_role
    when 'SDS' then 'SDS'::public.user_role
    when 'ASDS' then 'ASDS'::public.user_role
    when 'SUPER_ADMIN' then 'SUPER_ADMIN'::public.user_role
    when 'ADMIN' then 'SUPER_ADMIN'::public.user_role
    when 'APPLICANT' then 'APPLICANT'::public.user_role
    else null
  end;

  if assigned_role is null then
    raise exception 'Accounts must be created through an approved invitation or verified applicant signup.'
      using errcode = '42501';
  end if;
  if assigned_role = 'APPLICANT'::public.user_role and (
    current_auth_user.raw_app_meta_data ->> 'phone_verified' is distinct from 'true'
    or coalesce(current_auth_user.raw_app_meta_data ->> 'phone_number', '') !~ '^[+]639[0-9]{9}$'
  ) then
    raise exception 'Applicants must verify a Philippine mobile number before account creation.'
      using errcode = '42501';
  end if;

  if assigned_role = 'APPLICANT'::public.user_role then
    is_deped_employee := coalesce(
      current_auth_user.raw_app_meta_data ->> 'is_deped_employee' = 'true',
      false
    );
    if is_deped_employee then
      begin
        work_school_id := nullif(current_auth_user.raw_app_meta_data ->> 'work_school_id', '')::uuid;
      exception when invalid_text_representation then
        raise exception 'Applicants who work for DepEd must choose an active school.'
          using errcode = '22023';
      end;

      if work_school_id is null or not exists (
        select 1 from public.schools where id = work_school_id and is_active
      ) then
        raise exception 'Applicants who work for DepEd must choose an active school.'
          using errcode = '22023';
      end if;
    end if;
  end if;

  insert into public.profiles (
    id, role, email, phone_number, phone_verified_at,
    is_deped_employee, work_school_id
  )
  values (
    new.id,
    assigned_role,
    current_auth_user.email,
    case when assigned_role = 'APPLICANT'::public.user_role
      then current_auth_user.raw_app_meta_data ->> 'phone_number' else null end,
    case when assigned_role = 'APPLICANT'::public.user_role then now() else null end,
    is_deped_employee,
    work_school_id
  )
  on conflict (id) do nothing;

  insert into public.profile_roles (profile_id, role)
  values (new.id, assigned_role)
  on conflict (profile_id, role) do nothing;

  if assigned_role = 'APPLICANT'::public.user_role then
    insert into public.applicants (profile_id) values (new.id)
    on conflict (profile_id) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function public.handle_new_auth_user() from public, anon, authenticated;

create or replace function public.sync_profile_role_from_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  assigned_role public.user_role;
  is_deped_employee boolean := false;
  work_school_id uuid;
begin
  assigned_role := case new.raw_app_meta_data ->> 'role'
    when 'HR' then 'HR'::public.user_role
    when 'EVALUATOR' then 'EVALUATOR'::public.user_role
    when 'DOCUMENT_REVIEWER' then 'DOCUMENT_REVIEWER'::public.user_role
    when 'SDS' then 'SDS'::public.user_role
    when 'ASDS' then 'ASDS'::public.user_role
    when 'SUPER_ADMIN' then 'SUPER_ADMIN'::public.user_role
    when 'ADMIN' then 'SUPER_ADMIN'::public.user_role
    when 'APPLICANT' then 'APPLICANT'::public.user_role
    else null
  end;
  if assigned_role is null then return new; end if;

  if assigned_role = 'APPLICANT'::public.user_role then
    is_deped_employee := coalesce(
      new.raw_app_meta_data ->> 'is_deped_employee' = 'true',
      false
    );
    if is_deped_employee then
      begin
        work_school_id := nullif(new.raw_app_meta_data ->> 'work_school_id', '')::uuid;
      exception when invalid_text_representation then
        raise exception 'Applicants who work for DepEd must choose an active school.'
          using errcode = '22023';
      end;

      if work_school_id is null or not exists (
        select 1 from public.schools where id = work_school_id and is_active
      ) then
        raise exception 'Applicants who work for DepEd must choose an active school.'
          using errcode = '22023';
      end if;
    end if;
  end if;

  insert into public.profiles as current_profile
    (
      id, role, email, phone_number, phone_verified_at,
      is_deped_employee, work_school_id
    )
  values (
    new.id,
    assigned_role,
    new.email,
    case when assigned_role = 'APPLICANT'::public.user_role
      then new.raw_app_meta_data ->> 'phone_number' else null end,
    case when assigned_role = 'APPLICANT'::public.user_role
      and new.raw_app_meta_data ->> 'phone_verified' = 'true' then now() else null end,
    is_deped_employee,
    work_school_id
  )
  on conflict (id) do update
  set phone_number = case
        when assigned_role = 'APPLICANT'::public.user_role
          then excluded.phone_number
        else current_profile.phone_number end,
      phone_verified_at = case
        when assigned_role = 'APPLICANT'::public.user_role
          and new.raw_app_meta_data ->> 'phone_verified' = 'true'
          then coalesce(current_profile.phone_verified_at, excluded.phone_verified_at, now())
        else current_profile.phone_verified_at end,
      is_deped_employee = case
        when assigned_role = 'APPLICANT'::public.user_role
          then excluded.is_deped_employee
        else current_profile.is_deped_employee end,
      work_school_id = case
        when assigned_role = 'APPLICANT'::public.user_role
          then excluded.work_school_id
        else current_profile.work_school_id end;

  insert into public.profile_roles (profile_id, role)
  values (new.id, assigned_role)
  on conflict (profile_id, role) do nothing;

  if assigned_role = 'APPLICANT'::public.user_role then
    insert into public.applicants (profile_id) values (new.id)
    on conflict (profile_id) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function public.sync_profile_role_from_auth_user() from public, anon, authenticated;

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
      and membership.role = 'EVALUATOR'::public.user_role
  ) then
    raise exception 'The selected account does not have the Evaluator role.' using errcode = '23514';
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
select profile.id as evaluator_id, profile.email, profile.work_school_id
from public.profiles as profile
join public.profile_roles as membership on membership.profile_id = profile.id
join public.schools as school
  on school.id = profile.work_school_id and school.is_active
where membership.role = 'EVALUATOR'::public.user_role
  and profile.is_deped_employee
  and profile.work_school_id is not null
  and (select private.is_role('HR'::public.user_role));
revoke all on public.v_hr_school_evaluator_accounts from public, anon;
grant select on public.v_hr_school_evaluator_accounts to authenticated;
