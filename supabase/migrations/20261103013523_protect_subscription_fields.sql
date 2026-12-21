-- Exported from production supabase_migrations (version 20261103013523). Do not edit by hand.


-- Clientes podem alterar somente a meta de redução de cartão.
-- Plano e vencimento ficam sob controle das funções administrativas.
REVOKE UPDATE ON TABLE public.familias FROM PUBLIC, anon, authenticated;
GRANT UPDATE (meta_reducao_cartao) ON TABLE public.familias TO authenticated;
