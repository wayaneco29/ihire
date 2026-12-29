create or replace function public.is_applicant_session_verified()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles as profile
    join public.applicant_verified_sessions as session
      on session.user_id = profile.id
      and session.session_id = ((select auth.jwt()) ->> 'session_id')::uuid
    where profile.id = (select auth.uid())
      and ((select auth.jwt()) ->> 'aal') = 'aal2'
      and (
        profile.role in (
          'APPLICANT'::public.user_role,
          'DEPED_EMPLOYEE'::public.user_role
        )
        or exists (
          select 1 from public.profile_roles as membership
          where membership.profile_id = profile.id
            and membership.role in (
              'APPLICANT'::public.user_role,
              'DEPED_EMPLOYEE'::public.user_role
            )
        )
      )
      and session.expires_at > now()
  )
$$;
