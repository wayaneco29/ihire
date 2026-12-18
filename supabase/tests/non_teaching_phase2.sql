begin;
do $test$
declare applicant_id uuid; pds_id uuid; job_id uuid; hr_id uuid; profile_id uuid; type_id uuid;
  position_id uuid; application_id uuid; destination text; school_id uuid; evaluator_id uuid;
  teaching_type_id uuid; teaching_position_id uuid; teaching_profile_id uuid; teaching_application_id uuid; active_school_id uuid;
  assessor_id uuid;
begin
  select pds.applicant_id, pds.id into applicant_id, pds_id
  from public.pds_versions pds where pds.status = 'SUBMITTED' limit 1;
  select job.id, job.hr_id into job_id, hr_id from public.job_postings job limit 1;
  select type.id into type_id from public.application_type type where type.name = 'non-teaching';
  if applicant_id is null or job_id is null or type_id is null then
    raise exception 'Local fixture prerequisites unavailable'; end if;
  insert into public.positions(title, application_type_id)
  values ('Phase 2 non-teaching fixture', type_id) returning id into position_id;
  insert into public.position_weight_profiles(position_id, version, created_by)
  values (position_id, 1, hr_id) returning id into profile_id;
  insert into public.job_posting_positions(job_id, position_id, weight_profile_id)
  values (job_id, position_id, profile_id);
  perform set_config('app.division_office_submission', 'true', true);
  insert into public.applications(job_id, applicant_id, position_id, pds_version_id, status)
  values (job_id, applicant_id, position_id, pds_id, 'SUBMITTED') returning id into application_id;
  select application.assessment_destination, application.school_id, application.assigned_evaluator_id
  into destination, school_id, evaluator_id from public.applications application where application.id = application_id;
  if destination <> 'DIVISION_OFFICE' or school_id is not null or evaluator_id is not null then
    raise exception 'Division application was incorrectly routed'; end if;
  perform set_config('app.division_office_submission', '', true);
  if private.can_assess_division_application(application_id) then
    raise exception 'Unauthenticated assessor was authorized'; end if;
  assessor_id := hr_id;
  insert into public.profile_roles(profile_id, role) values (assessor_id, 'DIVISION_ASSESSOR') on conflict do nothing;
  insert into public.division_application_assignments(application_id, assessor_profile_id, assigned_by)
  values (application_id, assessor_id, hr_id);
  perform set_config('request.jwt.claim.sub', assessor_id::text, true);
  if not private.can_assess_division_application(application_id) then
    raise exception 'Assigned assessor was denied'; end if;
  update public.profiles set is_active = false where id = assessor_id;
  if private.can_assess_division_application(application_id) then
    raise exception 'Inactive assessor remained authorized'; end if;
  update public.profiles set is_active = true where id = assessor_id;
  delete from public.profile_roles membership where membership.profile_id = assessor_id and membership.role = 'DIVISION_ASSESSOR';
  if private.can_assess_division_application(application_id) then
    raise exception 'Assessor role removal did not revoke access'; end if;
  perform set_config('request.jwt.claim.sub', '', true);
  select type.id into teaching_type_id from public.application_type type where type.name = 'teaching';
  select school.id into active_school_id from public.schools school where school.is_active limit 1;
  insert into public.positions(title, application_type_id)
  values ('Phase 2 teaching fixture', teaching_type_id) returning id into teaching_position_id;
  insert into public.position_weight_profiles(position_id, version, created_by)
  values (teaching_position_id, 1, hr_id) returning id into teaching_profile_id;
  insert into public.job_posting_positions(job_id, position_id, weight_profile_id)
  values (job_id, teaching_position_id, teaching_profile_id);
  perform set_config('app.selected_school_id', active_school_id::text, true);
  insert into public.applications(job_id, applicant_id, position_id, pds_version_id, status)
  values (job_id, applicant_id, teaching_position_id, pds_id, 'SUBMITTED') returning id into teaching_application_id;
  select application.assessment_destination, application.school_id into destination, school_id
  from public.applications application where application.id = teaching_application_id;
  if destination <> 'SCHOOL' or school_id <> active_school_id then
    raise exception 'Teaching application was incorrectly routed'; end if;
  raise notice 'Phase 2 division and teaching destination checks passed';
end;
$test$;
rollback;
