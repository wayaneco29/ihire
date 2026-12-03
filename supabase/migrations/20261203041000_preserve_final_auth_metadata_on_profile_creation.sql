-- Auth can insert the auth.users row before writing custom app_metadata.
-- Keep deferred validation against the final row and tolerate role sync having
-- already created the public profile during the metadata update.
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  assigned_role public.user_role;
  current_auth_user auth.users%rowtype;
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

  insert into public.profiles (id, role, email, phone_number, phone_verified_at)
  values (
    new.id,
    assigned_role,
    current_auth_user.email,
    case when assigned_role = 'APPLICANT'::public.user_role
      then current_auth_user.raw_app_meta_data ->> 'phone_number' else null end,
    case when assigned_role = 'APPLICANT'::public.user_role then now() else null end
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
declare assigned_role public.user_role;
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

  insert into public.profiles as current_profile
    (id, role, email, phone_number, phone_verified_at)
  values (
    new.id,
    assigned_role,
    new.email,
    case when assigned_role = 'APPLICANT'::public.user_role
      then new.raw_app_meta_data ->> 'phone_number' else null end,
    case when assigned_role = 'APPLICANT'::public.user_role
      and new.raw_app_meta_data ->> 'phone_verified' = 'true' then now() else null end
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
        else current_profile.phone_verified_at end;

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
