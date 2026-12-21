-- Exported from production supabase_migrations (version 20261102175454). Do not edit by hand.

CREATE OR REPLACE FUNCTION public.importar_itens(p_mes uuid, p_itens jsonb, p_modo text DEFAULT 'mesclar'::text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE fam uuid; st text; ins int := 0; total int;
BEGIN
 SELECT familia_id,status INTO fam,st FROM public.meses WHERE id=p_mes;
 IF fam IS NULL OR auth.uid() IS NULL OR NOT pode_editar(fam) THEN RAISE EXCEPTION 'sem permissão'; END IF;
 IF st IS DISTINCT FROM 'aberto' THEN RAISE EXCEPTION 'mês fechado: reabra para importar'; END IF;
 IF p_modo NOT IN ('mesclar','substituir') THEN RAISE EXCEPTION 'modo de importação inválido'; END IF;
 IF jsonb_typeof(p_itens) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'a importação deve ser uma lista'; END IF;
 total:=jsonb_array_length(p_itens);
 IF total<1 OR total>1000 THEN RAISE EXCEPTION 'a importação deve conter entre 1 e 1000 itens'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_itens) e
  WHERE jsonb_typeof(e) IS DISTINCT FROM 'object'
  OR coalesce(e->>'tipo','') NOT IN ('receita','despesa')
  OR nullif(trim(e->>'descricao'),'') IS NULL OR char_length(trim(e->>'descricao'))>160
  OR coalesce((e->>'valor') ~ '^[0-9]+([.][0-9]{1,2})?$',false)=false
  OR (e->>'valor')::numeric<=0 OR (e->>'valor')::numeric>100000000
  OR (nullif(e->>'parcela_atual','') IS NOT NULL AND (e->>'parcela_atual') !~ '^[1-9][0-9]{0,2}$')
  OR (nullif(e->>'parcelas_total','') IS NOT NULL AND (e->>'parcelas_total') !~ '^[1-9][0-9]{0,2}$')
  OR (nullif(e->>'categoria_id','') IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM public.categorias c WHERE c.id=nullif(e->>'categoria_id','')::uuid AND c.familia_id=fam AND c.tipo=e->>'tipo'
  ))) THEN RAISE EXCEPTION 'há itens inválidos ou categoria de outra família na importação'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_itens) e WHERE nullif(e->>'parcela_atual','') IS NOT NULL AND nullif(e->>'parcelas_total','') IS NOT NULL AND (e->>'parcela_atual')::int>(e->>'parcelas_total')::int)
 THEN RAISE EXCEPTION 'número da parcela não pode superar o total'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext(p_mes::text));
 IF p_modo='substituir' THEN DELETE FROM public.lancamentos WHERE mes_id=p_mes; END IF;
 WITH novos AS (
  SELECT e->>'tipo' tipo,trim(e->>'descricao') descricao,(e->>'valor')::numeric valor,nullif(e->>'categoria_id','')::uuid categoria_id,
   nullif(e->>'parcela_atual','')::int pa,nullif(e->>'parcelas_total','')::int pt,left(nullif(e->>'observacao',''),500) obs,ord,
   row_number() OVER(PARTITION BY e->>'tipo',trim(e->>'descricao'),(e->>'valor')::numeric ORDER BY ord) rn
  FROM jsonb_array_elements(p_itens) WITH ORDINALITY t(e,ord)
 ), ex AS(SELECT tipo,descricao,valor,count(*) c FROM public.lancamentos WHERE mes_id=p_mes GROUP BY 1,2,3)
 INSERT INTO public.lancamentos(familia_id,mes_id,tipo,descricao,valor,categoria_id,parcela_atual,parcelas_total,observacao,status,origem,criado_por)
 SELECT fam,p_mes,n.tipo,n.descricao,n.valor,n.categoria_id,n.pa,n.pt,n.obs,'pendente','importacao_arquivo',auth.uid()
 FROM novos n LEFT JOIN ex ON ex.tipo=n.tipo AND ex.descricao=n.descricao AND ex.valor=n.valor WHERE n.rn>coalesce(ex.c,0) ORDER BY n.ord;
 GET DIAGNOSTICS ins=ROW_COUNT;
 RETURN jsonb_build_object('inseridos',ins,'ja_existiam',total-ins);
END $function$;

CREATE OR REPLACE FUNCTION public.criar_parcelado(p_mes uuid,p_descricao text,p_valor_parcela numeric,p_total integer,p_categoria uuid DEFAULT NULL::uuid,p_conta uuid DEFAULT NULL::uuid,p_membro uuid DEFAULT NULL::uuid,p_dia integer DEFAULT NULL::integer)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE fam uuid; v_ano int; v_mes int; grp uuid:=gen_random_uuid(); i int; t int; ty int; tm int; mid uuid; ultimo int; venc date; st text; desc_limpa text:=nullif(trim(p_descricao),'');
BEGIN
 SELECT m.familia_id,a.ano,m.mes INTO fam,v_ano,v_mes FROM public.meses m JOIN public.anos a ON a.id=m.ano_id WHERE m.id=p_mes;
 IF fam IS NULL OR auth.uid() IS NULL OR NOT pode_editar(fam) THEN RAISE EXCEPTION 'sem permissão'; END IF;
 IF desc_limpa IS NULL OR char_length(desc_limpa)>160 THEN RAISE EXCEPTION 'descrição inválida'; END IF;
 IF p_total IS NULL OR p_total<2 OR p_total>30 THEN RAISE EXCEPTION 'a quantidade deve estar entre 2 e 30 parcelas'; END IF;
 IF p_valor_parcela IS NULL OR p_valor_parcela<=0 OR p_valor_parcela>100000000 THEN RAISE EXCEPTION 'valor da parcela inválido'; END IF;
 IF p_dia IS NOT NULL AND (p_dia<1 OR p_dia>31) THEN RAISE EXCEPTION 'dia de vencimento inválido'; END IF;
 IF p_categoria IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.categorias WHERE id=p_categoria AND familia_id=fam AND tipo='despesa') THEN RAISE EXCEPTION 'categoria inválida para esta família'; END IF;
 IF p_conta IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.contas_cartoes WHERE id=p_conta AND familia_id=fam) THEN RAISE EXCEPTION 'conta inválida para esta família'; END IF;
 IF p_membro IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.membros WHERE id=p_membro AND familia_id=fam) THEN RAISE EXCEPTION 'membro inválido para esta família'; END IF;
 FOR i IN 1..p_total LOOP
  t:=(v_ano*12+v_mes-1)+(i-1); ty:=t/12; tm:=t%12+1; mid:=public.garantir_mes(fam,ty,tm);
  SELECT status INTO st FROM public.meses WHERE id=mid AND familia_id=fam;
  IF st IS DISTINCT FROM 'aberto' THEN RAISE EXCEPTION 'o mês %/% está fechado; reabra antes de parcelar',tm,ty; END IF;
  ultimo:=extract(day FROM ((make_date(ty,tm,1)+interval '1 month')::date-1))::int;
  venc:=make_date(ty,tm,least(coalesce(p_dia,extract(day FROM current_date)::int),ultimo));
  INSERT INTO public.lancamentos(familia_id,mes_id,membro_id,categoria_id,conta_id,tipo,descricao,valor,data_vencimento,parcela_atual,parcelas_total,grupo_parcelas,origem,criado_por)
  VALUES(fam,mid,p_membro,p_categoria,p_conta,'despesa',desc_limpa,p_valor_parcela,venc,i,p_total,grp,'parcelamento',auth.uid());
 END LOOP;
 RETURN grp;
END $function$;
