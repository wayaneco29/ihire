-- Shared transition for manual and scheduled submission. Only owner functions
-- may call this helper; it is deliberately not an applicant-facing RPC.
-- Monitor the named job using cron.job joined to cron.job_run_details on jobid.
-- Failed executions roll back; a later run includes all older eligible uploads.
create function private.submit_pending_documents(target_applicant_id uuid, cutoff timestamptz)
returns integer language plpgsql security invoker set search_path = '' as $$
declare submitted_count integer;
begin
  perform 1 from public.applicants where id = target_applicant_id for update;
  update public.documents as document
  set status = 'FOR_REVIEW'
  from public.document_types as document_type
  where document.applicant_id = target_applicant_id
    and document.document_type_id = document_type.id
    and document.status = 'PENDING'
    and document.uploaded_at < cutoff
    and (
      (document_type.name = 'Training and Seminar Certificates' and not exists (
        select 1 from public.documents as replacement
        where replacement.replaces_document_id = document.id
      ))
      or (document_type.name <> 'Training and Seminar Certificates' and document.version = (
        select max(latest.version) from public.documents as latest
        where latest.applicant_id = document.applicant_id
          and latest.document_type_id = document.document_type_id
      ))
    );
  get diagnostics submitted_count = row_count;
  return submitted_count;
end;
$$;
revoke all on function private.submit_pending_documents(uuid, timestamptz)
  from public, anon, authenticated, service_role;

create or replace function public.submit_applicant_documents_for_review()
returns integer language plpgsql security definer set search_path = '' as $$
declare target_applicant_id uuid; submitted_count integer;
begin
  if not (select private.is_role('APPLICANT'::public.user_role)) then
    raise exception 'Only applicants can submit documents for review.' using errcode = '42501';
  end if;
  select id into target_applicant_id from public.applicants
  where profile_id = (select auth.uid()) for update;
  if target_applicant_id is null then
    raise exception 'Applicant profile was not found.' using errcode = 'P0002';
  end if;
  submitted_count := private.submit_pending_documents(target_applicant_id, 'infinity'::timestamptz);
  if submitted_count > 0 then
    insert into public.notifications (user_id, type, title, body, link)
    select id, 'DOCUMENT_FOR_REVIEW', 'Documents ready for review',
      'An applicant submitted supporting documents for review.', '/document-reviewer/documents'
    from public.profiles where role = 'DOCUMENT_REVIEWER';
  end if;
  return submitted_count;
end;
$$;
revoke all on function public.submit_applicant_documents_for_review() from public, anon;
grant execute on function public.submit_applicant_documents_for_review() to authenticated;

create function private.submit_daily_pending_documents()
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  midnight_cutoff timestamptz := date_trunc('day', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila';
  applicant_id_to_submit uuid;
  submitted_count integer := 0;
begin
  for applicant_id_to_submit in
    select distinct applicant_id from public.documents
    where status = 'PENDING' and uploaded_at < midnight_cutoff
    order by applicant_id
  loop
    submitted_count := submitted_count + private.submit_pending_documents(applicant_id_to_submit, midnight_cutoff);
  end loop;
  if submitted_count > 0 then
    insert into public.notifications (user_id, type, title, body, link)
    select id, 'DOCUMENT_FOR_REVIEW', 'Daily documents ready for review',
      submitted_count::text || ' pending documents were automatically submitted for review.',
      '/document-reviewer/documents'
    from public.profiles where role = 'DOCUMENT_REVIEWER';
  end if;
  return submitted_count;
end;
$$;
revoke all on function private.submit_daily_pending_documents()
  from public, anon, authenticated, service_role;

-- Serialize inserts with manual/daily submission and link ordinary replacements
-- to their correction request before the existing verified-document guard runs.
create function private.prepare_automatic_document_submission()
returns trigger language plpgsql security definer set search_path = '' as $$
declare correction record;
begin
  perform 1 from public.applicants where id = new.applicant_id for update;
  if new.status <> 'PENDING' then return new; end if;
  select request.id, request.document_id, request.resubmission_due_at,
    request.resubmission_submitted_at, original.version
  into correction
  from public.document_reviews as request
  join public.documents as original on original.id = request.document_id
  join public.document_types as document_type on document_type.id = original.document_type_id
  where original.applicant_id = new.applicant_id
    and original.document_type_id = new.document_type_id
    and request.status = 'FOR_RESUBMISSION'
    and (document_type.name <> 'Training and Seminar Certificates'
      or original.id = new.replaces_document_id)
  order by request.reviewed_at desc, request.id desc
  limit 1 for update of request;
  if found and correction.resubmission_submitted_at is null
    and correction.resubmission_due_at >= clock_timestamp()
    and new.version > correction.version
    and (new.replaces_document_id is null or new.replaces_document_id = correction.document_id)
  then
    new.replaces_document_id := correction.document_id;
    new.status := 'FOR_REVIEW';
  end if;
  return new;
end;
$$;
revoke all on function private.prepare_automatic_document_submission()
  from public, anon, authenticated, service_role;
create trigger documents_auto_submission_before_insert
before insert on public.documents for each row
execute function private.prepare_automatic_document_submission();

-- Support insert-time submission as well as the existing manual status update.
create or replace function private.record_document_resubmission_submission()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  correction_request_id uuid;
  correction_due_at timestamptz;
  submission_time timestamptz;
begin
  if new.status = 'FOR_REVIEW'
    and (tg_op = 'INSERT' or old.status is distinct from new.status)
    and new.replaces_document_id is not null
  then
    select request.id, request.resubmission_due_at
    into correction_request_id, correction_due_at
    from public.document_reviews as request
    where request.document_id = new.replaces_document_id
      and request.status = 'FOR_RESUBMISSION'
      and request.resubmission_submitted_at is null
      and request.resubmission_due_at is not null
    order by request.reviewed_at desc, request.id desc
    limit 1 for update;
    submission_time := clock_timestamp();
    if correction_request_id is not null and correction_due_at >= submission_time then
      update public.document_reviews
      set resubmission_submitted_at = submission_time,
          resubmission_submitted_document_id = new.id
      where id = correction_request_id and resubmission_submitted_at is null
        and resubmission_due_at >= submission_time;
    end if;
    if tg_op = 'INSERT' then
      insert into public.notifications (user_id, type, title, body, link)
      select id, 'DOCUMENT_FOR_REVIEW', 'Corrected document ready for review',
        'An applicant uploaded a corrected document. It was automatically submitted for review.',
        '/document-reviewer/documents'
      from public.profiles where role = 'DOCUMENT_REVIEWER';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.record_document_resubmission_submission()
  from public, anon, authenticated, service_role;
create trigger document_record_resubmission_submission_after_insert
after insert on public.documents for each row
execute function private.record_document_resubmission_submission();

create index documents_pending_submission_idx
on public.documents (uploaded_at, applicant_id) where status = 'PENDING';

-- Do not change the global scheduler timezone: another deadline job uses it.
do $$
declare scheduler_timezone text := coalesce(current_setting('cron.timezone', true), 'GMT');
begin
  if scheduler_timezone not in ('GMT', 'UTC', 'Etc/UTC', 'Asia/Manila') then
    raise exception 'Unsupported cron timezone: %. Configure this job for Philippine midnight before deploying.', scheduler_timezone;
  end if;
  perform cron.schedule('submit-daily-pending-documents',
    case when scheduler_timezone = 'Asia/Manila' then '0 0 * * *' else '0 16 * * *' end,
    'select private.submit_daily_pending_documents();');
end;
$$;
