create or replace view public.v_hr_school_head_accounts
with (security_barrier = true) as
select profile.id as head_id,
  profile.email,
  private.authorized_school_staff_display_name(profile.id) as staff_display_name,
  profile.work_school_id
from public.profiles profile
join public.profile_roles membership on membership.profile_id = profile.id
  and membership.role = 'DEPED_EMPLOYEE'::public.user_role
join public.schools school on school.id = profile.work_school_id and school.is_active
where profile.is_deped_employee
  and private.is_role('HR'::public.user_role)
  and private.authorized_school_staff_display_name(profile.id) is not null;

revoke all on public.v_hr_school_head_accounts from public, anon;
grant select on public.v_hr_school_head_accounts to authenticated;

create or replace view public.v_hr_school_staff_directory
with (security_barrier = true) as
select profile.id as staff_id,
  profile.email,
  private.authorized_school_staff_display_name(profile.id) as staff_display_name,
  profile.work_school_id,
  current_position.title as current_position_title
from public.profiles profile
join public.schools school on school.id = profile.work_school_id and school.is_active
left join public.positions current_position
  on current_position.id = profile.current_position_id
where profile.is_deped_employee
  and private.is_role('HR'::public.user_role);

revoke all on public.v_hr_school_staff_directory from public, anon;
grant select on public.v_hr_school_staff_directory to authenticated;

notify pgrst, 'reload schema';
