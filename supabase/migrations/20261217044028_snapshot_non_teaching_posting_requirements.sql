create table public.non_teaching_posting_requirements (
  job_id uuid not null,
  position_id uuid not null,
  qualification_notes text not null,
  required_document_type_ids uuid[] not null,
  captured_at timestamptz not null default now(),
  primary key (job_id, position_id),
  foreign key (job_id, position_id) references public.job_posting_positions(job_id, position_id) on delete restrict
);
alter table public.non_teaching_posting_requirements enable row level security;
revoke all on public.non_teaching_posting_requirements from public, anon, authenticated;
grant select on public.non_teaching_posting_requirements to authenticated;
create policy non_teaching_posting_requirements_read on public.non_teaching_posting_requirements
  for select to authenticated using (true);

create function private.capture_non_teaching_posting_requirements()
returns trigger language plpgsql security definer set search_path = '' as $$
declare linked record; requirement public.non_teaching_position_requirements;
begin
  if new.status <> 'OPEN' or old.status = 'OPEN' then return new; end if;
  for linked in select link.position_id from public.job_posting_positions link
    join public.positions position on position.id = link.position_id
    join public.application_type type on type.id = position.application_type_id
    where link.job_id = new.id and type.name = 'non-teaching'
  loop
    select * into requirement from public.non_teaching_position_requirements
    where position_id = linked.position_id;
    if not found then
      raise exception 'Set non-teaching position qualification and document requirements before publication.' using errcode = '23514';
    end if;
    insert into public.non_teaching_posting_requirements(job_id, position_id, qualification_notes, required_document_type_ids)
    values (new.id, linked.position_id, requirement.qualification_notes, requirement.required_document_type_ids)
    on conflict (job_id, position_id) do nothing;
  end loop;
  return new;
end;
$$;
revoke all on function private.capture_non_teaching_posting_requirements() from public, anon, authenticated;
create trigger job_postings_capture_non_teaching_requirements
after update of status on public.job_postings
for each row execute function private.capture_non_teaching_posting_requirements();
notify pgrst, 'reload schema';
