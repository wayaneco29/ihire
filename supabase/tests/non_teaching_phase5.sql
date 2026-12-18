begin;
do $test$
declare fixture_applicant_id uuid; applicant_profile_id uuid; pds_id uuid;
  hr_id uuid; lead_id uuid; sds_id uuid; non_teaching_type_id uuid; fixture_position_id uuid;
  fixture_profile_id uuid; job_id uuid; fixture_application_id uuid; extra_type_id uuid;
  original_extra_id uuid; replacement_extra_id uuid; rules jsonb;
  score_item record; required_type record; next_version integer; car jsonb; case_data jsonb; readiness record;
  pinned_document_id uuid;
begin
  select applicant.id, applicant.profile_id, pds.id
    into fixture_applicant_id, applicant_profile_id, pds_id
  from public.applicants applicant join public.pds_versions pds on pds.applicant_id = applicant.id
  where pds.status = 'SUBMITTED' limit 1;
  select posting.hr_id into hr_id from public.job_postings posting limit 1;
  select profile.id into lead_id from public.profiles profile
    where profile.id not in (hr_id, applicant_profile_id) limit 1;
  select id into non_teaching_type_id from public.application_type where name = 'non-teaching';
  if fixture_applicant_id is null or hr_id is null or lead_id is null then
    raise exception 'Local Phase 5 prerequisites unavailable'; end if;
  insert into public.profile_roles(profile_id, role) values
    (hr_id, 'DIVISION_ASSESSOR'), (lead_id, 'DIVISION_ASSESSOR') on conflict do nothing;
  update public.profiles set is_active = true where id in (hr_id, lead_id);
  insert into public.positions(title, application_type_id)
    values ('Phase 5 division scorer fixture', non_teaching_type_id) returning id into fixture_position_id;
  select jsonb_agg(jsonb_build_object('criterion_id', configured.id, 'points',
    case configured.criterion_key when 'EDUCATION' then 5 when 'TRAINING' then 10
      when 'EXPERIENCE' then 15 when 'PERFORMANCE' then 20 when 'ACCOMPLISHMENTS' then 10
      when 'APPLICATION_OF_EDUCATION' then 10 when 'APPLICATION_OF_LEARNING' then 10
      when 'POTENTIAL' then 20 else 0 end, 'minimum_level', null, 'bands', '[]'::jsonb))
    into rules from public.position_criteria configured where configured.position_id = fixture_position_id;
  perform set_config('request.jwt.claim.sub', hr_id::text, true);
  fixture_profile_id := private.create_scoring_profile(fixture_position_id, rules, true);
  insert into public.document_types(name, is_required)
    values ('Phase 5 extra ' || gen_random_uuid()::text, false) returning id into extra_type_id;
  insert into public.non_teaching_position_requirements(position_id, qualification_notes, required_document_type_ids)
    values (fixture_position_id, 'Phase 5 manual assessment guidance', array[extra_type_id]);
  insert into public.job_postings(title, description, slots, hr_id, status)
    values ('Phase 5 division vacancy', 'Manual assessment fixture', 1, hr_id, 'DRAFT') returning id into job_id;
  insert into public.job_posting_positions(job_id, position_id, weight_profile_id, minimum_total_points)
    values (job_id, fixture_position_id, fixture_profile_id, 50);
  update public.job_postings set status = 'OPEN' where id = job_id;
  for required_type in select id from public.document_types where is_required loop
    select coalesce(max(document.version), 0) + 1 into next_version from public.documents document
      where document.applicant_id = fixture_applicant_id and document.document_type_id = required_type.id;
    insert into public.documents(applicant_id, document_type_id, version, status)
      values (fixture_applicant_id, required_type.id, next_version, 'VERIFIED');
  end loop;
  insert into public.documents(applicant_id, document_type_id, version, status)
    values (fixture_applicant_id, extra_type_id, 1, 'FOR_REVIEW') returning id into original_extra_id;
  perform set_config('app.division_office_submission', 'true', true);
  insert into public.applications(job_id, applicant_id, position_id, pds_version_id, status)
    values (job_id, fixture_applicant_id, fixture_position_id, pds_id, 'SUBMITTED') returning id into fixture_application_id;
  perform set_config('app.division_office_submission', '', true);
  update public.documents set status = 'FOR_RESUBMISSION' where id = original_extra_id;
  if (select status from public.applications where id = fixture_application_id) <> 'REJECTED' then
    raise exception 'Rejected position-specific document did not update application'; end if;
  insert into public.documents(applicant_id, document_type_id, version, status)
    values (fixture_applicant_id, extra_type_id, 2, 'FOR_REVIEW') returning id into replacement_extra_id;
  perform set_config('request.jwt.claim.sub', applicant_profile_id::text, true);
  perform public.apply_to_job_positions_for_division(job_id, array[fixture_position_id]);
  if (select status from public.applications where id = fixture_application_id) <> 'SUBMITTED'
    or (select document_id from public.application_document_evidence
      where application_id = fixture_application_id and document_type_id = extra_type_id) <> replacement_extra_id then
    raise exception 'Corrected position-specific evidence was not pinned on resubmission'; end if;
  update public.documents set status = 'VERIFIED' where id = replacement_extra_id;
  perform set_config('request.jwt.claim.sub', hr_id::text, true);
  perform public.assign_division_application_assessor(fixture_application_id, hr_id);
  perform public.set_division_assessment_lead(job_id, lead_id);
  perform public.clear_division_application_assessor(fixture_application_id);
  perform public.assign_division_application_assessor(fixture_application_id, hr_id);
  case_data := public.get_division_assessment_case(fixture_application_id);
  if jsonb_array_length(case_data->'criteria') <> 8 or case_data->>'canScore' <> 'true'
    or jsonb_array_length(case_data->'documents') < 2 then
    raise exception 'Assigned assessor case data is incomplete'; end if;
  if not exists (select 1 from public.get_my_division_assessment_queue() queue
    where queue.application_id = fixture_application_id) then
    raise exception 'Assigned case is missing from assessor queue'; end if;
  select document_id into pinned_document_id from public.application_document_evidence
    where application_id = fixture_application_id limit 1;
  execute 'set local role authenticated';
  if not exists (select 1 from public.documents document where document.id = pinned_document_id) then
    raise exception 'Assigned assessor cannot read attached evidence'; end if;
  execute 'reset role';
  begin
    perform public.save_division_criterion_score(fixture_application_id,
      (select criterion.id from public.position_criteria criterion where criterion.position_id = fixture_position_id limit 1), 99, 'Invalid');
    raise exception 'Out-of-range score was accepted';
  exception when sqlstate '22023' then null;
  end;
  perform set_config('request.jwt.claim.sub', lead_id::text, true);
  case_data := public.get_division_assessment_case(fixture_application_id);
  if case_data->>'canFinalize' <> 'true' then raise exception 'Designated lead cannot review case'; end if;
  execute 'set local role authenticated';
  if not exists (select 1 from public.documents document where document.id = pinned_document_id) then
    raise exception 'Designated lead cannot read attached evidence'; end if;
  execute 'reset role';
  begin
    perform public.save_division_criterion_score(fixture_application_id,
      (select criterion.id from public.position_criteria criterion where criterion.position_id = fixture_position_id limit 1), 1, 'Lead must not score');
    raise exception 'Unassigned lead scored application';
  exception when sqlstate '42501' then null;
  end;
  perform set_config('request.jwt.claim.sub', hr_id::text, true);
  for score_item in select weight.criterion_id, weight.points from public.position_criterion_weights weight
    where weight.profile_id = fixture_profile_id loop
    perform public.save_division_criterion_score(fixture_application_id, score_item.criterion_id,
      score_item.points, 'Assessor evidence reviewed');
  end loop;
  if (select status from public.applications where id = fixture_application_id) <> 'ASSESSMENT_SCORED' then
    raise exception 'Complete score set did not update application status'; end if;
  perform public.save_division_criterion_score(fixture_application_id,
    (select weight.criterion_id from public.position_criterion_weights weight where weight.profile_id = fixture_profile_id limit 1),
    4, 'Corrected score');
  if (select count(*) from public.division_score_changes where application_id = fixture_application_id) <> 9 then
    raise exception 'Score change history was incomplete'; end if;
  begin
    perform public.finalize_division_assessment(fixture_application_id, 'QUALIFIED', 'Scorer cannot finalize');
    raise exception 'Scorer finalized own assessment';
  exception when sqlstate '42501' then null;
  end;
  perform set_config('request.jwt.claim.sub', lead_id::text, true);
  perform public.finalize_division_assessment(fixture_application_id, 'QUALIFIED', 'Assessment lead approved');
  if (select status from public.applications where id = fixture_application_id) <> 'QUALIFIED' then
    raise exception 'Final result was not synchronized to application'; end if;
  select type.id into required_type from public.document_types type where type.is_required limit 1;
  select coalesce(max(document.version), 0) + 1 into next_version from public.documents document
    where document.applicant_id = fixture_applicant_id and document.document_type_id = required_type.id;
  insert into public.documents(applicant_id, document_type_id, version, status)
    values (fixture_applicant_id, required_type.id, next_version, 'PENDING');
  select * into readiness from private.posting_hiring_readiness(job_id);
  if readiness.pending_required_documents <> 0 then
    raise exception 'A later upload changed qualified application readiness'; end if;
  car := public.get_division_car(job_id, fixture_position_id);
  if jsonb_array_length(car) <> 1 or (car->0->>'rank')::integer <> 1
    or (car->0->>'totalPoints')::numeric <> 99 then
    raise exception 'CAR ranking or total is incorrect: %', car; end if;
  select membership.profile_id into sds_id from public.profile_roles membership
    where membership.role = 'SDS' limit 1;
  if sds_id is not null then
    perform set_config('request.jwt.claim.sub', sds_id::text, true);
    car := public.get_division_car(job_id, fixture_position_id);
    if jsonb_array_length(car) <> 1 then raise exception 'SDS cannot review division CAR'; end if;
  end if;
  perform set_config('request.jwt.claim.sub', hr_id::text, true);
  perform public.save_division_application_administration(fixture_application_id, 'Pending BI', 'Appointment pending', 'Probation later', 'District A');
  if (select total_points from public.division_assessment_results where application_id = fixture_application_id) <> 99 then
    raise exception 'Administrative notes changed assessment points'; end if;
  begin
    perform public.clear_division_application_assessor(fixture_application_id);
    raise exception 'Finalized assignment was changed';
  exception when sqlstate '23514' then null;
  end;
  raise notice 'Phase 5 scorer, lead, ranking, evidence, and administration checks passed';
end;
$test$;
rollback;

