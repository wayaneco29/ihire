alter function private.application_scoring_internal(uuid)
  rename to teaching_application_scoring_internal;

create function private.application_scoring_internal(p_application_id uuid)
returns table(criterion_key text, applicant_level integer, minimum_level integer,
  maximum_points numeric, points numeric, matched_threshold integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.applications application
    join public.positions position on position.id = application.position_id
    join public.application_type type on type.id = position.application_type_id
    where application.id = p_application_id and type.name = 'non-teaching'
  ) then return; end if;
  return query select * from private.teaching_application_scoring_internal(p_application_id);
end;
$$;
revoke all on function private.application_scoring_internal(uuid) from public, anon, authenticated, service_role;
revoke all on function private.teaching_application_scoring_internal(uuid) from public, anon, authenticated, service_role;
grant execute on function private.application_scoring_internal(uuid) to postgres;
grant execute on function private.teaching_application_scoring_internal(uuid) to supabase_admin;
