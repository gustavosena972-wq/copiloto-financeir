-- Exported from production supabase_migrations (version 20261102155508). Do not edit by hand.

CREATE OR REPLACE FUNCTION public.criar_parcelado_v2(
  p_familia uuid,
  p_data_inicio date,
  p_descricao text,
  p_valor_total numeric,
  p_total integer,
  p_categoria uuid DEFAULT NULL::uuid,
  p_membro uuid DEFAULT NULL::uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  grp uuid := gen_random_uuid();
  i integer;
  v_total_cent bigint;
  v_base_cent bigint;
  v_valor_cent bigint;
  v_data_mes date;
  v_ano integer;
  v_mes integer;
  v_ultimo integer;
  v_dia integer;
  mid uuid;
  st text;
  v_desc text := nullif(trim(p_descricao), '');
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'não autenticado';
  END IF;
  IF NOT pode_editar(p_familia) THEN
    RAISE EXCEPTION 'sem permissão para editar esta família';
  END IF;
  IF p_data_inicio IS NULL OR p_data_inicio < DATE '2000-01-01' OR p_data_inicio > DATE '2100-12-31' THEN
    RAISE EXCEPTION 'data inicial inválida';
  END IF;
  IF v_desc IS NULL OR char_length(v_desc) > 160 THEN
    RAISE EXCEPTION 'a descrição deve ter entre 1 e 160 caracteres';
  END IF;
  IF p_total IS NULL OR p_total < 2 OR p_total > 30 THEN
    RAISE EXCEPTION 'a quantidade deve estar entre 2 e 30 parcelas';
  END IF;
  IF p_valor_total IS NULL OR p_valor_total <= 0 OR p_valor_total > 100000000 THEN
    RAISE EXCEPTION 'valor total inválido';
  END IF;
  v_total_cent := round(p_valor_total * 100)::bigint;
  IF v_total_cent < p_total THEN
    RAISE EXCEPTION 'o valor total não cobre ao menos R$ 0,01 por parcela';
  END IF;
  v_base_cent := v_total_cent / p_total;
  v_dia := extract(day FROM p_data_inicio)::integer;

  IF p_categoria IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.categorias
    WHERE id = p_categoria AND familia_id = p_familia AND tipo = 'despesa'
  ) THEN
    RAISE EXCEPTION 'categoria inválida para esta família';
  END IF;
  IF p_categoria IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.categorias
    WHERE id = p_categoria AND familia_id = p_familia
      AND lower(translate(trim(nome), 'ÁÀÂÃÄáàâãä', 'AAAAAaaaaa')) = 'agua'
  ) THEN
    RAISE EXCEPTION 'conta de água não pode ser parcelada';
  END IF;
  IF p_membro IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.membros
    WHERE id = p_membro AND familia_id = p_familia
  ) THEN
    RAISE EXCEPTION 'membro inválido para esta família';
  END IF;

  FOR i IN 1..p_total LOOP
    v_data_mes := (date_trunc('month', p_data_inicio)::date + make_interval(months => i - 1))::date;
    v_ano := extract(year FROM v_data_mes)::integer;
    v_mes := extract(month FROM v_data_mes)::integer;
    v_ultimo := extract(day FROM ((v_data_mes + interval '1 month')::date - 1))::integer;
    mid := public.garantir_mes(p_familia, v_ano, v_mes);
    SELECT status INTO st FROM public.meses WHERE id = mid AND familia_id = p_familia;
    IF st IS DISTINCT FROM 'aberto' THEN
      RAISE EXCEPTION 'o mês %/% está fechado ou indisponível', v_mes, v_ano;
    END IF;

    v_valor_cent := CASE WHEN i = p_total
      THEN v_total_cent - (v_base_cent * (p_total - 1))
      ELSE v_base_cent
    END;

    INSERT INTO public.lancamentos (
      familia_id, mes_id, membro_id, categoria_id, tipo, descricao, valor,
      status, data_vencimento, parcela_atual, parcelas_total, grupo_parcelas,
      origem, criado_por
    ) VALUES (
      p_familia, mid, p_membro, p_categoria, 'despesa', v_desc,
      v_valor_cent::numeric / 100,
      'pendente',
      make_date(v_ano, v_mes, least(v_dia, v_ultimo)),
      i, p_total, grp, 'parcelamento', auth.uid()
    );
  END LOOP;
  RETURN grp;
END
$function$;
