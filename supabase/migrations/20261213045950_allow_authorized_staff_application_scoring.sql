-- Use the same staff authorization as v_staff_application_reviews and
-- v_staff_application_scores when calculating automatic criterion points.
create or replace function private.application_scoring(p_application_id uuid)
returns table(
  criterion_key text,
  applicant_level integer,
  minimum_level integer,
  maximum_points numeric,
  points numeric,
  matched_threshold integer
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not (
    private.owns_application(p_application_id)
    or exists (
      select 1
      from private.authorized_anonymized_applications
      where application_id = p_application_id
    )
    or exists (
      select 1
      from private.authorized_staff_applications
      where application_id = p_application_id
    )
  ) then
    raise exception 'Application unavailable.' using errcode = '42501';
  end if;

  return query
  select scoring.criterion_key, scoring.applicant_level, scoring.minimum_level,
    scoring.maximum_points, scoring.points, scoring.matched_threshold
  from private.application_scoring_internal(p_application_id) as scoring;
end;
$$;
revoke all on function private.application_scoring(uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.application_scoring(uuid) to authenticated;

notify pgrst, 'reload schema';
