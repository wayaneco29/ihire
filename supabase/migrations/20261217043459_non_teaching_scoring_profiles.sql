-- Keep the existing teaching bands unchanged while allowing manual, one-assessor
-- scoring profiles for non-teaching positions.
alter function private.validate_scoring_rules(uuid, jsonb, boolean)
  rename to validate_teaching_scoring_rules;

create function private.validate_scoring_rules(p_position_id uuid, p_rules jsonb, p_complete boolean)
returns void language plpgsql set search_path = '' as $$
declare track text; rule record;
begin
  select type.name into track from public.positions position
  join public.application_type type on type.id = position.application_type_id
  where position.id = p_position_id;
  if track is null then raise exception 'Position unavailable.' using errcode = '22023'; end if;
  if track = 'teaching' then
    perform private.validate_teaching_scoring_rules(p_position_id, p_rules, p_complete);
    return;
  end if;
  if p_rules is null or jsonb_typeof(p_rules) <> 'array' or
    (select count(*) from jsonb_array_elements(p_rules)) <> 8 or
    (select count(*) from public.position_criteria where position_id = p_position_id) <> 8 or
    (select count(distinct criterion_id) from jsonb_to_recordset(p_rules) x(criterion_id uuid)) <> 8 or
    (select sum(points) from jsonb_to_recordset(p_rules) x(points numeric)) is distinct from 100::numeric
  then raise exception 'Provide all eight non-teaching criteria with exactly 100 total points.' using errcode = '22023'; end if;
  for rule in select x.*, criterion.id as valid_criterion_id
    from jsonb_to_recordset(p_rules) x(criterion_id uuid, points numeric, minimum_level numeric, bands jsonb)
    left join public.position_criteria criterion on criterion.id = x.criterion_id and criterion.position_id = p_position_id
  loop
    if rule.valid_criterion_id is null or rule.points is null or rule.points not between 0 and 100
      or rule.points <> round(rule.points, 2) or rule.minimum_level is not null
      or (rule.bands is not null and rule.bands <> '[]'::jsonb)
    then raise exception 'Non-teaching criteria require valid manual maximum points without teaching bands.' using errcode = '22023'; end if;
  end loop;
end;
$$;
revoke all on function private.validate_scoring_rules(uuid, jsonb, boolean) from public, anon, authenticated;
revoke all on function private.validate_teaching_scoring_rules(uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function private.validate_scoring_rules(uuid, jsonb, boolean) to postgres;
grant execute on function private.validate_teaching_scoring_rules(uuid, jsonb, boolean) to supabase_admin;

-- The profile attached to a published posting remains immutable. Position
-- editors create a new version and do not rewrite posting links.
