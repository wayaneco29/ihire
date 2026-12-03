-- Schools own the evaluator queue for applications. The existing reviewer
-- workflow remains independent and continues to own required document status.

create table public.profile_roles (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  role public.user_role not null,
  granted_at timestamptz not null default now(),
  granted_by uuid references public.profiles (id) on delete set null,
  primary key (profile_id, role),
  constraint profile_roles_no_legacy_admin check (role <> 'ADMIN'::public.user_role)
);

insert into public.profile_roles (profile_id, role)
select profile.id,
  case when profile.role = 'ADMIN'::public.user_role
    then 'SUPER_ADMIN'::public.user_role else profile.role end
from public.profiles as profile
on conflict (profile_id, role) do nothing;

create index profile_roles_role_profile_id_idx
  on public.profile_roles (role, profile_id);

alter table public.profile_roles enable row level security;
revoke all on public.profile_roles from public, anon, authenticated;
grant select on public.profile_roles to authenticated;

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
        membership.role = required_role
        or (required_role = 'ADMIN'::public.user_role
          and membership.role = 'SUPER_ADMIN'::public.user_role)
        or (required_role = 'SUPER_ADMIN'::public.user_role
          and membership.role = 'ADMIN'::public.user_role)
      )
  )
$$;

drop policy if exists profiles_read_self on public.profiles;
create policy profiles_read_self
on public.profiles for select to authenticated
using (id = (select auth.uid()) or (select private.is_role('SUPER_ADMIN'::public.user_role)));

create policy profile_roles_read_self_or_super_admin
on public.profile_roles for select to authenticated
using (
  profile_id = (select auth.uid())
  or (select private.is_role('SUPER_ADMIN'::public.user_role))
);

create table public.schools (
  id uuid primary key default gen_random_uuid(),
  iad smallint not null check (iad between 1 and 4),
  district text not null check (length(btrim(district)) > 0),
  school_code text,
  name text not null check (length(btrim(name)) > 0),
  level text not null,
  sector text not null check (sector in ('Public', 'Private')),
  latitude numeric(10, 7),
  longitude numeric(10, 7),
  coordinate_precision text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint schools_latitude_range check (latitude is null or latitude between -90 and 90),
  constraint schools_longitude_range check (longitude is null or longitude between -180 and 180)
);

create unique index schools_school_code_unique_idx
  on public.schools (school_code) where school_code is not null;
create index schools_iad_district_name_idx
  on public.schools (iad, district, name);

alter table public.schools enable row level security;
revoke all on public.schools from public, anon, authenticated;
grant select on public.schools to authenticated;
create policy schools_read_active_authenticated
on public.schools for select to authenticated
using (is_active);

create table public.school_evaluator_assignments (
  school_id uuid primary key references public.schools (id) on delete cascade,
  evaluator_id uuid not null references public.profiles (id) on delete restrict,
  assigned_at timestamptz not null default now(),
  assigned_by uuid references public.profiles (id) on delete set null
);
create index school_evaluator_assignments_evaluator_idx
  on public.school_evaluator_assignments (evaluator_id, school_id);
alter table public.school_evaluator_assignments enable row level security;
revoke all on public.school_evaluator_assignments from public, anon, authenticated;
grant select on public.school_evaluator_assignments to authenticated;
create policy school_evaluator_assignments_read_hr
on public.school_evaluator_assignments for select to authenticated
using ((select private.is_role('HR'::public.user_role)));

alter table public.applications
  add column school_id uuid references public.schools (id) on delete restrict,
  add column qualification_method text
    check (qualification_method in ('MANUAL', 'CRON')),
  add column qualified_at timestamptz,
  add column qualified_by uuid references public.profiles (id) on delete set null;
create index applications_school_status_applied_at_idx
  on public.applications (school_id, status, applied_at desc);

alter table public.application_assignment_history
  drop constraint if exists application_assignment_history_assignment_source_check;
alter table public.application_assignment_history
  add constraint application_assignment_history_assignment_source_check
  check (assignment_source in ('ROUND_ROBIN', 'ADMIN', 'SCHOOL'));

create table public.application_document_authenticity_reviews (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications (id) on delete cascade,
  document_id uuid not null references public.documents (id) on delete cascade,
  evaluator_id uuid not null references public.profiles (id) on delete restrict,
  finding text not null check (finding in ('LEGITIMATE', 'CONCERN')),
  remarks text check (remarks is null or length(remarks) <= 2000),
  reviewed_at timestamptz not null default now(),
  unique (application_id, document_id)
);
create index application_document_authenticity_reviews_evaluator_idx
  on public.application_document_authenticity_reviews (evaluator_id, application_id);
alter table public.application_document_authenticity_reviews enable row level security;
revoke all on public.application_document_authenticity_reviews from public, anon, authenticated;
grant select on public.application_document_authenticity_reviews to authenticated;
create policy application_document_authenticity_reviews_read_authorized
on public.application_document_authenticity_reviews for select to authenticated
using (
  (
    (select private.is_role('EVALUATOR'::public.user_role))
    and (select private.is_current_evaluator_assigned_to_application(application_id))
  )
  or (
    (select private.is_role('HR'::public.user_role))
    and (select private.hr_owns_application(application_id))
  )
);

create table private.school_evaluator_coverage_alert_state (
  school_id uuid primary key references public.schools (id) on delete cascade,
  alerted_at timestamptz not null default now()
);
revoke all on private.school_evaluator_coverage_alert_state from public, anon, authenticated, service_role;

create function private.notify_new_hr_of_school_coverage_gaps()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare uncovered_count integer; school_list text;
begin
  if new.role <> 'HR'::public.user_role then return new; end if;
  select count(*)::integer,
    string_agg(school.name || ' (' || school.district || ')', ', ' order by school.district, school.name)
  into uncovered_count, school_list
  from public.schools as school
  left join public.school_evaluator_assignments as assignment on assignment.school_id = school.id
  where school.is_active and assignment.evaluator_id is null;
  if uncovered_count > 0 then
    insert into public.notifications (user_id, type, title, body, link)
    values (
      new.profile_id,
      'SCHOOL_EVALUATOR_GAP_DIGEST',
      'School evaluator coverage needed',
      'No school evaluator is assigned to ' || uncovered_count::text
        || ' schools. Assign evaluators for: ' || school_list,
      '/hr/schools?coverage=unassigned'
    );
  end if;
  return new;
end;
$$;
revoke all on function private.notify_new_hr_of_school_coverage_gaps() from public, anon, authenticated;
create trigger profile_roles_notify_new_hr_of_school_coverage_gaps
after insert on public.profile_roles
for each row execute function private.notify_new_hr_of_school_coverage_gaps();

create or replace function public.handle_new_auth_user()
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

  if assigned_role is null then
    raise exception 'Accounts must be created through an approved invitation or verified applicant signup.'
      using errcode = '42501';
  end if;
  if assigned_role = 'APPLICANT'::public.user_role and (
    new.raw_app_meta_data ->> 'phone_verified' is distinct from 'true'
    or coalesce(new.raw_app_meta_data ->> 'phone_number', '') !~ '^[+]639[0-9]{9}$'
  ) then
    raise exception 'Applicants must verify a Philippine mobile number before account creation.'
      using errcode = '42501';
  end if;

  insert into public.profiles (id, role, email, phone_number, phone_verified_at)
  values (
    new.id,
    assigned_role,
    new.email,
    case when assigned_role = 'APPLICANT'::public.user_role
      then new.raw_app_meta_data ->> 'phone_number' else null end,
    case when assigned_role = 'APPLICANT'::public.user_role then now() else null end
  );
  insert into public.profile_roles (profile_id, role)
  values (new.id, assigned_role)
  on conflict (profile_id, role) do nothing;
  if assigned_role = 'APPLICANT'::public.user_role then
    insert into public.applicants (profile_id) values (new.id);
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

  insert into public.profile_roles (profile_id, role)
  values (new.id, assigned_role)
  on conflict (profile_id, role) do nothing;
  update public.profiles
  set phone_number = case
        when assigned_role = 'APPLICANT'::public.user_role
          then new.raw_app_meta_data ->> 'phone_number'
        else phone_number end,
      phone_verified_at = case
        when assigned_role = 'APPLICANT'::public.user_role
          and new.raw_app_meta_data ->> 'phone_verified' = 'true'
          then coalesce(phone_verified_at, now())
        else phone_verified_at end
  where id = new.id;
  if assigned_role = 'APPLICANT'::public.user_role then
    insert into public.applicants (profile_id) values (new.id)
    on conflict (profile_id) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function public.sync_profile_role_from_auth_user() from public, anon, authenticated;

create function public.grant_profile_role(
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

  insert into public.profile_roles (profile_id, role, granted_by)
  values (p_profile_id, p_role, (select auth.uid()))
  on conflict (profile_id, role) do nothing;
  if not found then return false; end if;
  if p_role = 'APPLICANT'::public.user_role then
    insert into public.applicants (profile_id) values (p_profile_id)
    on conflict (profile_id) do nothing;
  end if;
  return true;
end;
$$;
revoke all on function public.grant_profile_role(uuid, public.user_role) from public, anon;
grant execute on function public.grant_profile_role(uuid, public.user_role) to authenticated;

create or replace function private.next_evaluator_for_assignment()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare previous_evaluator_id uuid; previous_created_at timestamptz; next_evaluator_id uuid;
begin
  select rotation.last_evaluator_id into previous_evaluator_id
  from private.evaluator_assignment_rotation as rotation
  where rotation.singleton for update;
  if previous_evaluator_id is not null then
    select profile.created_at into previous_created_at
    from public.profiles as profile where profile.id = previous_evaluator_id;
  end if;
  select profile.id into next_evaluator_id
  from public.profiles as profile
  join public.profile_roles as membership on membership.profile_id = profile.id
  where membership.role = 'EVALUATOR'::public.user_role
    and (previous_created_at is null
      or (profile.created_at, profile.id) > (previous_created_at, previous_evaluator_id))
  order by profile.created_at, profile.id limit 1;
  if next_evaluator_id is null then
    select profile.id into next_evaluator_id
    from public.profiles as profile
    join public.profile_roles as membership on membership.profile_id = profile.id
    where membership.role = 'EVALUATOR'::public.user_role
    order by profile.created_at, profile.id limit 1;
  end if;
  if next_evaluator_id is not null then
    update private.evaluator_assignment_rotation
    set last_evaluator_id = next_evaluator_id where singleton;
  end if;
  return next_evaluator_id;
end;
$$;

create or replace function private.assign_application_on_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare selected_school_id uuid;
begin
  if new.school_id is null then
    selected_school_id := nullif(current_setting('app.selected_school_id', true), '')::uuid;
    if selected_school_id is not null then new.school_id := selected_school_id; end if;
  end if;
  if new.status = 'SUBMITTED' and new.assigned_evaluator_id is null then
    if new.school_id is not null then
      select assignment.evaluator_id into new.assigned_evaluator_id
      from public.school_evaluator_assignments as assignment
      where assignment.school_id = new.school_id;
    else
      new.assigned_evaluator_id := private.next_evaluator_for_assignment();
    end if;
  end if;
  return new;
end;
$$;

create or replace function private.record_application_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare previous_id uuid; source text;
begin
  if tg_op = 'INSERT' then
    previous_id := null;
    if new.assigned_evaluator_id is null then return new; end if;
    source := case when new.school_id is not null then 'SCHOOL' else 'ROUND_ROBIN' end;
  else
    previous_id := old.assigned_evaluator_id;
    if new.assigned_evaluator_id is not distinct from previous_id then return new; end if;
    source := case
      when current_setting('app.assignment_source', true) = 'SCHOOL' then 'SCHOOL'
      when current_setting('app.assignment_source', true) = 'ROUND_ROBIN' then 'ROUND_ROBIN'
      else 'ADMIN' end;
  end if;
  insert into public.application_assignment_history (
    application_id, previous_evaluator_id, evaluator_id, assignment_source, assigned_by
  ) values (
    new.id, previous_id, new.assigned_evaluator_id, source,
    case
      when source = 'ADMIN' or (source = 'SCHOOL' and tg_op = 'UPDATE')
        then (select auth.uid())
      else null
    end
  );
  return new;
end;
$$;

create or replace function public.apply_to_job_positions_for_school(
  p_job_id uuid,
  p_school_id uuid,
  p_position_ids uuid[]
)
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare target_applicant_id uuid; application_ids uuid[];
begin
  if not (select private.is_role('APPLICANT'::public.user_role)) then
    raise exception 'Only applicants can apply to a job.' using errcode = '42501';
  end if;
  if p_school_id is null then
    raise exception 'Select a school for this application.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.schools as school
    where school.id = p_school_id and school.is_active
  ) then
    raise exception 'Choose an active school.' using errcode = '22023';
  end if;
  select applicant.id into target_applicant_id
  from public.applicants as applicant
  where applicant.profile_id = (select auth.uid()) for update;
  if target_applicant_id is null then
    raise exception 'Applicant profile was not found.' using errcode = 'P0002';
  end if;
  if exists (
    select 1 from public.applications as application
    where application.job_id = p_job_id
      and application.applicant_id = target_applicant_id
      and application.school_id is not null
      and application.school_id <> p_school_id
  ) then
    raise exception 'Choose the school already selected for your applications to this posting.'
      using errcode = '23514';
  end if;

  perform set_config('app.selected_school_id', p_school_id::text, true);
  perform set_config('app.assignment_source', 'SCHOOL', true);
  update public.applications as application
  set school_id = p_school_id,
      assigned_evaluator_id = assignment.evaluator_id
  from (select evaluator_id from public.school_evaluator_assignments
    where school_id = p_school_id) as assignment
  where application.job_id = p_job_id
    and application.applicant_id = target_applicant_id
    and application.school_id is null
    and application.status not in (
      'HIRED'::public.application_status,
      'NOT_SELECTED'::public.application_status,
      'REJECTED'::public.application_status
    );
  if not found then
    update public.applications as application
    set school_id = p_school_id, assigned_evaluator_id = null
    where application.job_id = p_job_id
      and application.applicant_id = target_applicant_id
      and application.school_id is null
      and application.status not in (
        'HIRED'::public.application_status,
        'NOT_SELECTED'::public.application_status,
        'REJECTED'::public.application_status
      );
  end if;
  application_ids := public.apply_to_job_positions_with_review_status(p_job_id, p_position_ids);
  perform set_config('app.selected_school_id', '', true);
  perform set_config('app.assignment_source', '', true);
  return application_ids;
end;
$$;
revoke all on function public.apply_to_job_positions_with_review_status(uuid, uuid[])
  from public, anon, authenticated;
revoke all on function public.apply_to_job_positions_for_school(uuid, uuid, uuid[])
  from public, anon;
grant execute on function public.apply_to_job_positions_for_school(uuid, uuid, uuid[])
  to authenticated;

create function private.notify_hr_school_coverage_gap()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare school_name text; alert_school_id uuid;
begin
  if new.school_id is null or new.assigned_evaluator_id is not null then return new; end if;
  insert into private.school_evaluator_coverage_alert_state (school_id)
  values (new.school_id)
  on conflict (school_id) do nothing
  returning school_id into alert_school_id;
  if alert_school_id is null then return new; end if;
  select school.name into school_name from public.schools as school where school.id = new.school_id;
  insert into public.notifications (user_id, type, title, body, link)
  select membership.profile_id, 'SCHOOL_EVALUATOR_GAP', 'School needs an evaluator',
    school_name || ' has an application waiting for a school evaluator. Assign an evaluator to continue the review.',
    '/hr/schools?coverage=unassigned'
  from public.profile_roles as membership
  where membership.role = 'HR'::public.user_role;
  return new;
end;
$$;
revoke all on function private.notify_hr_school_coverage_gap() from public, anon, authenticated;
create trigger applications_notify_school_evaluator_gap
after insert on public.applications
for each row execute function private.notify_hr_school_coverage_gap();

create function public.assign_school_evaluator(
  p_school_id uuid,
  p_evaluator_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare previous_evaluator_id uuid; alerted_school_id uuid;
begin
  if not (select private.is_role('HR'::public.user_role)) then
    raise exception 'Human resources access is required.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.schools where id = p_school_id and is_active) then
    raise exception 'The selected school is unavailable.' using errcode = 'P0002';
  end if;
  select assignment.evaluator_id into previous_evaluator_id
  from public.school_evaluator_assignments as assignment
  where assignment.school_id = p_school_id for update;
  if p_evaluator_id is not null and not exists (
    select 1 from public.profile_roles as membership
    where membership.profile_id = p_evaluator_id
      and membership.role = 'EVALUATOR'::public.user_role
  ) then
    raise exception 'The selected account does not have the Evaluator role.' using errcode = '23514';
  end if;

  if p_evaluator_id is null then
    delete from public.school_evaluator_assignments where school_id = p_school_id;
    if previous_evaluator_id is null then return false; end if;
    perform set_config('app.assignment_source', 'SCHOOL', true);
    update public.applications as application
    set assigned_evaluator_id = null
    where application.school_id = p_school_id
      and application.status not in (
        'HIRED'::public.application_status,
        'NOT_SELECTED'::public.application_status,
        'REJECTED'::public.application_status,
        'NOT_QUALIFIED'::public.application_status
      );
    insert into private.school_evaluator_coverage_alert_state (school_id)
    values (p_school_id) on conflict (school_id) do nothing
    returning school_id into alerted_school_id;
    if alerted_school_id is not null then
      insert into public.notifications (user_id, type, title, body, link)
      select membership.profile_id, 'SCHOOL_EVALUATOR_GAP', 'School needs an evaluator',
        school.name || ' no longer has an assigned evaluator. Assign an evaluator to keep its applications moving.',
        '/hr/schools?coverage=unassigned'
      from public.profile_roles as membership
      cross join public.schools as school
      where membership.role = 'HR'::public.user_role and school.id = p_school_id;
    end if;
  else
    insert into public.school_evaluator_assignments (school_id, evaluator_id, assigned_by)
    values (p_school_id, p_evaluator_id, (select auth.uid()))
    on conflict (school_id) do update
      set evaluator_id = excluded.evaluator_id,
          assigned_by = excluded.assigned_by,
          assigned_at = now();
    delete from private.school_evaluator_coverage_alert_state where school_id = p_school_id;
    perform set_config('app.assignment_source', 'SCHOOL', true);
    update public.applications as application
    set assigned_evaluator_id = p_evaluator_id
    where application.school_id = p_school_id
      and application.status not in (
        'HIRED'::public.application_status,
        'NOT_SELECTED'::public.application_status,
        'REJECTED'::public.application_status,
        'NOT_QUALIFIED'::public.application_status
      );
    insert into public.notifications (user_id, type, title, body, link)
    select p_evaluator_id, 'APPLICATION_FOR_EVALUATION', 'School applications assigned',
      count(*)::text || ' current applications are now in your school review queue.',
      '/evaluator/reviews'
    from public.applications as application
    where application.school_id = p_school_id
      and application.assigned_evaluator_id = p_evaluator_id
      and application.status not in (
        'HIRED'::public.application_status,
        'NOT_SELECTED'::public.application_status,
        'REJECTED'::public.application_status,
        'NOT_QUALIFIED'::public.application_status
      )
    having count(*) > 0;
  end if;
  return true;
end;
$$;
revoke all on function public.assign_school_evaluator(uuid, uuid) from public, anon;
grant execute on function public.assign_school_evaluator(uuid, uuid) to authenticated;

create or replace function public.reassign_application_evaluator(
  p_application_id uuid,
  p_evaluator_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare current_evaluator_id uuid; target_school_id uuid;
begin
  if not (select private.is_role('SUPER_ADMIN'::public.user_role)) then
    raise exception 'Super Administrator access is required.' using errcode = '42501';
  end if;
  select application.assigned_evaluator_id, application.school_id
  into current_evaluator_id, target_school_id
  from public.applications as application
  where application.id = p_application_id
    and application.status not in ('HIRED', 'NOT_SELECTED', 'REJECTED')
  for update;
  if not found then
    raise exception 'Application was not found.' using errcode = 'P0002';
  end if;
  if target_school_id is not null then
    raise exception 'School application assignments are managed from the HR school directory.'
      using errcode = '23514';
  end if;
  if p_evaluator_id is not null and not exists (
    select 1 from public.profile_roles as membership
    where membership.profile_id = p_evaluator_id
      and membership.role = 'EVALUATOR'::public.user_role
  ) then
    raise exception 'Choose an eligible evaluator.' using errcode = '22023';
  end if;
  if current_evaluator_id is not distinct from p_evaluator_id then return false; end if;
  perform set_config('app.assignment_source', 'ADMIN', true);
  update public.applications set assigned_evaluator_id = p_evaluator_id
  where id = p_application_id;
  if p_evaluator_id is not null then
    insert into public.notifications (user_id, type, title, body, link)
    select p_evaluator_id, 'APPLICATION_FOR_EVALUATION', 'Application assigned for evaluation',
      'Applicant ' || applicant.applicant_number || ' has been assigned to your review queue for '
        || job.title || '.',
      '/evaluator/applications/' || application.id::text
    from public.applications as application
    join public.applicants as applicant on applicant.id = application.applicant_id
    join public.job_postings as job on job.id = application.job_id
    where application.id = p_application_id;
  end if;
  return true;
end;
$$;

create or replace view public.v_admin_application_assignments
with (security_barrier = true)
as
select application.id as application_id, applicant.applicant_number,
  application.job_id, job.title as job_title,
  application.status as application_status, application.applied_at,
  application.assigned_evaluator_id, evaluator.email as assigned_evaluator_email
from public.applications as application
join public.applicants as applicant on applicant.id = application.applicant_id
join public.job_postings as job on job.id = application.job_id
left join public.profiles as evaluator on evaluator.id = application.assigned_evaluator_id
where (select private.is_role('SUPER_ADMIN'::public.user_role))
  and application.school_id is null
  and application.status not in ('HIRED', 'REJECTED');
revoke all on public.v_admin_application_assignments from public, anon, authenticated;
grant select on public.v_admin_application_assignments to authenticated;

create or replace view public.v_admin_evaluator_assignment_counts
with (security_barrier = true)
as
select evaluator.id as evaluator_id, evaluator.email as evaluator_email,
  count(application.id)::integer as assigned_count
from public.profiles as evaluator
join public.profile_roles as membership
  on membership.profile_id = evaluator.id
  and membership.role = 'EVALUATOR'::public.user_role
left join public.applications as application
  on application.assigned_evaluator_id = evaluator.id
  and application.school_id is null
  and application.status not in ('HIRED', 'REJECTED')
where (select private.is_role('SUPER_ADMIN'::public.user_role))
group by evaluator.id, evaluator.email;
revoke all on public.v_admin_evaluator_assignment_counts from public, anon, authenticated;
grant select on public.v_admin_evaluator_assignment_counts to authenticated;

create function public.record_application_document_authenticity_finding(
  p_application_id uuid,
  p_document_id uuid,
  p_finding text,
  p_remarks text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.is_role('EVALUATOR'::public.user_role))
    or not (select private.is_current_evaluator_assigned_to_application(p_application_id)) then
    raise exception 'This application is not assigned to you.' using errcode = '42501';
  end if;
  if p_finding is null or p_finding not in ('LEGITIMATE', 'CONCERN')
    or length(coalesce(p_remarks, '')) > 2000 then
    raise exception 'Choose a valid finding and keep remarks within 2,000 characters.'
      using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.applications as application
    join public.documents as document on document.applicant_id = application.applicant_id
    where application.id = p_application_id and document.id = p_document_id
  ) then
    raise exception 'The document is not part of this application.' using errcode = '23514';
  end if;
  insert into public.application_document_authenticity_reviews (
    application_id, document_id, evaluator_id, finding, remarks, reviewed_at
  ) values (
    p_application_id, p_document_id, (select auth.uid()), p_finding, nullif(btrim(p_remarks), ''), now()
  ) on conflict (application_id, document_id) do update
    set evaluator_id = excluded.evaluator_id,
        finding = excluded.finding,
        remarks = excluded.remarks,
        reviewed_at = excluded.reviewed_at;
  return true;
end;
$$;
revoke all on function public.record_application_document_authenticity_finding(uuid, uuid, text, text)
  from public, anon;
grant execute on function public.record_application_document_authenticity_finding(uuid, uuid, text, text)
  to authenticated;

create function private.application_has_verified_required_documents(p_application_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.applications as application
    where application.id = p_application_id
  ) and not exists (
    select 1
    from public.applications as application
    join public.document_types as required_type on required_type.is_required
    where application.id = p_application_id
      and private.effective_document_status(application.applicant_id, required_type.id)
        is distinct from 'VERIFIED'::public.document_status
  )
$$;
revoke all on function private.application_has_verified_required_documents(uuid)
  from public, anon, authenticated, service_role;

create function private.capture_application_qualification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare qualification_source text;
begin
  if new.status = 'QUALIFIED'::public.application_status
    and old.status is distinct from new.status then
    if not private.application_has_verified_required_documents(new.id) then
      raise exception 'All required documents must be verified before qualification.'
        using errcode = '23514';
    end if;
    qualification_source := current_setting('app.qualification_method', true);
    if coalesce(qualification_source, '') not in ('MANUAL', 'CRON') then
      qualification_source := 'MANUAL';
    end if;
    new.qualification_method := qualification_source;
    new.qualified_at := now();
    new.qualified_by := case when qualification_source = 'MANUAL' then (select auth.uid()) else null end;
  end if;
  return new;
end;
$$;
revoke all on function private.capture_application_qualification() from public, anon, authenticated;
create trigger applications_capture_qualification
before update of status on public.applications
for each row execute function private.capture_application_qualification();

create function private.qualify_ready_applications_daily()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare qualified_count integer;
begin
  perform set_config('app.qualification_method', 'CRON', true);
  with eligible as (
    select application.id
    from public.applications as application
    join public.job_posting_positions as job_position
      on job_position.job_id = application.job_id
      and job_position.position_id = application.position_id
    cross join lateral private.application_score_summary(application.id) as score_summary
    where application.status = 'ASSESSMENT_SCORED'::public.application_status
      and job_position.minimum_total_points is not null
      and score_summary.is_complete
      and score_summary.total_points >= job_position.minimum_total_points
      and private.application_has_verified_required_documents(application.id)
    order by application.applied_at, application.id
    for update of application skip locked
  )
  update public.applications as application
  set status = 'QUALIFIED'::public.application_status
  from eligible
  where application.id = eligible.id
    and application.status = 'ASSESSMENT_SCORED'::public.application_status;
  get diagnostics qualified_count = row_count;
  perform set_config('app.qualification_method', '', true);
  return qualified_count;
end;
$$;
revoke all on function private.qualify_ready_applications_daily()
  from public, anon, authenticated, service_role;

create or replace view public.v_hr_school_directory
with (security_barrier = true)
as
select school.id as school_id, school.iad, school.district, school.school_code,
  school.name, school.level, school.sector, school.latitude, school.longitude,
  school.coordinate_precision, school.is_active,
  assignment.evaluator_id, evaluator.email as evaluator_email
from public.schools as school
left join public.school_evaluator_assignments as assignment on assignment.school_id = school.id
left join public.profiles as evaluator on evaluator.id = assignment.evaluator_id
where (select private.is_role('HR'::public.user_role));
revoke all on public.v_hr_school_directory from public, anon;
grant select on public.v_hr_school_directory to authenticated;

create or replace view public.v_hr_school_evaluator_accounts
with (security_barrier = true)
as
select profile.id as evaluator_id, profile.email
from public.profiles as profile
join public.profile_roles as membership on membership.profile_id = profile.id
where membership.role = 'EVALUATOR'::public.user_role
  and (select private.is_role('HR'::public.user_role));
revoke all on public.v_hr_school_evaluator_accounts from public, anon;
grant select on public.v_hr_school_evaluator_accounts to authenticated;

create or replace view public.v_super_admin_evaluator_accounts
with (security_barrier = true)
as
select profile.id, profile.email
from public.profiles as profile
join public.profile_roles as membership on membership.profile_id = profile.id
where membership.role = 'EVALUATOR'::public.user_role
  and (select private.is_role('SUPER_ADMIN'::public.user_role));
revoke all on public.v_super_admin_evaluator_accounts from public, anon;
grant select on public.v_super_admin_evaluator_accounts to authenticated;

create or replace view public.v_super_admin_role_accounts
with (security_barrier = true)
as
select profile.id as profile_id, profile.email, profile.role as default_role,
  coalesce(array_agg(membership.role::text order by membership.role::text)
    filter (where membership.role is not null), '{}'::text[]) as roles
from public.profiles as profile
left join public.profile_roles as membership on membership.profile_id = profile.id
where (select private.is_role('SUPER_ADMIN'::public.user_role))
group by profile.id, profile.email, profile.role;
revoke all on public.v_super_admin_role_accounts from public, anon;
grant select on public.v_super_admin_role_accounts to authenticated;

create extension if not exists pg_cron with schema pg_catalog;
do $$
declare
  scheduler_timezone text := coalesce(current_setting('cron.timezone', true), 'GMT');
  existing_job_id bigint;
begin
  if scheduler_timezone not in ('GMT', 'UTC', 'Etc/UTC', 'Asia/Manila') then
    raise exception 'Unsupported cron timezone: %. Configure qualification for Philippine midnight before deploying.', scheduler_timezone;
  end if;
  select jobid into existing_job_id from cron.job
  where jobname = 'qualify-ready-applications-daily';
  if existing_job_id is not null then perform cron.unschedule(existing_job_id); end if;
  perform cron.schedule(
    'qualify-ready-applications-daily',
    case when scheduler_timezone = 'Asia/Manila' then '59 23 * * *' else '59 15 * * *' end,
    'select private.qualify_ready_applications_daily();'
  );
end;
$$;

notify pgrst, 'reload schema';
