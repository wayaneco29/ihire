create or replace function private.sync_deped_employee_role_from_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_deped_employee and new.work_school_id is not null then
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
        (
          membership.role = required_role
          and (
            required_role <> 'APPLICANT'::public.user_role
            or public.is_applicant_session_verified()
          )
        )
        or (required_role = 'ADMIN'::public.user_role
          and membership.role = 'SUPER_ADMIN'::public.user_role)
        or (required_role = 'SUPER_ADMIN'::public.user_role
          and membership.role = 'ADMIN'::public.user_role)
        or (required_role = 'APPLICANT'::public.user_role
          and membership.role = 'DEPED_EMPLOYEE'::public.user_role
          and public.is_applicant_session_verified())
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
    when 'DEPED_EMPLOYEE' then 'DEPED_EMPLOYEE'::public.user_role
    when 'APPLICANT' then 'APPLICANT'::public.user_role
    else null
  end;
  if assigned_role is null then return new; end if;

  is_deped_employee := coalesce(
    new.raw_app_meta_data ->> 'is_deped_employee' = 'true',
    false
  );
  if is_deped_employee then
    begin
      work_school_id := nullif(new.raw_app_meta_data ->> 'work_school_id', '')::uuid;
    exception when invalid_text_representation then
      raise exception 'DepEd employees must choose an active school.'
        using errcode = '22023';
    end;

    if work_school_id is null or not exists (
      select 1 from public.schools where id = work_school_id
    ) then
      raise exception 'DepEd employees must choose a valid school.'
        using errcode = '22023';
    end if;
  elsif assigned_role = 'DEPED_EMPLOYEE'::public.user_role then
    raise exception 'The DepEd employee role requires a registered school.'
      using errcode = '22023';
  end if;

  insert into public.profiles as current_profile (
    id, role, email, phone_number, phone_verified_at,
    is_deped_employee, work_school_id
  )
  values (
    new.id,
    assigned_role,
    new.email,
    case when assigned_role in (
      'APPLICANT'::public.user_role,
      'DEPED_EMPLOYEE'::public.user_role
    ) then new.raw_app_meta_data ->> 'phone_number' else null end,
    case when assigned_role in (
      'APPLICANT'::public.user_role,
      'DEPED_EMPLOYEE'::public.user_role
    ) and new.raw_app_meta_data ->> 'phone_verified' = 'true' then now() else null end,
    is_deped_employee,
    work_school_id
  )
  on conflict (id) do update
  set role = excluded.role,
      email = excluded.email,
      phone_number = case when assigned_role in (
        'APPLICANT'::public.user_role,
        'DEPED_EMPLOYEE'::public.user_role
      ) then excluded.phone_number else current_profile.phone_number end,
      phone_verified_at = case when assigned_role in (
        'APPLICANT'::public.user_role,
        'DEPED_EMPLOYEE'::public.user_role
      ) and new.raw_app_meta_data ->> 'phone_verified' = 'true'
        then coalesce(current_profile.phone_verified_at, excluded.phone_verified_at, now())
        else current_profile.phone_verified_at end,
      is_deped_employee = excluded.is_deped_employee,
      work_school_id = excluded.work_school_id;

  insert into public.profile_roles (profile_id, role)
  values (new.id, assigned_role)
  on conflict (profile_id, role) do nothing;

  if assigned_role in (
    'APPLICANT'::public.user_role,
    'DEPED_EMPLOYEE'::public.user_role
  ) then
    insert into public.applicants (profile_id) values (new.id)
    on conflict (profile_id) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function public.sync_profile_role_from_auth_user()
  from public, anon, authenticated;

create or replace function public.grant_profile_role(
  p_profile_id uuid,
  p_role public.user_role
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.is_role('SUPER_ADMIN'::public.user_role)) then
    raise exception 'Super Administrator access is required.' using errcode = '42501';
  end if;
  if p_profile_id is null or p_role is null
    or p_role = 'ADMIN'::public.user_role then
    raise exception 'Choose an account and a valid role.' using errcode = '22023';
  end if;
  if p_role = 'DEPED_EMPLOYEE'::public.user_role and not exists (
    select 1 from public.profiles as profile
    where profile.id = p_profile_id
      and profile.is_deped_employee
      and profile.work_school_id is not null
  ) then
    raise exception 'Only accounts registered as DepEd employees can receive this role.'
      using errcode = '23514';
  end if;

  insert into public.profile_roles (profile_id, role, granted_by)
  values (p_profile_id, p_role, (select auth.uid()))
  on conflict (profile_id, role) do nothing;
  if not found then return false; end if;
  if p_role in (
    'APPLICANT'::public.user_role,
    'DEPED_EMPLOYEE'::public.user_role
  ) then
    insert into public.applicants (profile_id) values (p_profile_id)
    on conflict (profile_id) do nothing;
  end if;
  return true;
end;
$$;
revoke all on function public.grant_profile_role(uuid, public.user_role)
  from public, anon;
grant execute on function public.grant_profile_role(uuid, public.user_role)
  to authenticated;

create or replace function public.authorize_applicant_session(
  p_user_id uuid,
  p_session_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() <> 'service_role' then
    raise exception 'Service role required.' using errcode = '42501';
  end if;
  if not exists (
    select 1
    from public.profiles as profile
    where profile.id = p_user_id
      and profile.phone_verified_at is not null
      and (
        profile.role in (
          'APPLICANT'::public.user_role,
          'DEPED_EMPLOYEE'::public.user_role
        )
        or exists (
          select 1 from public.profile_roles as membership
          where membership.profile_id = profile.id
            and membership.role in (
              'APPLICANT'::public.user_role,
              'DEPED_EMPLOYEE'::public.user_role
            )
        )
      )
  ) then
    raise exception 'A verified applicant account is required.' using errcode = '42501';
  end if;
  insert into public.applicant_verified_sessions (user_id, session_id, expires_at)
  values (p_user_id, p_session_id, now() + interval '30 days')
  on conflict (session_id) do update
    set user_id = excluded.user_id,
        expires_at = excluded.expires_at;
end;
$$;
revoke all on function public.authorize_applicant_session(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.authorize_applicant_session(uuid, uuid)
  to service_role;

create or replace function public.is_applicant_session_verified()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles as profile
    join public.applicant_verified_sessions as session
      on session.user_id = profile.id
      and session.session_id = ((select auth.jwt()) ->> 'session_id')::uuid
    where profile.id = (select auth.uid())
      and (
        profile.role in (
          'APPLICANT'::public.user_role,
          'DEPED_EMPLOYEE'::public.user_role
        )
        or exists (
          select 1 from public.profile_roles as membership
          where membership.profile_id = profile.id
            and membership.role in (
              'APPLICANT'::public.user_role,
              'DEPED_EMPLOYEE'::public.user_role
            )
        )
      )
      and session.expires_at > now()
  )
$$;
revoke all on function public.is_applicant_session_verified() from public, anon;
grant execute on function public.is_applicant_session_verified() to authenticated;

create or replace function private.current_user_role()
returns public.user_role
language sql
stable
security definer
set search_path = ''
as $$
  select profile.role
  from public.profiles as profile
  where profile.id = (select auth.uid())
    and (
      profile.role not in (
        'APPLICANT'::public.user_role,
        'DEPED_EMPLOYEE'::public.user_role
      )
      or public.is_applicant_session_verified()
    )
  limit 1
$$;

create function public.revoke_profile_role(
  p_profile_id uuid,
  p_role public.user_role
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_default_role public.user_role;
  next_default_role public.user_role;
  next_is_deped_employee boolean;
  next_work_school_id uuid;
begin
  if not (select private.is_role('SUPER_ADMIN'::public.user_role)) then
    raise exception 'Super Administrator access is required.' using errcode = '42501';
  end if;
  if p_profile_id is null or p_role is null
    or p_role = 'ADMIN'::public.user_role then
    raise exception 'Choose an account and a valid role.' using errcode = '22023';
  end if;
  if p_profile_id = (select auth.uid())
    and p_role = 'SUPER_ADMIN'::public.user_role then
    raise exception 'You cannot remove your own Super Administrator role.'
      using errcode = '42501';
  end if;

  select profile.role, profile.is_deped_employee, profile.work_school_id
  into current_default_role, next_is_deped_employee, next_work_school_id
  from public.profiles as profile
  where profile.id = p_profile_id
  for update;
  if not found then
    raise exception 'The selected account is unavailable.' using errcode = 'P0002';
  end if;
  if not exists (
    select 1 from public.profile_roles as membership
    where membership.profile_id = p_profile_id and membership.role = p_role
  ) then
    return false;
  end if;
  if not exists (
    select 1 from public.profile_roles as membership
    where membership.profile_id = p_profile_id and membership.role <> p_role
  ) then
    raise exception 'Each account must retain at least one role.' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.school_evaluator_assignments as assignment
    where assignment.evaluator_id = p_profile_id
  ) and (
    p_role = 'DEPED_EMPLOYEE'::public.user_role
    or (
      p_role = 'EVALUATOR'::public.user_role
      and not exists (
        select 1 from public.profile_roles as membership
        where membership.profile_id = p_profile_id
          and membership.role = 'DEPED_EMPLOYEE'::public.user_role
      )
    )
  ) then
    raise exception 'Remove the school evaluator assignment before revoking this role.'
      using errcode = '23514';
  end if;

  delete from public.profile_roles
  where profile_id = p_profile_id and role = p_role;

  if current_default_role = p_role then
    select membership.role into next_default_role
    from public.profile_roles as membership
    where membership.profile_id = p_profile_id
    order by case membership.role
      when 'APPLICANT'::public.user_role then 1
      when 'DEPED_EMPLOYEE'::public.user_role then 2
      when 'EVALUATOR'::public.user_role then 3
      when 'DOCUMENT_REVIEWER'::public.user_role then 4
      when 'HR'::public.user_role then 5
      when 'SDS'::public.user_role then 6
      when 'ASDS'::public.user_role then 7
      when 'SUPER_ADMIN'::public.user_role then 8
      else 9
    end
    limit 1;
  else
    next_default_role := current_default_role;
  end if;

  if next_default_role is null then
    raise exception 'Each account must retain at least one role.' using errcode = '23514';
  end if;

  if p_role = 'DEPED_EMPLOYEE'::public.user_role then
    next_is_deped_employee := false;
    next_work_school_id := null;
  end if;

  update public.profiles
  set role = next_default_role,
      is_deped_employee = next_is_deped_employee,
      work_school_id = next_work_school_id
  where id = p_profile_id;

  update auth.users
  set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)
    || jsonb_build_object(
      'role', next_default_role::text,
      'is_deped_employee', next_is_deped_employee,
      'work_school_id', next_work_school_id::text
    )
  where id = p_profile_id;

  return true;
end;
$$;
revoke all on function public.revoke_profile_role(uuid, public.user_role)
  from public, anon;
grant execute on function public.revoke_profile_role(uuid, public.user_role)
  to authenticated;

notify pgrst, 'reload schema';
