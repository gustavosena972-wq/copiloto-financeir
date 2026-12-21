-- Exported from production supabase_migrations (version 20261104153356). Do not edit by hand.

CREATE UNIQUE INDEX IF NOT EXISTS membros_usuario_unico_idx
ON public.membros (usuario_id)
WHERE usuario_id IS NOT NULL;
