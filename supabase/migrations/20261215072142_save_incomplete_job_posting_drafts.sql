-- Keep unfinished form data separate from published positions and scoring profiles.
alter table public.job_postings add column draft_data jsonb;
alter table public.job_postings add constraint job_postings_draft_data_object
  check (draft_data is null or jsonb_typeof(draft_data) = 'object');

create function public.save_job_posting_draft(p_job_id uuid, p_data jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result uuid; current_job public.job_postings%rowtype;
  draft_slots integer; draft_deadline timestamptz;
begin
  if auth.uid() is null or not private.is_role('HR'::public.user_role) then
    raise exception 'HR access is required.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_data) is distinct from 'object'
    or length(p_data::text) > 500000
    or coalesce(length(btrim(p_data->>'title')), 0) not between 3 and 160 then
    raise exception 'Give the draft a title between 3 and 160 characters.' using errcode = '22023';
  end if;
  draft_slots := coalesce((p_data->>'slots')::integer, 1);
  if draft_slots not between 1 and 10000 then
    raise exception 'Choose between 1 and 10000 slots.' using errcode = '22023';
  end if;
  draft_deadline := nullif(p_data->>'deadline', '')::timestamp at time zone 'Asia/Manila';
  if p_job_id is not null then
    select * into current_job from public.job_postings where id = p_job_id for update;
    if not found or current_job.hr_id <> auth.uid() then
      raise exception 'Posting unavailable.' using errcode = '42501';
    end if;
    if current_job.status <> 'DRAFT' or current_job.scoring_locked_at is not null then
      raise exception 'Published postings cannot be saved as unfinished drafts.' using errcode = '22023';
    end if;
    update public.job_postings set title = btrim(p_data->>'title'),
      description = coalesce(p_data->>'description', ''),
      slots = draft_slots, deadline = draft_deadline,
      draft_data = p_data || jsonb_build_object('status', 'DRAFT'), updated_at = now()
      where id = p_job_id returning id into result;
  else
    insert into public.job_postings(hr_id, title, description, slots, deadline, status, draft_data)
      values(auth.uid(), btrim(p_data->>'title'), coalesce(p_data->>'description', ''),
        draft_slots, draft_deadline, 'DRAFT', p_data || jsonb_build_object('status', 'DRAFT')) returning id into result;
  end if;
  return result;
end;
$$;
revoke all on function public.save_job_posting_draft(uuid, jsonb) from public, anon;
grant execute on function public.save_job_posting_draft(uuid, jsonb) to authenticated;

create function private.clear_published_posting_draft() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status <> 'DRAFT' then new.draft_data := null; end if;
  return new;
end;
$$;
revoke all on function private.clear_published_posting_draft() from public, anon, authenticated;
create trigger clear_published_posting_draft before update on public.job_postings
for each row execute function private.clear_published_posting_draft();
notify pgrst, 'reload schema';
