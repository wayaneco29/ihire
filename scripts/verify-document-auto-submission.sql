-- Run against a local database with psql -v ON_ERROR_STOP=1.
-- All fixtures and transitions are rolled back; do not run against production.
begin;
do $$
declare
  applicant_user uuid := gen_random_uuid();
  applicant_session uuid := gen_random_uuid();
  reviewer_user uuid := gen_random_uuid();
  applicant uuid;
  ordinary_type uuid := gen_random_uuid();
  certificate_type uuid;
  old_document uuid := gen_random_uuid();
  current_document uuid := gen_random_uuid();
  boundary_document uuid := gen_random_uuid();
  original_correction uuid := gen_random_uuid();
  correction_request uuid := gen_random_uuid();
  replacement uuid := gen_random_uuid();
  certificate_old uuid := gen_random_uuid();
  certificate_new uuid := gen_random_uuid();
  certificate_other uuid := gen_random_uuid();
  midnight_cutoff timestamptz := date_trunc('day', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila';
  result integer;
begin
  insert into auth.users (id, email, raw_app_meta_data)
  values (applicant_user, applicant_user::text || '@example.invalid', '{"role":"APPLICANT"}'),
    (reviewer_user, reviewer_user::text || '@example.invalid', '{"role":"DOCUMENT_REVIEWER"}');
  -- Signup provisioning is deferred; provision only these rollback fixtures.
  insert into public.profiles (id, role, email)
  values (applicant_user, 'APPLICANT', applicant_user::text || '@example.invalid'),
    (reviewer_user, 'DOCUMENT_REVIEWER', reviewer_user::text || '@example.invalid')
  on conflict (id) do nothing;
  insert into public.applicants (profile_id)
  values (applicant_user) on conflict (profile_id) do nothing;
  select id into applicant from public.applicants where profile_id = applicant_user;
  insert into public.document_types (id, name) values (ordinary_type, 'Auto submission test ' || ordinary_type::text);
  select id into strict certificate_type from public.document_types where name = 'Training and Seminar Certificates';
  insert into public.documents (id, applicant_id, document_type_id, version, uploaded_at)
  values (old_document, applicant, ordinary_type, 1, midnight_cutoff - interval '2 days'),
    (current_document, applicant, ordinary_type, 2, midnight_cutoff - interval '1 second'),
    (certificate_old, applicant, certificate_type, 1, midnight_cutoff - interval '1 day'),
    (certificate_other, applicant, certificate_type, 2, midnight_cutoff - interval '1 day');
  insert into public.documents (id, applicant_id, document_type_id, version, uploaded_at, replaces_document_id)
  values (certificate_new, applicant, certificate_type, 3, midnight_cutoff - interval '1 second', certificate_old);
  result := private.submit_daily_pending_documents();
  assert result >= 3, 'Daily job must submit latest ordinary and two independent certificates';
  assert (select count(*) = 3 from public.documents where applicant_id = applicant and status = 'FOR_REVIEW'), 'Wrong version selection';
  assert (select status = 'PENDING' from public.documents where id = old_document), 'Superseded ordinary file submitted';
  assert (select status = 'PENDING' from public.documents where id = certificate_old), 'Superseded certificate submitted';
  assert (select count(*) = 1 from public.notifications where user_id = reviewer_user and type = 'DOCUMENT_FOR_REVIEW'), 'Daily notifications must be batched';
  assert private.submit_daily_pending_documents() = 0, 'Repeated run must be a no-op';
  assert (select count(*) = 1 from public.notifications where user_id = reviewer_user and type = 'DOCUMENT_FOR_REVIEW'), 'Repeated run duplicated notifications';
  insert into public.documents (id, applicant_id, document_type_id, version, uploaded_at)
  values (boundary_document, applicant, ordinary_type, 3, midnight_cutoff);
  assert private.submit_daily_pending_documents() = 0, 'Midnight upload belongs to the next day';
  perform set_config('request.jwt.claim.sub', applicant_user::text, true);
  insert into public.applicant_verified_sessions (session_id, user_id, expires_at)
  values (applicant_session, applicant_user, now() + interval '1 hour');
  perform set_config('request.jwt.claims', json_build_object('sub', applicant_user, 'session_id', applicant_session)::text, true);
  assert public.submit_applicant_documents_for_review() = 1, 'Manual submission should send today uploads';
  assert public.submit_applicant_documents_for_review() = 0, 'Manual retry must be a no-op';
  insert into public.documents (id, applicant_id, document_type_id, version)
  values (original_correction, applicant, ordinary_type, 4);
  insert into public.document_reviews (id, document_id, reviewer_id, status)
  values (correction_request, original_correction, reviewer_user, 'FOR_RESUBMISSION');
  -- Simulate a timed request without creating an entire hiring application.
  update public.document_reviews set resubmission_due_at = clock_timestamp() + interval '1 hour'
  where id = correction_request;
  insert into public.documents (id, applicant_id, document_type_id, version)
  values (replacement, applicant, ordinary_type, 5);
  assert (select status = 'FOR_REVIEW' and replaces_document_id = original_correction from public.documents where id = replacement), 'Timed correction must be linked and submitted immediately';
  assert (select resubmission_submitted_document_id = replacement and resubmission_submitted_at is not null from public.document_reviews where id = correction_request), 'Deadline submission was not recorded';
  assert (select count(*) = 3 from public.notifications where user_id = reviewer_user and type = 'DOCUMENT_FOR_REVIEW'), 'Immediate correction notification missing or duplicated';
  perform set_config('request.jwt.claim.sub', reviewer_user::text, true);
  assert exists (select 1 from public.v_document_review_queue where document_id = replacement), 'Correction missing from reviewer queue';
  -- A later upload cannot revive an expired request or backdate submission.
  original_correction := gen_random_uuid();
  correction_request := gen_random_uuid();
  replacement := gen_random_uuid();
  insert into public.documents (id, applicant_id, document_type_id, version)
  values (original_correction, applicant, ordinary_type, 6);
  insert into public.document_reviews (id, document_id, reviewer_id, status)
  values (correction_request, original_correction, reviewer_user, 'FOR_RESUBMISSION');
  update public.document_reviews set resubmission_due_at = clock_timestamp() - interval '1 hour'
  where id = correction_request;
  insert into public.documents (id, applicant_id, document_type_id, version)
  values (replacement, applicant, ordinary_type, 7);
  assert (select status = 'PENDING' from public.documents where id = replacement), 'Expired correction should follow ordinary submission';
  perform private.submit_pending_documents(applicant, 'infinity'::timestamptz);
  assert (select resubmission_submitted_at is null from public.document_reviews where id = correction_request), 'Expired request was incorrectly marked timely';
  assert not has_function_privilege('authenticated', 'private.submit_daily_pending_documents()', 'EXECUTE'), 'Applicants must not invoke daily job';
  assert not has_function_privilege('anon', 'private.submit_pending_documents(uuid,timestamptz)', 'EXECUTE'), 'Anonymous helper access';
  assert exists (select 1 from cron.job where jobname = 'submit-daily-pending-documents' and schedule = '0 16 * * *'), 'Expected Philippine midnight UTC schedule';
  raise notice 'Document submission checks passed';
end;
$$;
rollback;
