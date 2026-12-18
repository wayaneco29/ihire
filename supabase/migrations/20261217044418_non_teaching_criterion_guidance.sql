alter table public.position_criteria add column if not exists description text not null default '';
alter table public.position_criterion_weights add column if not exists description_snapshot text not null default '';

update public.position_criteria criterion set description =
  'Potential may be assessed through a written test, behavior-based interview (BEI), and work sample test. HR must define the approved scoring rubric.'
from public.positions position join public.application_type type on type.id = position.application_type_id
where criterion.position_id = position.id and type.name = 'non-teaching'
  and criterion.criterion_key = 'POTENTIAL' and criterion.description = '';

create function private.snapshot_criterion_description()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select criterion.description into new.description_snapshot
  from public.position_criteria criterion where criterion.id = new.criterion_id;
  return new;
end;
$$;
revoke all on function private.snapshot_criterion_description() from public, anon, authenticated;
create trigger position_weights_snapshot_description
before insert on public.position_criterion_weights
for each row execute function private.snapshot_criterion_description();

create function public.save_non_teaching_criterion_guidance(p_position_id uuid, p_descriptions jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare entry record;
begin
  if (select auth.uid()) is null or not private.is_role('HR'::public.user_role) then
    raise exception 'HR access is required.' using errcode = '42501'; end if;
  if not exists (select 1 from public.positions position
    join public.application_type type on type.id = position.application_type_id
    where position.id = p_position_id and type.name = 'non-teaching' and position.is_active) then
    raise exception 'Choose an active non-teaching position.' using errcode = '22023'; end if;
  if p_descriptions is null or jsonb_typeof(p_descriptions) <> 'array'
    or (select count(*) from jsonb_array_elements(p_descriptions)) <> 8
    or (select count(distinct criterion_id) from jsonb_to_recordset(p_descriptions) x(criterion_id uuid)) <> 8 then
    raise exception 'Provide guidance for all eight criteria.' using errcode = '22023'; end if;
  for entry in select * from jsonb_to_recordset(p_descriptions) x(criterion_id uuid, description text) loop
    if entry.criterion_id is null or not exists (
      select 1 from public.position_criteria criterion
      where criterion.id = entry.criterion_id and criterion.position_id = p_position_id)
      or length(btrim(coalesce(entry.description, ''))) > 2000 then
      raise exception 'Invalid criterion description.' using errcode = '22023'; end if;
    update public.position_criteria set description = btrim(coalesce(entry.description, ''))
    where id = entry.criterion_id;
  end loop;
  return true;
end;
$$;
revoke all on function public.save_non_teaching_criterion_guidance(uuid, jsonb) from public, anon;
grant execute on function public.save_non_teaching_criterion_guidance(uuid, jsonb) to authenticated;
notify pgrst, 'reload schema';
