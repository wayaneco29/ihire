begin;
do $test$
#variable_conflict use_variable
declare
  applicant_profiles uuid[] := '{}'::uuid[];
  applicant_ids uuid[] := '{}'::uuid[];
  applicant_pds uuid[] := '{}'::uuid[];
  assessor_ids uuid[] := '{}'::uuid[];
  hr_id uuid; super_admin_id uuid; reviewer_id uuid; school_staff_id uuid;
  school_id uuid; teaching_type_id uuid; division_type_id uuid;
  teaching_position_id uuid; division_position_id uuid;
  teaching_profile_id uuid; division_profile_id uuid;
  job_id uuid; extra_type_id uuid; required_type record; criteria record;
  rules jsonb; profile_id uuid; applicant_id uuid; pds_id uuid; invitation_id uuid; staff_email text;
  teaching_only_id uuid; division_only_id uuid; mixed_teaching_id uuid; mixed_division_id uuid;
  submitted_ids uuid[]; version_no integer; item integer; score_total numeric;
begin
  select posting.hr_id into hr_id from public.job_postings posting limit 1;
  select membership.profile_id into super_admin_id from public.profile_roles membership
    where membership.role = 'SUPER_ADMIN' limit 1;
  select membership.profile_id into reviewer_id from public.profile_roles membership
    where membership.role = 'DOCUMENT_REVIEWER' limit 1;
  select membership.profile_id into school_staff_id from public.profile_roles membership
    where membership.role in ('SCHOOL_HEAD', 'DEPED_EMPLOYEE') limit 1;
  select school.id into school_id from public.schools school where school.is_active limit 1;
  select type.id into teaching_type_id from public.application_type type where type.name = 'teaching';
  select type.id into division_type_id from public.application_type type where type.name = 'non-teaching';
  if hr_id is null or super_admin_id is null or reviewer_id is null or school_staff_id is null
    or school_id is null or teaching_type_id is null or division_type_id is null then
    raise exception 'Phase 6 staff and posting prerequisites unavailable';
  end if;

  -- These auth rows use the same trusted app metadata as verified signup and staff invitation.
  -- All rows disappear at rollback; deferred signup triggers are made immediate for assertions.
  for item in 1..3 loop
    profile_id := gen_random_uuid();
    insert into auth.users(id, instance_id, aud, role, email, encrypted_password,
      email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values (profile_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'phase6-applicant-' || profile_id::text || '@example.invalid', '!', now(),
      jsonb_build_object('role', 'APPLICANT', 'phone_verified', true,
        'phone_number', '+63912345678' || item::text), '{}'::jsonb, now(), now());
    execute 'set constraints all immediate';
    select applicant.id into applicant_id from public.applicants applicant where applicant.profile_id = profile_id;
    if applicant_id is null then raise exception 'Fresh applicant signup did not create an applicant'; end if;
    insert into public.pds_versions(applicant_id, version_no, status, submitted_at)
      values (applicant_id, 1, 'SUBMITTED', now()) returning id into pds_id;
    applicant_profiles := array_append(applicant_profiles, profile_id);
    applicant_ids := array_append(applicant_ids, applicant_id);
    applicant_pds := array_append(applicant_pds, pds_id);
  end loop;
  for item in 1..2 loop
    profile_id := gen_random_uuid();
    staff_email := 'phase6-assessor-' || profile_id::text || '@example.invalid';
    perform set_config('request.jwt.claim.sub', super_admin_id::text, true);
    execute 'set local role authenticated';
    insert into public.invitations(email, role, token_hash, invited_by, expires_at)
      values (staff_email, 'DIVISION_ASSESSOR', repeat('a', 63) || item::text,
        super_admin_id, now() + interval '7 days') returning id into invitation_id;
    execute 'reset role';
    insert into auth.users(id, instance_id, aud, role, email, encrypted_password,
      email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values (profile_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      staff_email, '!', now(),
      jsonb_build_object('role', 'DIVISION_ASSESSOR', 'invitation_id', invitation_id::text),
      '{}'::jsonb, now(), now());
    execute 'set constraints all immediate';
    if not exists (select 1 from public.profile_roles membership
      where membership.profile_id = profile_id and membership.role = 'DIVISION_ASSESSOR') then
      raise exception 'Invited Division Office assessor account was not created';
    end if;
    assessor_ids := array_append(assessor_ids, profile_id);
  end loop;
  if assessor_ids[1] = assessor_ids[2] then raise exception 'Assessor accounts merged'; end if;

  insert into public.positions(title, application_type_id)
    values ('Phase 6 teaching position', teaching_type_id) returning id into teaching_position_id;
  insert into public.positions(title, application_type_id)
    values ('Phase 6 division position', division_type_id) returning id into division_position_id;
  insert into public.position_weight_profiles(position_id, version, created_by)
    values (teaching_position_id, 1, hr_id) returning id into teaching_profile_id;
  select jsonb_agg(jsonb_build_object('criterion_id', configured.id,
    'points', case configured.criterion_key when 'EDUCATION' then 5 when 'TRAINING' then 10
      when 'EXPERIENCE' then 15 when 'PERFORMANCE' then 20 when 'ACCOMPLISHMENTS' then 10
      when 'APPLICATION_OF_EDUCATION' then 10 when 'APPLICATION_OF_LEARNING' then 10
      when 'POTENTIAL' then 20 else 0 end, 'minimum_level', null, 'bands', '[]'::jsonb))
    into rules from public.position_criteria configured where configured.position_id = division_position_id;
  perform set_config('request.jwt.claim.sub', hr_id::text, true);
  division_profile_id := private.create_scoring_profile(division_position_id, rules, true);
  insert into public.document_types(name, is_required)
    values ('Phase 6 position document ' || gen_random_uuid()::text, false) returning id into extra_type_id;
  insert into public.non_teaching_position_requirements(position_id, qualification_notes, required_document_type_ids)
    values (division_position_id, 'Phase 6 division assessment', array[extra_type_id]);
  insert into public.job_postings(title, description, slots, hr_id, status)
    values ('Phase 6 mixed vacancy', 'End-to-end fixture', 3, hr_id, 'DRAFT') returning id into job_id;
  insert into public.job_posting_positions(job_id, position_id, weight_profile_id, minimum_total_points)
    values (job_id, teaching_position_id, teaching_profile_id, 50),
      (job_id, division_position_id, division_profile_id, 50);
  update public.job_postings set status = 'OPEN' where id = job_id;

  for item in 1..3 loop
    for required_type in select id from public.document_types where is_required or id = extra_type_id loop
      insert into public.documents(applicant_id, document_type_id, version, status)
        values (applicant_ids[item], required_type.id, 1,
          case when item = 2 and required_type.id = extra_type_id then 'FOR_REVIEW'::public.document_status
            else 'VERIFIED'::public.document_status end);
    end loop;
  end loop;
  perform set_config('request.jwt.claim.sub', applicant_profiles[1]::text, true);
  submitted_ids := public.apply_to_job_positions_for_school(job_id, school_id, array[teaching_position_id]);
  teaching_only_id := submitted_ids[1];
  perform set_config('request.jwt.claim.sub', applicant_profiles[2]::text, true);
  submitted_ids := public.apply_to_job_positions_for_division(job_id, array[division_position_id]);
  division_only_id := submitted_ids[1];
  perform set_config('request.jwt.claim.sub', applicant_profiles[3]::text, true);
  submitted_ids := public.apply_to_job_positions_for_school(job_id, school_id, array[teaching_position_id]);
  mixed_teaching_id := submitted_ids[1];
  submitted_ids := public.apply_to_job_positions_for_division(job_id, array[division_position_id]);
  mixed_division_id := submitted_ids[1];
  if (select count(*) from public.applications application where application.job_id = job_id) <> 4 then
    raise exception 'Teaching-only, division-only, and mixed submissions were not independent'; end if;
  if (select application.school_id from public.applications application where application.id = teaching_only_id) <> school_id
    or (select application.assessment_destination from public.applications application where application.id = teaching_only_id) <> 'SCHOOL'
    or (select application.school_id from public.applications application where application.id = division_only_id) is not null
    or (select application.assessment_destination from public.applications application where application.id = division_only_id) <> 'DIVISION_OFFICE'
    or (select application.school_id from public.applications application where application.id = mixed_teaching_id) <> school_id
    or (select application.school_id from public.applications application where application.id = mixed_division_id) is not null then
    raise exception 'Application destination or school routing was incorrect'; end if;
  if (select pds_version_id from public.applications where id = mixed_teaching_id) <>
      (select pds_version_id from public.applications where id = mixed_division_id)
    or not exists (select 1 from public.application_document_evidence school_evidence
      join public.application_document_evidence division_evidence
        on division_evidence.document_type_id = school_evidence.document_type_id
        and division_evidence.document_id = school_evidence.document_id
      where school_evidence.application_id = mixed_teaching_id
        and division_evidence.application_id = mixed_division_id) then
    raise exception 'Shared PDS or document reuse failed for mixed applications'; end if;

  perform set_config('request.jwt.claim.sub', hr_id::text, true);
  perform public.assign_division_application_assessor(division_only_id, assessor_ids[1]);
  perform public.assign_division_application_assessor(mixed_division_id, assessor_ids[1]);
  perform public.set_division_assessment_lead(job_id, assessor_ids[2]);
  perform set_config('request.jwt.claim.sub', assessor_ids[1]::text, true);
  if not private.can_assess_division_application(division_only_id)
    or private.can_assess_division_application(teaching_only_id)
    or not exists (select 1 from public.get_my_division_assessment_queue() queue
      where queue.application_id = division_only_id)
    or exists (select 1 from public.get_my_division_assessment_queue() queue
      where queue.application_id = teaching_only_id) then
    raise exception 'Assessor queue or school separation failed'; end if;
  begin
    perform public.finalize_division_assessment(division_only_id, 'QUALIFIED', 'Too early');
    raise exception 'Assessor finalized their own case';
  exception when sqlstate '42501' then null; end;
  for criteria in select weight.criterion_id, weight.points from public.position_criterion_weights weight
    where weight.profile_id = division_profile_id loop
    perform public.save_division_criterion_score(division_only_id, criteria.criterion_id,
      criteria.points, 'Phase 6 reviewed evidence');
  end loop;
  select total_points into score_total from private.division_score_summary(division_only_id);
  if score_total <> 100 or (select status from public.applications where id = division_only_id) <> 'ASSESSMENT_SCORED' then
    raise exception 'Division score or status synchronization failed'; end if;
  perform set_config('request.jwt.claim.sub', assessor_ids[2]::text, true);
  begin
    perform public.save_division_criterion_score(division_only_id,
      (select weight.criterion_id from public.position_criterion_weights weight
        where weight.profile_id = division_profile_id limit 1), 1, 'Unauthorized');
    raise exception 'Unassigned lead scored an application';
  exception when sqlstate '42501' then null; end;
  begin
    perform public.finalize_division_assessment(division_only_id, 'QUALIFIED', 'Evidence incomplete');
    raise exception 'Lead qualified an applicant with unverified position evidence';
  exception when sqlstate '23514' then null; end;
  update public.documents document set status = 'VERIFIED'
    where document.applicant_id = applicant_ids[2] and document.document_type_id = extra_type_id;
  perform public.finalize_division_assessment(division_only_id, 'QUALIFIED', 'Phase 6 approved');
  if (select status from public.applications where id = division_only_id) <> 'QUALIFIED'
    or (select qualified_by from public.applications where id = division_only_id) <> assessor_ids[2]
    or not exists (select 1 from public.notifications notification
      where notification.user_id = applicant_profiles[2]
        and notification.link = '/applicant/applications/' || division_only_id::text
        and notification.body like '%Division Office%'
        and notification.body like '%QUALIFIED%') then
    raise exception 'Final result or applicant notification was not synchronized'; end if;

  -- An unrelated role and a different assessor may neither read the case nor score it.
  foreach profile_id in array array[school_staff_id, reviewer_id, super_admin_id] loop
    perform set_config('request.jwt.claim.sub', profile_id::text, true);
    if private.can_assess_division_application(division_only_id) then
      raise exception 'Unrelated staff role gained Division Office scoring access'; end if;
    begin
      perform public.get_division_assessment_case(division_only_id);
      raise exception 'Unrelated staff role read a Division Office case';
    exception when sqlstate '42501' then null; end;
    execute 'set local role authenticated';
    if exists (select 1 from public.division_criterion_scores score
      where score.application_id = division_only_id) then
      raise exception 'Unrelated staff role read Division Office score rows'; end if;
    execute 'reset role';
    begin
      perform public.save_division_criterion_score(mixed_division_id,
        (select weight.criterion_id from public.position_criterion_weights weight
          where weight.profile_id = division_profile_id limit 1), 1, 'Unauthorized');
      raise exception 'Unrelated staff role scored Division Office case';
    exception when sqlstate '42501' then null; end;
    begin
      perform public.finalize_division_assessment(mixed_division_id, 'NOT_QUALIFIED', 'Unauthorized');
      raise exception 'Unrelated staff role finalized Division Office case';
    exception when sqlstate '42501' then null; end;
  end loop;
  perform set_config('request.jwt.claim.sub', super_admin_id::text, true);
  perform public.set_division_assessor_active(assessor_ids[1], false);
  if not (select is_active from public.profiles where id = assessor_ids[2]) then
    raise exception 'Pausing one assessor affected another'; end if;
  perform set_config('request.jwt.claim.sub', assessor_ids[1]::text, true);
  if private.can_assess_division_application(mixed_division_id) then
    raise exception 'Paused assessor retained scoring access'; end if;
  perform set_config('request.jwt.claim.sub', super_admin_id::text, true);
  perform public.set_division_assessor_active(assessor_ids[1], true);
  perform public.grant_profile_role(assessor_ids[1], 'HR');
  perform public.revoke_profile_role(assessor_ids[1], 'DIVISION_ASSESSOR');
  perform set_config('request.jwt.claim.sub', assessor_ids[1]::text, true);
  if private.can_assess_division_application(mixed_division_id) then
    raise exception 'Role removal did not revoke assessor access'; end if;
  perform set_config('request.jwt.claim.sub', assessor_ids[2]::text, true);
  if not private.is_role('DIVISION_ASSESSOR') then
    raise exception 'Managing one staff account affected another'; end if;
  raise notice 'Phase 6 fresh applicants, mixed tracks, assessor roles, permissions, scores, and notifications passed';
end;
$test$;
rollback;
