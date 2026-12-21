-- Exported from production supabase_migrations (version 20261103153440). Do not edit by hand.

DO $migration$
DECLARE
  v_def text;
  v_old text := $old$
  select coalesce(sum(l.valor),0) into cartao from lancamentos l join contas_cartoes c on c.id = l.conta_id
    where l.mes_id = p_mes and l.tipo = 'despesa' and c.tipo = 'cartao';
$old$;
  v_new text := $new$
  select coalesce(sum(l.valor),0) into cartao
    from public.lancamentos l
    left join public.categorias cat on cat.id = l.categoria_id
    left join public.contas_cartoes cc on cc.id = l.conta_id
   where l.mes_id = p_mes and l.tipo = 'despesa'
     and (cat.grupo = 'cartoes' or cc.tipo = 'cartao');
$new$;
BEGIN
  SELECT pg_get_functiondef('private.gerar_checape(uuid)'::regprocedure) INTO v_def;
  IF position(v_old in v_def) = 0 THEN
    RAISE EXCEPTION 'Não foi possível localizar o cálculo de gastos no cartão para atualizar o Checape.';
  END IF;
  EXECUTE replace(v_def, v_old, v_new);
END
$migration$;
