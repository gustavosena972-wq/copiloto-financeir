-- Exported from production supabase_migrations (version 20261103160907). Do not edit by hand.


CREATE OR REPLACE FUNCTION private.importar_itens(
  p_mes uuid,
  p_itens jsonb,
  p_modo text DEFAULT 'mesclar'
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  fam uuid;
  st text;
  ins integer := 0;
  total integer;
BEGIN
  SELECT m.familia_id, m.status INTO fam, st
  FROM public.meses m
  WHERE m.id = p_mes;

  IF fam IS NULL OR auth.uid() IS NULL OR NOT private.pode_editar(fam) THEN
    RAISE EXCEPTION 'sem permissão';
  END IF;
  IF st IS DISTINCT FROM 'aberto' THEN
    RAISE EXCEPTION 'mês fechado: reabra para importar';
  END IF;
  IF p_modo IS NULL OR p_modo NOT IN ('mesclar','substituir') THEN
    RAISE EXCEPTION 'modo de importação inválido';
  END IF;
  IF pg_catalog.jsonb_typeof(p_itens) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'a importação deve ser uma lista';
  END IF;

  total := pg_catalog.jsonb_array_length(p_itens);
  IF total < 1 OR total > 1000 THEN
    RAISE EXCEPTION 'a importação deve conter entre 1 e 1000 itens';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_array_elements(p_itens) e
    WHERE pg_catalog.jsonb_typeof(e) IS DISTINCT FROM 'object'
      OR coalesce(e->>'tipo','') NOT IN ('receita','despesa')
      OR nullif(pg_catalog.btrim(e->>'descricao'),'') IS NULL
      OR pg_catalog.char_length(pg_catalog.btrim(e->>'descricao')) > 160
      OR coalesce((e->>'valor') ~ '^[0-9]+([.][0-9]{1,2})?$',false) = false
      OR (e->>'valor')::numeric <= 0
      OR (e->>'valor')::numeric > 100000000
      OR coalesce(nullif(e->>'status',''),'pendente') NOT IN ('pendente','pago','atrasado')
      OR coalesce(nullif(e->>'natureza_compromisso',''),'compra') NOT IN ('compra','financiamento')
      OR (nullif(e->>'data_vencimento','') IS NOT NULL
          AND (e->>'data_vencimento') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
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
    SELECT 1
    FROM pg_catalog.jsonb_array_elements(p_itens) e
    WHERE (nullif(e->>'parcela_atual','') IS NULL) <>
          (nullif(e->>'parcelas_total','') IS NULL)
       OR (nullif(e->>'parcela_atual','') IS NOT NULL
           AND (e->>'parcela_atual')::integer > (e->>'parcelas_total')::integer)
       OR (nullif(e->>'parcelas_total','') IS NOT NULL
           AND ((e->>'parcelas_total')::integer < 2
             OR (coalesce(nullif(e->>'natureza_compromisso',''),'compra') = 'compra'
                 AND (e->>'parcelas_total')::integer > 30)
             OR (coalesce(nullif(e->>'natureza_compromisso',''),'compra') = 'financiamento'
                 AND (e->>'parcelas_total')::integer > 600)))
       OR (coalesce(nullif(e->>'natureza_compromisso',''),'compra') = 'financiamento'
           AND nullif(e->>'parcelas_total','') IS NULL)
  ) THEN
    RAISE EXCEPTION 'dados de parcelamento inválidos: confira parcela atual, total e natureza do compromisso';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_mes::text));

  IF p_modo = 'substituir' THEN
    DELETE FROM public.lancamentos WHERE mes_id = p_mes;
  END IF;

  WITH novos AS (
    SELECT
      e->>'tipo' AS tipo,
      pg_catalog.btrim(e->>'descricao') AS descricao,
      (e->>'valor')::numeric AS valor,
      nullif(e->>'categoria_id','')::uuid AS categoria_id,
      nullif(e->>'data_vencimento','')::date AS data_vencimento,
      coalesce(nullif(e->>'status',''),'pendente') AS status,
      nullif(e->>'parcela_atual','')::integer AS pa,
      nullif(e->>'parcelas_total','')::integer AS pt,
      coalesce(nullif(e->>'natureza_compromisso',''),'compra') AS natureza_compromisso,
      pg_catalog.left(nullif(e->>'observacao',''),500) AS obs,
      ord,
      pg_catalog.row_number() OVER (
        PARTITION BY e->>'tipo', pg_catalog.btrim(e->>'descricao'), (e->>'valor')::numeric
        ORDER BY ord
      ) AS rn
    FROM pg_catalog.jsonb_array_elements(p_itens) WITH ORDINALITY t(e,ord)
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
    parcela_atual, parcelas_total, natureza_compromisso,
    observacao, origem, criado_por
  )
  SELECT
    fam, p_mes, n.tipo, n.descricao, n.valor, n.categoria_id,
    n.data_vencimento,
    CASE WHEN n.status = 'pago' THEN current_date ELSE NULL END,
    n.status,
    n.pa, n.pt, n.natureza_compromisso,
    n.obs, 'importacao_arquivo', auth.uid()
  FROM novos n
  LEFT JOIN existentes e
    ON e.tipo = n.tipo AND e.descricao = n.descricao AND e.valor = n.valor
  WHERE n.rn > coalesce(e.quantidade,0)
  ORDER BY n.ord;

  GET DIAGNOSTICS ins = ROW_COUNT;
  RETURN pg_catalog.jsonb_build_object('inseridos', ins, 'ja_existiam', total - ins);
END
$function$;

CREATE OR REPLACE FUNCTION public.importar_itens(
  p_mes uuid,
  p_itens jsonb,
  p_modo text DEFAULT 'mesclar'
) RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
  SELECT private.importar_itens($1,$2,$3)
$function$;

REVOKE ALL ON FUNCTION private.importar_itens(uuid,jsonb,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.importar_itens(uuid,jsonb,text) TO authenticated;
REVOKE ALL ON FUNCTION public.importar_itens(uuid,jsonb,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.importar_itens(uuid,jsonb,text) TO authenticated;
