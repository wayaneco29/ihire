drop policy if exists invitations_admin_manage on public.invitations;

create policy invitations_admin_manage
on public.invitations for all to authenticated
using ((select private.is_role('SUPER_ADMIN'::public.user_role)))
with check (
  (select private.is_role('SUPER_ADMIN'::public.user_role))
  and invited_by = (select auth.uid())
);
