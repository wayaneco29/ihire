-- Allow verified TORs and diplomas to be superseded by reviewed versions while
-- keeping the last approved version effective until its replacement is verified.

create or replace function private.prevent_verified_document_replacement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_type_name text;
  latest_status public.document_status;
  latest_version integer;
begin
  select document_type.name
  into target_type_name
  from public.document_types as document_type
  where document_type.id = new.document_type_id;

  if target_type_name = 'Training and Seminar Certificates' then
    if new.replaces_document_id is not null and exists (
      select 1
      from public.documents as previous
      where previous.id = new.replaces_document_id
        and previous.applicant_id = new.applicant_id
        and previous.document_type_id = new.document_type_id
        and previous.status = 'VERIFIED'
    ) then
      raise exception 'Verified documents are locked and cannot be replaced.'
        using errcode = '42501';
    end if;
    return new;
  end if;

  if target_type_name in (
    'Transcript of Records',
    'Diploma or Certificate of Graduation'
  ) then
    select max(document.version)
    into latest_version
    from public.documents as document
    where document.applicant_id = new.applicant_id
      and document.document_type_id = new.document_type_id;

    if latest_version is not null and new.version <= latest_version then
      raise exception 'A replacement document must use a newer version.'
        using errcode = '23514';
    end if;

    return new;
  end if;

  select document.status
  into latest_status
  from public.documents as document
  where document.applicant_id = new.applicant_id
    and document.document_type_id = new.document_type_id
  order by document.version desc
  limit 1;

  if latest_status = 'VERIFIED' then
    raise exception 'Verified documents are locked. Request resubmission before uploading a replacement.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create or replace function private.effective_document_status(
  target_applicant_id uuid,
  target_document_type_id uuid
)
returns public.document_status
language sql
stable
security invoker
set search_path = ''
as $$
  select document.status
  from public.documents as document
  join public.document_types as document_type
    on document_type.id = document.document_type_id
  where document.applicant_id = target_applicant_id
    and document.document_type_id = target_document_type_id
  order by
    case
      when document_type.name in (
        'Transcript of Records',
        'Diploma or Certificate of Graduation'
      ) and document.status = 'VERIFIED'::public.document_status
        then 0
      else 1
    end,
    document.version desc
  limit 1
$$;

revoke all on function private.effective_document_status(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.effective_document_status(uuid, uuid)
  to authenticated, service_role;

create or replace view public.v_applicant_document_status
with (security_barrier = true, security_invoker = true)
as
with effective_documents as (
  select
    applicant.id as applicant_id,
    document_type.id as document_type_id,
    private.effective_document_status(
      applicant.id,
      document_type.id
    ) as status
  from public.applicants as applicant
  cross join public.document_types as document_type
  where document_type.is_required
), summary as (
  select
    applicant.id as applicant_id,
    count(document_type.id)::integer as required_document_count,
    count(effective_documents.status)::integer as uploaded_required_count,
    count(*) filter (where effective_documents.status = 'VERIFIED')::integer
      as verified_required_count,
    count(*) filter (
      where effective_documents.status in ('REJECTED', 'FOR_RESUBMISSION')
    )::integer as resubmission_required_count,
    count(*) filter (where effective_documents.status = 'PENDING')::integer
      as pending_required_count
  from public.applicants as applicant
  left join public.document_types as document_type
    on document_type.is_required
  left join effective_documents
    on effective_documents.applicant_id = applicant.id
    and effective_documents.document_type_id = document_type.id
  group by applicant.id
)
select
  summary.applicant_id,
  case
    when summary.required_document_count = 0
      or summary.uploaded_required_count < summary.required_document_count
      then 'INCOMPLETE'::public.document_package_status
    when summary.resubmission_required_count > 0
      then 'NEEDS_RESUBMISSION'::public.document_package_status
    when summary.verified_required_count = summary.required_document_count
      then 'APPROVED'::public.document_package_status
    when summary.pending_required_count > 0
      then 'PENDING'::public.document_package_status
    else 'FOR_REVIEW'::public.document_package_status
  end as status,
  summary.required_document_count,
  summary.verified_required_count
from summary
where (select private.is_role('APPLICANT'::public.user_role))
  and (select private.owns_applicant(summary.applicant_id));

revoke all on public.v_applicant_document_status from public, anon;
grant select on public.v_applicant_document_status to authenticated;

create or replace function public.apply_to_job_positions_with_review_status(
  p_job_id uuid,
  p_position_ids uuid[]
)
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_applicant_id uuid;
  target_pds_id uuid;
  target_hr_id uuid;
  target_job_title text;
  target_position_title text;
  target_evaluator_id uuid;
  selected_position_id uuid;
  existing_application_id uuid;
  existing_application_status text;
  existing_status_reason text;
  new_application_id uuid;
  target_applicant_number text;
  application_ids uuid[] := array[]::uuid[];
  is_resubmission boolean;
begin
  if not (select private.is_role('APPLICANT'::public.user_role)) then
    raise exception 'Only applicants can apply to a job.' using errcode = '42501';
  end if;

  if coalesce(cardinality(p_position_ids), 0) = 0 then
    raise exception 'Select at least one position.' using errcode = '22023';
  end if;

  if exists (
    select 1
    from unnest(p_position_ids) as selected(position_id)
    where selected.position_id is null
  ) or cardinality(p_position_ids) <> (
    select count(distinct selected.position_id)
    from unnest(p_position_ids) as selected(position_id)
  ) then
    raise exception 'Choose each position only once.' using errcode = '22023';
  end if;

  select applicant.id, applicant.applicant_number
  into target_applicant_id, target_applicant_number
  from public.applicants as applicant
  where applicant.profile_id = (select auth.uid())
  for update;

  if target_applicant_id is null then
    raise exception 'Applicant profile was not found.' using errcode = 'P0002';
  end if;

  select job.hr_id, job.title
  into target_hr_id, target_job_title
  from public.job_postings as job
  where job.id = p_job_id
    and job.status = 'OPEN'
    and (job.deadline is null or job.deadline > now())
  for share;

  if target_hr_id is null then
    raise exception 'The job is not open for applications.' using errcode = 'P0002';
  end if;

  if exists (
    select 1
    from unnest(p_position_ids) as selected(position_id)
    where not exists (
      select 1
      from public.job_posting_positions as job_position
      join public.positions as position
        on position.id = job_position.position_id
      where job_position.job_id = p_job_id
        and job_position.position_id = selected.position_id
    )
  ) then
    raise exception 'Choose positions included in this job posting.'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from public.applications as application
    where application.job_id = p_job_id
      and application.applicant_id = target_applicant_id
      and application.position_id is null
  ) then
    raise exception 'This posting has an existing application without a recorded position.'
      using errcode = '22023';
  end if;

  select pds.id
  into target_pds_id
  from public.pds_versions as pds
  where pds.applicant_id = target_applicant_id
    and pds.status = 'SUBMITTED'
  order by pds.version_no desc
  limit 1;

  if target_pds_id is null then
    raise exception 'Submit a PDS before applying.' using errcode = 'P0001';
  end if;

  if not exists (
    select 1
    from public.document_types as required_type
    where required_type.is_required
  ) or exists (
    select 1
    from public.document_types as required_type
    left join lateral (
      select private.effective_document_status(
        target_applicant_id,
        required_type.id
      ) as status
    ) as effective_document on true
    where required_type.is_required
      and effective_document.status is distinct from 'FOR_REVIEW'::public.document_status
      and effective_document.status is distinct from 'VERIFIED'::public.document_status
  ) then
    raise exception 'All required documents must be submitted for review before applying.'
      using errcode = 'P0001';
  end if;

  foreach selected_position_id in array p_position_ids loop
    select position.title
    into target_position_title
    from public.job_posting_positions as job_position
    join public.positions as position
      on position.id = job_position.position_id
    where job_position.job_id = p_job_id
      and job_position.position_id = selected_position_id;

    existing_application_id := null;
    existing_application_status := null;
    existing_status_reason := null;
    target_evaluator_id := null;

    select
      application.id,
      application.status::text,
      application.status_reason,
      application.assigned_evaluator_id
    into
      existing_application_id,
      existing_application_status,
      existing_status_reason,
      target_evaluator_id
    from public.applications as application
    where application.job_id = p_job_id
      and application.applicant_id = target_applicant_id
      and application.position_id = selected_position_id
    for update;

    is_resubmission := existing_application_id is not null
      and existing_application_status = 'REJECTED'
      and left(
        coalesce(existing_status_reason, ''),
        char_length('Required document "')
      ) = 'Required document "';

    if existing_application_id is not null and not is_resubmission then
      application_ids := array_append(application_ids, existing_application_id);
      continue;
    end if;

    if is_resubmission then
      update public.document_reviews as request
      set resubmission_submitted_at = now(),
          resubmission_submitted_document_id = latest_document.id
      from public.documents as original
      join public.document_types as required_type
        on required_type.id = original.document_type_id
      join lateral (
        select replacement.id, replacement.uploaded_at, replacement.status
        from public.documents as replacement
        where replacement.applicant_id = target_applicant_id
          and replacement.document_type_id = required_type.id
        order by replacement.version desc
        limit 1
      ) as latest_document on true
      where request.document_id = original.id
        and original.applicant_id = target_applicant_id
        and required_type.is_required
        and request.status = 'FOR_RESUBMISSION'
        and request.resubmission_submitted_at is null
        and latest_document.uploaded_at >= request.reviewed_at
        and latest_document.status in (
          'FOR_REVIEW'::public.document_status,
          'VERIFIED'::public.document_status
        );

      update public.applications as application
      set pds_version_id = target_pds_id,
          status = 'SUBMITTED'::public.application_status,
          status_reason = null,
          applied_at = now(),
          scheduled_assessment_at = null
      where application.id = existing_application_id;

      new_application_id := existing_application_id;
    else
      insert into public.applications (
        job_id, applicant_id, position_id, pds_version_id, status
      )
      values (
        p_job_id,
        target_applicant_id,
        selected_position_id,
        target_pds_id,
        'SUBMITTED'
      )
      returning id, assigned_evaluator_id
      into new_application_id, target_evaluator_id;
    end if;

    insert into public.notifications (user_id, type, title, body, link)
    values (
      target_hr_id,
      'APPLICATION_SUBMITTED',
      case when is_resubmission then 'Application resubmitted' else 'New application received' end,
      'Applicant ' || target_applicant_number
        || case when is_resubmission then ' resubmitted for ' else ' applied for ' end
        || target_position_title || ' in ' || target_job_title || '.',
      '/hr/applications/' || new_application_id::text
    );

    if target_evaluator_id is not null then
      insert into public.notifications (user_id, type, title, body, link)
      values (
        target_evaluator_id,
        'APPLICATION_FOR_EVALUATION',
        case when is_resubmission then 'Application resubmitted for evaluation' else 'Application assigned for evaluation' end,
        'Applicant ' || target_applicant_number
          || case when is_resubmission then ' resubmitted for ' else ' applied for ' end
          || target_position_title || ' in ' || target_job_title || '.',
        '/evaluator/applications/' || new_application_id::text
      );
    else
      insert into public.notifications (user_id, type, title, body, link)
      select
        profile.id,
        'APPLICATION_UNASSIGNED',
        'Application needs evaluator assignment',
        'Applicant ' || target_applicant_number
          || case when is_resubmission then ' resubmitted for ' else ' applied for ' end
          || target_position_title || ' in ' || target_job_title
          || ', but no evaluator is currently available.',
        '/admin/assignments'
      from public.profiles as profile
      where profile.role = 'ADMIN';
    end if;

    application_ids := array_append(application_ids, new_application_id);
  end loop;

  return application_ids;
end;
$$;

revoke all on function public.apply_to_job_positions_with_review_status(uuid, uuid[])
  from public, anon;
grant execute on function public.apply_to_job_positions_with_review_status(uuid, uuid[])
  to authenticated;

create or replace function private.prepare_document_resubmission_window()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'FOR_RESUBMISSION' then
    new.reviewed_at := coalesce(new.reviewed_at, now());
    new.resubmission_due_at := case when exists (
      select 1
      from public.documents as document
      join public.document_types as document_type
        on document_type.id = document.document_type_id
      join public.applications as application
        on application.applicant_id = document.applicant_id
      where document.id = new.document_id
        and document_type.is_required
        and application.status::text not in (
          'HIRED', 'NOT_SELECTED', 'NOT_QUALIFIED', 'REJECTED'
        )
        and private.effective_document_status(
          document.applicant_id,
          document.document_type_id
        ) is distinct from 'VERIFIED'::public.document_status
    ) then now() + interval '5 days' else null end;
    new.resubmission_submitted_at := null;
    new.resubmission_submitted_document_id := null;
  else
    new.resubmission_due_at := null;
    new.resubmission_submitted_at := null;
    new.resubmission_submitted_document_id := null;
  end if;
  return new;
end;
$$;

create or replace function public.notify_document_resubmission_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_user_id uuid;
  target_document_name text;
  active_verified_version integer;
  message_body text;
begin
  if new.status <> 'FOR_RESUBMISSION' then
    return new;
  end if;

  select
    applicant.profile_id,
    document_type.name,
    active_document.version
  into target_user_id, target_document_name, active_verified_version
  from public.documents as document
  join public.applicants as applicant
    on applicant.id = document.applicant_id
  join public.document_types as document_type
    on document_type.id = document.document_type_id
  left join lateral (
    select verified.version
    from public.documents as verified
    where verified.applicant_id = document.applicant_id
      and verified.document_type_id = document.document_type_id
      and document_type.name in (
        'Transcript of Records',
        'Diploma or Certificate of Graduation'
      )
      and verified.id <> document.id
      and verified.status = 'VERIFIED'::public.document_status
    order by verified.version desc
    limit 1
  ) as active_document on true
  where document.id = new.document_id;

  if active_verified_version is not null then
    message_body := target_document_name
      || ' update needs a corrected version. Previously verified version '
      || active_verified_version::text
      || ' remains active until a replacement is approved.';
  else
    message_body := target_document_name || ' needs a corrected version.'
      || case when new.resubmission_due_at is not null then
        ' Submit it for review by '
        || to_char(new.resubmission_due_at at time zone 'Asia/Manila', 'Mon DD, YYYY HH12:MI AM')
        || ' (Philippine time).'
      else ' Upload a corrected copy before applying.' end;
  end if;

  if target_user_id is not null then
    insert into public.notifications (user_id, type, title, body, link)
    values (
      target_user_id,
      'DOCUMENT_STATUS',
      'Document correction requested',
      message_body,
      '/applicant/documents'
    );
  end if;
  return new;
end;
$$;

create or replace view public.v_applicant_document_resubmissions
with (security_barrier = true, security_invoker = true)
as
with latest_requests as (
  select distinct on (original.applicant_id, original.document_type_id)
    applicant.id as applicant_id,
    document_type.id as document_type_id,
    document_type.name as document_type_name,
    request.id as request_id,
    request.document_id,
    request.reviewed_at as requested_at,
    request.resubmission_due_at as due_at,
    request.resubmission_submitted_at,
    request.resubmission_submitted_document_id
  from public.document_reviews as request
  join public.documents as original
    on original.id = request.document_id
  join public.applicants as applicant
    on applicant.id = original.applicant_id
  join public.document_types as document_type
    on document_type.id = original.document_type_id
  where request.status = 'FOR_RESUBMISSION'
    and document_type.is_required
  order by
    original.applicant_id,
    original.document_type_id,
    request.reviewed_at desc,
    request.id desc
)
select
  latest_requests.applicant_id,
  latest_requests.document_type_id,
  latest_requests.document_type_name,
  latest_requests.request_id,
  latest_requests.document_id,
  latest_requests.requested_at,
  latest_requests.due_at,
  latest_requests.resubmission_submitted_at,
  latest_requests.resubmission_submitted_document_id
from latest_requests
where (select private.is_role('APPLICANT'::public.user_role))
  and (select private.owns_applicant(latest_requests.applicant_id))
  and private.effective_document_status(
    latest_requests.applicant_id,
    latest_requests.document_type_id
  ) is distinct from 'VERIFIED'::public.document_status
  and (
    latest_requests.resubmission_submitted_document_id is null
    or exists (
      select 1
      from public.documents as replacement
      where replacement.id = latest_requests.resubmission_submitted_document_id
        and replacement.status <> 'VERIFIED'::public.document_status
    )
  );

revoke all on public.v_applicant_document_resubmissions from public, anon;
grant select on public.v_applicant_document_resubmissions to authenticated;

create or replace function private.expire_due_document_resubmissions()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  overdue_request record;
  rejected_count integer;
  total_rejected integer := 0;
begin
  for overdue_request in
    select
      request.id,
      original.applicant_id,
      document_type.id as document_type_id,
      document_type.name as document_type_name,
      request.resubmission_due_at
    from public.document_reviews as request
    join public.documents as original
      on original.id = request.document_id
    join public.document_types as document_type
      on document_type.id = original.document_type_id
    where request.status = 'FOR_RESUBMISSION'
      and document_type.is_required
      and request.resubmission_submitted_at is null
      and request.resubmission_due_at <= now()
      and private.effective_document_status(
        original.applicant_id,
        original.document_type_id
      ) is distinct from 'VERIFIED'::public.document_status
      and exists (
        select 1
        from public.applications as application
        where application.applicant_id = original.applicant_id
          and application.status::text not in (
            'HIRED', 'NOT_SELECTED', 'NOT_QUALIFIED', 'REJECTED'
          )
      )
      and not exists (
        select 1
        from public.document_reviews as newer_request
        join public.documents as newer_document
          on newer_document.id = newer_request.document_id
        where newer_document.applicant_id = original.applicant_id
          and newer_document.document_type_id = original.document_type_id
          and newer_request.status = 'FOR_RESUBMISSION'
          and (newer_request.reviewed_at, newer_request.id)
            > (request.reviewed_at, request.id)
      )
    order by request.resubmission_due_at
    for update of request skip locked
  loop
    update public.applications as application
    set status = 'REJECTED'::public.application_status,
        status_reason = 'Required document "' || overdue_request.document_type_name
          || '" was not submitted for review by '
          || to_char(
            overdue_request.resubmission_due_at at time zone 'Asia/Manila',
            'Mon DD, YYYY HH12:MI AM'
          ) || ' Philippine time.'
    where application.applicant_id = overdue_request.applicant_id
      and application.status::text not in (
        'HIRED', 'NOT_SELECTED', 'NOT_QUALIFIED', 'REJECTED'
      );
    get diagnostics rejected_count = row_count;
    total_rejected := total_rejected + rejected_count;
  end loop;
  return total_rejected;
end;
$$;

revoke all on function private.expire_due_document_resubmissions()
  from public, anon, authenticated;

create or replace function private.posting_hiring_readiness(p_job_id uuid)
returns table (
  intake_closed boolean,
  pending_applications integer,
  pending_required_documents integer,
  pending_document_corrections integer,
  hired_count integer,
  slot_count integer,
  can_hire boolean
)
language sql
security definer
set search_path = ''
as $$
  with posting as (
    select job.id, job.status, job.deadline, job.slots
    from public.job_postings as job
    where job.id = p_job_id
  ), counts as (
    select
      (
        select count(*)::integer
        from public.applications as application
        where application.job_id = posting.id
          and application.status::text not in (
            'QUALIFIED', 'HIRED', 'NOT_SELECTED', 'NOT_QUALIFIED', 'REJECTED'
          )
      ) as pending_applications,
      (
        select count(*)::integer
        from public.applications as application
        cross join public.document_types as required_type
        where application.job_id = posting.id
          and application.status::text not in (
            'HIRED', 'NOT_SELECTED', 'NOT_QUALIFIED', 'REJECTED'
          )
          and required_type.is_required
          and private.effective_document_status(
            application.applicant_id,
            required_type.id
          ) is distinct from 'VERIFIED'::public.document_status
      ) as pending_required_documents,
      (
        select count(*)::integer
        from public.document_reviews as request
        join public.documents as original
          on original.id = request.document_id
        join public.document_types as required_type
          on required_type.id = original.document_type_id
        where request.status = 'FOR_RESUBMISSION'
          and required_type.is_required
          and request.resubmission_submitted_at is null
          and private.effective_document_status(
            original.applicant_id,
            original.document_type_id
          ) is distinct from 'VERIFIED'::public.document_status
          and exists (
            select 1
            from public.applications as application
            where application.job_id = posting.id
              and application.applicant_id = original.applicant_id
              and application.status::text not in (
                'HIRED', 'NOT_SELECTED', 'NOT_QUALIFIED', 'REJECTED'
              )
          )
          and not exists (
            select 1
            from public.document_reviews as newer_request
            join public.documents as newer_document
              on newer_document.id = newer_request.document_id
            where newer_document.applicant_id = original.applicant_id
              and newer_document.document_type_id = original.document_type_id
              and newer_request.status = 'FOR_RESUBMISSION'
              and (newer_request.reviewed_at, newer_request.id)
                > (request.reviewed_at, request.id)
          )
      ) as pending_document_corrections,
      (
        select count(*)::integer
        from public.applications as application
        where application.job_id = posting.id
          and application.status = 'HIRED'::public.application_status
      ) as hired_count
    from posting
  )
  select
    (posting.status = 'CLOSED' or coalesce(posting.deadline <= now(), false)) as intake_closed,
    counts.pending_applications,
    counts.pending_required_documents,
    counts.pending_document_corrections,
    counts.hired_count,
    posting.slots as slot_count,
    (
      (posting.status = 'CLOSED' or coalesce(posting.deadline <= now(), false))
      and counts.pending_applications = 0
      and counts.pending_required_documents = 0
      and counts.pending_document_corrections = 0
      and counts.hired_count < posting.slots
    ) as can_hire
  from posting cross join counts;
$$;
