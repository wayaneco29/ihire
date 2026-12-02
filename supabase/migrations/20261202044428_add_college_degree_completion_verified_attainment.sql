alter table public.pds_education
  add column college_degree_completed boolean;

update public.pds_education
set college_degree_completed = (year_graduated is not null)
where level = 'COLLEGE'::public.education_level;

alter table public.pds_education
  add constraint pds_education_college_completion_matches_level
    check (
      (level = 'COLLEGE'::public.education_level
        and college_degree_completed is not null)
      or (level <> 'COLLEGE'::public.education_level
        and college_degree_completed is null)
    );

create or replace function private.derive_pds_education_qualification_level()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_degree_type text;
  v_qualification_level integer;
begin
  if new.level <> 'GRADUATE_STUDIES'::public.education_level then
    new.graduate_degree_type := null;
    new.graduate_degree_completed := null;
    new.graduate_units_earned := null;
  end if;

  if new.level = 'COLLEGE'::public.education_level
    and new.college_degree_completed is null
  then
    select source_education.college_degree_completed
    into new.college_degree_completed
    from public.pds_versions as target_pds
    join public.pds_versions as source_pds
      on source_pds.applicant_id = target_pds.applicant_id
      and source_pds.status = 'SUBMITTED'::public.pds_status
      and source_pds.version_no < target_pds.version_no
    join public.pds_education as source_education
      on source_education.pds_version_id = source_pds.id
      and source_education.level = new.level
      and source_education.sort_order = new.sort_order
    where target_pds.id = new.pds_version_id
    order by source_pds.version_no desc
    limit 1;

    if new.college_degree_completed is null then
      new.college_degree_completed := new.year_graduated is not null;
    end if;
  end if;

  if new.level <> 'COLLEGE'::public.education_level then
    new.college_degree_completed := null;
  end if;

  if new.level = 'GRADUATE_STUDIES'::public.education_level then
    v_degree_type := new.graduate_degree_type;

    if new.graduate_degree_completed is true then
      select qualification.qualification_level
      into v_qualification_level
      from public.education_levels as qualification
      where qualification.graduate_degree_type = v_degree_type
        and qualification.attainment_status = 'DEGREE_COMPLETED'
      limit 1;
    elsif new.graduate_degree_completed is false
      and new.graduate_units_earned is not null
    then
      select qualification.qualification_level
      into v_qualification_level
      from public.education_levels as qualification
      where qualification.graduate_degree_type = v_degree_type
        and qualification.attainment_status in (
          'UNITS_EARNED',
          'ACADEMIC_REQUIREMENTS'
        )
        and qualification.minimum_units <= new.graduate_units_earned
        and (
          qualification.maximum_units is null
          or qualification.maximum_units >= new.graduate_units_earned
        )
      order by qualification.minimum_units desc
      limit 1;

      if v_qualification_level is null then
        v_qualification_level := case v_degree_type
          when 'MASTERS' then 6
          when 'DOCTORATE' then 21
          else null
        end;
      end if;
    end if;
  else
    v_qualification_level := case
      when new.level = 'ELEMENTARY' and new.year_graduated is not null then 2
      when new.level = 'ELEMENTARY' then 1
      when new.level = 'SECONDARY' and new.year_graduated is not null then 4
      when new.level = 'SECONDARY' then 3
      when new.level = 'COLLEGE' and new.college_degree_completed is true then 6
      when new.level = 'COLLEGE'
        and new.period_from is not null
        and new.period_to - new.period_from >= 4 then 5
      else null
    end;
  end if;

  new.qualification_level := v_qualification_level;
  return new;
end;
$$;

create or replace function private.has_pending_linked_tor(
  target_pds_version_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.pds_education as education
    cross join lateral (
      select document.status
      from public.documents as document
      join public.document_types as document_type
        on document_type.id = document.document_type_id
      where document.pds_education_id = education.id
        and document_type.name = 'Transcript of Records'
      order by document.version desc, document.uploaded_at desc
      limit 1
    ) as latest_tor
    where education.pds_version_id = target_pds_version_id
      and latest_tor.status is distinct from 'VERIFIED'::public.document_status
  )
$$;

revoke all on function private.has_pending_linked_tor(uuid)
  from public, anon, authenticated, service_role;

create or replace function private.sync_applicant_qualification_level_on_pds_submit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_qualification_level integer;
begin
  if not exists (
    select 1
    from public.applicants as applicant
    where applicant.id = new.applicant_id
      and applicant.profile_id = (select auth.uid())
  ) then
    raise exception 'Applicants may only submit their own PDS.'
      using errcode = '42501';
  end if;

  if (select private.has_pending_linked_tor(new.id)) then
    return new;
  end if;

  select max(education.qualification_level)
  into target_qualification_level
  from public.pds_education as education
  where education.pds_version_id = new.id;

  update public.applicants
  set qualification_level = target_qualification_level
  where id = new.applicant_id;

  return new;
end;
$$;

create or replace function private.sync_applicant_qualification_after_tor_verification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_pds_version_id uuid;
  target_qualification_level integer;
begin
  if old.status = 'VERIFIED'::public.document_status
    or new.status <> 'VERIFIED'::public.document_status
    or not exists (
      select 1
      from public.document_types as document_type
      where document_type.id = new.document_type_id
        and document_type.name = 'Transcript of Records'
    )
  then
    return new;
  end if;

  select pds.id
  into target_pds_version_id
  from public.pds_versions as pds
  where pds.applicant_id = new.applicant_id
    and pds.status = 'SUBMITTED'::public.pds_status
  order by pds.version_no desc
  limit 1;

  if target_pds_version_id is null
    or (select private.has_pending_linked_tor(target_pds_version_id))
  then
    return new;
  end if;

  select max(education.qualification_level)
  into target_qualification_level
  from public.pds_education as education
  where education.pds_version_id = target_pds_version_id;

  update public.applicants
  set qualification_level = target_qualification_level
  where id = new.applicant_id;

  return new;
end;
$$;

revoke all on function private.sync_applicant_qualification_after_tor_verification()
  from public, anon, authenticated, service_role;

create trigger documents_sync_qualification_after_tor_verified
after update of status on public.documents
for each row
when (
  old.status is distinct from new.status
  and new.status = 'VERIFIED'::public.document_status
)
execute function private.sync_applicant_qualification_after_tor_verification();

create or replace function private.relink_documents_after_pds_education_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  source_education_id uuid;
  target_applicant_id uuid;
begin
  select target_pds.applicant_id, source_education.id
  into target_applicant_id, source_education_id
  from public.pds_versions as target_pds
  join public.pds_versions as source_pds
    on source_pds.applicant_id = target_pds.applicant_id
    and source_pds.status = 'SUBMITTED'::public.pds_status
    and source_pds.version_no < target_pds.version_no
  join public.pds_education as source_education
    on source_education.pds_version_id = source_pds.id
    and source_education.level = new.level
    and source_education.sort_order = new.sort_order
    and source_education.school_name is not distinct from new.school_name
    and source_education.degree_course is not distinct from new.degree_course
    and source_education.period_from is not distinct from new.period_from
    and source_education.period_to is not distinct from new.period_to
    and source_education.highest_level_units_earned
      is not distinct from new.highest_level_units_earned
    and source_education.year_graduated is not distinct from new.year_graduated
    and source_education.honors_received is not distinct from new.honors_received
    and source_education.graduate_degree_type
      is not distinct from new.graduate_degree_type
    and source_education.graduate_degree_completed
      is not distinct from new.graduate_degree_completed
    and source_education.graduate_units_earned
      is not distinct from new.graduate_units_earned
    and source_education.college_degree_completed
      is not distinct from new.college_degree_completed
  where target_pds.id = new.pds_version_id
    and target_pds.status = 'DRAFT'::public.pds_status
  order by source_pds.version_no desc
  limit 1;

  if source_education_id is not null then
    update public.documents as document
    set pds_education_id = new.id
    where document.applicant_id = target_applicant_id
      and document.pds_education_id = source_education_id;
  end if;

  return new;
end;
$$;

revoke all on function private.relink_documents_after_pds_education_insert()
  from public, anon, authenticated, service_role;

create trigger pds_education_relink_documents_after_clone_insert
after insert on public.pds_education
for each row
execute function private.relink_documents_after_pds_education_insert();

create or replace view public.v_anonymized_education
with (security_barrier = true)
as
select
  authorized.application_id,
  education.id as education_id,
  education.level::text as level,
  education.school_name,
  education.degree_course,
  education.period_from,
  education.period_to,
  education.highest_level_units_earned,
  education.year_graduated,
  education.honors_received,
  education.sort_order,
  education.qualification_level,
  qualification.description as qualification_description,
  education.graduate_degree_type,
  education.graduate_degree_completed,
  education.graduate_units_earned,
  education.college_degree_completed
from private.authorized_anonymized_applications as authorized
join public.pds_education as education
  on education.pds_version_id = authorized.pds_version_id
left join public.education_levels as qualification
  on qualification.qualification_level = education.qualification_level;
