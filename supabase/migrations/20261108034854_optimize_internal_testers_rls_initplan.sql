-- Exported from production supabase_migrations (version 20261108034854). Do not edit by hand.

drop policy if exists internal_testers_self_read on public.internal_testers;
create policy internal_testers_self_read
  on public.internal_testers
  for select
  to authenticated
  using (
    lower(email) = lower(coalesce((select auth.jwt() ->> 'email'), ''))
  );
