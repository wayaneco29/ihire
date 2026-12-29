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
    raise exception 'Accounts must be created through an approved invitation or applicant signup.'
      using errcode = '42501';
  end if;
  if assigned_role = 'APPLICANT'::public.user_role
    and coalesce(current_auth_user.raw_app_meta_data ->> 'phone_number', '') !~ '^[+]639[0-9]{9}$' then
    raise exception 'Applicants must provide a valid Philippine mobile number.'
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
    id, role, email, phone_number,
    is_deped_employee, work_school_id, current_position_id
  )
  values (
    new.id,
    assigned_role,
    current_auth_user.email,
    case when assigned_role = 'APPLICANT'::public.user_role
      then current_auth_user.raw_app_meta_data ->> 'phone_number' else null end,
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
    id, role, email, phone_number,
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
    raise exception 'A valid applicant account is required.' using errcode = '42501';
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

drop function if exists public.issue_applicant_otp_challenge(uuid, text, uuid, text, text, text);
drop function if exists public.consume_applicant_otp_challenge(uuid, text);
drop table if exists public.applicant_otp_challenges;

alter table public.profiles drop column if exists phone_verified_at;
