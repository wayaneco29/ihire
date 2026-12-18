begin;
do $test$
declare hr_id uuid; type_id uuid; fixture_position_id uuid; rules jsonb; fixture_profile_id uuid;
  weights_total numeric; version_no integer; fixture_job_id uuid; captured_notes text; guidance jsonb;
  admin_id uuid; second_staff_id uuid; applicant_id uuid; pds_id uuid; fixture_application_id uuid;
begin
  select posting.hr_id into hr_id from public.job_postings posting limit 1;
  select type.id into type_id from public.application_type type where type.name = 'non-teaching';
  if hr_id is null or type_id is null then raise exception 'Local HR fixture missing'; end if;
  select membership.profile_id into admin_id from public.profile_roles membership
  where membership.role = 'SUPER_ADMIN' limit 1;
  select profile.id into second_staff_id from public.profiles profile
  where profile.id <> hr_id and profile.id <> admin_id limit 1;
  if admin_id is null or second_staff_id is null then raise exception 'Local staff fixtures missing'; end if;
  perform set_config('request.jwt.claim.sub', admin_id::text, true);
  perform public.grant_profile_role(hr_id, 'DIVISION_ASSESSOR');
  perform public.grant_profile_role(second_staff_id, 'DIVISION_ASSESSOR');
  if (select count(*) from public.profile_roles membership where membership.role = 'DIVISION_ASSESSOR'
    and membership.profile_id in (hr_id, second_staff_id)) <> 2 then
    raise exception 'Multiple staff could not receive assessor role'; end if;
  perform public.set_division_assessor_active(second_staff_id, false);
  if (select profile.is_active from public.profiles profile where profile.id = second_staff_id) then
    raise exception 'Assessor deactivation failed'; end if;
  perform set_config('request.jwt.claim.sub', '', true);
  insert into public.positions(title, application_type_id)
  values ('Phase 3 non-teaching criteria fixture', type_id) returning id into fixture_position_id;
  select jsonb_agg(jsonb_build_object('criterion_id', criterion.id, 'points',
    case criterion.criterion_key
      when 'EDUCATION' then 5 when 'TRAINING' then 10 when 'EXPERIENCE' then 15
      when 'PERFORMANCE' then 20 when 'ACCOMPLISHMENTS' then 10
      when 'APPLICATION_OF_EDUCATION' then 10 when 'APPLICATION_OF_LEARNING' then 10
      when 'POTENTIAL' then 20 else 0 end,
    'minimum_level', null, 'bands', '[]'::jsonb)) into rules
  from public.position_criteria criterion where criterion.position_id = fixture_position_id;
  perform private.validate_scoring_rules(fixture_position_id, rules, true);
  perform set_config('request.jwt.claim.sub', hr_id::text, true);
  select jsonb_agg(jsonb_build_object('criterion_id', criterion.id,
    'description', 'Initial approved guidance')) into guidance
  from public.position_criteria criterion where criterion.position_id = fixture_position_id;
  perform public.save_non_teaching_criterion_guidance(fixture_position_id, guidance);
  fixture_profile_id := private.create_scoring_profile(fixture_position_id, rules, true);
  select sum(weight.points) into weights_total from public.position_criterion_weights weight
  where weight.profile_id = fixture_profile_id;
  if weights_total <> 100 then raise exception 'Non-teaching profile did not total 100'; end if;
  if exists (select 1 from public.position_criterion_weights weight
    where weight.profile_id = fixture_profile_id and weight.description_snapshot <> 'Initial approved guidance') then
    raise exception 'Criterion descriptions were not captured'; end if;
  update public.position_criteria set description = 'Later guidance' where position_id = fixture_position_id;
  if exists (select 1 from public.position_criterion_weights weight
    where weight.profile_id = fixture_profile_id and weight.description_snapshot <> 'Initial approved guidance') then
    raise exception 'Published profile descriptions changed'; end if;
  fixture_profile_id := private.create_scoring_profile(fixture_position_id, rules, true);
  select profile.version into version_no from public.position_weight_profiles profile where profile.id = fixture_profile_id;
  if version_no <> 2 then raise exception 'New profile version was not created'; end if;
  perform public.save_non_teaching_position_requirements(
    fixture_position_id, 'Bachelor degree and relevant experience required.', '{}'::uuid[]);
  insert into public.job_postings(title, description, slots, hr_id, status)
  values ('Phase 3 vacancy fixture', 'Division Office assessment fixture', 1, hr_id, 'DRAFT')
  returning id into fixture_job_id;
  insert into public.job_posting_positions(job_id, position_id, weight_profile_id, minimum_total_points)
  values (fixture_job_id, fixture_position_id, fixture_profile_id, 50);
  update public.job_postings set status = 'OPEN' where id = fixture_job_id;
  update public.non_teaching_position_requirements set qualification_notes = 'Updated requirements for a future posting.'
  where position_id = fixture_position_id;
  select snapshot.qualification_notes into captured_notes
  from public.non_teaching_posting_requirements snapshot
  where snapshot.job_id = fixture_job_id and snapshot.position_id = fixture_position_id;
  if captured_notes <> 'Bachelor degree and relevant experience required.' then
    raise exception 'Published requirements were not preserved'; end if;
  select pds.applicant_id, pds.id into applicant_id, pds_id from public.pds_versions pds
  where pds.status = 'SUBMITTED' limit 1;
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('app.division_office_submission', 'true', true);
  insert into public.applications(job_id, applicant_id, position_id, pds_version_id, status)
  values (fixture_job_id, applicant_id, fixture_position_id, pds_id, 'SUBMITTED')
  returning id into fixture_application_id;
  if exists (select 1 from private.application_scoring_internal(fixture_application_id)) then
    raise exception 'Teaching automatic scoring leaked into non-teaching'; end if;
  perform set_config('app.division_office_submission', '', true);
  perform set_config('request.jwt.claim.sub', hr_id::text, true);
  perform public.assign_division_application_assessor(fixture_application_id, hr_id);
  if not exists (select 1 from public.get_division_assessor_roster(fixture_job_id) roster
    where roster.application_id = fixture_application_id and roster.assessor_profile_id = hr_id) then
    raise exception 'HR roster did not show assigned assessor'; end if;
  perform public.clear_division_application_assessor(fixture_application_id);
  if exists (select 1 from public.division_application_assignments assignment
    where assignment.application_id = fixture_application_id) then
    raise exception 'HR could not clear assessor assignment'; end if;
  begin
    perform private.validate_scoring_rules(fixture_position_id,
      jsonb_set(rules, '{0,points}', '6'::jsonb), true);
    raise exception 'Invalid profile total was accepted';
  exception when sqlstate '22023' then null;
  end;
  raise notice 'Phase 3 scoring, profile version, and posting snapshot checks passed';
end;
$test$;
rollback;
