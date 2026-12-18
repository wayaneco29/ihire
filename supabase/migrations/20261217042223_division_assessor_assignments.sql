alter table public.profiles add column if not exists is_active boolean not null default true;

create table public.division_application_assignments (
  application_id uuid primary key references public.applications(id) on delete cascade,
  assessor_profile_id uuid references public.profiles(id) on delete restrict,
  assigned_by uuid references public.profiles(id) on delete set null,
  assigned_at timestamptz not null default now(),
  check (assessor_profile_id is not null)
);
create index division_application_assignments_assessor_idx on public.division_application_assignments(assessor_profile_id);
alter table public.division_application_assignments enable row level security;
revoke all on public.division_application_assignments from public, anon, authenticated;

create function private.can_assess_division_application(p_application_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null
    and private.is_role('DIVISION_ASSESSOR'::public.user_role)
    and exists (
      select 1 from public.division_application_assignments assignment
      join public.applications application on application.id = assignment.application_id
      join public.applicants applicant on applicant.id = application.applicant_id
      join public.profiles assessor on assessor.id = assignment.assessor_profile_id
      where assignment.application_id = p_application_id
        and assignment.assessor_profile_id = (select auth.uid())
        and assessor.is_active
        and application.assessment_destination = 'DIVISION_OFFICE'
        and applicant.profile_id <> (select auth.uid())
    );
$$;
revoke all on function private.can_assess_division_application(uuid) from public, anon;
grant execute on function private.can_assess_division_application(uuid) to authenticated;

create function public.assign_division_application_assessor(p_application_id uuid, p_assessor_profile_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not private.is_role('HR'::public.user_role) then
    raise exception 'HR access is required.' using errcode = '42501'; end if;
  if not exists (
    select 1 from public.applications application
    join public.job_postings posting on posting.id = application.job_id
    join public.applicants applicant on applicant.id = application.applicant_id
    where application.id = p_application_id and application.assessment_destination = 'DIVISION_OFFICE'
      and posting.hr_id = (select auth.uid()) and applicant.profile_id <> p_assessor_profile_id
  ) then raise exception 'Application is unavailable for division assignment.' using errcode = '42501'; end if;
  if not exists (select 1 from public.profile_roles membership
    join public.profiles assessor on assessor.id = membership.profile_id and assessor.is_active
    where membership.profile_id = p_assessor_profile_id and membership.role = 'DIVISION_ASSESSOR'::public.user_role) then
    raise exception 'Choose an active division assessor.' using errcode = '22023'; end if;
  insert into public.division_application_assignments(application_id, assessor_profile_id, assigned_by)
  values (p_application_id, p_assessor_profile_id, (select auth.uid()))
  on conflict (application_id) do update set assessor_profile_id = excluded.assessor_profile_id,
    assigned_by = excluded.assigned_by, assigned_at = now();
  return true;
end;
$$;
revoke all on function public.assign_division_application_assessor(uuid, uuid) from public, anon;
grant execute on function public.assign_division_application_assessor(uuid, uuid) to authenticated;
