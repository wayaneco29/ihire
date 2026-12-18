create table public.non_teaching_position_requirements (
  position_id uuid primary key references public.positions(id) on delete cascade,
  qualification_notes text not null check (length(btrim(qualification_notes)) between 10 and 4000),
  required_document_type_ids uuid[] not null default '{}'::uuid[],
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);
alter table public.non_teaching_position_requirements enable row level security;
revoke all on public.non_teaching_position_requirements from public, anon, authenticated;
grant select on public.non_teaching_position_requirements to authenticated;
create policy non_teaching_requirements_read on public.non_teaching_position_requirements
  for select to authenticated using (true);

create function public.save_non_teaching_position_requirements(
  p_position_id uuid, p_qualification_notes text, p_document_type_ids uuid[]
) returns boolean language plpgsql security definer set search_path = '' as $$
declare normalized_ids uuid[];
begin
  if (select auth.uid()) is null or not private.is_role('HR'::public.user_role) then
    raise exception 'HR access is required.' using errcode = '42501'; end if;
  if not exists (select 1 from public.positions position
    join public.application_type type on type.id = position.application_type_id
    where position.id = p_position_id and type.name = 'non-teaching' and position.is_active) then
    raise exception 'Choose an active non-teaching position.' using errcode = '22023'; end if;
  if length(btrim(coalesce(p_qualification_notes, ''))) not between 10 and 4000 then
    raise exception 'Enter qualification notes of 10 to 4000 characters.' using errcode = '22023'; end if;
  select coalesce(array_agg(distinct selected.id order by selected.id), '{}'::uuid[]) into normalized_ids
  from unnest(coalesce(p_document_type_ids, '{}'::uuid[])) selected(id);
  if exists (select 1 from unnest(normalized_ids) selected(id)
    where selected.id is null or not exists (select 1 from public.document_types type where type.id = selected.id)) then
    raise exception 'Choose valid document types.' using errcode = '22023'; end if;
  insert into public.non_teaching_position_requirements(position_id, qualification_notes, required_document_type_ids, updated_by)
  values (p_position_id, btrim(p_qualification_notes), normalized_ids, (select auth.uid()))
  on conflict (position_id) do update set qualification_notes = excluded.qualification_notes,
    required_document_type_ids = excluded.required_document_type_ids,
    updated_at = now(), updated_by = excluded.updated_by;
  return true;
end;
$$;
revoke all on function public.save_non_teaching_position_requirements(uuid, text, uuid[]) from public, anon;
grant execute on function public.save_non_teaching_position_requirements(uuid, text, uuid[]) to authenticated;
notify pgrst, 'reload schema';
