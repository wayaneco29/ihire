-- School employee display names come from their latest submitted PDS.
create or replace function private.school_staff_display_name(target_profile_id uuid)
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

create or replace function private.authorized_school_staff_display_name(target_profile_id uuid)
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

create or replace view public.v_school_head_staff_accounts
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

create or replace view public.v_hr_school_head_accounts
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

create or replace view public.v_hr_school_directory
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

notify pgrst, 'reload schema';
