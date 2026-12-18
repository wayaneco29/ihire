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
  current_position_id uuid;
begin
  select * into current_auth_user
  from auth.users
  where id = new.id;
  if not found then return new; end if;

  assigned_role := case current_auth_user.raw_app_meta_data ->> 'role'
    when 'HR' then 'HR'::public.user_role
    when 'EVALUATOR' then 'EVALUATOR'::public.user_role
    when 'DOCUMENT_REVIEWER' then 'DOCUMENT_REVIEWER'::public.user_role
    when 'DIVISION_ASSESSOR' then 'DIVISION_ASSESSOR'::public.user_role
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
        current_position_id := nullif(current_auth_user.raw_app_meta_data ->> 'current_position_id', '')::uuid;
      exception when invalid_text_representation then
        raise exception 'Applicants who work for DepEd must choose a valid school and current position.'
          using errcode = '22023';
      end;

      if work_school_id is null or not exists (
        select 1 from public.schools where id = work_school_id and is_active
      ) then
        raise exception 'Applicants who work for DepEd must choose an active school.'
          using errcode = '22023';
      end if;

      if current_position_id is null or not exists (
        select 1 from public.positions
        where id = current_position_id and is_active
      ) then
        raise exception 'Applicants who work for DepEd must choose an active current position.'
          using errcode = '22023';
      end if;
    end if;
  end if;

  insert into public.profiles (
    id, role, email, phone_number, phone_verified_at,
    is_deped_employee, work_school_id, current_position_id
  )
  values (
    new.id,
    assigned_role,
    current_auth_user.email,
    case when assigned_role = 'APPLICANT'::public.user_role
      then current_auth_user.raw_app_meta_data ->> 'phone_number' else null end,
    case when assigned_role = 'APPLICANT'::public.user_role then now() else null end,
    is_deped_employee,
    work_school_id,
    current_position_id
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
revoke all on function public.handle_new_auth_user()
  from public, anon, authenticated;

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
  current_position_id uuid;
  has_current_position_metadata boolean;
begin
  has_current_position_metadata := new.raw_app_meta_data ? 'current_position_id';
  assigned_role := case new.raw_app_meta_data ->> 'role'
    when 'HR' then 'HR'::public.user_role
    when 'EVALUATOR' then 'EVALUATOR'::public.user_role
    when 'DOCUMENT_REVIEWER' then 'DOCUMENT_REVIEWER'::public.user_role
    when 'DIVISION_ASSESSOR' then 'DIVISION_ASSESSOR'::public.user_role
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
      if has_current_position_metadata then
        current_position_id := nullif(new.raw_app_meta_data ->> 'current_position_id', '')::uuid;
      end if;
    exception when invalid_text_representation then
      raise exception 'DepEd employees must choose a valid school and current position.'
        using errcode = '22023';
    end;

    if work_school_id is null or not exists (
      select 1 from public.schools where id = work_school_id
    ) then
      raise exception 'DepEd employees must choose a valid school.'
        using errcode = '22023';
    end if;

    if has_current_position_metadata
      and current_position_id is not null
      and not exists (
        select 1 from public.positions where id = current_position_id
      ) then
      raise exception 'The selected current position is unavailable.'
        using errcode = '22023';
    end if;
  elsif assigned_role = 'DEPED_EMPLOYEE'::public.user_role then
    raise exception 'The DepEd employee role requires a registered school.'
      using errcode = '22023';
  end if;

  insert into public.profiles as current_profile (
    id, role, email, phone_number, phone_verified_at,
    is_deped_employee, work_school_id, current_position_id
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
    work_school_id,
    current_position_id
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
      work_school_id = excluded.work_school_id,
      current_position_id = case
        when not excluded.is_deped_employee then null
        when has_current_position_metadata then excluded.current_position_id
        else current_profile.current_position_id end;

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


