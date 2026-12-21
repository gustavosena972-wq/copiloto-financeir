-- Exported from production supabase_migrations (version 20261103160827). Do not edit by hand.


ALTER FUNCTION private.criar_compromisso_v3(uuid,date,text,numeric,integer,uuid,uuid,text)
  SET search_path = '';

CREATE OR REPLACE FUNCTION public.gerar_checape(p_mes uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  total integer;
  tendencias integer;
BEGIN
  total := private.gerar_checape(p_mes);
  tendencias := private.gerar_alertas_tendencia(p_mes);
  RETURN total + tendencias;
END;
$function$;

REVOKE ALL ON FUNCTION public.gerar_checape(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gerar_checape(uuid) TO authenticated;
