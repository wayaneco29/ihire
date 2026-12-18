create function public.get_division_assessor_roster(p_job_id uuid)
returns table(application_id uuid, applicant_number text, position_title text,
  assessor_profile_id uuid, assessor_email text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not private.is_role('HR'::public.user_role)
    or not exists (select 1 from public.job_postings posting where posting.id = p_job_id and posting.hr_id = (select auth.uid())) then
    raise exception 'Posting unavailable.' using errcode = '42501'; end if;
  return query select application.id, applicant.applicant_number, position.title,
    assignment.assessor_profile_id, assessor.email
  from public.applications application
  join public.applicants applicant on applicant.id = application.applicant_id
  join public.positions position on position.id = application.position_id
  left join public.division_application_assignments assignment on assignment.application_id = application.id
  left join public.profiles assessor on assessor.id = assignment.assessor_profile_id
  where application.job_id = p_job_id and application.assessment_destination = 'DIVISION_OFFICE'
  order by applicant.applicant_number, position.title;
end;
$$;
revoke all on function public.get_division_assessor_roster(uuid) from public, anon;
grant execute on function public.get_division_assessor_roster(uuid) to authenticated;

create function public.get_available_division_assessors()
returns table(profile_id uuid, email text, is_active boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not private.is_role('HR'::public.user_role) then
    raise exception 'HR access is required.' using errcode = '42501'; end if;
  return query select profile.id, profile.email, profile.is_active
  from public.profiles profile join public.profile_roles membership on membership.profile_id = profile.id
  where membership.role = 'DIVISION_ASSESSOR'::public.user_role
  order by profile.email;
end;
$$;
revoke all on function public.get_available_division_assessors() from public, anon;
grant execute on function public.get_available_division_assessors() to authenticated;

create function public.clear_division_application_assessor(p_application_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not private.is_role('HR'::public.user_role)
    or not exists (select 1 from public.applications application
      join public.job_postings posting on posting.id = application.job_id
      where application.id = p_application_id and application.assessment_destination = 'DIVISION_OFFICE'
        and posting.hr_id = (select auth.uid())) then
    raise exception 'Application unavailable.' using errcode = '42501'; end if;
  delete from public.division_application_assignments where application_id = p_application_id;
  return found;
end;
$$;
revoke all on function public.clear_division_application_assessor(uuid) from public, anon;
grant execute on function public.clear_division_application_assessor(uuid) to authenticated;
notify pgrst, 'reload schema';
