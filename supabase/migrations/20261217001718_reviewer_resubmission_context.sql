-- Expose only review context for the immediate predecessor of a pending upload.
create function private.get_reviewer_resubmission_context(p_document_ids uuid[])
returns table(document_id uuid, previous_version integer, previous_status text, remarks text, reviewed_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select current_document.id, previous_document.version, review.status::text, review.remarks, review.reviewed_at
  from public.documents current_document
  join public.documents previous_document
    on previous_document.id = current_document.replaces_document_id
    and previous_document.applicant_id = current_document.applicant_id
    and previous_document.document_type_id = current_document.document_type_id
  left join lateral (
    select r.status, r.remarks, r.reviewed_at
    from public.document_reviews r
    where r.document_id = previous_document.id
    order by r.reviewed_at desc, r.id desc limit 1
  ) review on true
  where auth.uid() is not null
    and (select private.is_role('DOCUMENT_REVIEWER'::public.user_role))
    and current_document.status = 'FOR_REVIEW'
    and current_document.id = any(p_document_ids);
$$;
revoke all on function private.get_reviewer_resubmission_context(uuid[]) from public, anon;
grant execute on function private.get_reviewer_resubmission_context(uuid[]) to authenticated;

create function public.get_reviewer_resubmission_context(p_document_ids uuid[])
returns table(document_id uuid, previous_version integer, previous_status text, remarks text, reviewed_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select * from private.get_reviewer_resubmission_context(p_document_ids);
$$;
revoke all on function public.get_reviewer_resubmission_context(uuid[]) from public, anon;
grant execute on function public.get_reviewer_resubmission_context(uuid[]) to authenticated;
notify pgrst, 'reload schema';
