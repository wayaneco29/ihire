-- Run on seeded local Supabase with psql -v ON_ERROR_STOP=1. All data changes roll back.
begin;
do $$
declare app record; rejected boolean;
begin
  select a.id, a.job_id, h.head_profile_id into app
  from public.applications a join public.school_head_assignments h on h.school_id=a.school_id
  where a.status in ('SUBMITTED', 'UNDER_EVALUATION') limit 1;
  if not found then raise exception 'Test needs an active application with a School Head'; end if;
  perform set_config('request.jwt.claim.sub', app.head_profile_id::text, true);
  update public.job_postings set evaluation_scheduled_at=null where id=app.job_id;
  rejected := false;
  begin perform private.require_application_evaluation_started(app.id);
  exception when check_violation then rejected := true; end;
  if not rejected then raise exception 'Missing schedule accepted'; end if;
  update public.job_postings set evaluation_scheduled_at=now()+interval '1 day' where id=app.job_id;
  rejected := false;
  begin perform private.require_application_evaluation_started(app.id);
  exception when check_violation then rejected := true; end;
  if not rejected then raise exception 'Future schedule accepted'; end if;
  update public.job_postings set evaluation_scheduled_at=now()-interval '1 day' where id=app.job_id;
  perform private.require_application_evaluation_started(app.id);
  if has_table_privilege('authenticated','public.application_evaluations','INSERT') then
    raise exception 'Direct evaluation inserts remain permitted';
  end if;
  rejected := false;
  begin perform public.record_school_head_decision(app.id,'QUALIFIED',null);
  exception when check_violation then rejected := true; end;
  if not rejected then raise exception 'Incomplete application qualified'; end if;
  raise notice 'PASS: missing/future/started schedule, direct insert privilege, incomplete decision';
end;
$$;
rollback;
