-- Every fixture change is rolled back by the inner subtransaction.
do $test$
declare hr_user uuid; other_hr uuid; applicant_user uuid; draft_id uuid; saved jsonb; denied boolean;
begin
  select id into hr_user from public.profiles where role = 'HR' limit 1;
  select id into applicant_user from public.profiles where role = 'APPLICANT' limit 1;
  select id into other_hr from public.profiles where role = 'HR' and id <> hr_user limit 1;
  if hr_user is null or applicant_user is null then raise exception 'Local HR and applicant fixtures are required'; end if;
  begin
    perform set_config('request.jwt.claim.sub', applicant_user::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', applicant_user, 'role', 'authenticated')::text, true);
    denied := false;
    begin
      perform public.save_job_posting_draft(null, '{"title":"Unauthorized draft"}'::jsonb);
    exception when insufficient_privilege then denied := true; end;
    assert denied, 'Applicant must not save HR drafts';

    perform set_config('request.jwt.claim.sub', hr_user::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', hr_user, 'role', 'authenticated')::text, true);
    draft_id := public.save_job_posting_draft(null, '{"title":"Draft regression test","description":"","positionIds":[],"requirements":[],"status":"OPEN"}'::jsonb);
    select draft_data into saved from public.job_postings where id = draft_id;
    assert saved->>'status' = 'DRAFT', 'Draft RPC must never publish';
    assert (select status = 'DRAFT' from public.job_postings where id = draft_id), 'Incomplete posting must remain private';
    perform public.save_job_posting_draft(draft_id, '{"title":"Updated draft","description":"unfinished","slots":7,"deadline":"2027-01-31T17:30"}'::jsonb);
    assert (select title = 'Updated draft' from public.job_postings where id = draft_id), 'Draft must be editable';
    assert (select slots = 7 and deadline = '2027-01-31T09:30:00Z'::timestamptz from public.job_postings where id = draft_id), 'Draft list metadata must match the saved form';

    denied := false;
    begin
      perform public.save_scored_posting_with_minimums(draft_id, 'Updated draft', '', '[]', 1, 'OPEN', now() + interval '1 day', '{}'::uuid[], '[]', '[]');
    exception when others then denied := true; end;
    assert denied, 'Existing publication rules must reject incomplete drafts';
    assert (select status = 'DRAFT' from public.job_postings where id = draft_id), 'Failed publish must preserve draft';
    if other_hr is not null then
      perform set_config('request.jwt.claim.sub', other_hr::text, true);
      perform set_config('request.jwt.claims', jsonb_build_object('sub', other_hr, 'role', 'authenticated')::text, true);
      denied := false;
      begin
        perform public.save_job_posting_draft(draft_id, '{"title":"Wrong owner"}'::jsonb);
      exception when insufficient_privilege then denied := true; end;
      assert denied, 'Another HR account must not overwrite the draft';
      perform set_config('request.jwt.claim.sub', hr_user::text, true);
      perform set_config('request.jwt.claims', jsonb_build_object('sub', hr_user, 'role', 'authenticated')::text, true);
    end if;
    update public.job_postings set scoring_locked_at = now() where id = draft_id;
    denied := false;
    begin
      perform public.save_job_posting_draft(draft_id, '{"title":"Locked draft"}'::jsonb);
    exception when invalid_parameter_value then denied := true; end;
    assert denied, 'Locked scoring must not be overwritten by draft saves';
    raise exception using errcode = 'ZX001', message = 'Rollback successful fixtures';
  exception when sqlstate 'ZX001' then null;
  end;
end;
$test$;
