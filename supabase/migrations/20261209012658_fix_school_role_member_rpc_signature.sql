-- The first local version of this RPC accepted a caller-supplied display name.
-- The current contract reads names from the employee's submitted PDS instead.
drop function if exists public.set_school_role_member(uuid, text, text);

create or replace function public.set_school_role_member(
  p_profile_id uuid,
  p_school_role text
)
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

notify pgrst, 'reload schema';
