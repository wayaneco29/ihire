alter table public.application_document_authenticity_reviews
  drop constraint if exists application_document_authenticity_reviews_finding_check;

update public.application_document_authenticity_reviews
set finding = 'NEEDS_CLOSER_LOOK'
where finding = 'CONCERN';

alter table public.application_document_authenticity_reviews
  add constraint application_document_authenticity_reviews_finding_check
  check (finding in ('LEGITIMATE', 'NEEDS_CLOSER_LOOK', 'NOT_LEGITIMATE'));

create or replace function public.record_application_document_authenticity_finding(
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
  if not (select private.application_evaluation_schedule_is_set(p_application_id)) then
    raise exception 'HR must set the evaluation schedule for this job posting before an evaluator can act.' using errcode = '42501';
  end if;
  if p_finding is null or p_finding not in ('LEGITIMATE', 'NEEDS_CLOSER_LOOK', 'NOT_LEGITIMATE')
    or length(coalesce(p_remarks, '')) > 2000 then
    raise exception 'Choose a valid finding and keep remarks within 2,000 characters.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.applications application
    join public.documents document on document.applicant_id = application.applicant_id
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
