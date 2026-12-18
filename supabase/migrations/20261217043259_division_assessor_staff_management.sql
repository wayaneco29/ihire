alter table public.invitations drop constraint if exists invitations_role_check;
alter table public.invitations add constraint invitations_role_check check (
  role in ('HR', 'DOCUMENT_REVIEWER', 'DIVISION_ASSESSOR', 'SDS', 'ASDS', 'SUPER_ADMIN')
  or (role = 'EVALUATOR' and (accepted_at is not null or revoked_at is not null))
);

create or replace view public.v_super_admin_role_accounts
with (security_barrier = true)
as
select profile.id as profile_id, profile.email, profile.role as default_role,
  coalesce(array_agg(membership.role::text order by membership.role::text)
    filter (where membership.role is not null), '{}'::text[]) as roles,
  profile.is_active
from public.profiles profile
left join public.profile_roles membership on membership.profile_id = profile.id
where (select private.is_role('SUPER_ADMIN'::public.user_role))
group by profile.id, profile.email, profile.role, profile.is_active;

create function public.set_division_assessor_active(p_profile_id uuid, p_active boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not private.is_role('SUPER_ADMIN'::public.user_role) then
    raise exception 'Super Admin access is required.' using errcode = '42501'; end if;
  if p_profile_id is null or p_active is null or p_profile_id = (select auth.uid()) then
    raise exception 'Choose another account and an activity status.' using errcode = '22023'; end if;
  update public.profiles profile set is_active = p_active
  where profile.id = p_profile_id and exists (
    select 1 from public.profile_roles membership where membership.profile_id = profile.id
      and membership.role = 'DIVISION_ASSESSOR'::public.user_role);
  if not found then raise exception 'Division assessor account is unavailable.' using errcode = 'P0002'; end if;
  return true;
end;
$$;
revoke all on function public.set_division_assessor_active(uuid, boolean) from public, anon;
grant execute on function public.set_division_assessor_active(uuid, boolean) to authenticated;
notify pgrst, 'reload schema';
