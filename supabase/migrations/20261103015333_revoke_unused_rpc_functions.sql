-- Exported from production supabase_migrations (version 20261103015333). Do not edit by hand.

REVOKE EXECUTE ON FUNCTION public.admin_liberar_familia(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.confirmar_importacao(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.copiar_orcamento(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.criar_parcelado(uuid, text, numeric, integer, uuid, uuid, uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.dividir_lancamento(uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.exportar_familia(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.plano_quitacao(uuid, text) FROM PUBLIC, anon, authenticated;
