-- Exported from production supabase_migrations (version 20261103015359). Do not edit by hand.

REVOKE EXECUTE ON FUNCTION public.admin_listar_familias() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.registrar_patrimonio(uuid) FROM PUBLIC, anon, authenticated;
