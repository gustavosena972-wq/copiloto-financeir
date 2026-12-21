-- Exported from production supabase_migrations (version 20261221022847). Do not edit by hand.

-- Business mode is not part of the 1.0.40 app line and has no data or active testers.
-- Close its RPCs to clients. Reversible with GRANT EXECUTE ... TO authenticated.
revoke execute on function public.salvar_servico_negocio(uuid, text, numeric, integer, numeric, numeric, numeric, numeric, uuid) from public, anon, authenticated;

revoke execute on function public.arquivar_servico_negocio(uuid, uuid) from public, anon, authenticated;

revoke execute on function public.configurar_meu_espaco(text, text) from public, anon, authenticated;
