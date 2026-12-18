-- Synthetic rows and trigger settings are rolled back after assertions.
do $test$
declare
  reviewer_id uuid; applicant_user uuid; applicant_id uuid; type_id uuid;
  original_id uuid := gen_random_uuid(); replacement_id uuid := gen_random_uuid();
  context record;
begin
  select id into reviewer_id from public.profiles where role = 'DOCUMENT_REVIEWER' limit 1;
  select a.id, a.profile_id into applicant_id, applicant_user from public.applicants a limit 1;
  select id into type_id from public.document_types limit 1;
  assert reviewer_id is not null and applicant_id is not null and type_id is not null, 'Local fixtures required';
  assert not has_function_privilege('anon', 'public.get_reviewer_resubmission_context(uuid[])', 'execute'), 'Anonymous access must be denied';
  begin
    -- Test the lookup in isolation without invoking upload/notification workflows.
    perform set_config('session_replication_role', 'replica', true);
    insert into public.documents(id, applicant_id, document_type_id, file_path, version, status)
      values(original_id, applicant_id, type_id, original_id::text, 900001, 'FOR_RESUBMISSION');
    insert into public.documents(id, applicant_id, document_type_id, file_path, version, status, replaces_document_id)
      values(replacement_id, applicant_id, type_id, replacement_id::text, 900002, 'FOR_REVIEW', original_id);
    insert into public.document_reviews(document_id, reviewer_id, status, remarks)
      values(original_id, reviewer_id, 'FOR_RESUBMISSION', 'Please include the missing page.');
    perform set_config('request.jwt.claim.sub', applicant_user::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', applicant_user, 'role', 'authenticated')::text, true);
    assert not exists(select 1 from public.get_reviewer_resubmission_context(array[replacement_id])), 'Applicants must not use reviewer lookup';
    perform set_config('request.jwt.claim.sub', reviewer_id::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', reviewer_id, 'role', 'authenticated')::text, true);
    select * into context from public.get_reviewer_resubmission_context(array[replacement_id]);
    assert context.previous_version = 900001 and context.remarks = 'Please include the missing page.', 'Replacement must show its predecessor review';
    assert not exists(select 1 from public.get_reviewer_resubmission_context(array[original_id])), 'Old documents must not expose unrelated context';
    update public.documents set status = 'VERIFIED' where id = replacement_id;
    assert not exists(select 1 from public.get_reviewer_resubmission_context(array[replacement_id])), 'Completed uploads must leave the reviewer lookup';
    raise exception using errcode = 'ZX001', message = 'Rollback fixtures';
  exception when sqlstate 'ZX001' then null;
  end;
end;
$test$;
