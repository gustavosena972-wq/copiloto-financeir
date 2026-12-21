-- Exported from production supabase_migrations (version 20261102155724). Do not edit by hand.

DO $$
DECLARE
  def text;
  bloque text := $b$
  IF p_categoria IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.categorias
    WHERE id = p_categoria AND familia_id = p_familia
      AND lower(translate(trim(nome), 'ÁÀÂÃÄáàâãä', 'AAAAAaaaaa')) = 'agua'
  ) THEN
    RAISE EXCEPTION 'conta de água não pode ser parcelada';
  END IF;
$b$;
BEGIN
  SELECT pg_get_functiondef('public.criar_parcelado_v2(uuid,date,text,numeric,integer,uuid,uuid)'::regprocedure)
  INTO def;
  IF position(btrim(bloque) in def) = 0 THEN
    RAISE EXCEPTION 'Regra antiga de bloqueio da água não encontrada; migração cancelada.';
  END IF;
  def := replace(def, btrim(bloque), '');
  EXECUTE def;
END $$;
