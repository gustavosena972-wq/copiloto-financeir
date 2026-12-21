-- Exported from production supabase_migrations (version 20261102175728). Do not edit by hand.

REVOKE ALL PRIVILEGES ON TABLE public.admins FROM anon, authenticated;
DROP POLICY IF EXISTS admins_deny_client_access ON public.admins;
CREATE POLICY admins_deny_client_access ON public.admins
FOR ALL TO anon, authenticated
USING (false)
WITH CHECK (false);
