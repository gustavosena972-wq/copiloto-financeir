-- Exported from production supabase_migrations (version 20261110110825). Do not edit by hand.

-- The invoker RPC needs only these two columns. Existing self-read RLS stays enabled.
-- No permission to read observations, change testers, or read another account.
grant select (email, acesso_ate) on public.internal_testers to authenticated;
