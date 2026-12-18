create table public.application_document_evidence (
  application_id uuid not null references public.applications(id) on delete cascade,
  document_type_id uuid not null references public.document_types(id) on delete restrict,
  document_id uuid not null references public.documents(id) on delete restrict,
  captured_at timestamptz not null default now(),
  primary key (application_id, document_type_id)
);
create index application_document_evidence_document_idx on public.application_document_evidence(document_id);
alter table public.application_document_evidence enable row level security;
revoke all on public.application_document_evidence from public, anon, authenticated;
grant select on public.application_document_evidence to authenticated;
create policy application_document_evidence_read on public.application_document_evidence
  for select to authenticated using (
    private.owns_application(application_id)
    or private.hr_owns_application(application_id)
    or private.can_assess_division_application(application_id)
  );

create function private.capture_application_document_evidence()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status <> 'SUBMITTED' then return new; end if;
  if tg_op = 'UPDATE' and new.applied_at is not distinct from old.applied_at then return new; end if;

  -- A resubmission replaces this application's evidence only. Other applications
  -- keep the document versions that were attached at their own submission.
  delete from public.application_document_evidence where application_id = new.id;
  insert into public.application_document_evidence(application_id, document_type_id, document_id)
  select new.id, required_type.id, selected_document.id
  from public.document_types required_type
  left join public.non_teaching_posting_requirements requirement
    on requirement.job_id = new.job_id and requirement.position_id = new.position_id
    and new.assessment_destination = 'DIVISION_OFFICE'
  join lateral (
    select document.id from public.documents document
    where document.applicant_id = new.applicant_id and document.document_type_id = required_type.id
      and document.status in ('FOR_REVIEW'::public.document_status, 'VERIFIED'::public.document_status)
    order by
      case when required_type.name in ('Transcript of Records', 'Diploma or Certificate of Graduation')
        and document.status = 'VERIFIED'::public.document_status then 0 else 1 end,
      document.version desc
    limit 1
  ) selected_document on true
  where required_type.is_required or required_type.id = any(coalesce(requirement.required_document_type_ids, '{}'::uuid[]));
  return new;
end;
$$;
revoke all on function private.capture_application_document_evidence() from public, anon, authenticated;
create trigger applications_capture_document_evidence
after insert or update of applied_at on public.applications
for each row execute function private.capture_application_document_evidence();

create or replace function public.apply_to_job_positions_for_division(p_job_id uuid, p_position_ids uuid[])
returns uuid[] language plpgsql security definer set search_path = '' as $$
declare target_applicant_id uuid; application_ids uuid[]; missing_document text;
begin
  if (select auth.uid()) is null or not private.is_role('APPLICANT'::public.user_role) then
    raise exception 'Only applicants can apply to a job.' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_position_ids), 0) = 0 then
    raise exception 'Select at least one position.' using errcode = '22023';
  end if;
  if exists (
    select 1 from unnest(p_position_ids) selected(position_id)
    left join public.job_posting_positions link on link.job_id = p_job_id and link.position_id = selected.position_id
    left join public.positions position on position.id = link.position_id
    left join public.application_type type on type.id = position.application_type_id
    where selected.position_id is null or link.position_id is null or type.name is distinct from 'non-teaching'
  ) then raise exception 'Choose only non-teaching positions in this posting.' using errcode = '22023'; end if;
  select applicant.id into target_applicant_id from public.applicants applicant
  where applicant.profile_id = (select auth.uid());
  if target_applicant_id is null then raise exception 'Applicant profile was not found.' using errcode = 'P0002'; end if;
  if exists (
    select 1 from unnest(p_position_ids) selected(position_id)
    left join public.non_teaching_posting_requirements requirement
      on requirement.job_id = p_job_id and requirement.position_id = selected.position_id
    where requirement.position_id is null
  ) then raise exception 'Position requirements are unavailable. Contact HR.' using errcode = '23514'; end if;

  select required_type.name into missing_document
  from unnest(p_position_ids) selected(position_id)
  join public.non_teaching_posting_requirements requirement
    on requirement.job_id = p_job_id and requirement.position_id = selected.position_id
  join public.document_types required_type on required_type.id = any(requirement.required_document_type_ids)
  where private.effective_document_status(target_applicant_id, required_type.id)
    not in ('FOR_REVIEW'::public.document_status, 'VERIFIED'::public.document_status)
    or private.effective_document_status(target_applicant_id, required_type.id) is null
  order by required_type.name limit 1;
  if missing_document is not null then
    raise exception 'Submit required document for review: %', missing_document using errcode = 'P0001';
  end if;

  perform set_config('app.division_office_submission', 'true', true);
  application_ids := public.apply_to_job_positions_with_review_status(p_job_id, p_position_ids);
  update public.applications application set assessment_destination = 'DIVISION_OFFICE', assigned_evaluator_id = null
  where application.id = any(application_ids) and application.applicant_id = target_applicant_id
    and application.school_id is null;
  perform set_config('app.division_office_submission', '', true);
  return application_ids;
end;
$$;
revoke all on function public.apply_to_job_positions_for_division(uuid, uuid[]) from public, anon;
grant execute on function public.apply_to_job_positions_for_division(uuid, uuid[]) to authenticated;

create or replace function public.notify_application_status_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare applicant_profile_id uuid; target_applicant_number text; target_job_title text;
  target_job_id uuid; target_hr_id uuid; target_position_label text;
begin
  if new.status is not distinct from old.status then return new; end if;
  select applicant.profile_id, applicant.applicant_number, job.title, job.id, job.hr_id,
    case when position.id is null then job.title else position.title || ' (' || type.name || ')' end
  into applicant_profile_id, target_applicant_number, target_job_title, target_job_id, target_hr_id, target_position_label
  from public.applicants applicant
  join public.job_postings job on job.id = new.job_id
  left join public.positions position on position.id = new.position_id
  left join public.application_type type on type.id = position.application_type_id
  where applicant.id = new.applicant_id;
  if applicant_profile_id is not null then
    insert into public.notifications(user_id, type, title, body, link)
    values (applicant_profile_id, 'APPLICATION_STATUS', 'Application status updated',
      target_position_label || ' — ' ||
      case when new.assessment_destination = 'DIVISION_OFFICE' then 'Division Office' else 'School assessment' end ||
      ': ' || replace(new.status::text, '_', ' ') || '.',
      '/applicant/applications/' || new.id::text);
  end if;
  if new.status = 'QUALIFIED' and target_hr_id is not null then
    insert into public.notifications(user_id, type, title, body, link)
    values (target_hr_id, 'APPLICANT_QUALIFIED', 'Applicant qualified',
      'Applicant ' || target_applicant_number || ' qualified for ' || target_position_label || ' in ' || target_job_title || '.',
      '/hr/postings/' || target_job_id::text);
  end if;
  return new;
end;
$$;
notify pgrst, 'reload schema';
