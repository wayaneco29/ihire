begin;
do $test$
declare fixture_applicant_id uuid; applicant_profile_id uuid; pds_id uuid; hr_id uuid;
  non_teaching_type_id uuid; teaching_type_id uuid; division_position_id uuid; school_position_id uuid;
  division_profile_id uuid; school_profile_id uuid; job_id uuid; school_id uuid;
  extra_type_id uuid; document_type record; original_document_id uuid; replacement_document_id uuid;
  division_application_id uuid; school_application_id uuid; submitted_ids uuid[]; existing_version integer;
begin
  select applicant.id, applicant.profile_id, pds.id into fixture_applicant_id, applicant_profile_id, pds_id
  from public.applicants applicant join public.pds_versions pds on pds.applicant_id = applicant.id
  where pds.status = 'SUBMITTED' limit 1;
  select posting.hr_id into hr_id from public.job_postings posting limit 1;
  select id into non_teaching_type_id from public.application_type where name = 'non-teaching';
  select id into teaching_type_id from public.application_type where name = 'teaching';
  select id into school_id from public.schools where is_active limit 1;
  if fixture_applicant_id is null or hr_id is null or school_id is null then raise exception 'Local fixture prerequisites unavailable'; end if;

  insert into public.positions(title, application_type_id) values ('Phase 4 Division position', non_teaching_type_id)
    returning id into division_position_id;
  insert into public.positions(title, application_type_id) values ('Phase 4 School position', teaching_type_id)
    returning id into school_position_id;
  insert into public.position_weight_profiles(position_id, version, created_by)
    values (division_position_id, 1, hr_id) returning id into division_profile_id;
  insert into public.position_weight_profiles(position_id, version, created_by)
    values (school_position_id, 1, hr_id) returning id into school_profile_id;
  insert into public.document_types(name, is_required) values ('Phase 4 extra ' || gen_random_uuid()::text, false)
    returning id into extra_type_id;
  insert into public.non_teaching_position_requirements(position_id, qualification_notes, required_document_type_ids)
    values (division_position_id, 'Position specific qualification', array[extra_type_id]);
  insert into public.job_postings(title, description, slots, hr_id, status)
    values ('Phase 4 mixed vacancy', 'Applicant evidence fixture', 2, hr_id, 'DRAFT') returning id into job_id;
  insert into public.job_posting_positions(job_id, position_id, weight_profile_id, minimum_total_points)
    values (job_id, division_position_id, division_profile_id, 50), (job_id, school_position_id, school_profile_id, 50);
  update public.job_postings set status = 'OPEN' where id = job_id;
  perform set_config('request.jwt.claim.sub', applicant_profile_id::text, true);
  begin
    perform public.apply_to_job_positions_for_division(job_id, array[division_position_id]);
    raise exception 'Missing position document was accepted';
  exception when sqlstate 'P0001' then
    if sqlerrm not like 'Submit required document for review:%' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub', '', true);

  for document_type in select id from public.document_types where is_required or id = extra_type_id loop
    select coalesce(max(document.version), 0) + 1 into existing_version from public.documents document
      where document.applicant_id = fixture_applicant_id and document.document_type_id = document_type.id;
    insert into public.documents(applicant_id, document_type_id, version, status)
      values (fixture_applicant_id, document_type.id, existing_version, 'FOR_REVIEW')
      returning id into original_document_id;
  end loop;

  perform set_config('request.jwt.claim.sub', applicant_profile_id::text, true);
  submitted_ids := public.apply_to_job_positions_for_division(job_id, array[division_position_id]);
  division_application_id := submitted_ids[1];
  submitted_ids := public.apply_to_job_positions_for_school(job_id, school_id, array[school_position_id]);
  school_application_id := submitted_ids[1];
  if division_application_id = school_application_id then raise exception 'Applications merged across tracks'; end if;
  if (select assessment_destination from public.applications where id = division_application_id) <> 'DIVISION_OFFICE'
    or (select assessment_destination from public.applications where id = school_application_id) <> 'SCHOOL' then
    raise exception 'Application destinations were mixed'; end if;
  select document_id into original_document_id from public.application_document_evidence
    where application_id = division_application_id and document_type_id = extra_type_id;
  if original_document_id is null then raise exception 'Extra evidence was not captured'; end if;

  select coalesce(max(document.version), 0) + 1 into existing_version from public.documents document
    where document.applicant_id = fixture_applicant_id and document.document_type_id = extra_type_id;
  insert into public.documents(applicant_id, document_type_id, version, status)
    values (fixture_applicant_id, extra_type_id, existing_version, 'FOR_REVIEW')
    returning id into replacement_document_id;
  if (select document_id from public.application_document_evidence
    where application_id = division_application_id and document_type_id = extra_type_id) <> original_document_id then
    raise exception 'New upload silently changed prior application evidence'; end if;

  update public.applications set status = 'REJECTED', status_reason = 'Required document "Phase 4 extra" needs correction.'
    where id = division_application_id;
  if not exists (select 1 from public.notifications notification
    where notification.link = '/applicant/applications/' || division_application_id::text
      and notification.body like '%Division Office%'
      and notification.body like '%Phase 4 Division position%') then
    raise exception 'Status notification did not identify the division application'; end if;
  update public.applications set status = 'SUBMITTED', status_reason = null, applied_at = now() + interval '1 second'
    where id = division_application_id;
  if (select document_id from public.application_document_evidence
    where application_id = division_application_id and document_type_id = extra_type_id) <> replacement_document_id then
    raise exception 'Resubmission did not pin the replacement version'; end if;
  if (select count(*) from public.application_document_evidence where application_id = school_application_id) < 2 then
    raise exception 'Teaching application did not capture shared documents'; end if;
  raise notice 'Phase 4 mixed tracks and independent document evidence passed';
end;
$test$;
rollback;

