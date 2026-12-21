-- Exported from production supabase_migrations (version 20261109185541). Do not edit by hand.

BEGIN; ALTER TABLE public.tamandua_preferencias DROP CONSTRAINT tamandua_preferencias_pkey; ALTER TABLE public.tamandua_preferencias ADD PRIMARY KEY (usuario_id, familia_id); COMMIT;
