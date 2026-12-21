-- Exported from production supabase_migrations (version 20261103153326). Do not edit by hand.

CREATE OR REPLACE FUNCTION private.importar_itens(p_mes uuid, p_itens jsonb, p_modo text DEFAULT 'mesclar'::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  fam uuid;
  st text;
  ins int := 0;
  total int;
BEGIN
  SELECT familia_id, status INTO fam, st
  FROM public.meses
  WHERE id = p_mes;

  IF fam IS NULL OR auth.uid() IS NULL OR NOT pode_editar(fam) THEN
    RAISE EXCEPTION 'sem permissão';
  END IF;
  IF st IS DISTINCT FROM 'aberto' THEN
    RAISE EXCEPTION 'mês fechado: reabra para importar';
  END IF;
  IF p_modo IS NULL OR p_modo NOT IN ('mesclar','substituir') THEN
    RAISE EXCEPTION 'modo de importação inválido';
  END IF;
  IF jsonb_typeof(p_itens) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'a importação deve ser uma lista';
  END IF;

  total := jsonb_array_length(p_itens);
  IF total < 1 OR total > 1000 THEN
    RAISE EXCEPTION 'a importação deve conter entre 1 e 1000 itens';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_itens) e
    WHERE jsonb_typeof(e) IS DISTINCT FROM 'object'
      OR coalesce(e->>'tipo','') NOT IN ('receita','despesa')
      OR nullif(trim(e->>'descricao'),'') IS NULL
      OR char_length(trim(e->>'descricao')) > 160
      OR coalesce((e->>'valor') ~ '^[0-9]+([.][0-9]{1,2})?$',false) = false
      OR (e->>'valor')::numeric <= 0
      OR (e->>'valor')::numeric > 100000000
      OR coalesce(nullif(e->>'status',''),'pendente') NOT IN ('pendente','pago','atrasado')
      OR (nullif(e->>'data_vencimento','') IS NOT NULL
          AND (e->>'data_vencimento') !~ '^\d{4}-\d{2}-\d{2}$')
      OR (nullif(e->>'parcela_atual','') IS NOT NULL
          AND (e->>'parcela_atual') !~ '^[1-9][0-9]{0,2}$')
      OR (nullif(e->>'parcelas_total','') IS NOT NULL
          AND (e->>'parcelas_total') !~ '^[1-9][0-9]{0,2}$')
      OR (nullif(e->>'categoria_id','') IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.categorias c
        WHERE c.id = nullif(e->>'categoria_id','')::uuid
          AND c.familia_id = fam
          AND c.tipo = e->>'tipo'
      ))
  ) THEN
    RAISE EXCEPTION 'há itens inválidos ou categoria de outra família na importação';
  END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_itens) e
    WHERE nullif(e->>'parcela_atual','') IS NOT NULL
      AND nullif(e->>'parcelas_total','') IS NOT NULL
      AND (e->>'parcela_atual')::int > (e->>'parcelas_total')::int
  ) THEN
    RAISE EXCEPTION 'número da parcela não pode superar o total';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(p_mes::text));

  IF p_modo = 'substituir' THEN
    DELETE FROM public.lancamentos WHERE mes_id = p_mes;
  END IF;

  WITH novos AS (
    SELECT
      e->>'tipo' AS tipo,
      trim(e->>'descricao') AS descricao,
      (e->>'valor')::numeric AS valor,
      nullif(e->>'categoria_id','')::uuid AS categoria_id,
      nullif(e->>'data_vencimento','')::date AS data_vencimento,
      coalesce(nullif(e->>'status',''),'pendente') AS status,
      nullif(e->>'parcela_atual','')::int AS pa,
      nullif(e->>'parcelas_total','')::int AS pt,
      left(nullif(e->>'observacao',''),500) AS obs,
      ord,
      row_number() OVER (
        PARTITION BY e->>'tipo', trim(e->>'descricao'), (e->>'valor')::numeric
        ORDER BY ord
      ) AS rn
    FROM jsonb_array_elements(p_itens) WITH ORDINALITY t(e,ord)
  ),
  existentes AS (
    SELECT tipo, descricao, valor, count(*) AS quantidade
    FROM public.lancamentos
    WHERE mes_id = p_mes
    GROUP BY tipo, descricao, valor
  )
  INSERT INTO public.lancamentos (
    familia_id, mes_id, tipo, descricao, valor, categoria_id,
    data_vencimento, data_pagamento, status,
    parcela_atual, parcelas_total, observacao, origem, criado_por
  )
  SELECT
    fam, p_mes, n.tipo, n.descricao, n.valor, n.categoria_id,
    n.data_vencimento,
    CASE WHEN n.status = 'pago' THEN current_date ELSE NULL END,
    n.status,
    n.pa, n.pt, n.obs, 'importacao_arquivo', auth.uid()
  FROM novos n
  LEFT JOIN existentes e
    ON e.tipo = n.tipo AND e.descricao = n.descricao AND e.valor = n.valor
  WHERE n.rn > coalesce(e.quantidade,0)
  ORDER BY n.ord;

  GET DIAGNOSTICS ins = ROW_COUNT;
  RETURN jsonb_build_object('inseridos', ins, 'ja_existiam', total - ins);
END
$function$;
