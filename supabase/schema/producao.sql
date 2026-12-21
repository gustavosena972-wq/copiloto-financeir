--
-- PostgreSQL database dump
--

\restrict a7eONHXVhtIovAS1mi9xXymTOM2v25XR1W434XbPOtN7t9hrbjwEnnyECZPOFit

-- Dumped from database version 17.12
-- Dumped by pg_dump version 17.12

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: private; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA private;


--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA public;


--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA public IS 'standard public schema';


--
-- Name: aceitar_convite(text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.aceitar_convite(p_codigo text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $_$
DECLARE
  c public.convites;
  email_usuario text := lower(trim(coalesce(auth.jwt() ->> 'email','')));
  inseridos integer := 0;
  codigo_limpo text := upper(trim(coalesce(p_codigo,'')));
  plano_familia text;
  acesso_familia timestamptz;
  limite_membros integer;
  total_membros integer;
  modo_teste boolean := private.modo_teste_gratuito();
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'não autenticado';
  END IF;
  IF codigo_limpo !~ '^([A-F0-9]{8}|[A-F0-9]{24})$' THEN
    RAISE EXCEPTION 'código de convite inválido';
  END IF;

  SELECT * INTO c FROM public.convites
   WHERE codigo = codigo_limpo AND usado_por IS NULL AND expira_em > now()
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'convite inválido, expirado ou já utilizado';
  END IF;
  IF c.papel NOT IN ('editor','leitor') THEN
    RAISE EXCEPTION 'papel do convite inválido; solicite um novo convite';
  END IF;
  IF c.email IS NOT NULL AND lower(trim(c.email)) <> email_usuario THEN
    RAISE EXCEPTION 'este convite foi enviado para outro e-mail';
  END IF;

  IF EXISTS (SELECT 1 FROM public.membros WHERE usuario_id = auth.uid() AND familia_id <> c.familia_id) THEN
    RAISE EXCEPTION 'cada conta pode pertencer a uma única família; este usuário já está vinculado a outra família';
  END IF;

  IF EXISTS (SELECT 1 FROM public.membros WHERE familia_id = c.familia_id AND usuario_id = auth.uid()) THEN
    UPDATE public.convites SET usado_por = auth.uid() WHERE id = c.id;
    RETURN c.familia_id;
  END IF;

  SELECT plano, acesso_ate INTO plano_familia, acesso_familia
    FROM public.familias WHERE id = c.familia_id FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'família não encontrada'; END IF;
  IF NOT modo_teste AND (acesso_familia IS NULL OR acesso_familia <= now()) THEN
    RAISE EXCEPTION 'a assinatura desta família não está ativa; peça ao responsável para regularizar o acesso';
  END IF;

  limite_membros := CASE
    WHEN modo_teste THEN NULL
    WHEN plano_familia = 'pro' THEN 2
    WHEN plano_familia = 'max' THEN 6
    ELSE NULL
  END;

  IF limite_membros IS NOT NULL THEN
    SELECT count(*)::integer INTO total_membros FROM public.membros WHERE familia_id = c.familia_id AND saiu_em IS NULL;
    IF total_membros >= limite_membros THEN
      RAISE EXCEPTION 'limite de pessoas do plano atingido; peça ao responsável para ajustar o plano';
    END IF;
  END IF;

  INSERT INTO public.membros (familia_id, usuario_id, nome, papel)
  SELECT c.familia_id, auth.uid(), coalesce(nullif(trim(nome),''),'Membro'), c.papel
    FROM public.perfis WHERE id = auth.uid();

  GET DIAGNOSTICS inseridos = ROW_COUNT;
  IF inseridos <> 1 THEN
    RAISE EXCEPTION 'perfil do usuário não encontrado; entre novamente e tente outra vez';
  END IF;

  UPDATE public.convites SET usado_por = auth.uid() WHERE id = c.id;
  RETURN c.familia_id;
END
$_$;


--
-- Name: aceitar_sugestao(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.aceitar_sugestao(p_sug uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
declare
  s public.sugestoes;
begin
  select * into s from public.sugestoes where id = p_sug for update;
  if not found or not public.pode_editar(s.familia_id) then
    raise exception 'sem permissão';
  end if;

  if s.tipo = 'corte' and s.categoria_id is not null and s.base_calculo ? 'total_categoria' then
    update public.categorias
       set meta_mensal = (s.base_calculo->>'total_categoria')::numeric - coalesce(s.economia_estimada,0)
     where id = s.categoria_id
       and familia_id = s.familia_id;
    if not found then
      raise exception 'categoria não pertence à família da sugestão';
    end if;
  end if;

  update public.sugestoes set status = 'aceita' where id = p_sug;
end
$$;


--
-- Name: admin_listar_compras_google_play(text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.admin_listar_compras_google_play(p_status text DEFAULT 'pendente'::text) RETURNS TABLE(id uuid, familia text, email text, produto_id text, plano text, valor numeric, pedido_google text, status text, criado_em timestamp with time zone, acesso_ate timestamp with time zone)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
begin
  if auth.uid() is null or not public.eh_admin() then
    raise exception 'sem permissão';
  end if;
  return query
    select g.id, f.nome, u.email::text, g.produto_id, g.plano,
           g.valor, g.pedido_google, g.status, g.criado_em, f.acesso_ate
    from public.google_play_compras g
    join public.familias f on f.id = g.familia_id
    left join auth.users u on u.id = g.usuario_id
    where p_status = 'todos' or g.status = p_status
    order by g.criado_em desc
    limit 200;
end;
$$;


--
-- Name: admin_listar_pagamentos(text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.admin_listar_pagamentos(p_status text DEFAULT 'pendente'::text) RETURNS TABLE(id uuid, familia text, email text, pagador_nome text, horario_informado text, nota text, valor numeric, status text, informado_em timestamp with time zone, acesso_ate timestamp with time zone)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
begin
  if not eh_admin() then raise exception 'sem permissão'; end if;
  return query
    select p.id, f.nome, u.email::text, p.pagador_nome, p.horario_informado, p.nota, p.valor, p.status, p.informado_em, f.acesso_ate
    from pagamentos p join familias f on f.id = p.familia_id left join auth.users u on u.id = p.usuario_id
    where p_status = 'todos' or p.status = p_status
    order by p.informado_em desc limit 200;
end $$;


--
-- Name: admin_resumo(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.admin_resumo() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
begin
  if not eh_admin() then raise exception 'sem permissão'; end if;
  return jsonb_build_object(
    'contas', (select count(*) from auth.users),
    'familias', (select count(*) from familias),
    'ativas', (select count(*) from familias where acesso_ate > now()),
    'vencidas', (select count(*) from familias where acesso_ate <= now()),
    'sem_pagamento', (select count(*) from familias where acesso_ate is null),
    'pendentes', (select count(*) from pagamentos where status = 'pendente'),
    'receita_total', (select coalesce(sum(valor),0) from pagamentos where status = 'aprovado'),
    'receita_30d', (select coalesce(sum(valor),0) from pagamentos where status = 'aprovado' and decidido_em > now() - interval '30 days'),
    'vencem_7d', (select count(*) from familias where acesso_ate between now() and now() + interval '7 days'));
end $$;


--
-- Name: admin_salvar_config(jsonb); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.admin_salvar_config(p_itens jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $_$
declare
  k text;
  v text;
  permitidas text[] := array['pix_chave','pix_valor','pix_dias','pix_nome','pix_cidade','operador_nome','operador_cnpj','contato_email','versao_termos'];
begin
  if not eh_admin() then raise exception 'sem permissão'; end if;
  if jsonb_typeof(p_itens) is distinct from 'object'
     or (select count(*) from jsonb_object_keys(p_itens)) > 20 then
    raise exception 'configurações devem ser enviadas em um objeto válido';
  end if;
  for k, v in select key, value from jsonb_each_text(p_itens)
  loop
    if not (k = any(permitidas)) then raise exception 'configuração inválida: %', k; end if;
    if k = 'pix_valor' then
      if v !~ '^[0-9]+([.][0-9]{1,2})?$' or v::numeric <= 0 or v::numeric > 1000 then
        raise exception 'valor inválido';
      end if;
    end if;
    if k = 'pix_dias' then
      if v !~ '^[0-9]+$' or v::int < 1 or v::int > 3650 then raise exception 'dias inválidos'; end if;
    end if;
    if k = 'pix_chave' and char_length(v) not between 5 and 77 then raise exception 'chave Pix inválida'; end if;
    insert into public.config_app (chave, valor)
    values (k, left(v, 200))
    on conflict (chave) do update set valor = excluded.valor;
  end loop;
end
$_$;


--
-- Name: apagar_mes(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.apagar_mes(p_mes uuid) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
DECLARE
  fam uuid;
  st text;
  qtd int;
BEGIN
  SELECT familia_id, status INTO fam, st
    FROM public.meses WHERE id = p_mes;
  IF fam IS NULL OR NOT pode_editar(fam) THEN
    RAISE EXCEPTION 'sem permissão';
  END IF;
  IF st <> 'aberto' THEN
    RAISE EXCEPTION 'mês fechado: reabra antes de apagar os lançamentos';
  END IF;
  DELETE FROM public.sugestoes WHERE mes_id = p_mes;
  DELETE FROM public.lancamentos WHERE mes_id = p_mes;
  GET DIAGNOSTICS qtd = ROW_COUNT;
  RETURN qtd;
END
$$;


--
-- Name: apagar_todos_meses(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.apagar_todos_meses(p_ano uuid) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
DECLARE
  fam uuid;
  qtd int;
BEGIN
  SELECT familia_id INTO fam FROM public.anos WHERE id = p_ano;
  IF fam IS NULL OR NOT eh_dono(fam) THEN
    RAISE EXCEPTION 'apenas o dono apaga todos os meses';
  END IF;
  DELETE FROM public.sugestoes
   WHERE mes_id IN (SELECT id FROM public.meses WHERE ano_id = p_ano);
  DELETE FROM public.lancamentos
   WHERE mes_id IN (SELECT id FROM public.meses WHERE ano_id = p_ano);
  GET DIAGNOSTICS qtd = ROW_COUNT;
  RETURN qtd;
END
$$;


--
-- Name: aprovar_compra_google_play(uuid, integer); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.aprovar_compra_google_play(p_id uuid, p_dias integer DEFAULT 30) RETURNS timestamp with time zone
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
declare compra public.google_play_compras; novo timestamptz;
begin
  if auth.uid() is null or not public.eh_admin() then raise exception 'sem permissão'; end if;
  if p_dias is null or p_dias <> 30 then raise exception 'compras Google Play concedem exatamente 30 dias'; end if;
  select * into compra from public.google_play_compras where id=p_id and status='pendente' for update;
  if not found then raise exception 'compra não encontrada ou já decidida'; end if;
  update public.familias
    set plano=compra.plano,
        acesso_ate=greatest(coalesce(acesso_ate,now()),now()) + interval '30 days'
    where id=compra.familia_id
    returning acesso_ate into novo;
  if not found then raise exception 'família não encontrada'; end if;
  update public.google_play_compras
    set status='aprovado', decidido_em=now(), decidido_por=auth.uid()
    where id=p_id;
  return novo;
end;
$$;


--
-- Name: aprovar_pagamento(uuid, integer); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.aprovar_pagamento(p_id uuid, p_dias integer DEFAULT 30) RETURNS timestamp with time zone
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
declare
  p public.pagamentos;
  novo timestamptz;
  valor_esperado numeric;
begin
  if auth.uid() is null or not public.eh_admin() then
    raise exception 'sem permissão';
  end if;

  if p_dias is null or p_dias < 1 or p_dias > 3650 then
    raise exception 'dias inválidos';
  end if;

  select * into p
  from public.pagamentos
  where id = p_id and status = 'pendente'
  for update;

  if not found then
    raise exception 'pagamento não encontrado ou já decidido';
  end if;

  valor_esperado := case
    when p.plano = 'max' then 30
    when p.plano = 'ultra' then 50
    else 20
  end;

  if p.plano not in ('pro','max','ultra') or p.valor <> valor_esperado then
    raise exception 'plano ou valor do pagamento inválido';
  end if;

  update public.familias
  set plano = p.plano,
      acesso_ate = greatest(coalesce(acesso_ate, now()), now()) + make_interval(days => p_dias)
  where id = p.familia_id
  returning acesso_ate into novo;

  if not found then
    raise exception 'família do pagamento não encontrada';
  end if;

  update public.pagamentos
  set status = 'aprovado',
      dias_concedidos = p_dias,
      decidido_em = now(),
      decidido_por = auth.uid()
  where id = p_id;

  return novo;
end;
$$;


--
-- Name: copiar_mes_anterior(uuid, boolean); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.copiar_mes_anterior(p_mes uuid, p_cartoes boolean DEFAULT false) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
declare fam uuid; v_ano int; v_mes int; st text; prev uuid; qtd int;
begin
  select m.familia_id, a.ano, m.mes, m.status
    into fam, v_ano, v_mes, st
    from public.meses m join public.anos a on a.id = m.ano_id
   where m.id = p_mes;
  if fam is null or not pode_editar(fam) then raise exception 'sem permissão'; end if;
  if st is distinct from 'aberto' then raise exception 'mês fechado ou indisponível'; end if;
  select m2.id into prev
    from public.meses m2 join public.anos a2 on a2.id = m2.ano_id
   where m2.familia_id = fam and a2.ano*12 + m2.mes = v_ano*12 + v_mes - 1;
  if prev is null then raise exception 'não existe um mês anterior para copiar'; end if;
  perform pg_advisory_xact_lock(hashtext(p_mes::text));
  insert into public.lancamentos (
    familia_id, mes_id, membro_id, categoria_id, conta_id, tipo, descricao, valor,
    data_vencimento, status, parcela_atual, parcelas_total, grupo_parcelas, observacao, origem, criado_por
  )
  select l.familia_id, p_mes, l.membro_id, l.categoria_id, l.conta_id, l.tipo, l.descricao, l.valor,
         case when l.data_vencimento is not null then (l.data_vencimento + interval '1 month')::date end,
         'pendente', case when l.parcelas_total is not null then coalesce(l.parcela_atual,0) + 1 end,
         l.parcelas_total, l.grupo_parcelas, l.observacao, 'recorrencia', auth.uid()
    from public.lancamentos l
    left join public.categorias c on c.id = l.categoria_id
   where l.mes_id = prev and l.familia_id = fam and l.tipo <> 'transferencia'
     and (l.parcelas_total is null or coalesce(l.parcela_atual,1) < l.parcelas_total)
     and (p_cartoes or coalesce(c.grupo,'') <> 'cartoes')
     and not exists (
       select 1 from public.lancamentos x
        where x.mes_id = p_mes and x.familia_id = fam
          and x.tipo = l.tipo and lower(x.descricao) = lower(l.descricao)
     );
  get diagnostics qtd = row_count;
  return qtd;
end
$$;


--
-- Name: criar_compromisso_v3(uuid, date, text, numeric, integer, uuid, uuid, text, text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.criar_compromisso_v3(p_familia uuid, p_data_inicio date, p_descricao text, p_valor_base numeric, p_total integer, p_categoria uuid DEFAULT NULL::uuid, p_membro uuid DEFAULT NULL::uuid, p_natureza text DEFAULT 'compra'::text, p_status text DEFAULT 'pendente'::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $_$
DECLARE
  grp uuid := pg_catalog.gen_random_uuid();
  i integer;
  v_base_cent bigint;
  v_valor_cent bigint;
  v_data_mes date;
  v_ano integer;
  v_mes integer;
  v_ultimo integer;
  mid uuid;
  st text;
  v_status text;
  v_desc text := nullif(pg_catalog.btrim(p_descricao), '');
  v_limite integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'não autenticado';
  END IF;
  IF NOT private.pode_editar(p_familia) THEN
    RAISE EXCEPTION 'sem permissão para editar esta família';
  END IF;
  IF p_natureza NOT IN ('compra','financiamento') THEN
    RAISE EXCEPTION 'tipo de compromisso inválido';
  END IF;
  IF p_status IS NULL OR p_status NOT IN ('pendente','pago','atrasado') THEN
    RAISE EXCEPTION 'status inicial inválido';
  END IF;
  v_limite := CASE WHEN p_natureza = 'financiamento' THEN 600 ELSE 30 END;
  IF p_data_inicio IS NULL OR p_data_inicio < DATE '2000-01-01' OR p_data_inicio > DATE '2100-12-31' THEN
    RAISE EXCEPTION 'data inicial inválida';
  END IF;
  IF p_total IS NOT NULL AND p_total >= 2 AND
     (pg_catalog.date_trunc('month', p_data_inicio)::date + pg_catalog.make_interval(months => p_total - 1))::date > DATE '2100-12-01' THEN
    RAISE EXCEPTION 'a última parcela ultrapassa o limite de datas do sistema';
  END IF;
  IF v_desc IS NULL OR pg_catalog.char_length(v_desc) > 160 THEN
    RAISE EXCEPTION 'a descrição deve ter entre 1 e 160 caracteres';
  END IF;
  IF p_total IS NULL OR p_total < 2 OR p_total > v_limite THEN
    RAISE EXCEPTION 'quantidade de parcelas fora do limite para este compromisso';
  END IF;
  IF p_valor_base IS NULL OR p_valor_base <= 0 OR p_valor_base > 100000000 THEN
    RAISE EXCEPTION 'valor informado inválido';
  END IF;
  v_base_cent := pg_catalog.round(p_valor_base * 100)::bigint;
  IF v_base_cent < 1 THEN
    RAISE EXCEPTION 'o valor deve ser de pelo menos R$ 0,01';
  END IF;
  IF p_natureza = 'compra' AND v_base_cent < p_total THEN
    RAISE EXCEPTION 'o valor total não cobre ao menos R$ 0,01 por parcela';
  END IF;
  IF p_categoria IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.categorias
    WHERE id = p_categoria AND familia_id = p_familia AND tipo = 'despesa'
  ) THEN
    RAISE EXCEPTION 'categoria inválida para esta família';
  END IF;
  IF p_membro IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.membros
    WHERE id = p_membro AND familia_id = p_familia
  ) THEN
    RAISE EXCEPTION 'membro inválido para esta família';
  END IF;

  FOR i IN 1..p_total LOOP
    v_data_mes := (pg_catalog.date_trunc('month', p_data_inicio)::date + pg_catalog.make_interval(months => i - 1))::date;
    v_ano := extract(year FROM v_data_mes)::integer;
    v_mes := extract(month FROM v_data_mes)::integer;
    v_ultimo := extract(day FROM ((v_data_mes + interval '1 month')::date - 1))::integer;
    mid := public.garantir_mes(p_familia, v_ano, v_mes);
    SELECT status INTO st FROM public.meses WHERE id = mid AND familia_id = p_familia;
    IF st IS DISTINCT FROM 'aberto' THEN
      RAISE EXCEPTION 'o mês %/% está fechado ou indisponível', v_mes, v_ano;
    END IF;

    IF p_natureza = 'financiamento' THEN
      v_valor_cent := v_base_cent;
    ELSE
      v_valor_cent := CASE WHEN i = p_total
        THEN v_base_cent - (v_base_cent / p_total) * (p_total - 1)
        ELSE v_base_cent / p_total
      END;
    END IF;

    v_status := CASE WHEN i = 1 THEN p_status ELSE 'pendente' END;
    INSERT INTO public.lancamentos (
      familia_id, mes_id, membro_id, categoria_id, tipo, descricao, valor,
      status, data_pagamento, data_vencimento, parcela_atual, parcelas_total,
      grupo_parcelas, natureza_compromisso, origem, criado_por
    ) VALUES (
      p_familia, mid, p_membro, p_categoria, 'despesa', v_desc,
      v_valor_cent::numeric / 100,
      v_status,
      CASE WHEN v_status = 'pago' THEN current_date ELSE NULL END,
      pg_catalog.make_date(v_ano, v_mes, least(extract(day FROM p_data_inicio)::integer, v_ultimo)),
      i, p_total, grp, p_natureza, 'parcelamento', auth.uid()
    );
  END LOOP;
  RETURN grp;
END
$_$;


--
-- Name: criar_convite(uuid, text, text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.criar_convite(p_familia uuid, p_papel text DEFAULT 'editor'::text, p_email text DEFAULT NULL::text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
DECLARE
  cod text := upper(substr(replace(gen_random_uuid()::text,'-',''),1,24));
  email_limpo text := nullif(lower(trim(p_email)), '');
  parte_local text;
  parte_dominio text;
  plano_familia text;
  acesso_familia timestamptz;
  limite_membros integer;
  ocupadas integer;
  modo_teste boolean := private.modo_teste_gratuito();
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'não autenticado'; END IF;

  SELECT plano, acesso_ate INTO plano_familia, acesso_familia
    FROM public.familias WHERE id = p_familia FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'família não encontrada'; END IF;
  IF NOT modo_teste AND (acesso_familia IS NULL OR acesso_familia <= now()) THEN
    RAISE EXCEPTION 'a assinatura da família precisa estar ativa para gerar convites';
  END IF;
  IF NOT private.pode_editar(p_familia) THEN RAISE EXCEPTION 'sem permissão'; END IF;

  IF p_papel IS NULL OR p_papel NOT IN ('editor','leitor') THEN
    RAISE EXCEPTION 'papel inválido; use editor ou leitor';
  END IF;

  limite_membros := CASE
    WHEN modo_teste THEN NULL
    WHEN plano_familia = 'pro' THEN 2
    WHEN plano_familia = 'max' THEN 6
    ELSE NULL
  END;

  IF limite_membros IS NOT NULL THEN
    SELECT
      (SELECT count(*)::integer FROM public.membros WHERE familia_id = p_familia AND saiu_em IS NULL)
      +
      (SELECT count(*)::integer FROM public.convites
        WHERE familia_id = p_familia AND usado_por IS NULL AND expira_em > now())
      INTO ocupadas;
    IF ocupadas >= limite_membros THEN
      RAISE EXCEPTION 'limite de pessoas ou convites do plano atingido';
    END IF;
  END IF;

  IF email_limpo IS NOT NULL THEN
    parte_local := split_part(email_limpo, '@', 1);
    parte_dominio := split_part(email_limpo, '@', 2);
    IF char_length(email_limpo) > 254 OR position('@' in email_limpo) = 0
       OR parte_local = '' OR parte_dominio = '' OR position('.' in parte_dominio) < 2
       OR email_limpo LIKE '% %' OR email_limpo LIKE '%@%@%' THEN
      RAISE EXCEPTION 'e-mail inválido';
    END IF;
  END IF;

  INSERT INTO public.convites (familia_id, codigo, papel, email, criado_por)
  VALUES (p_familia, cod, p_papel, email_limpo, auth.uid());
  RETURN cod;
END
$$;


--
-- Name: criar_familia(text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.criar_familia(p_nome text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
DECLARE
  fam uuid;
  ano_uuid uuid;
  m integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'não autenticado';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('criar_familia:' || auth.uid()::text));

  SELECT familia_id INTO fam
    FROM public.membros
   WHERE usuario_id = auth.uid() AND papel = 'dono'
   ORDER BY criado_em
   LIMIT 1;
  IF fam IS NOT NULL THEN RETURN fam; END IF;

  IF EXISTS (SELECT 1 FROM public.membros WHERE usuario_id = auth.uid()) THEN
    RAISE EXCEPTION 'esta conta já está vinculada a uma família e não pode criar outra';
  END IF;

  INSERT INTO public.familias (nome, criado_por)
  VALUES (left(coalesce(nullif(trim(p_nome),''),'Minha família'),80),auth.uid())
  RETURNING id INTO fam;

  INSERT INTO public.membros (familia_id,usuario_id,nome,papel)
  SELECT fam,auth.uid(),coalesce(nullif(nome,''),'Eu'),'dono'
    FROM public.perfis WHERE id=auth.uid();

  INSERT INTO public.anos (familia_id,ano)
  VALUES (fam,extract(year FROM now())::integer)
  RETURNING id INTO ano_uuid;

  FOR m IN 1..12 LOOP
    INSERT INTO public.meses (ano_id,familia_id,mes) VALUES (ano_uuid,fam,m);
  END LOOP;

  INSERT INTO public.categorias (familia_id,nome,tipo,essencial,cor,grupo) VALUES
    (fam,'Moradia','despesa',true,'#6366f1','fixas'),
    (fam,'Contas básicas','despesa',true,'#14b8a6','fixas'),
    (fam,'Educação','despesa',true,'#3b82f6','fixas'),
    (fam,'Saúde','despesa',true,'#ef4444','fixas'),
    (fam,'Assinaturas','despesa',false,'#f97316','fixas'),
    (fam,'Dívidas','despesa',false,'#dc2626','fixas'),
    (fam,'Alimentação','despesa',true,'#22c55e','variaveis'),
    (fam,'Transporte','despesa',true,'#f59e0b','variaveis'),
    (fam,'Lazer','despesa',false,'#ec4899','variaveis'),
    (fam,'Compras','despesa',false,'#eab308','variaveis'),
    (fam,'Outros','despesa',false,'#64748b','variaveis'),
    (fam,'Cartão de crédito','despesa',false,'#a855f7','cartoes'),
    (fam,'Retirada mensal','despesa',false,'#0ea5e9','retirada'),
    (fam,'Salário','receita',false,'#16a34a','receita'),
    (fam,'Renda extra','receita',false,'#0ea5e9','receita');

  INSERT INTO public.categorias (familia_id,nome,tipo,essencial,parent_id,grupo)
  SELECT fam,s.nome,'despesa',p.essencial,p.id,p.grupo
    FROM (VALUES
      ('Moradia','Aluguel/Financiamento'),('Moradia','Condomínio'),('Moradia','IPTU'),
      ('Alimentação','Supermercado'),('Alimentação','Restaurantes'),
      ('Transporte','Combustível'),('Transporte','Transporte público'),('Transporte','Seguro veicular'),
      ('Contas básicas','Luz'),('Contas básicas','Água'),('Contas básicas','Internet'),('Contas básicas','Celular'),
      ('Saúde','Plano de saúde'),('Saúde','Farmácia'),
      ('Assinaturas','Streaming'),('Assinaturas','TV a cabo'),('Lazer','Viagens')
    ) AS s(pai,nome)
    JOIN public.categorias p
      ON p.familia_id=fam AND p.nome=s.pai AND p.parent_id IS NULL AND p.tipo='despesa';

  INSERT INTO public.contas_cartoes (familia_id,nome,tipo)
  VALUES (fam,'Carteira','dinheiro');

  RETURN fam;
END
$$;


--
-- Name: criar_parcelado_v2(uuid, date, text, numeric, integer, uuid, uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.criar_parcelado_v2(p_familia uuid, p_data_inicio date, p_descricao text, p_valor_total numeric, p_total integer, p_categoria uuid DEFAULT NULL::uuid, p_membro uuid DEFAULT NULL::uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $_$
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
  END IF;  IF p_membro IS NOT NULL AND NOT EXISTS (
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
$_$;


--
-- Name: desfazer(bigint); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.desfazer(p_hist bigint) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
DECLARE
  h public.historico;
  r public.lancamentos;
  mid uuid;
  fam uuid;
  st text;
BEGIN
  SELECT * INTO h
    FROM public.historico
   WHERE id = p_hist AND tabela = 'lancamentos';
  IF NOT FOUND OR NOT pode_editar(h.familia_id) THEN
    RAISE EXCEPTION 'sem permissão ou registro inválido';
  END IF;

  mid := coalesce(
    nullif(h.dados_antes ->> 'mes_id','')::uuid,
    nullif(h.dados_depois ->> 'mes_id','')::uuid
  );
  IF mid IS NULL THEN
    SELECT mes_id INTO mid FROM public.lancamentos WHERE id = h.registro_id;
  END IF;
  SELECT familia_id, status INTO fam, st FROM public.meses WHERE id = mid;
  IF fam IS DISTINCT FROM h.familia_id OR st IS DISTINCT FROM 'aberto' THEN
    RAISE EXCEPTION 'mês fechado ou registro indisponível: reabra o mês antes de desfazer';
  END IF;

  IF h.acao = 'INSERT' THEN
    DELETE FROM public.lancamentos WHERE id = h.registro_id;
  ELSIF h.acao = 'DELETE' THEN
    INSERT INTO public.lancamentos
    SELECT * FROM jsonb_populate_record(NULL::public.lancamentos, h.dados_antes);
  ELSE
    r := jsonb_populate_record(NULL::public.lancamentos, h.dados_antes);
    UPDATE public.lancamentos
       SET membro_id = r.membro_id,
           categoria_id = r.categoria_id,
           conta_id = r.conta_id,
           conta_destino_id = r.conta_destino_id,
           tipo = r.tipo,
           descricao = r.descricao,
           valor = r.valor,
           valor_previsto = r.valor_previsto,
           data_vencimento = r.data_vencimento,
           data_pagamento = r.data_pagamento,
           status = r.status,
           observacao = r.observacao
     WHERE id = h.registro_id;
  END IF;
END
$$;


--
-- Name: eh_admin(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.eh_admin() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
  select exists (select 1 from admins where user_id = (select auth.uid()));
$$;


--
-- Name: eh_dono(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.eh_dono(fam uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
  select eh_dono_base(fam) and tem_acesso(fam);
$$;


--
-- Name: eh_dono_base(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.eh_dono_base(fam uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
  select exists (select 1 from membros where familia_id = fam and usuario_id = (select auth.uid()) and papel = 'dono');
$$;


--
-- Name: eh_membro(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.eh_membro(fam uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
  select eh_membro_base(fam) and tem_acesso(fam);
$$;


--
-- Name: eh_membro_base(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.eh_membro_base(fam uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
  select exists (select 1 from membros where familia_id = fam and usuario_id = (select auth.uid()));
$$;


--
-- Name: excluir_minha_conta(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.excluir_minha_conta() RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $_$
DECLARE
  uid uuid := auth.uid();
  r record;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'não autenticado';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.membros d
    JOIN public.membros o ON o.familia_id = d.familia_id
    WHERE d.usuario_id = uid
      AND d.papel = 'dono'
      AND o.usuario_id IS NOT NULL
      AND o.usuario_id <> uid
  ) THEN
    RAISE EXCEPTION 'Você é dono de uma família que tem outras pessoas com login. Remova-as ou peça para uma delas assumir antes de excluir a conta.';
  END IF;

  DELETE FROM public.familias
  WHERE id IN (
    SELECT familia_id
    FROM public.membros
    WHERE usuario_id = uid AND papel = 'dono'
  );
  DELETE FROM public.membros WHERE usuario_id = uid;

  FOR r IN
    SELECT
      n.nspname AS schema_name,
      t.relname AS table_name,
      a.attname AS column_name
    FROM pg_catalog.pg_constraint c
    JOIN pg_catalog.pg_class t ON t.oid = c.conrelid
    JOIN pg_catalog.pg_namespace n ON n.oid = t.relnamespace
    JOIN pg_catalog.pg_attribute a
      ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    WHERE c.contype = 'f'
      AND c.confrelid = 'public.perfis'::regclass
      AND c.confdeltype = 'a'
      AND NOT a.attnotnull
      AND n.nspname = 'public'
  LOOP
    EXECUTE pg_catalog.format(
      'UPDATE %I.%I SET %I = NULL WHERE %I = $1',
      r.schema_name,
      r.table_name,
      r.column_name,
      r.column_name
    ) USING uid;
  END LOOP;

  DELETE FROM auth.users WHERE id = uid;
END;
$_$;


--
-- Name: exportar_tudo(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.exportar_tudo(p_familia uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT private.eh_membro(p_familia) THEN
    RAISE EXCEPTION 'sem permissão';
  END IF;

  RETURN jsonb_build_object(
    'exportado_em', now(),
    'familia', (
      SELECT to_jsonb(f) - 'acesso_ate'
      FROM public.familias f
      WHERE f.id = p_familia
    ),
    'membros', (
      SELECT coalesce(jsonb_agg(to_jsonb(x) - 'usuario_id'), '[]'::jsonb)
      FROM public.membros x
      WHERE x.familia_id = p_familia
    ),
    'anos', (
      SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
      FROM public.anos x
      WHERE x.familia_id = p_familia
    ),
    'meses', (
      SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
      FROM public.meses x
      WHERE x.familia_id = p_familia
    ),
    'categorias', (
      SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
      FROM public.categorias x
      WHERE x.familia_id = p_familia
    ),
    'tags', (
      SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
      FROM public.tags x
      WHERE x.familia_id = p_familia
    ),
    'contas_cartoes', (
      SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
      FROM public.contas_cartoes x
      WHERE x.familia_id = p_familia
    ),
    'lancamentos', (
      SELECT coalesce(jsonb_agg(to_jsonb(x) - 'criado_por'), '[]'::jsonb)
      FROM public.lancamentos x
      WHERE x.familia_id = p_familia
    ),
    'lancamento_tags', (
      SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
      FROM public.lancamento_tags x
      WHERE x.familia_id = p_familia
    ),
    'lancamento_divisoes', (
      SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
      FROM public.lancamento_divisoes x
      WHERE x.familia_id = p_familia
    ),
    'recorrencias', (
      SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
      FROM public.recorrencias x
      WHERE x.familia_id = p_familia
    ),
    'regras_categorizacao', (
      SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
      FROM public.regras_categorizacao x
      WHERE x.familia_id = p_familia
    ),
    'orcamentos', (
      SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
      FROM public.orcamentos x
      WHERE x.familia_id = p_familia
    ),
    'metas', (
      SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
      FROM public.metas x
      WHERE x.familia_id = p_familia
    ),
    'aportes_meta', (
      SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
      FROM public.aportes_meta x
      WHERE x.familia_id = p_familia
    ),
    'dividas', (
      SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
      FROM public.dividas x
      WHERE x.familia_id = p_familia
    ),
    'patrimonio_itens', (
      SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
      FROM public.patrimonio_itens x
      WHERE x.familia_id = p_familia
    ),
    'patrimonio_snapshots', (
      SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
      FROM public.patrimonio_snapshots x
      WHERE x.familia_id = p_familia
    ),
    'acertos', (
      SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
      FROM public.acertos x
      WHERE x.familia_id = p_familia
    ),
    'sugestoes', (
      SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
      FROM public.sugestoes x
      WHERE x.familia_id = p_familia
    ),
    'importacoes', (
      SELECT coalesce(jsonb_agg(to_jsonb(x) - 'criado_por'), '[]'::jsonb)
      FROM public.importacoes x
      WHERE x.familia_id = p_familia
    ),
    'historico', (
      SELECT coalesce(jsonb_agg(
        jsonb_build_object(
          'id', h.id,
          'tabela', h.tabela,
          'registro_id', h.registro_id,
          'acao', h.acao,
          'dados_antes', h.dados_antes - 'criado_por',
          'dados_depois', h.dados_depois - 'criado_por',
          'criado_em', h.criado_em
        )
      ), '[]'::jsonb)
      FROM public.historico h
      WHERE h.familia_id = p_familia
    ),
    'notificacoes', (
      SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
      FROM public.notificacoes x
      WHERE x.familia_id = p_familia
        AND x.usuario_id = v_uid
    ),
    'conversas_ia', (
      SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
      FROM public.conversas_ia x
      WHERE x.familia_id = p_familia
        AND (x.usuario_id IS NULL OR x.usuario_id = v_uid)
    ),
    'mensagens_ia', (
      SELECT coalesce(jsonb_agg(to_jsonb(m)), '[]'::jsonb)
      FROM public.mensagens_ia m
      JOIN public.conversas_ia c ON c.id = m.conversa_id
      WHERE m.familia_id = p_familia
        AND (c.usuario_id IS NULL OR c.usuario_id = v_uid)
    ),
    'planos', (
      SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
      FROM public.planos x
      WHERE x.familia_id = p_familia
        AND (x.usuario_id IS NULL OR x.usuario_id = v_uid)
    ),
    'consentimentos', (
      SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
      FROM public.consentimentos x
      WHERE x.usuario_id = v_uid
    ),
    'login', (
      SELECT coalesce(to_jsonb(x), '{}'::jsonb)
      FROM public.login_usuarios x
      WHERE x.user_id = v_uid
    ),
    'pagamentos', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', x.id,
        'valor', x.valor,
        'status', x.status,
        'plano', x.plano,
        'pagador_nome', x.pagador_nome,
        'informado_em', x.informado_em,
        'decidido_em', x.decidido_em,
        'dias_concedidos', x.dias_concedidos
      )), '[]'::jsonb)
      FROM public.pagamentos x
      WHERE x.familia_id = p_familia
        AND x.usuario_id = v_uid
    ),
    'compras_google_play', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', x.id,
        'produto_id', x.produto_id,
        'plano', x.plano,
        'valor', x.valor,
        'pedido_google', x.pedido_google,
        'comprado_em', x.comprado_em,
        'status', x.status,
        'criado_em', x.criado_em,
        'decidido_em', x.decidido_em
      )), '[]'::jsonb)
      FROM public.google_play_compras x
      WHERE x.familia_id = p_familia
        AND x.usuario_id = v_uid
    )
  );
END;
$$;


--
-- Name: fechar_ano(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.fechar_ano(p_ano uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
declare fam uuid; ano_num int; novo uuid; acum numeric;
begin
  select familia_id, ano into fam, ano_num from anos where id = p_ano;
  if not eh_dono(fam) then raise exception 'apenas o dono fecha o ano'; end if;
  select poupanca_acumulada into acum from v_resumo_anual where ano_id = p_ano and mes = 12;
  update meses set status = 'fechado', fechado_em = now() where ano_id = p_ano and status = 'aberto';
  update anos set status = 'fechado', fechado_em = now() where id = p_ano;
  perform garantir_mes(fam, ano_num + 1, 1);
  select id into novo from anos where familia_id = fam and ano = ano_num + 1;
  update anos set poupanca_inicial = coalesce(acum, 0) where id = novo;
  return novo;
end $$;


--
-- Name: fechar_mes(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.fechar_mes(p_mes uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
declare fam uuid;
begin
  select familia_id into fam from meses where id = p_mes;
  if not pode_editar(fam) then raise exception 'sem permissão'; end if;
  update meses set status = 'fechado', fechado_em = now() where id = p_mes;
end $$;


--
-- Name: garantir_mes(uuid, integer, integer); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.garantir_mes(p_fam uuid, p_ano integer, p_mes integer) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
declare ano_uuid uuid; mid uuid; m int;
begin
  if not pode_editar(p_fam) then raise exception 'sem permissão'; end if;
  insert into anos (familia_id, ano) values (p_fam, p_ano) on conflict do nothing;
  select id into ano_uuid from anos where familia_id = p_fam and ano = p_ano;
  for m in 1..12 loop
    insert into meses (ano_id, familia_id, mes) values (ano_uuid, p_fam, m) on conflict do nothing;
  end loop;
  select id into mid from meses where ano_id = ano_uuid and mes = p_mes;
  return mid;
end $$;


--
-- Name: gerar_alertas_tendencia(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.gerar_alertas_tendencia(p_mes uuid) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
declare
  fam uuid;
  ano_atual integer;
  mes_atual integer;
  r record;
  qtd integer := 0;
begin
  select m.familia_id, a.ano, m.mes
    into fam, ano_atual, mes_atual
  from public.meses m
  join public.anos a on a.id = m.ano_id
  where m.id = p_mes;

  if fam is null or not public.pode_editar(fam) then
    raise exception 'sem permissão';
  end if;

  for r in
    select c.id as categoria_id,
           c.nome,
           sum(l.valor) as atual,
           hist.media,
           hist.meses_comparados
    from public.lancamentos l
    join public.categorias c on c.id = l.categoria_id
    left join lateral (
      select avg(x.total) as media, count(*)::integer as meses_comparados
      from (
        select m2.id, sum(l2.valor) as total
        from public.meses m2
        join public.anos a2 on a2.id = m2.ano_id
        join public.lancamentos l2 on l2.mes_id = m2.id
        where m2.familia_id = fam
          and (a2.ano * 12 + m2.mes) < (ano_atual * 12 + mes_atual)
          and (a2.ano * 12 + m2.mes) >= (ano_atual * 12 + mes_atual - 3)
          and l2.categoria_id = c.id
          and l2.tipo = 'despesa'
        group by m2.id
      ) x
    ) hist on true
    where l.mes_id = p_mes
      and l.tipo = 'despesa'
    group by c.id, c.nome, hist.media, hist.meses_comparados
  loop
    if r.media is not null
       and r.media > 0
       and r.atual > r.media * 1.20
       and r.atual - r.media >= 50 then
      insert into public.sugestoes
        (familia_id, mes_id, tipo, titulo, explicacao, categoria_id, economia_estimada, base_calculo)
      values
        (fam, p_mes, 'alerta',
         r.nome || ' acima da média dos últimos meses',
         'Este mês está ' ||
           round(((r.atual - r.media) / r.media) * 100, 1)::text ||
           '% acima da média dos últimos ' || r.meses_comparados ||
           ' mês(es) com movimentação. Compare os lançamentos para entender o aumento.',
         r.categoria_id,
         round(r.atual - r.media, 2),
         jsonb_build_object(
           'gasto_atual', round(r.atual, 2),
           'media_historica', round(r.media, 2),
           'meses_comparados', r.meses_comparados,
           'aumento_percentual', round(((r.atual - r.media) / r.media) * 100, 1)
         ));
      qtd := qtd + 1;
    end if;
  end loop;

  return qtd;
end;
$$;


--
-- Name: gerar_checape(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.gerar_checape(p_mes uuid) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
declare
  fam uuid; renda numeric; despesa numeric; essenciais numeric; cartao numeric;
  qtd int := 0; r record; prev uuid; n int;
begin
  select familia_id into fam from meses where id = p_mes;
  if not pode_editar(fam) then raise exception 'sem permissão'; end if;
  delete from sugestoes where mes_id = p_mes and status = 'nova';

  select coalesce(sum(valor),0) into renda   from lancamentos where mes_id = p_mes and tipo = 'receita';
  select coalesce(sum(valor),0) into despesa from lancamentos where mes_id = p_mes and tipo = 'despesa';
  select coalesce(sum(l.valor),0) into essenciais from lancamentos l join categorias c on c.id = l.categoria_id
    where l.mes_id = p_mes and l.tipo = 'despesa' and c.essencial;
  select coalesce(sum(l.valor),0) into cartao
    from public.lancamentos l
    left join public.categorias cat on cat.id = l.categoria_id
    left join public.contas_cartoes cc on cc.id = l.conta_id
   where l.mes_id = p_mes and l.tipo = 'despesa'
     and (cat.grupo = 'cartoes' or cc.tipo = 'cartao');

  select m2.id into prev
    from meses m join anos a on a.id = m.ano_id
    join anos a2 on a2.familia_id = a.familia_id
    join meses m2 on m2.ano_id = a2.id and (a2.ano*12 + m2.mes) = (a.ano*12 + m.mes - 1)
   where m.id = p_mes;

  if renda > 0 and despesa > renda then
    insert into sugestoes (familia_id, mes_id, tipo, titulo, explicacao, economia_estimada, base_calculo)
    values (fam, p_mes, 'alerta', 'Despesas acima da renda',
            'As despesas do mês superam as receitas. É preciso cortar ou aumentar a renda.',
            despesa - renda, jsonb_build_object('renda', renda, 'despesa', despesa));
    qtd := qtd + 1;
  end if;

  if renda > 0 and despesa <= renda and (renda - despesa) / renda < 0.10 then
    insert into sugestoes (familia_id, mes_id, tipo, titulo, explicacao, base_calculo)
    values (fam, p_mes, 'dica', 'Poupança abaixo de 10% da renda',
            'Sobrou menos de 10% da renda. Tente definir um valor fixo para guardar assim que receber.',
            jsonb_build_object('renda', renda, 'despesa', despesa,
                               'taxa_poupanca', round(100*(renda-despesa)/renda,1)));
    qtd := qtd + 1;
  end if;

  for r in
    select c.id, c.nome, sum(l.valor) as total
    from lancamentos l join categorias c on c.id = l.categoria_id
    where l.mes_id = p_mes and l.tipo = 'despesa' and not c.essencial
    group by c.id, c.nome having sum(l.valor) > 0
    order by total desc limit 5
  loop
    insert into sugestoes (familia_id, mes_id, tipo, titulo, explicacao, categoria_id, economia_estimada, base_calculo)
    values (fam, p_mes, 'corte', 'Reduzir ' || r.nome,
            'Categoria não essencial entre as maiores do mês. Reduzir 10% libera esse valor.',
            r.id, round(r.total * 0.10, 2),
            jsonb_build_object('total_categoria', r.total, 'percentual', 10));
    qtd := qtd + 1;
  end loop;

  for r in
    select c.id, c.nome, c.meta_mensal, sum(l.valor) as total
    from lancamentos l join categorias c on c.id = l.categoria_id
    where l.mes_id = p_mes and l.tipo = 'despesa' and c.meta_mensal is not null
    group by c.id, c.nome, c.meta_mensal having sum(l.valor) > c.meta_mensal
  loop
    insert into sugestoes (familia_id, mes_id, tipo, titulo, explicacao, categoria_id, economia_estimada, base_calculo)
    values (fam, p_mes, 'corte', r.nome || ' acima da meta',
            'O gasto passou da meta definida para esta categoria.', r.id, r.total - r.meta_mensal,
            jsonb_build_object('total', r.total, 'meta', r.meta_mensal));
    qtd := qtd + 1;
  end loop;

  for r in
    select c.id, c.nome, o.valor_planejado, coalesce(sum(l.valor),0) as total
    from orcamentos o join categorias c on c.id = o.categoria_id
    left join lancamentos l on l.mes_id = o.mes_id and l.categoria_id = o.categoria_id and l.tipo = 'despesa'
    where o.mes_id = p_mes and o.valor_planejado > 0
    group by c.id, c.nome, o.valor_planejado having coalesce(sum(l.valor),0) > o.valor_planejado
  loop
    insert into sugestoes (familia_id, mes_id, tipo, titulo, explicacao, categoria_id, economia_estimada, base_calculo)
    values (fam, p_mes, 'alerta', r.nome || ' estourou o orçamento',
            'O gasto passou do valor planejado para o mês.', r.id, r.total - r.valor_planejado,
            jsonb_build_object('total', r.total, 'planejado', r.valor_planejado));
    qtd := qtd + 1;
  end loop;

  if prev is not null then
    for r in
      select c.id, c.nome, sum(l.valor) as atual,
             (select coalesce(sum(x.valor),0) from lancamentos x
               where x.mes_id = prev and x.categoria_id = c.id and x.tipo = 'despesa') as anterior
      from lancamentos l join categorias c on c.id = l.categoria_id
      where l.mes_id = p_mes and l.tipo = 'despesa'
      group by c.id, c.nome
    loop
      if r.anterior > 0 and r.atual > r.anterior * 1.2 and r.atual - r.anterior >= 50 then
        insert into sugestoes (familia_id, mes_id, tipo, titulo, explicacao, categoria_id, economia_estimada, base_calculo)
        values (fam, p_mes, 'alerta', r.nome || ' subiu mais de 20%',
                'O gasto desta categoria cresceu bastante em relação ao mês anterior.',
                r.id, r.atual - r.anterior,
                jsonb_build_object('atual', r.atual, 'anterior', r.anterior));
        qtd := qtd + 1;
      end if;
    end loop;
  end if;

  for r in
    select lower(descricao) as d, count(*) as qt, sum(valor) as total
    from lancamentos where mes_id = p_mes and tipo = 'despesa'
    group by lower(descricao) having count(*) > 1 and sum(valor) > 0
  loop
    insert into sugestoes (familia_id, mes_id, tipo, titulo, explicacao, economia_estimada, base_calculo)
    values (fam, p_mes, 'alerta', 'Possível cobrança repetida: ' || r.d,
            'A mesma descrição aparece mais de uma vez no mês. Confira se não é duplicidade.',
            null, jsonb_build_object('ocorrencias', r.qt, 'total', r.total));
    qtd := qtd + 1;
  end loop;

  if renda > 0 and cartao > renda * 0.30 then
    insert into sugestoes (familia_id, mes_id, tipo, titulo, explicacao, economia_estimada, base_calculo)
    values (fam, p_mes, 'alerta', 'Cartão acima de 30% da renda',
            'Os gastos no cartão estão altos. Defina um teto mensal para o cartão.',
            round(cartao * 0.10, 2),
            jsonb_build_object('cartao', cartao, 'renda', renda));
    qtd := qtd + 1;
  end if;

  if renda > 0 and essenciais > renda * 0.50 then
    insert into sugestoes (familia_id, mes_id, tipo, titulo, explicacao, base_calculo)
    values (fam, p_mes, 'dica', 'Gastos essenciais acima de 50% da renda',
            'Pela referência 50/30/20, essenciais acima de 50% pedem revisão de contratos como moradia, planos e contas.',
            jsonb_build_object('essenciais', essenciais, 'renda', renda));
    qtd := qtd + 1;
  end if;

  select count(*) into n from lancamentos where mes_id = p_mes and tipo = 'despesa' and status = 'atrasado';
  if n > 0 then
    insert into sugestoes (familia_id, mes_id, tipo, titulo, explicacao, base_calculo)
    values (fam, p_mes, 'alerta', n || ' conta(s) atrasada(s)',
            'Pagar atrasados evita multa e juros. Priorize as de maior juros.',
            jsonb_build_object('quantidade', n));
    qtd := qtd + 1;
  end if;

  return qtd;
end $$;


--
-- Name: gerar_lembretes(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.gerar_lembretes(p_familia uuid) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $_$
declare qtd int := 0; n int;
begin
  if not pode_editar(p_familia) then raise exception 'sem permissão'; end if;

  update lancamentos set status = 'atrasado'
   where familia_id = p_familia and tipo = 'despesa' and status = 'pendente'
     and data_vencimento < current_date
     and mes_id in (select id from meses where status = 'aberto');

  insert into notificacoes (usuario_id, familia_id, tipo, titulo, mensagem, chave)
  select mb.usuario_id, l.familia_id, 'vencimento', 'Conta a vencer: ' || l.descricao,
         'Vence em ' || to_char(l.data_vencimento, 'DD/MM') || ' — R$ ' || l.valor::text,
         'venc:' || l.id || ':' || l.data_vencimento
  from lancamentos l
  join membros mb on mb.familia_id = l.familia_id and mb.usuario_id is not null
  where l.familia_id = p_familia and l.tipo = 'despesa' and l.status <> 'pago'
    and l.data_vencimento between current_date and current_date + 3
  on conflict (usuario_id, chave) do nothing;
  get diagnostics n = row_count; qtd := qtd + n;

  insert into notificacoes (usuario_id, familia_id, tipo, titulo, mensagem, chave)
  select mb.usuario_id, l.familia_id, 'atraso', 'Conta atrasada: ' || l.descricao,
         'Venceu em ' || to_char(l.data_vencimento, 'DD/MM') || ' — R$ ' || l.valor::text,
         'atraso:' || l.id
  from lancamentos l
  join membros mb on mb.familia_id = l.familia_id and mb.usuario_id is not null
  where l.familia_id = p_familia and l.tipo = 'despesa' and l.status = 'atrasado'
  on conflict (usuario_id, chave) do nothing;
  get diagnostics n = row_count; qtd := qtd + n;
  return qtd;
end $_$;


--
-- Name: gerar_lembretes_interno(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.gerar_lembretes_interno(p_familia uuid) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $_$
declare qtd int := 0; n int;
begin
  update lancamentos set status = 'atrasado'
   where familia_id = p_familia and tipo = 'despesa' and status = 'pendente'
     and data_vencimento < current_date
     and mes_id in (select id from meses where status = 'aberto');

  insert into notificacoes (usuario_id, familia_id, tipo, titulo, mensagem, chave)
  select mb.usuario_id, l.familia_id, 'vencimento', 'Conta a vencer: ' || l.descricao,
         'Vence em ' || to_char(l.data_vencimento, 'DD/MM') || ' — R$ ' || l.valor::text,
         'venc:' || l.id || ':' || l.data_vencimento
  from lancamentos l
  join membros mb on mb.familia_id = l.familia_id and mb.usuario_id is not null
  where l.familia_id = p_familia and l.tipo = 'despesa' and l.status <> 'pago'
    and l.data_vencimento between current_date and current_date + 3
  on conflict (usuario_id, chave) do nothing;
  get diagnostics n = row_count; qtd := qtd + n;

  insert into notificacoes (usuario_id, familia_id, tipo, titulo, mensagem, chave)
  select mb.usuario_id, l.familia_id, 'atraso', 'Conta atrasada: ' || l.descricao,
         'Venceu em ' || to_char(l.data_vencimento, 'DD/MM') || ' — R$ ' || l.valor::text,
         'atraso:' || l.id
  from lancamentos l
  join membros mb on mb.familia_id = l.familia_id and mb.usuario_id is not null
  where l.familia_id = p_familia and l.tipo = 'despesa' and l.status = 'atrasado'
  on conflict (usuario_id, chave) do nothing;
  get diagnostics n = row_count; qtd := qtd + n;
  return qtd;
end $_$;


--
-- Name: gerar_recorrencias(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.gerar_recorrencias(p_mes uuid) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
DECLARE
  fam uuid;
  v_ano int;
  v_mes int;
  st text;
  ini date;
  fim date;
  qtd int;
BEGIN
  SELECT m.familia_id, a.ano, m.mes, m.status
    INTO fam, v_ano, v_mes, st
    FROM public.meses m
    JOIN public.anos a ON a.id = m.ano_id
   WHERE m.id = p_mes;
  IF fam IS NULL OR NOT pode_editar(fam) THEN
    RAISE EXCEPTION 'sem permissão';
  END IF;
  IF st <> 'aberto' THEN
    RAISE EXCEPTION 'mês fechado: reabra para gerar recorrências';
  END IF;

  ini := make_date(v_ano, v_mes, 1);
  fim := (ini + interval '1 month')::date - 1;

  INSERT INTO public.lancamentos (
    familia_id, mes_id, membro_id, categoria_id, conta_id, tipo, descricao, valor,
    data_vencimento, status, recorrencia_id, recorrente, origem, criado_por
  )
  SELECT r.familia_id, p_mes, r.membro_id, r.categoria_id, r.conta_id, r.tipo, r.descricao, r.valor,
         make_date(v_ano, v_mes, least(r.dia_mes, extract(day from fim)::int)),
         'pendente', r.id, true, 'recorrencia', auth.uid()
    FROM public.recorrencias r
   WHERE r.familia_id = fam
     AND r.ativa
     AND r.data_inicio <= fim
     AND (r.data_fim IS NULL OR r.data_fim >= ini)
     AND (((v_ano*12 + v_mes) - (extract(year from r.data_inicio)::int*12 + extract(month from r.data_inicio)::int))
          % CASE r.frequencia
              WHEN 'mensal' THEN 1
              WHEN 'bimestral' THEN 2
              WHEN 'trimestral' THEN 3
              WHEN 'semestral' THEN 6
              ELSE 12
             END) = 0
     AND NOT EXISTS (
       SELECT 1 FROM public.lancamentos x
       WHERE x.mes_id = p_mes AND x.recorrencia_id = r.id
     );
  GET DIAGNOSTICS qtd = ROW_COUNT;
  RETURN qtd;
END
$$;


--
-- Name: importar_itens(uuid, jsonb, text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.importar_itens(p_mes uuid, p_itens jsonb, p_modo text DEFAULT 'mesclar'::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $_$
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
$_$;


--
-- Name: ler_exportacao(text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.ler_exportacao(p_codigo text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
declare d jsonb;
begin
  if auth.uid() is null then raise exception 'não autenticado'; end if;
  select dados into d from exportacoes where codigo = upper(p_codigo) and expira_em > now();
  if d is null then raise exception 'código inválido ou expirado'; end if;
  return d;
end $$;


--
-- Name: modo_teste_gratuito(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.modo_teste_gratuito() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'private', 'pg_temp'
    AS $$
  select coalesce((select valor = 'true' from private.app_flags where chave = 'modo_teste_gratuito'), false);
$$;


--
-- Name: pagar_todas_contas(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.pagar_todas_contas(p_mes uuid) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
DECLARE
  fam uuid;
  st text;
  qtd int;
BEGIN
  SELECT familia_id, status INTO fam, st
    FROM public.meses
   WHERE id = p_mes;
  IF fam IS NULL OR NOT pode_editar(fam) THEN
    RAISE EXCEPTION 'sem permissão';
  END IF;
  IF st <> 'aberto' THEN
    RAISE EXCEPTION 'mês fechado: reabra antes de alterar pagamentos';
  END IF;
  UPDATE public.lancamentos
     SET status = 'pago', data_pagamento = coalesce(data_pagamento, current_date)
   WHERE mes_id = p_mes AND tipo = 'despesa' AND status <> 'pago';
  GET DIAGNOSTICS qtd = ROW_COUNT;
  RETURN qtd;
END
$$;


--
-- Name: pagar_todo_ano(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.pagar_todo_ano(p_ano uuid) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
declare fam uuid; qtd int;
begin
  select familia_id into fam from anos where id = p_ano;
  if not pode_editar(fam) then raise exception 'sem permissão'; end if;
  update lancamentos set status = 'pago', data_pagamento = coalesce(data_pagamento, current_date)
   where tipo = 'despesa' and status <> 'pago'
     and mes_id in (select id from meses where ano_id = p_ano and status = 'aberto');
  get diagnostics qtd = row_count;
  return qtd;
end $$;


--
-- Name: pode_editar(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.pode_editar(fam uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
  select tem_acesso(fam) and exists (select 1 from membros where familia_id = fam and usuario_id = (select auth.uid()) and papel in ('dono','editor'));
$$;


--
-- Name: preservar_agenda_negocio(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.preservar_agenda_negocio() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
 if old.modo='negocio' and new.modo<>'negocio' and
 (exists(select 1 from public.negocio_equipe where familia_id=old.familia_id) or
  exists(select 1 from public.negocio_agenda where familia_id=old.familia_id)) then
  raise exception 'Este espaço já tem equipe ou agendamentos.' using errcode='22023';
 end if;
 return new;
end $$;


--
-- Name: preservar_contexto_servicos(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.preservar_contexto_servicos() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
begin
  if old.modo='negocio' and new.modo<>'negocio' and exists(select 1 from public.negocio_servicos where familia_id=old.familia_id) then
    raise exception 'Este espaço já tem serviços. Mantenha o negócio separado dos dados pessoais.' using errcode='22023';
  end if;
  return new;
end;
$$;


--
-- Name: reabrir_mes(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.reabrir_mes(p_mes uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
declare fam uuid;
begin
  select familia_id into fam from meses where id = p_mes;
  if not eh_dono(fam) then raise exception 'apenas o dono reabre meses'; end if;
  update meses set status = 'aberto', fechado_em = null where id = p_mes;
end $$;


--
-- Name: recusar_compra_google_play(uuid, text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.recusar_compra_google_play(p_id uuid, p_nota text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
begin
  if auth.uid() is null or not public.eh_admin() then raise exception 'sem permissão'; end if;
  update public.google_play_compras
    set status='recusado', nota=left(coalesce(p_nota,'Compra reembolsada pela Google Play.'),300),
        decidido_em=now(), decidido_por=auth.uid()
    where id=p_id and status='pendente';
  if not found then raise exception 'compra não encontrada ou já decidida'; end if;
end;
$$;


--
-- Name: recusar_pagamento(uuid, text); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.recusar_pagamento(p_id uuid, p_nota text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
begin
  if not eh_admin() then raise exception 'sem permissão'; end if;
  update pagamentos set status = 'recusado', nota = coalesce(left(p_nota,300), nota), decidido_em = now(), decidido_por = auth.uid()
   where id = p_id and status = 'pendente';
  if not found then raise exception 'pagamento não encontrado ou já decidido'; end if;
end $$;


--
-- Name: salvar_valores_lancamentos(uuid, uuid, jsonb); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.salvar_valores_lancamentos(p_familia uuid, p_mes uuid, p_itens jsonb) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
declare
  v_quantidade integer;
  v_atualizados integer;
begin
  if auth.uid() is null then
    raise exception 'autenticação obrigatória' using errcode = '42501';
  end if;

  if p_familia is null or p_mes is null
     or p_itens is null
     or jsonb_typeof(p_itens) <> 'array'
     or jsonb_array_length(p_itens) < 1
     or jsonb_array_length(p_itens) > 1000 then
    raise exception 'parâmetros de edição inválidos' using errcode = '22023';
  end if;

  if not private.pode_editar(p_familia) then
    raise exception 'sem permissão para editar esta família' using errcode = '42501';
  end if;

  -- Serializa a edição com o fechamento do mês.
  perform 1
    from public.meses
   where id = p_mes
     and familia_id = p_familia
     and status = 'aberto'
   for update;

  if not found then
    raise exception 'mês inexistente, fechado ou não pertence à família' using errcode = '22023';
  end if;

  if exists (
    select 1
      from jsonb_array_elements(p_itens) as entries(item)
     where jsonb_typeof(item) <> 'object'
        or jsonb_typeof(item->'id') <> 'string'
        or jsonb_typeof(item->'valor') <> 'number'
        or (item->>'valor')::numeric < 0
  ) then
    raise exception 'cada item precisa conter id e valor numérico não negativo' using errcode = '22023';
  end if;

  select count(*), count(distinct x.id)
    into v_quantidade, v_atualizados
    from jsonb_to_recordset(p_itens) as x(id uuid, valor numeric);

  if v_quantidade <> jsonb_array_length(p_itens)
     or v_atualizados <> v_quantidade then
    raise exception 'lista de lançamentos inválida ou com IDs duplicados' using errcode = '22023';
  end if;

  if (
    select count(*)
      from jsonb_to_recordset(p_itens) as x(id uuid, valor numeric)
      join public.lancamentos l
        on l.id = x.id
       and l.familia_id = p_familia
       and l.mes_id = p_mes
  ) <> v_quantidade then
    raise exception 'um ou mais lançamentos não pertencem a este mês e família' using errcode = '42501';
  end if;

  update public.lancamentos l
     set valor = x.valor
    from jsonb_to_recordset(p_itens) as x(id uuid, valor numeric)
   where l.id = x.id
     and l.familia_id = p_familia
     and l.mes_id = p_mes;

  get diagnostics v_atualizados = row_count;

  if v_atualizados <> v_quantidade then
    raise exception 'não foi possível atualizar todos os lançamentos' using errcode = '40001';
  end if;

  return v_atualizados;
end;
$$;


--
-- Name: tem_acesso(uuid); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.tem_acesso(fam uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
  select private.modo_teste_gratuito()
      or exists (select 1 from familias where id = fam and acesso_ate > now())
      or eh_admin();
$$;


--
-- Name: validar_familia_unica_por_usuario(); Type: FUNCTION; Schema: private; Owner: -
--

CREATE FUNCTION private.validar_familia_unica_por_usuario() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
BEGIN
  IF NEW.usuario_id IS NULL THEN
    RETURN NEW;
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('membro_familia:' || NEW.usuario_id::text)
  );

  IF EXISTS (
    SELECT 1
      FROM public.membros m
     WHERE m.usuario_id = NEW.usuario_id
       AND m.familia_id <> NEW.familia_id
       AND m.id IS DISTINCT FROM NEW.id
  ) THEN
    RAISE EXCEPTION 'cada conta pode pertencer a uma única família';
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: aceitar_convite(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.aceitar_convite(p_codigo text) RETURNS uuid
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $_$select private.aceitar_convite($1)$_$;


--
-- Name: aceitar_sugestao(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.aceitar_sugestao(p_sug uuid) RETURNS void
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $_$select private.aceitar_sugestao($1)$_$;


--
-- Name: admin_liberar_familia(uuid, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_liberar_familia(p_familia uuid, p_dias integer) RETURNS timestamp with time zone
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
DECLARE
  novo timestamptz;
BEGIN
  IF auth.uid() IS NULL OR NOT eh_admin() THEN
    RAISE EXCEPTION 'sem permissão';
  END IF;
  IF p_dias IS NULL OR p_dias < 1 OR p_dias > 3650 THEN
    RAISE EXCEPTION 'dias inválidos; use um valor entre 1 e 3650';
  END IF;
  UPDATE public.familias
     SET acesso_ate = greatest(coalesce(acesso_ate, now()), now()) + make_interval(days => p_dias)
   WHERE id = p_familia
   RETURNING acesso_ate INTO novo;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'família não encontrada';
  END IF;
  RETURN novo;
END
$$;


--
-- Name: admin_listar_compras_google_play(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_listar_compras_google_play(p_status text DEFAULT 'pendente'::text) RETURNS TABLE(id uuid, familia text, email text, produto_id text, plano text, valor numeric, pedido_google text, status text, criado_em timestamp with time zone, acesso_ate timestamp with time zone)
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $_$ select * from private.admin_listar_compras_google_play($1) $_$;


--
-- Name: admin_listar_familias(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_listar_familias() RETURNS TABLE(id uuid, familia text, email text, acesso_ate timestamp with time zone, criado_em timestamp with time zone)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
begin
  if not eh_admin() then raise exception 'sem permissão'; end if;
  return query
    select f.id, f.nome, u.email::text, f.acesso_ate, f.criado_em
    from familias f left join auth.users u on u.id = f.criado_por
    order by f.criado_em desc limit 300;
end $$;


--
-- Name: admin_listar_pagamentos(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_listar_pagamentos(p_status text DEFAULT 'pendente'::text) RETURNS TABLE(id uuid, familia text, email text, pagador_nome text, horario_informado text, nota text, valor numeric, status text, informado_em timestamp with time zone, acesso_ate timestamp with time zone)
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $_$select * from private.admin_listar_pagamentos($1)$_$;


--
-- Name: admin_resumo(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_resumo() RETURNS jsonb
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $$select private.admin_resumo()$$;


--
-- Name: admin_salvar_config(jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.admin_salvar_config(p_itens jsonb) RETURNS void
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $_$select private.admin_salvar_config($1)$_$;


--
-- Name: apagar_mes(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.apagar_mes(p_mes uuid) RETURNS integer
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $_$select private.apagar_mes($1)$_$;


--
-- Name: apagar_todos_meses(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.apagar_todos_meses(p_ano uuid) RETURNS integer
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $_$select private.apagar_todos_meses($1)$_$;


--
-- Name: aprovar_compra_google_play(uuid, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.aprovar_compra_google_play(p_id uuid, p_dias integer DEFAULT 30) RETURNS timestamp with time zone
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $_$ select private.aprovar_compra_google_play($1,$2) $_$;


--
-- Name: aprovar_pagamento(uuid, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.aprovar_pagamento(p_id uuid, p_dias integer DEFAULT 30) RETURNS timestamp with time zone
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $_$select private.aprovar_pagamento($1, $2)$_$;


--
-- Name: arquivar_servico_negocio(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.arquivar_servico_negocio(p_familia uuid, p_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
declare v_id uuid;
begin
  if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false)
    or not private.pode_editar(p_familia) or not public.is_internal_tester() then
    raise exception 'Sem permissão para editar serviços' using errcode='42501';
  end if;
  perform 1 from public.familias where id=p_familia for update;
  if not exists(select 1 from public.espaco_configuracao where familia_id=p_familia and modo='negocio') then
    raise exception 'Use um espaço dedicado ao negócio' using errcode='22023';
  end if;
  update public.negocio_servicos set ativo=false,atualizado_em=now()
    where id=p_id and familia_id=p_familia and ativo returning id into v_id;
  return v_id is not null;
end;
$$;


--
-- Name: ativar_compra_google_play_verificada(uuid, uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ativar_compra_google_play_verificada(p_compra uuid, p_usuario uuid, p_familia uuid) RETURNS timestamp with time zone
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  compra public.google_play_compras;
  vencimento timestamptz;
begin
  select * into compra from public.google_play_compras
    where id = p_compra and usuario_id = p_usuario and familia_id = p_familia
    for update;
  if not found then raise exception 'compra fora do escopo'; end if;
  if not exists (select 1 from public.membros where usuario_id=p_usuario and familia_id=p_familia) then
    raise exception 'vínculo familiar inválido';
  end if;
  if compra.status = 'aprovado' then
    select acesso_ate into vencimento from public.familias where id=p_familia;
    return vencimento;
  end if;
  if compra.status <> 'pendente' then raise exception 'compra não elegível'; end if;
  update public.familias
    set plano=compra.plano,
        acesso_ate=greatest(coalesce(acesso_ate, now()), now()) + interval '30 days'
    where id=p_familia returning acesso_ate into vencimento;
  if not found then raise exception 'família inexistente'; end if;
  update public.google_play_compras
    set status='aprovado', decidido_em=now(), nota='Ativação automática Google Play'
    where id=p_compra;
  return vencimento;
end;
$$;


--
-- Name: configurar_meu_espaco(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.configurar_meu_espaco(p_modo text, p_segmento text DEFAULT ''::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
declare
  v_familia uuid;
  v_modo text;
  v_segmento text := btrim(coalesce(p_segmento,''));
begin
  if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then
    raise exception 'Sessão obrigatória' using errcode='42501';
  end if;
  if p_modo is null or p_modo not in ('pessoal','familiar','negocio') or length(v_segmento)>80 then
    raise exception 'Configuração inválida' using errcode='22023';
  end if;
  select familia_id into v_familia from public.membros
    where usuario_id=auth.uid() and papel='dono';
  if v_familia is null then
    raise exception 'Somente o responsável configura o espaço' using errcode='42501';
  end if;
  perform 1 from public.familias where id=v_familia for update;
  select modo into v_modo from public.espaco_configuracao where familia_id=v_familia;
  v_modo:=coalesce(v_modo,'familiar');
  if p_modo='negocio' and not public.is_internal_tester() then
    raise exception 'Negócios está disponível no piloto Alpha' using errcode='42501';
  end if;
  if (v_modo='negocio')<>(p_modo='negocio') and (
    exists(select 1 from public.lancamentos where familia_id=v_familia)
    or exists(select 1 from public.metas where familia_id=v_familia)
    or exists(select 1 from public.dividas where familia_id=v_familia)
    or exists(select 1 from public.patrimonio_itens where familia_id=v_familia)
  ) then
    raise exception 'Este espaço já tem registros. Use um espaço vazio dedicado ao negócio para manter os dados separados.' using errcode='22023';
  end if;
  if p_modo='pessoal' and exists(
    select 1 from public.membros where familia_id=v_familia
      and usuario_id is not null and usuario_id<>auth.uid()
  ) then
    raise exception 'Este espaço é compartilhado. Confira as pessoas com acesso antes de escolher o uso individual.' using errcode='22023';
  end if;
  insert into public.espaco_configuracao(familia_id,modo,segmento)
    values(v_familia,p_modo,case when p_modo='negocio' then v_segmento else '' end)
    on conflict(familia_id) do update
    set modo=excluded.modo,segmento=excluded.segmento,atualizado_em=now();
  return jsonb_build_object('modo',p_modo,'segmento',case when p_modo='negocio' then v_segmento else '' end);
end;
$$;


--
-- Name: confirmar_importacao(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.confirmar_importacao(p_importacao uuid, p_mes uuid) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $_$
declare
  imp public.importacoes;
  mes_fam uuid;
  mes_status text;
  item jsonb;
  qtd int := 0;
  tp text;
  v_desc text;
  v_val numeric;
  data_item date;
  ano_mes int;
  numero_mes int;
begin
  select * into imp from public.importacoes where id = p_importacao for update;
  if not found or not pode_editar(imp.familia_id) then
    raise exception 'sem permissão';
  end if;
  if imp.status = 'confirmada' then
    raise exception 'importação já confirmada';
  end if;
  if jsonb_typeof(imp.itens_extraidos) is distinct from 'array'
     or jsonb_array_length(imp.itens_extraidos) < 1
     or jsonb_array_length(imp.itens_extraidos) > 1000 then
    raise exception 'a importação deve conter de 1 a 1000 itens válidos';
  end if;

  select m.familia_id, m.status, a.ano, m.mes
    into mes_fam, mes_status, ano_mes, numero_mes
    from public.meses m
    join public.anos a on a.id = m.ano_id
   where m.id = p_mes;
  if mes_fam is distinct from imp.familia_id then
    raise exception 'o mês selecionado não pertence à família desta importação';
  end if;
  if mes_status is distinct from 'aberto' then
    raise exception 'mês fechado ou indisponível';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_importacao::text));
  for item in select value from jsonb_array_elements(imp.itens_extraidos)
  loop
    if jsonb_typeof(item) is distinct from 'object' then
      raise exception 'item inválido na importação';
    end if;
    tp := coalesce(item ->> 'tipo', 'despesa');
    v_desc := nullif(trim(item ->> 'descricao'), '');
    if coalesce(item ->> 'valor','') !~ '^[0-9]+([.][0-9]{1,2})?$' then
      raise exception 'valor inválido na importação';
    end if;
    v_val := (item ->> 'valor')::numeric;
    data_item := nullif(item ->> 'data','')::date;

    if tp not in ('receita','despesa') then
      raise exception 'tipo de lançamento inválido na importação';
    end if;
    if v_desc is null or char_length(v_desc) > 160 then
      raise exception 'descrição inválida na importação';
    end if;
    if v_val <= 0 or v_val > 100000000 then
      raise exception 'valor inválido na importação';
    end if;
    if data_item is not null and (
      extract(year from data_item)::int <> ano_mes
      or extract(month from data_item)::int <> numero_mes
    ) then
      raise exception 'a data de um lançamento não pertence ao mês selecionado';
    end if;

    insert into public.lancamentos (
      familia_id, mes_id, tipo, descricao, valor, data_vencimento, categoria_id,
      origem, importacao_id, criado_por
    )
    values (
      imp.familia_id, p_mes, tp, v_desc, v_val, data_item,
      (select id from public.categorias
        where familia_id = imp.familia_id and tipo = tp
          and lower(nome) = lower(item ->> 'categoria')
        limit 1),
      'importacao_foto', imp.id, auth.uid()
    );
    qtd := qtd + 1;
  end loop;

  update public.importacoes
     set status = 'confirmada', mes_id = p_mes
   where id = p_importacao;
  return qtd;
end
$_$;


--
-- Name: consume_auth_rate_limit(text, integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.consume_auth_rate_limit(p_bucket_key text, p_max_attempts integer, p_window_seconds integer) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
declare
  v_allowed boolean;
begin
  if p_bucket_key is null or length(p_bucket_key) < 32
     or p_max_attempts < 1 or p_window_seconds < 1 then
    return false;
  end if;

  insert into app_private.auth_rate_limits(bucket_key, window_started_at, attempts, updated_at)
  values (p_bucket_key, now(), 1, now())
  on conflict (bucket_key) do update
    set attempts = case
          when app_private.auth_rate_limits.window_started_at
               <= now() - make_interval(secs => p_window_seconds) then 1
          else app_private.auth_rate_limits.attempts + 1
        end,
        window_started_at = case
          when app_private.auth_rate_limits.window_started_at
               <= now() - make_interval(secs => p_window_seconds) then now()
          else app_private.auth_rate_limits.window_started_at
        end,
        updated_at = now()
  returning attempts <= p_max_attempts into v_allowed;

  return v_allowed;
end;
$$;


--
-- Name: copiar_mes_anterior(uuid, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.copiar_mes_anterior(p_mes uuid, p_cartoes boolean DEFAULT false) RETURNS integer
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $_$select private.copiar_mes_anterior($1, $2)$_$;


--
-- Name: copiar_orcamento(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.copiar_orcamento(p_de uuid, p_para uuid) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
declare
  fam_destino uuid;
  fam_origem uuid;
  qtd integer;
begin
  select familia_id into fam_destino from public.meses where id = p_para;
  if fam_destino is null or not public.pode_editar(fam_destino) then
    raise exception 'sem permissão no mês de destino';
  end if;

  select familia_id into fam_origem from public.meses where id = p_de;
  if fam_origem is null or fam_origem <> fam_destino then
    raise exception 'o mês de origem precisa pertencer à mesma família';
  end if;

  if not exists (select 1 from public.orcamentos where mes_id = p_de) then
    return 0;
  end if;

  if exists (
    select 1 from public.orcamentos o
    left join public.categorias c on c.id = o.categoria_id and c.familia_id = fam_destino
    where o.mes_id = p_de and c.id is null
  ) then
    raise exception 'orçamento de origem contém categoria inválida';
  end if;

  insert into public.orcamentos (familia_id, mes_id, categoria_id, valor_planejado)
  select fam_destino, p_para, categoria_id, valor_planejado
    from public.orcamentos
   where mes_id = p_de and familia_id = fam_destino
  on conflict (mes_id, categoria_id)
  do update set valor_planejado = excluded.valor_planejado;
  get diagnostics qtd = row_count;
  return qtd;
end
$$;


--
-- Name: criar_compromisso_v3(uuid, date, text, numeric, integer, uuid, uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.criar_compromisso_v3(p_familia uuid, p_data_inicio date, p_descricao text, p_valor_base numeric, p_total integer, p_categoria uuid DEFAULT NULL::uuid, p_membro uuid DEFAULT NULL::uuid, p_natureza text DEFAULT 'compra'::text, p_status text DEFAULT 'pendente'::text) RETURNS uuid
    LANGUAGE sql
    SET search_path TO ''
    AS $_$
  SELECT private.criar_compromisso_v3($1,$2,$3,$4,$5,$6,$7,$8,$9)
$_$;


--
-- Name: criar_convite(uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.criar_convite(p_familia uuid, p_papel text DEFAULT 'editor'::text, p_email text DEFAULT NULL::text) RETURNS text
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $_$select private.criar_convite($1, $2, $3)$_$;


--
-- Name: criar_familia(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.criar_familia(p_nome text) RETURNS uuid
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $_$select private.criar_familia($1)$_$;


--
-- Name: criar_parcelado(uuid, text, numeric, integer, uuid, uuid, uuid, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.criar_parcelado(p_mes uuid, p_descricao text, p_valor_parcela numeric, p_total integer, p_categoria uuid DEFAULT NULL::uuid, p_conta uuid DEFAULT NULL::uuid, p_membro uuid DEFAULT NULL::uuid, p_dia integer DEFAULT NULL::integer) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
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
END $$;


--
-- Name: criar_parcelado_v2(uuid, date, text, numeric, integer, uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.criar_parcelado_v2(p_familia uuid, p_data_inicio date, p_descricao text, p_valor_total numeric, p_total integer, p_categoria uuid DEFAULT NULL::uuid, p_membro uuid DEFAULT NULL::uuid) RETURNS uuid
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $_$select private.criar_parcelado_v2($1, $2, $3, $4, $5, $6, $7)$_$;


--
-- Name: desfazer(bigint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.desfazer(p_hist bigint) RETURNS void
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $_$select private.desfazer($1)$_$;


--
-- Name: dividir_lancamento(uuid, text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.dividir_lancamento(p_lanc uuid, p_modo text, p_valores jsonb DEFAULT NULL::jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $_$
declare
  l public.lancamentos;
  st text;
  total_renda numeric;
  n int;
  resto numeric;
  r record;
  v numeric;
  i int := 0;
  soma numeric := 0;
  k text;
  valor_texto text;
begin
  select * into l from public.lancamentos where id = p_lanc for update;
  if not found or not pode_editar(l.familia_id) then
    raise exception 'sem permissão';
  end if;
  if l.tipo <> 'despesa' then raise exception 'somente despesas podem ser divididas'; end if;
  select status into st from public.meses where id = l.mes_id and familia_id = l.familia_id;
  if st is distinct from 'aberto' then raise exception 'mês fechado ou indisponível'; end if;
  if p_modo is null or p_modo not in ('fixo','proporcional','igual') then raise exception 'modo de divisão inválido'; end if;

  select count(*), coalesce(sum(renda_mensal),0)
    into n, total_renda from public.membros where familia_id = l.familia_id;
  if n < 1 then raise exception 'a família não possui membros para dividir a despesa'; end if;
  if p_modo = 'proporcional' and total_renda <= 0 then
    raise exception 'informe as rendas dos membros antes de dividir proporcionalmente';
  end if;
  if p_modo = 'fixo' then
    if jsonb_typeof(p_valores) is distinct from 'object'
       or (select count(*) from jsonb_object_keys(p_valores)) > 100 then
      raise exception 'informe um objeto válido com os valores dos membros';
    end if;
    for k, valor_texto in select key, value from jsonb_each_text(p_valores)
    loop
      if not exists (select 1 from public.membros m where m.id::text = k and m.familia_id = l.familia_id) then
        raise exception 'a divisão contém membro que não pertence à família';
      end if;
      if valor_texto !~ '^[0-9]+([.][0-9]{1,2})?$' then
        raise exception 'valor fixo inválido';
      end if;
    end loop;
  end if;

  delete from public.lancamento_divisoes where lancamento_id = p_lanc;
  resto := l.valor;
  for r in
    select * from public.membros where familia_id = l.familia_id order by criado_em, id
  loop
    i := i + 1;
    if p_modo = 'fixo' then
      v := coalesce((p_valores ->> r.id::text)::numeric, 0);
    elsif p_modo = 'proporcional' then
      v := round(l.valor * coalesce(r.renda_mensal,0) / total_renda, 2);
    else
      v := round(l.valor / n, 2);
    end if;
    if i = n and p_modo <> 'fixo' then v := resto; end if;
    if v < 0 then raise exception 'os valores não podem ser negativos'; end if;
    resto := resto - v;
    soma := soma + v;
    insert into public.lancamento_divisoes (familia_id, lancamento_id, membro_id, valor)
    values (l.familia_id, p_lanc, r.id, v);
  end loop;
  if p_modo = 'fixo' and round(soma,2) <> round(l.valor,2) then
    raise exception 'os valores fixos não somam o total do lançamento';
  end if;
end
$_$;


--
-- Name: eh_admin(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.eh_admin() RETURNS boolean
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $$select private.eh_admin()$$;


--
-- Name: eh_dono(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.eh_dono(fam uuid) RETURNS boolean
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $_$select private.eh_dono($1)$_$;


--
-- Name: eh_dono_base(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.eh_dono_base(fam uuid) RETURNS boolean
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $_$select private.eh_dono_base($1)$_$;


--
-- Name: eh_membro(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.eh_membro(fam uuid) RETURNS boolean
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $_$select private.eh_membro($1)$_$;


--
-- Name: eh_membro_base(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.eh_membro_base(fam uuid) RETURNS boolean
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $_$select private.eh_membro_base($1)$_$;


--
-- Name: excluir_minha_conta(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.excluir_minha_conta() RETURNS void
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $$select private.excluir_minha_conta()$$;


--
-- Name: exportar_familia(uuid, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.exportar_familia(p_familia uuid, p_ano integer) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
DECLARE
  cod text := upper(substr(replace(gen_random_uuid()::text,'-',''),1,20));
  dados jsonb;
BEGIN
  IF NOT eh_membro(p_familia) THEN
    RAISE EXCEPTION 'sem permissão';
  END IF;
  SELECT jsonb_build_object(
    'ano', p_ano,
    'categorias', (SELECT coalesce(jsonb_agg(to_jsonb(c)), '[]') FROM public.categorias c WHERE c.familia_id = p_familia),
    'contas', (SELECT coalesce(jsonb_agg(to_jsonb(c)), '[]') FROM public.contas_cartoes c WHERE c.familia_id = p_familia),
    'membros', (SELECT coalesce(jsonb_agg(jsonb_build_object('nome', m.nome, 'renda_mensal', m.renda_mensal)), '[]')
                FROM public.membros m WHERE m.familia_id = p_familia),
    'lancamentos', (SELECT coalesce(jsonb_agg(to_jsonb(l)), '[]') FROM public.lancamentos l
                    JOIN public.meses me ON me.id = l.mes_id
                    JOIN public.anos a ON a.id = me.ano_id
                    WHERE l.familia_id = p_familia AND a.ano = p_ano)
  ) INTO dados;
  INSERT INTO public.exportacoes (familia_id, codigo, dados, criado_por)
  VALUES (p_familia, cod, dados, auth.uid());
  RETURN cod;
END
$$;


--
-- Name: exportar_tudo(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.exportar_tudo(p_familia uuid) RETURNS jsonb
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $_$select private.exportar_tudo($1)$_$;


--
-- Name: fechar_ano(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fechar_ano(p_ano uuid) RETURNS uuid
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $_$select private.fechar_ano($1)$_$;


--
-- Name: fechar_mes(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fechar_mes(p_mes uuid) RETURNS void
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $_$select private.fechar_mes($1)$_$;


--
-- Name: garantir_mes(uuid, integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.garantir_mes(p_fam uuid, p_ano integer, p_mes integer) RETURNS uuid
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $_$select private.garantir_mes($1, $2, $3)$_$;


--
-- Name: gerar_checape(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.gerar_checape(p_mes uuid) RETURNS integer
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
DECLARE
  total integer;
  tendencias integer;
BEGIN
  total := private.gerar_checape(p_mes);
  tendencias := private.gerar_alertas_tendencia(p_mes);
  RETURN total + tendencias;
END;
$$;


--
-- Name: gerar_lembretes(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.gerar_lembretes(p_familia uuid) RETURNS integer
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $_$select private.gerar_lembretes($1)$_$;


--
-- Name: gerar_recorrencias(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.gerar_recorrencias(p_mes uuid) RETURNS integer
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $_$select private.gerar_recorrencias($1)$_$;


--
-- Name: handle_novo_usuario(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.handle_novo_usuario() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
begin
  insert into perfis (id, nome) values (new.id, coalesce(new.raw_user_meta_data->>'nome',''))
  on conflict (id) do nothing;
  if coalesce(new.raw_user_meta_data->>'aceitou_termos','') <> '' then
    insert into consentimentos (usuario_id, versao) values (new.id, new.raw_user_meta_data->>'aceitou_termos');
  end if;
  return new;
end $$;


--
-- Name: importar_itens(uuid, jsonb, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.importar_itens(p_mes uuid, p_itens jsonb, p_modo text DEFAULT 'mesclar'::text) RETURNS jsonb
    LANGUAGE sql
    SET search_path TO ''
    AS $_$
  SELECT private.importar_itens($1,$2,$3)
$_$;


--
-- Name: is_internal_tester(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_internal_tester() RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'public'
    AS $$
  select (select auth.uid()) is not null
    and not coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false)
    and (
      private.modo_teste_gratuito()
      or exists (
        select 1 from public.internal_testers
        where lower(email) = lower(coalesce((select auth.jwt() ->> 'email'), ''))
          and acesso_ate > now()
      )
    );
$$;


--
-- Name: ler_exportacao(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ler_exportacao(p_codigo text) RETURNS jsonb
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $_$select private.ler_exportacao($1)$_$;


--
-- Name: limitar_membros_por_plano(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.limitar_membros_por_plano() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
DECLARE
  limite integer;
  total integer;
BEGIN
  SELECT CASE plano
    WHEN 'pro' THEN 2
    WHEN 'max' THEN 6
    WHEN 'ultra' THEN NULL
    ELSE 2
  END
  INTO limite
  FROM public.familias
  WHERE id = NEW.familia_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'família não encontrada';
  END IF;

  IF limite IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT count(*)::integer
    INTO total
    FROM public.membros
   WHERE familia_id = NEW.familia_id AND saiu_em IS NULL;

  IF total >= limite THEN
    RAISE EXCEPTION 'limite do plano atingido: % pessoas no total', limite;
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: pagar_todas_contas(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pagar_todas_contas(p_mes uuid) RETURNS integer
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $_$select private.pagar_todas_contas($1)$_$;


--
-- Name: pagar_todo_ano(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pagar_todo_ano(p_ano uuid) RETURNS integer
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $_$select private.pagar_todo_ano($1)$_$;


--
-- Name: plano_quitacao(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.plano_quitacao(p_familia uuid, p_metodo text DEFAULT 'avalanche'::text) RETURNS TABLE(ordem integer, divida_id uuid, nome text, saldo_devedor numeric, taxa_juros_mensal numeric)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
begin
  if not eh_membro(p_familia) then raise exception 'sem permissão'; end if;
  return query
    select (row_number() over (order by
              case when p_metodo = 'avalanche' then d.taxa_juros_mensal end desc nulls last,
              case when p_metodo <> 'avalanche' then d.saldo_devedor end asc nulls last))::int,
           d.id, d.nome, d.saldo_devedor, d.taxa_juros_mensal
    from dividas d where d.familia_id = p_familia and d.ativa;
end $$;


--
-- Name: pode_editar(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pode_editar(fam uuid) RETURNS boolean
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $_$select private.pode_editar($1)$_$;


--
-- Name: reabrir_mes(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reabrir_mes(p_mes uuid) RETURNS void
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $_$select private.reabrir_mes($1)$_$;


--
-- Name: recusar_compra_google_play(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.recusar_compra_google_play(p_id uuid, p_nota text DEFAULT NULL::text) RETURNS void
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $_$ select private.recusar_compra_google_play($1,$2) $_$;


--
-- Name: recusar_pagamento(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.recusar_pagamento(p_id uuid, p_nota text DEFAULT NULL::text) RETURNS void
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $_$select private.recusar_pagamento($1, $2)$_$;


--
-- Name: registrar_atendimento(uuid, uuid, uuid, uuid, date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.registrar_atendimento(p_familia uuid, p_mes uuid, p_servico uuid, p_evento uuid, p_dia date) RETURNS uuid
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
declare
  s public.negocio_servicos%rowtype;
  gravado uuid;
begin
  if auth.uid() is null or not public.is_internal_tester() or not private.pode_editar(p_familia) then
    raise exception 'Sem acesso para registrar atendimento' using errcode='42501';
  end if;
  select id into gravado from public.lancamentos where id=p_evento and familia_id=p_familia
    and mes_id=p_mes and servico_catalogo_id=p_servico and criado_por=auth.uid();
  if found then return gravado; end if;
  if p_dia is null or p_evento is null or abs(p_dia-current_date)>1 or not exists (
    select 1 from public.meses m join public.anos a on a.id=m.ano_id
    where m.id=p_mes and m.familia_id=p_familia and a.familia_id=p_familia and m.status='aberto'
      and a.status='aberto' and m.mes=extract(month from p_dia) and a.ano=extract(year from p_dia)
  ) then raise exception 'Abra o mês atual para registrar o atendimento'; end if;
  select * into strict s from public.negocio_servicos where id=p_servico and familia_id=p_familia and ativo;
  if s.preco<=0 then raise exception 'Defina o preço do serviço no catálogo'; end if;
  insert into public.lancamentos(id,familia_id,mes_id,descricao,valor,tipo,status,data_pagamento,data_vencimento,
    criado_por,servico_catalogo_id,servico_custo_direto)
  values (p_evento,p_familia,p_mes,s.nome,s.preco,'receita','pago',p_dia,p_dia,auth.uid(),s.id,
    round(s.materiais+s.minutos*s.custo_hora/60+s.preco*s.taxas/100,2))
  on conflict (id) do nothing returning id into gravado;
  if gravado is null then
    select id into strict gravado from public.lancamentos where id=p_evento and familia_id=p_familia
      and mes_id=p_mes and servico_catalogo_id=p_servico and criado_por=auth.uid();
  end if;
  return gravado;
end; $$;


--
-- Name: registrar_patrimonio(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.registrar_patrimonio(p_familia uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
declare a numeric; p numeric;
begin
  if not pode_editar(p_familia) then raise exception 'sem permissão'; end if;
  select ativos, passivos into a, p from v_patrimonio where familia_id = p_familia;
  insert into patrimonio_snapshots (familia_id, ativos, passivos, liquido)
  values (p_familia, coalesce(a,0), coalesce(p,0), coalesce(a,0) - coalesce(p,0))
  on conflict (familia_id, data) do update
    set ativos = excluded.ativos, passivos = excluded.passivos, liquido = excluded.liquido;
end $$;


--
-- Name: rodar_lembretes_agendados(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.rodar_lembretes_agendados() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
declare fam record; total int := 0;
begin
  for fam in select f.id from familias f where private.tem_acesso(f.id) loop
    total := total + private.gerar_lembretes_interno(fam.id);
  end loop;
  return total;
end $$;


--
-- Name: sair_minha_familia(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sair_minha_familia(p_familia uuid, p_sucessor uuid DEFAULT NULL::uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
declare
  uid uuid := auth.uid();
  atual public.membros%rowtype;
  sucessor public.membros%rowtype;
begin
  if uid is null then raise exception 'Sessão obrigatória.' using errcode='42501'; end if;

  if not exists (select 1 from public.membros where usuario_id=uid and familia_id=p_familia) then
    raise exception 'Você não participa desta família.' using errcode='42501';
  end if;
  perform 1 from public.familias where id=p_familia for update;
  select * into atual from public.membros where usuario_id=uid and familia_id=p_familia for update;
  if not found then raise exception 'Você não participa desta família.' using errcode='42501'; end if;

  if atual.papel='dono' then
    select * into sucessor from public.membros
      where id=p_sucessor and familia_id=p_familia and usuario_id is not null and usuario_id<>uid
      for update;
    if not found then
      raise exception 'Escolha outra pessoa desta família com acesso para assumir a responsabilidade.';
    end if;
    update public.membros set papel='dono' where id=sucessor.id;
    update public.familias set criado_por=sucessor.usuario_id where id=p_familia and criado_por=uid;
    update public.membros set papel='editor', usuario_id=null, saiu_em=now() where id=atual.id;
  else
    if p_sucessor is not null then raise exception 'Somente o responsável indica quem assume.' using errcode='42501'; end if;
    update public.membros set usuario_id=null, saiu_em=now() where id=atual.id;
  end if;
end
$$;


--
-- Name: salvar_servico_negocio(uuid, text, numeric, integer, numeric, numeric, numeric, numeric, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.salvar_servico_negocio(p_familia uuid, p_nome text, p_materiais numeric, p_minutos integer, p_custo_hora numeric, p_custo_fixo numeric, p_taxas numeric, p_margem numeric, p_id uuid DEFAULT NULL::uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
declare v_id uuid; v_count integer;
begin
  if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false)
    or not private.pode_editar(p_familia) or not public.is_internal_tester() then
    raise exception 'Sem permissão para editar serviços' using errcode='42501';
  end if;
  perform 1 from public.familias where id=p_familia for update;
  if not exists(select 1 from public.espaco_configuracao where familia_id=p_familia and modo='negocio') then
    raise exception 'Use um espaço dedicado ao negócio' using errcode='22023';
  end if;
  if p_nome is null or length(btrim(p_nome)) not between 1 and 120 or p_minutos is null or p_minutos not between 0 and 1440
    or exists(select 1 from unnest(array[p_materiais,p_custo_hora,p_custo_fixo,p_taxas,p_margem]) x
      where x is null or x::text in ('NaN','Infinity','-Infinity') or x<0 or x>1000000 or x<>round(x,2))
    or p_taxas+p_margem>=100 then
    raise exception 'Confira nome, duração, custos e percentuais' using errcode='22023';
  end if;
  if p_id is null then
    select count(*) into v_count from public.negocio_servicos where familia_id=p_familia and ativo;
    if v_count>=200 then raise exception 'Limite de 200 serviços ativos. Arquive os que não usa.' using errcode='22023'; end if;
    insert into public.negocio_servicos(familia_id,nome,materiais,minutos,custo_hora,custo_fixo,taxas,margem)
      values(p_familia,btrim(p_nome),p_materiais,p_minutos,p_custo_hora,p_custo_fixo,p_taxas,p_margem) returning id into v_id;
  else
    update public.negocio_servicos set nome=btrim(p_nome),materiais=p_materiais,minutos=p_minutos,
      custo_hora=p_custo_hora,custo_fixo=p_custo_fixo,taxas=p_taxas,margem=p_margem,atualizado_em=now()
      where id=p_id and familia_id=p_familia and ativo returning id into v_id;
    if v_id is null then raise exception 'Serviço indisponível neste espaço' using errcode='42501'; end if;
  end if;
  return v_id;
exception when unique_violation then raise exception 'Já existe um serviço ativo com este nome' using errcode='22023';
end;
$$;


--
-- Name: salvar_valores_lancamentos(uuid, uuid, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.salvar_valores_lancamentos(p_familia uuid, p_mes uuid, p_itens jsonb) RETURNS integer
    LANGUAGE sql
    SET search_path TO 'pg_catalog', 'public', 'private'
    AS $$
  select private.salvar_valores_lancamentos(p_familia, p_mes, p_itens);
$$;


--
-- Name: tamandua_contexto_financeiro(integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tamandua_contexto_financeiro(p_mes integer, p_ano integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE
    SET search_path TO ''
    AS $$
declare
 v_user uuid := (select auth.uid());
 v_family uuid;
 v_month uuid;
 v_plan text;
 v_totals jsonb;
 v_categories jsonb;
 v_due jsonb;
 v_goals jsonb;
 v_debt numeric;
 v_assets numeric;
 v_budget numeric;
 v_today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
 if v_user is null then raise exception 'Sessão obrigatória' using errcode='42501'; end if;
 if p_mes not between 1 and 12 or p_ano not between 2000 and 2100
    or p_mes is null or p_ano is null then raise exception 'Período inválido'; end if;
 select m.familia_id,f.plano into v_family,v_plan
 from public.membros m join public.familias f on f.id=m.familia_id
 where m.usuario_id=v_user limit 1;
 if v_family is null then raise exception 'Família não autorizada' using errcode='42501'; end if;
 select m.id into v_month from public.meses m join public.anos a on a.id=m.ano_id
 where m.familia_id=v_family and a.familia_id=v_family and m.mes=p_mes and a.ano=p_ano;
 select jsonb_build_object(
   'receitas',coalesce(sum(valor) filter(where tipo='receita'),0),
   'despesas',coalesce(sum(valor) filter(where tipo='despesa'),0),
   'recebido',coalesce(sum(valor) filter(where tipo='receita' and status='pago'),0),
   'pago',coalesce(sum(valor) filter(where tipo='despesa' and status='pago'),0),
   'a_receber',coalesce(sum(valor) filter(where tipo='receita' and status<>'pago'),0),
   'a_pagar',coalesce(sum(valor) filter(where tipo='despesa' and status<>'pago'),0),
   'quantidade',count(*)
 ) into v_totals from public.lancamentos
 where familia_id=v_family and mes_id=v_month and tipo<>'transferencia';
 select coalesce(jsonb_agg(to_jsonb(x)),'[]') into v_categories from (
   select coalesce(c.nome,'Sem categoria') as categoria,sum(l.valor) as valor
   from public.lancamentos l left join public.categorias c
   on c.id=l.categoria_id and c.familia_id=v_family
   where l.familia_id=v_family and l.mes_id=v_month and l.tipo='despesa'
   group by c.nome order by sum(l.valor) desc limit 12
 ) x;
 select coalesce(jsonb_agg(to_jsonb(x)),'[]') into v_due from (
   select l.id,l.tipo,l.valor,l.data_vencimento,l.status
   from public.lancamentos l where l.familia_id=v_family and l.status<>'pago'
   and l.tipo<>'transferencia' and l.data_vencimento between v_today-30 and v_today+30
   order by l.data_vencimento,l.id limit 100
 ) x;
 select coalesce(jsonb_agg(to_jsonb(x)),'[]') into v_goals from (
   select nome,valor_alvo,valor_atual,prazo
   from public.metas where familia_id=v_family order by prazo nulls last,id limit 12
 ) x;
 select coalesce(sum(saldo_devedor),0) into v_debt from public.dividas
 where familia_id=v_family and ativa;
 select coalesce(sum(case when tipo='ativo' then valor else -valor end),0)
 into v_assets from public.patrimonio_itens where familia_id=v_family;
 select coalesce(sum(valor_planejado),0) into v_budget from public.orcamentos
 where familia_id=v_family and mes_id=v_month;
 return jsonb_build_object(
   'fonte','banco_autorizado','mes',p_mes,'ano',p_ano,'plano',v_plan,
   'periodo_existente',v_month is not null,'totais',v_totals,
   'categorias',v_categories,'vencimentos_30_dias',v_due,
   'metas',v_goals,'dividas_ativas',v_debt,'patrimonio_liquido',v_assets,
   'orcamento',v_budget,'data_referencia',v_today,
   'limites','Sem saldo bancário inicial; totais do período cadastrado; vencimentos limitados a 100 e metas a 12.'
 );
end;
$$;


--
-- Name: tamandua_salvar_conversa(uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tamandua_salvar_conversa(p_conversa uuid, p_mensagem text, p_resposta text) RETURNS uuid
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare
 v_user uuid := (select auth.uid());
 v_family uuid;
 v_id uuid;
begin
 if v_user is null then raise exception 'Sessão obrigatória' using errcode='42501'; end if;
 if p_mensagem is null or char_length(p_mensagem) not between 1 and 2000
 or p_resposta is null or char_length(p_resposta) not between 1 and 5000 then
  raise exception 'Mensagem inválida';
 end if;
 select familia_id into v_family from public.membros where usuario_id=v_user limit 1;
 if v_family is null then raise exception 'Família não autorizada' using errcode='42501'; end if;
 if p_conversa is not null then
  select id into v_id from public.conversas_ia
  where id=p_conversa and familia_id=v_family and usuario_id=v_user;
  if v_id is null then raise exception 'Conversa não autorizada' using errcode='42501'; end if;
 else
  insert into public.conversas_ia(familia_id,usuario_id,titulo)
  values(v_family,v_user,left(p_mensagem,80)) returning id into v_id;
 end if;
 insert into public.mensagens_ia(familia_id,conversa_id,papel,conteudo)
 values(v_family,v_id,'usuario',p_mensagem),(v_family,v_id,'assistente',p_resposta);
 return v_id;
end;
$$;


--
-- Name: tamandua_salvar_conversa_vinculada(uuid, uuid, uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tamandua_salvar_conversa_vinculada(p_vinculo uuid, p_familia uuid, p_conversa uuid, p_mensagem text, p_resposta text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
begin
  perform 1 from public.membros
    where id = p_vinculo and familia_id = p_familia and usuario_id = auth.uid()
    for share;
  if not found or not private.eh_membro(p_familia) then
    raise exception 'O vínculo com a família mudou.' using errcode = '42501';
  end if;
  return public.tamandua_salvar_conversa(p_conversa, p_mensagem, p_resposta);
end;
$$;


--
-- Name: tem_acesso(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tem_acesso(fam uuid) RETURNS boolean
    LANGUAGE sql
    SET search_path TO 'public', 'private'
    AS $_$select private.tem_acesso($1)$_$;


--
-- Name: trg_aporte_meta(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.trg_aporte_meta() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
begin
  if tg_op = 'INSERT' then
    update metas set valor_atual = valor_atual + new.valor where id = new.meta_id;
  elsif tg_op = 'DELETE' then
    update metas set valor_atual = valor_atual - old.valor where id = old.meta_id;
  end if;
  return coalesce(new, old);
end $$;


--
-- Name: trg_auditoria(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.trg_auditoria() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
declare j jsonb; fam uuid;
begin
  j := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  fam := (j->>'familia_id')::uuid;
  insert into historico (familia_id, tabela, registro_id, acao, dados_antes, dados_depois, usuario_id)
  values (fam, tg_table_name, (j->>'id')::uuid, tg_op,
          case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
          case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end,
          auth.uid());
  return null;
end $$;


--
-- Name: trg_bloqueia_mes_fechado(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.trg_bloqueia_mes_fechado() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
declare st text;
begin
  select status into st from meses where id = coalesce(new.mes_id, old.mes_id);
  if st = 'fechado' then raise exception 'mês fechado: reabra para editar'; end if;
  return coalesce(new, old);
end $$;


--
-- Name: trg_categoriza(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.trg_categoriza() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
begin
  if new.categoria_id is null then
    select r.categoria_id into new.categoria_id
    from regras_categorizacao r
    where r.familia_id = new.familia_id
      and lower(new.descricao) like '%' || lower(r.padrao) || '%'
    order by r.prioridade desc limit 1;
  end if;
  return new;
end $$;


--
-- Name: trg_membros_protege(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.trg_membros_protege() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
    AS $$
begin
  if tg_op = 'UPDATE'
     and (new.papel is distinct from old.papel or new.usuario_id is distinct from old.usuario_id)
     and not private.eh_dono_base(old.familia_id)
     and not (
       old.usuario_id is not null and old.usuario_id = auth.uid()
       and old.papel <> 'dono' and new.usuario_id is null
       and old.saiu_em is null and new.saiu_em is not null
       and (to_jsonb(new) - array['usuario_id','saiu_em']) =
           (to_jsonb(old) - array['usuario_id','saiu_em'])
     ) then
    raise exception 'apenas o dono altera papéis';
  end if;
  if tg_op = 'DELETE' and old.papel = 'dono'
     and exists (select 1 from familias where id = old.familia_id)
     and (select count(*) from membros where familia_id = old.familia_id and papel = 'dono') <= 1 then
    raise exception 'a família precisa de ao menos um dono';
  end if;
  return coalesce(new, old);
end $$;


--
-- Name: trg_set_atualizado_em(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.trg_set_atualizado_em() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin new.atualizado_em := now(); return new; end $$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: app_flags; Type: TABLE; Schema: private; Owner: -
--

CREATE TABLE private.app_flags (
    chave text NOT NULL,
    valor text NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: acertos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.acertos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    familia_id uuid NOT NULL,
    de_membro uuid NOT NULL,
    para_membro uuid NOT NULL,
    valor numeric(12,2) NOT NULL,
    data date DEFAULT CURRENT_DATE NOT NULL,
    observacao text,
    CONSTRAINT acertos_valor_check CHECK ((valor > (0)::numeric))
);


--
-- Name: admins; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.admins (
    user_id uuid NOT NULL
);


--
-- Name: anos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.anos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    familia_id uuid NOT NULL,
    ano integer NOT NULL,
    status text DEFAULT 'aberto'::text NOT NULL,
    fechado_em timestamp with time zone,
    poupanca_inicial numeric(14,2) DEFAULT 0 NOT NULL,
    CONSTRAINT anos_status_check CHECK ((status = ANY (ARRAY['aberto'::text, 'fechado'::text])))
);


--
-- Name: aportes_meta; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.aportes_meta (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    familia_id uuid NOT NULL,
    meta_id uuid NOT NULL,
    valor numeric(12,2) NOT NULL,
    data date DEFAULT CURRENT_DATE NOT NULL,
    membro_id uuid
);


--
-- Name: categorias; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.categorias (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    familia_id uuid NOT NULL,
    parent_id uuid,
    nome text NOT NULL,
    tipo text DEFAULT 'despesa'::text NOT NULL,
    essencial boolean DEFAULT false NOT NULL,
    cor text,
    icone text,
    meta_mensal numeric(12,2),
    modo_orcamento text DEFAULT 'flex'::text NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    grupo text DEFAULT 'variaveis'::text NOT NULL,
    CONSTRAINT categorias_grupo_check CHECK ((grupo = ANY (ARRAY['fixas'::text, 'cartoes'::text, 'retirada'::text, 'variaveis'::text, 'receita'::text]))),
    CONSTRAINT categorias_modo_orcamento_check CHECK ((modo_orcamento = ANY (ARRAY['flex'::text, 'rollover'::text]))),
    CONSTRAINT categorias_tipo_check CHECK ((tipo = ANY (ARRAY['receita'::text, 'despesa'::text])))
);


--
-- Name: config_app; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.config_app (
    chave text NOT NULL,
    valor text NOT NULL
);


--
-- Name: conhecimento; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.conhecimento (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    titulo text NOT NULL,
    categoria text NOT NULL,
    conteudo text NOT NULL
);


--
-- Name: consentimentos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.consentimentos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    usuario_id uuid NOT NULL,
    versao text NOT NULL,
    aceito_em timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: contas_cartoes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.contas_cartoes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    familia_id uuid NOT NULL,
    nome text NOT NULL,
    tipo text DEFAULT 'conta'::text NOT NULL,
    saldo_inicial numeric(12,2) DEFAULT 0 NOT NULL,
    limite numeric(12,2),
    dia_fechamento integer,
    dia_vencimento integer,
    ativa boolean DEFAULT true NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT contas_cartoes_dia_fechamento_check CHECK (((dia_fechamento >= 1) AND (dia_fechamento <= 31))),
    CONSTRAINT contas_cartoes_dia_vencimento_check CHECK (((dia_vencimento >= 1) AND (dia_vencimento <= 31))),
    CONSTRAINT contas_cartoes_tipo_check CHECK ((tipo = ANY (ARRAY['conta'::text, 'cartao'::text, 'dinheiro'::text, 'investimento'::text])))
);


--
-- Name: conversas_ia; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.conversas_ia (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    familia_id uuid NOT NULL,
    usuario_id uuid,
    titulo text,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    fixada boolean DEFAULT false NOT NULL
);


--
-- Name: convites; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.convites (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    familia_id uuid NOT NULL,
    codigo text NOT NULL,
    papel text DEFAULT 'editor'::text NOT NULL,
    email text,
    expira_em timestamp with time zone DEFAULT (now() + '7 days'::interval) NOT NULL,
    usado_por uuid,
    criado_por uuid,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT convites_papel_check CHECK ((papel = ANY (ARRAY['editor'::text, 'leitor'::text])))
);


--
-- Name: dividas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dividas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    familia_id uuid NOT NULL,
    nome text NOT NULL,
    credor text,
    saldo_devedor numeric(12,2) NOT NULL,
    taxa_juros_mensal numeric(6,3) DEFAULT 0 NOT NULL,
    pagamento_minimo numeric(12,2) DEFAULT 0 NOT NULL,
    ativa boolean DEFAULT true NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE ONLY public.dividas REPLICA IDENTITY FULL;


--
-- Name: espaco_configuracao; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.espaco_configuracao (
    familia_id uuid NOT NULL,
    modo text NOT NULL,
    segmento text DEFAULT ''::text NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT espaco_configuracao_modo_check CHECK ((modo = ANY (ARRAY['pessoal'::text, 'familiar'::text, 'negocio'::text]))),
    CONSTRAINT espaco_configuracao_segmento_check CHECK ((length(segmento) <= 80))
);


--
-- Name: exportacoes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.exportacoes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    familia_id uuid NOT NULL,
    codigo text NOT NULL,
    dados jsonb NOT NULL,
    criado_por uuid,
    expira_em timestamp with time zone DEFAULT (now() + '7 days'::interval) NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: familias; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.familias (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    nome text NOT NULL,
    criado_por uuid NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    meta_reducao_cartao numeric(5,2) DEFAULT 10 NOT NULL,
    acesso_ate timestamp with time zone,
    plano text DEFAULT 'pro'::text NOT NULL,
    CONSTRAINT familias_plano_check CHECK ((plano = ANY (ARRAY['pro'::text, 'max'::text, 'ultra'::text])))
);


--
-- Name: google_play_compras; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.google_play_compras (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    familia_id uuid NOT NULL,
    usuario_id uuid NOT NULL,
    produto_id text NOT NULL,
    plano text NOT NULL,
    valor numeric(10,2) NOT NULL,
    pacote text NOT NULL,
    pedido_google text,
    token_compra text NOT NULL,
    token_hash text NOT NULL,
    comprado_em timestamp with time zone,
    status text DEFAULT 'pendente'::text NOT NULL,
    nota text,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    decidido_em timestamp with time zone,
    decidido_por uuid,
    CONSTRAINT google_play_compras_plano_check CHECK ((plano = ANY (ARRAY['pro'::text, 'max'::text, 'ultra'::text]))),
    CONSTRAINT google_play_compras_produto_id_check CHECK ((produto_id = ANY (ARRAY['copiloto_pro_30d'::text, 'copiloto_max_30d'::text, 'copiloto_ultra_30d'::text]))),
    CONSTRAINT google_play_compras_status_check CHECK ((status = ANY (ARRAY['pendente'::text, 'aprovado'::text, 'recusado'::text]))),
    CONSTRAINT google_play_compras_valor_check CHECK ((valor = ANY (ARRAY[23.90, 35.90, 59.90])))
);


--
-- Name: historico; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.historico (
    id bigint NOT NULL,
    familia_id uuid NOT NULL,
    tabela text NOT NULL,
    registro_id uuid,
    acao text NOT NULL,
    dados_antes jsonb,
    dados_depois jsonb,
    usuario_id uuid,
    criado_em timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: historico_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.historico ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.historico_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: ia_aprendizados; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ia_aprendizados (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    familia_id uuid NOT NULL,
    usuario_id uuid NOT NULL,
    chave text NOT NULL,
    valor jsonb DEFAULT '{}'::jsonb NOT NULL,
    confianca numeric(4,3) DEFAULT 0.500 NOT NULL,
    evidencia integer DEFAULT 1 NOT NULL,
    ultima_evidencia_em timestamp with time zone DEFAULT now() NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ia_aprendizados_confianca_check CHECK (((confianca >= (0)::numeric) AND (confianca <= (1)::numeric))),
    CONSTRAINT ia_aprendizados_evidencia_check CHECK ((evidencia >= 1))
);


--
-- Name: ia_conhecimento; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ia_conhecimento (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    titulo text NOT NULL,
    categoria text NOT NULL,
    conteudo text NOT NULL,
    fonte text,
    autor text,
    publicado_em timestamp with time zone,
    revisado_em timestamp with time zone DEFAULT now(),
    versao integer DEFAULT 1 NOT NULL,
    confianca numeric(4,3) DEFAULT 0.800 NOT NULL,
    tags text[] DEFAULT '{}'::text[] NOT NULL,
    status text DEFAULT 'ativo'::text NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ia_conhecimento_confianca_check CHECK (((confianca >= (0)::numeric) AND (confianca <= (1)::numeric))),
    CONSTRAINT ia_conhecimento_status_check CHECK ((status = ANY (ARRAY['rascunho'::text, 'ativo'::text, 'arquivado'::text])))
);


--
-- Name: ia_eventos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ia_eventos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    familia_id uuid NOT NULL,
    usuario_id uuid NOT NULL,
    tipo text NOT NULL,
    intencao text,
    contexto jsonb DEFAULT '{}'::jsonb NOT NULL,
    resultado text,
    criado_em timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: ia_feedback; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ia_feedback (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    familia_id uuid NOT NULL,
    usuario_id uuid NOT NULL,
    conversa_id uuid,
    mensagem_id uuid,
    avaliacao smallint NOT NULL,
    motivo text,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ia_feedback_avaliacao_check CHECK ((avaliacao = ANY (ARRAY['-1'::integer, 1]))),
    CONSTRAINT ia_feedback_motivo_check CHECK (((motivo IS NULL) OR (char_length(motivo) <= 500)))
);


--
-- Name: importacoes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.importacoes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    familia_id uuid NOT NULL,
    mes_id uuid,
    arquivo_path text,
    tipo_arquivo text DEFAULT 'foto'::text NOT NULL,
    status text DEFAULT 'processando'::text NOT NULL,
    itens_extraidos jsonb DEFAULT '[]'::jsonb NOT NULL,
    erro text,
    criado_por uuid,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT importacoes_status_check CHECK ((status = ANY (ARRAY['processando'::text, 'aguardando_revisao'::text, 'confirmada'::text, 'descartada'::text, 'erro'::text]))),
    CONSTRAINT importacoes_tipo_arquivo_check CHECK ((tipo_arquivo = ANY (ARRAY['foto'::text, 'pdf'::text, 'excel'::text, 'csv'::text])))
);


--
-- Name: internal_testers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.internal_testers (
    email text NOT NULL,
    acesso_ate timestamp with time zone NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    observacao text
);


--
-- Name: lancamento_divisoes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.lancamento_divisoes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    familia_id uuid NOT NULL,
    lancamento_id uuid NOT NULL,
    membro_id uuid NOT NULL,
    valor numeric(12,2) NOT NULL
);


--
-- Name: lancamento_tags; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.lancamento_tags (
    lancamento_id uuid NOT NULL,
    tag_id uuid NOT NULL,
    familia_id uuid NOT NULL
);


--
-- Name: lancamentos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.lancamentos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    familia_id uuid NOT NULL,
    mes_id uuid NOT NULL,
    membro_id uuid,
    categoria_id uuid,
    conta_id uuid,
    conta_destino_id uuid,
    tipo text DEFAULT 'despesa'::text NOT NULL,
    descricao text NOT NULL,
    valor numeric(12,2) NOT NULL,
    valor_previsto numeric(12,2),
    data_vencimento date,
    data_pagamento date,
    status text DEFAULT 'pendente'::text NOT NULL,
    parcela_atual integer,
    parcelas_total integer,
    grupo_parcelas uuid,
    recorrencia_id uuid,
    recorrente boolean DEFAULT false NOT NULL,
    origem text DEFAULT 'manual'::text NOT NULL,
    importacao_id uuid,
    anexo_path text,
    observacao text,
    criado_por uuid,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    natureza_compromisso text DEFAULT 'compra'::text NOT NULL,
    servico_catalogo_id uuid,
    servico_custo_direto numeric,
    CONSTRAINT lancamentos_natureza_compromisso_check CHECK ((natureza_compromisso = ANY (ARRAY['compra'::text, 'financiamento'::text]))),
    CONSTRAINT lancamentos_origem_check CHECK ((origem = ANY (ARRAY['manual'::text, 'importacao_foto'::text, 'importacao_arquivo'::text, 'recorrencia'::text, 'parcelamento'::text]))),
    CONSTRAINT lancamentos_parcelas_consistentes_check CHECK ((((parcela_atual IS NULL) AND (parcelas_total IS NULL)) OR ((parcela_atual IS NOT NULL) AND (parcelas_total IS NOT NULL) AND ((parcela_atual >= 1) AND (parcela_atual <= parcelas_total)) AND ((parcelas_total >= 1) AND (parcelas_total <= 30))))),
    CONSTRAINT lancamentos_servico_custo_direto_check CHECK ((servico_custo_direto >= (0)::numeric)),
    CONSTRAINT lancamentos_status_check CHECK ((status = ANY (ARRAY['pendente'::text, 'pago'::text, 'atrasado'::text]))),
    CONSTRAINT lancamentos_tipo_check CHECK ((tipo = ANY (ARRAY['receita'::text, 'despesa'::text, 'transferencia'::text]))),
    CONSTRAINT lancamentos_valor_positivo_check CHECK ((valor > (0)::numeric))
);

ALTER TABLE ONLY public.lancamentos REPLICA IDENTITY FULL;


--
-- Name: login_recuperacao; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.login_recuperacao (
    user_id uuid NOT NULL,
    codigo_hash text NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: login_usuarios; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.login_usuarios (
    user_id uuid NOT NULL,
    username text NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT login_usuarios_username_format CHECK ((username ~ '^[a-z0-9._-]{3,24}$'::text))
);


--
-- Name: membros; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.membros (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    familia_id uuid NOT NULL,
    usuario_id uuid,
    nome text NOT NULL,
    papel text DEFAULT 'editor'::text NOT NULL,
    renda_mensal numeric(12,2),
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    saiu_em timestamp with time zone,
    CONSTRAINT membros_papel_check CHECK ((papel = ANY (ARRAY['dono'::text, 'editor'::text, 'leitor'::text]))),
    CONSTRAINT membros_saida_sem_acesso CHECK (((saiu_em IS NULL) OR ((usuario_id IS NULL) AND (papel <> 'dono'::text))))
);


--
-- Name: mensagens_ia; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.mensagens_ia (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    familia_id uuid NOT NULL,
    conversa_id uuid NOT NULL,
    papel text NOT NULL,
    conteudo text NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT mensagens_ia_papel_check CHECK ((papel = ANY (ARRAY['usuario'::text, 'assistente'::text])))
);


--
-- Name: meses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.meses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    ano_id uuid NOT NULL,
    familia_id uuid NOT NULL,
    mes integer NOT NULL,
    status text DEFAULT 'aberto'::text NOT NULL,
    fechado_em timestamp with time zone,
    CONSTRAINT meses_mes_check CHECK (((mes >= 1) AND (mes <= 12))),
    CONSTRAINT meses_status_check CHECK ((status = ANY (ARRAY['aberto'::text, 'fechado'::text])))
);

ALTER TABLE ONLY public.meses REPLICA IDENTITY FULL;


--
-- Name: metas; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.metas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    familia_id uuid NOT NULL,
    nome text NOT NULL,
    tipo text DEFAULT 'economia'::text NOT NULL,
    valor_alvo numeric(12,2) NOT NULL,
    valor_atual numeric(12,2) DEFAULT 0 NOT NULL,
    prazo date,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT metas_tipo_check CHECK ((tipo = ANY (ARRAY['economia'::text, 'reserva_emergencia'::text, 'sonho'::text])))
);

ALTER TABLE ONLY public.metas REPLICA IDENTITY FULL;


--
-- Name: negocio_agenda; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.negocio_agenda (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    familia_id uuid NOT NULL,
    cliente text NOT NULL,
    atividade text DEFAULT ''::text NOT NULL,
    dia date NOT NULL,
    hora time without time zone NOT NULL,
    funcionario_id uuid,
    cancelado boolean DEFAULT false NOT NULL,
    CONSTRAINT negocio_agenda_atividade_check CHECK ((length(atividade) <= 120)),
    CONSTRAINT negocio_agenda_cliente_check CHECK (((length(btrim(cliente)) >= 1) AND (length(btrim(cliente)) <= 100)))
);


--
-- Name: negocio_equipe; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.negocio_equipe (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    familia_id uuid NOT NULL,
    nome text NOT NULL,
    funcao text DEFAULT ''::text NOT NULL,
    CONSTRAINT negocio_equipe_funcao_check CHECK ((length(funcao) <= 80)),
    CONSTRAINT negocio_equipe_nome_check CHECK (((length(btrim(nome)) >= 1) AND (length(btrim(nome)) <= 80)))
);


--
-- Name: negocio_servicos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.negocio_servicos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    familia_id uuid NOT NULL,
    nome text NOT NULL,
    materiais numeric(12,2) NOT NULL,
    minutos integer NOT NULL,
    custo_hora numeric(12,2) NOT NULL,
    custo_fixo numeric(12,2) NOT NULL,
    taxas numeric(5,2) NOT NULL,
    margem numeric(5,2) NOT NULL,
    preco numeric GENERATED ALWAYS AS ((ceil(((((materiais + (((minutos)::numeric / 60.0) * custo_hora)) + custo_fixo) / ((1)::numeric - ((taxas + margem) / (100)::numeric))) * (100)::numeric)) / (100)::numeric)) STORED,
    ativo boolean DEFAULT true NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT negocio_servicos_check CHECK ((((margem >= (0)::numeric) AND (margem <= 99.99)) AND ((margem + taxas) < (100)::numeric))),
    CONSTRAINT negocio_servicos_custo_fixo_check CHECK (((custo_fixo >= (0)::numeric) AND (custo_fixo <= (1000000)::numeric))),
    CONSTRAINT negocio_servicos_custo_hora_check CHECK (((custo_hora >= (0)::numeric) AND (custo_hora <= (1000000)::numeric))),
    CONSTRAINT negocio_servicos_materiais_check CHECK (((materiais >= (0)::numeric) AND (materiais <= (1000000)::numeric))),
    CONSTRAINT negocio_servicos_minutos_check CHECK (((minutos >= 0) AND (minutos <= 1440))),
    CONSTRAINT negocio_servicos_nome_check CHECK (((length(btrim(nome)) >= 1) AND (length(btrim(nome)) <= 120))),
    CONSTRAINT negocio_servicos_taxas_check CHECK (((taxas >= (0)::numeric) AND (taxas <= 99.99)))
);


--
-- Name: notificacoes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notificacoes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    usuario_id uuid NOT NULL,
    familia_id uuid NOT NULL,
    tipo text DEFAULT 'vencimento'::text NOT NULL,
    titulo text NOT NULL,
    mensagem text,
    chave text NOT NULL,
    lida boolean DEFAULT false NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: orcamentos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.orcamentos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    familia_id uuid NOT NULL,
    mes_id uuid NOT NULL,
    categoria_id uuid NOT NULL,
    valor_planejado numeric(12,2) DEFAULT 0 NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: pagamentos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pagamentos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    familia_id uuid NOT NULL,
    usuario_id uuid,
    valor numeric(10,2) DEFAULT 20 NOT NULL,
    status text DEFAULT 'pendente'::text NOT NULL,
    pagador_nome text NOT NULL,
    horario_informado text,
    nota text,
    dias_concedidos integer,
    informado_em timestamp with time zone DEFAULT now() NOT NULL,
    decidido_em timestamp with time zone,
    decidido_por uuid,
    plano text DEFAULT 'pro'::text NOT NULL,
    CONSTRAINT pagamentos_horario_informado_check CHECK ((char_length(horario_informado) <= 60)),
    CONSTRAINT pagamentos_nota_check CHECK ((char_length(nota) <= 300)),
    CONSTRAINT pagamentos_pagador_nome_check CHECK (((char_length(pagador_nome) >= 2) AND (char_length(pagador_nome) <= 120))),
    CONSTRAINT pagamentos_plano_check CHECK ((plano = ANY (ARRAY['pro'::text, 'max'::text, 'ultra'::text]))),
    CONSTRAINT pagamentos_status_check CHECK ((status = ANY (ARRAY['pendente'::text, 'aprovado'::text, 'recusado'::text])))
);


--
-- Name: patrimonio_itens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.patrimonio_itens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    familia_id uuid NOT NULL,
    tipo text NOT NULL,
    nome text NOT NULL,
    categoria text,
    valor numeric(14,2) NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT patrimonio_itens_tipo_check CHECK ((tipo = ANY (ARRAY['ativo'::text, 'passivo'::text])))
);

ALTER TABLE ONLY public.patrimonio_itens REPLICA IDENTITY FULL;


--
-- Name: patrimonio_snapshots; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.patrimonio_snapshots (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    familia_id uuid NOT NULL,
    data date DEFAULT CURRENT_DATE NOT NULL,
    ativos numeric(14,2) NOT NULL,
    passivos numeric(14,2) NOT NULL,
    liquido numeric(14,2) NOT NULL
);


--
-- Name: perfis; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.perfis (
    id uuid NOT NULL,
    nome text DEFAULT ''::text NOT NULL,
    moeda text DEFAULT 'BRL'::text NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    instrucoes_ia text,
    CONSTRAINT perfis_instrucoes_ia_check CHECK ((char_length(instrucoes_ia) <= 1500))
);


--
-- Name: planos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.planos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    familia_id uuid NOT NULL,
    usuario_id uuid,
    conversa_id uuid,
    titulo text NOT NULL,
    conteudo text NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: recorrencias; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.recorrencias (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    familia_id uuid NOT NULL,
    descricao text NOT NULL,
    tipo text DEFAULT 'despesa'::text NOT NULL,
    valor numeric(12,2) NOT NULL,
    categoria_id uuid,
    conta_id uuid,
    membro_id uuid,
    frequencia text DEFAULT 'mensal'::text NOT NULL,
    dia_mes integer DEFAULT 1 NOT NULL,
    data_inicio date DEFAULT CURRENT_DATE NOT NULL,
    data_fim date,
    ativa boolean DEFAULT true NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT recorrencias_dia_mes_check CHECK (((dia_mes >= 1) AND (dia_mes <= 31))),
    CONSTRAINT recorrencias_frequencia_check CHECK ((frequencia = ANY (ARRAY['mensal'::text, 'bimestral'::text, 'trimestral'::text, 'semestral'::text, 'anual'::text]))),
    CONSTRAINT recorrencias_tipo_check CHECK ((tipo = ANY (ARRAY['receita'::text, 'despesa'::text]))),
    CONSTRAINT recorrencias_valor_check CHECK ((valor >= (0)::numeric))
);


--
-- Name: regras_categorizacao; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.regras_categorizacao (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    familia_id uuid NOT NULL,
    padrao text NOT NULL,
    categoria_id uuid NOT NULL,
    prioridade integer DEFAULT 0 NOT NULL
);


--
-- Name: sugestoes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sugestoes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    familia_id uuid NOT NULL,
    mes_id uuid NOT NULL,
    tipo text DEFAULT 'corte'::text NOT NULL,
    titulo text NOT NULL,
    explicacao text NOT NULL,
    categoria_id uuid,
    economia_estimada numeric(12,2),
    base_calculo jsonb,
    status text DEFAULT 'nova'::text NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT sugestoes_status_check CHECK ((status = ANY (ARRAY['nova'::text, 'aceita'::text, 'ignorada'::text]))),
    CONSTRAINT sugestoes_tipo_check CHECK ((tipo = ANY (ARRAY['corte'::text, 'alerta'::text, 'dica'::text])))
);

ALTER TABLE ONLY public.sugestoes REPLICA IDENTITY FULL;


--
-- Name: tags; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tags (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    familia_id uuid NOT NULL,
    nome text NOT NULL
);


--
-- Name: tamandua_preferencias; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tamandua_preferencias (
    usuario_id uuid NOT NULL,
    familia_id uuid NOT NULL,
    memoria_habilitada boolean DEFAULT true NOT NULL,
    acompanhamento_habilitado boolean DEFAULT false NOT NULL,
    idioma text DEFAULT 'auto'::text NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT tamandua_preferencias_idioma_check CHECK (((char_length(idioma) >= 2) AND (char_length(idioma) <= 16)))
);


--
-- Name: v_cartoes_mes; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_cartoes_mes WITH (security_invoker='true') AS
 SELECT l.familia_id,
    l.mes_id,
    c.id AS conta_id,
    c.nome,
    c.limite,
    c.dia_fechamento,
    c.dia_vencimento,
    sum(l.valor) AS fatura,
    round((((100)::numeric * sum(l.valor)) / NULLIF(c.limite, (0)::numeric)), 1) AS percentual_limite
   FROM (public.lancamentos l
     JOIN public.contas_cartoes c ON ((c.id = l.conta_id)))
  WHERE ((c.tipo = 'cartao'::text) AND (l.tipo = 'despesa'::text))
  GROUP BY l.familia_id, l.mes_id, c.id, c.nome, c.limite, c.dia_fechamento, c.dia_vencimento;


--
-- Name: v_resumo_mes; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_resumo_mes WITH (security_invoker='true') AS
 SELECT m.familia_id,
    m.id AS mes_id,
    a.ano,
    m.mes,
    m.status,
    COALESCE(sum(l.valor) FILTER (WHERE (l.tipo = 'receita'::text)), (0)::numeric) AS receitas,
    COALESCE(sum(l.valor) FILTER (WHERE (l.tipo = 'despesa'::text)), (0)::numeric) AS despesas,
    (COALESCE(sum(l.valor) FILTER (WHERE (l.tipo = 'receita'::text)), (0)::numeric) - COALESCE(sum(l.valor) FILTER (WHERE (l.tipo = 'despesa'::text)), (0)::numeric)) AS saldo,
    COALESCE(sum(l.valor) FILTER (WHERE ((l.tipo = 'despesa'::text) AND (l.status <> 'pago'::text))), (0)::numeric) AS a_pagar,
    COALESCE(sum(l.valor) FILTER (WHERE ((l.tipo = 'despesa'::text) AND (l.status = 'pago'::text))), (0)::numeric) AS pago
   FROM ((public.meses m
     JOIN public.anos a ON ((a.id = m.ano_id)))
     LEFT JOIN public.lancamentos l ON ((l.mes_id = m.id)))
  GROUP BY m.familia_id, m.id, a.ano, m.mes, m.status;


--
-- Name: v_fluxo_anual; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_fluxo_anual WITH (security_invoker='true') AS
 SELECT familia_id,
    ano,
    mes,
    receitas,
    despesas,
    saldo,
    sum(saldo) OVER (PARTITION BY familia_id, ano ORDER BY mes) AS saldo_acumulado
   FROM public.v_resumo_mes;


--
-- Name: v_gastos_categoria; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_gastos_categoria WITH (security_invoker='true') AS
 SELECT l.familia_id,
    l.mes_id,
    c.id AS categoria_id,
    c.nome AS categoria,
    c.parent_id,
    c.cor,
    sum(l.valor) AS total,
    round((((100)::numeric * sum(l.valor)) / NULLIF(sum(sum(l.valor)) OVER (PARTITION BY l.mes_id), (0)::numeric)), 1) AS percentual
   FROM (public.lancamentos l
     JOIN public.categorias c ON ((c.id = l.categoria_id)))
  WHERE (l.tipo = 'despesa'::text)
  GROUP BY l.familia_id, l.mes_id, c.id, c.nome, c.parent_id, c.cor;


--
-- Name: v_resumo_anual; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_resumo_anual WITH (security_invoker='true') AS
 WITH b AS (
         SELECT m.familia_id,
            m.ano_id,
            m.id AS mes_id,
            a.ano,
            m.mes,
            m.status,
            a.poupanca_inicial,
            COALESCE(sum(l.valor) FILTER (WHERE (l.tipo = 'receita'::text)), (0)::numeric) AS receita,
            COALESCE(sum(l.valor) FILTER (WHERE ((l.tipo = 'despesa'::text) AND (c.grupo = 'fixas'::text))), (0)::numeric) AS fixas,
            COALESCE(sum(l.valor) FILTER (WHERE ((l.tipo = 'despesa'::text) AND (c.grupo = 'cartoes'::text))), (0)::numeric) AS cartoes,
            COALESCE(sum(l.valor) FILTER (WHERE ((l.tipo = 'despesa'::text) AND (c.grupo = 'retirada'::text))), (0)::numeric) AS retiradas,
            COALESCE(sum(l.valor) FILTER (WHERE ((l.tipo = 'despesa'::text) AND ((c.grupo = 'variaveis'::text) OR (c.grupo IS NULL)))), (0)::numeric) AS outras
           FROM (((public.meses m
             JOIN public.anos a ON ((a.id = m.ano_id)))
             LEFT JOIN public.lancamentos l ON ((l.mes_id = m.id)))
             LEFT JOIN public.categorias c ON ((c.id = l.categoria_id)))
          GROUP BY m.familia_id, m.ano_id, m.id, a.ano, m.mes, m.status, a.poupanca_inicial
        ), t AS (
         SELECT b.familia_id,
            b.ano_id,
            b.mes_id,
            b.ano,
            b.mes,
            b.status,
            b.poupanca_inicial,
            b.receita,
            b.fixas,
            b.cartoes,
            b.retiradas,
            b.outras,
            (((b.fixas + b.cartoes) + b.retiradas) + b.outras) AS total_despesas
           FROM b
        )
 SELECT familia_id,
    ano_id,
    mes_id,
    ano,
    mes,
    status,
    poupanca_inicial,
    receita,
    fixas,
    cartoes,
    retiradas,
    outras,
    total_despesas,
    (receita - total_despesas) AS saldo,
        CASE
            WHEN (total_despesas > (0)::numeric) THEN round((((100)::numeric * cartoes) / total_despesas), 1)
            ELSE (0)::numeric
        END AS pct_cartoes,
    (poupanca_inicial + sum((receita - total_despesas)) OVER (PARTITION BY ano_id ORDER BY mes)) AS poupanca_acumulada
   FROM t;


--
-- Name: v_meta_cartao; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_meta_cartao WITH (security_invoker='true') AS
 SELECT r.familia_id,
    r.mes_id,
    r.ano,
    r.mes,
    r.cartoes AS "real",
        CASE
            WHEN (r.mes >= r.mes_base) THEN round((r.base * power(((1)::numeric - (f.meta_reducao_cartao / 100.0)), ((r.mes - r.mes_base))::numeric)), 2)
            ELSE NULL::numeric
        END AS meta,
    r.mes_base,
    r.base
   FROM (( SELECT v.familia_id,
            v.ano_id,
            v.mes_id,
            v.ano,
            v.mes,
            v.status,
            v.poupanca_inicial,
            v.receita,
            v.fixas,
            v.cartoes,
            v.retiradas,
            v.outras,
            v.total_despesas,
            v.saldo,
            v.pct_cartoes,
            v.poupanca_acumulada,
            first_value(v.cartoes) OVER w AS base,
            first_value(v.mes) OVER w AS mes_base
           FROM public.v_resumo_anual v
          WINDOW w AS (PARTITION BY v.ano_id ORDER BY
                CASE
                    WHEN (v.cartoes > (0)::numeric) THEN 0
                    ELSE 1
                END, v.mes)) r
     JOIN public.familias f ON ((f.id = r.familia_id)));


--
-- Name: v_orcamento_mes; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_orcamento_mes WITH (security_invoker='true') AS
 SELECT o.familia_id,
    o.mes_id,
    m.ano_id,
    m.mes,
    o.categoria_id,
    c.nome AS categoria,
    c.modo_orcamento,
    o.valor_planejado,
    COALESCE(g.gasto, (0)::numeric) AS gasto,
    (o.valor_planejado - COALESCE(g.gasto, (0)::numeric)) AS restante,
        CASE
            WHEN (c.modo_orcamento = 'rollover'::text) THEN sum((o.valor_planejado - COALESCE(g.gasto, (0)::numeric))) OVER (PARTITION BY m.ano_id, o.categoria_id ORDER BY m.mes)
            ELSE (o.valor_planejado - COALESCE(g.gasto, (0)::numeric))
        END AS disponivel
   FROM (((public.orcamentos o
     JOIN public.meses m ON ((m.id = o.mes_id)))
     JOIN public.categorias c ON ((c.id = o.categoria_id)))
     LEFT JOIN ( SELECT lancamentos.mes_id,
            lancamentos.categoria_id,
            sum(lancamentos.valor) AS gasto
           FROM public.lancamentos
          WHERE (lancamentos.tipo = 'despesa'::text)
          GROUP BY lancamentos.mes_id, lancamentos.categoria_id) g ON (((g.mes_id = o.mes_id) AND (g.categoria_id = o.categoria_id))));


--
-- Name: v_saldo_contas; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_saldo_contas WITH (security_invoker='true') AS
 SELECT c.familia_id,
    c.id AS conta_id,
    c.nome,
    c.tipo,
    (c.saldo_inicial + COALESCE(sum(
        CASE
            WHEN ((l.tipo = 'receita'::text) AND (l.conta_id = c.id) AND (l.status = 'pago'::text)) THEN l.valor
            WHEN ((l.tipo = 'despesa'::text) AND (l.conta_id = c.id) AND (l.status = 'pago'::text)) THEN (- l.valor)
            WHEN ((l.tipo = 'transferencia'::text) AND (l.conta_id = c.id)) THEN (- l.valor)
            WHEN ((l.tipo = 'transferencia'::text) AND (l.conta_destino_id = c.id)) THEN l.valor
            ELSE (0)::numeric
        END), (0)::numeric)) AS saldo_atual
   FROM (public.contas_cartoes c
     LEFT JOIN public.lancamentos l ON (((l.conta_id = c.id) OR (l.conta_destino_id = c.id))))
  WHERE ((c.tipo <> 'cartao'::text) AND c.ativa)
  GROUP BY c.familia_id, c.id, c.nome, c.tipo, c.saldo_inicial;


--
-- Name: v_patrimonio; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_patrimonio WITH (security_invoker='true') AS
 SELECT familia_id,
    ativos,
    passivos,
    (ativos - passivos) AS liquido
   FROM ( SELECT f.id AS familia_id,
            (COALESCE(( SELECT sum(patrimonio_itens.valor) AS sum
                   FROM public.patrimonio_itens
                  WHERE ((patrimonio_itens.familia_id = f.id) AND (patrimonio_itens.tipo = 'ativo'::text))), (0)::numeric) + COALESCE(( SELECT sum(v_saldo_contas.saldo_atual) AS sum
                   FROM public.v_saldo_contas
                  WHERE (v_saldo_contas.familia_id = f.id)), (0)::numeric)) AS ativos,
            (COALESCE(( SELECT sum(patrimonio_itens.valor) AS sum
                   FROM public.patrimonio_itens
                  WHERE ((patrimonio_itens.familia_id = f.id) AND (patrimonio_itens.tipo = 'passivo'::text))), (0)::numeric) + COALESCE(( SELECT sum(dividas.saldo_devedor) AS sum
                   FROM public.dividas
                  WHERE ((dividas.familia_id = f.id) AND dividas.ativa)), (0)::numeric)) AS passivos
           FROM public.familias f) t;


--
-- Name: v_saldo_membros; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_saldo_membros WITH (security_invoker='true') AS
 SELECT m.familia_id,
    m.id AS membro_id,
    m.nome,
    (((COALESCE(p.pago, (0)::numeric) - COALESCE(d.devido, (0)::numeric)) + COALESCE(a1.enviado, (0)::numeric)) - COALESCE(a2.recebido, (0)::numeric)) AS saldo
   FROM ((((public.membros m
     LEFT JOIN ( SELECT l.membro_id,
            sum(l.valor) AS pago
           FROM public.lancamentos l
          WHERE ((l.tipo = 'despesa'::text) AND (EXISTS ( SELECT 1
                   FROM public.lancamento_divisoes x
                  WHERE (x.lancamento_id = l.id))))
          GROUP BY l.membro_id) p ON ((p.membro_id = m.id)))
     LEFT JOIN ( SELECT lancamento_divisoes.membro_id,
            sum(lancamento_divisoes.valor) AS devido
           FROM public.lancamento_divisoes
          GROUP BY lancamento_divisoes.membro_id) d ON ((d.membro_id = m.id)))
     LEFT JOIN ( SELECT acertos.de_membro,
            sum(acertos.valor) AS enviado
           FROM public.acertos
          GROUP BY acertos.de_membro) a1 ON ((a1.de_membro = m.id)))
     LEFT JOIN ( SELECT acertos.para_membro,
            sum(acertos.valor) AS recebido
           FROM public.acertos
          GROUP BY acertos.para_membro) a2 ON ((a2.para_membro = m.id)));


--
-- Name: app_flags app_flags_pkey; Type: CONSTRAINT; Schema: private; Owner: -
--

ALTER TABLE ONLY private.app_flags
    ADD CONSTRAINT app_flags_pkey PRIMARY KEY (chave);


--
-- Name: acertos acertos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.acertos
    ADD CONSTRAINT acertos_pkey PRIMARY KEY (id);


--
-- Name: admins admins_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admins
    ADD CONSTRAINT admins_pkey PRIMARY KEY (user_id);


--
-- Name: anos anos_familia_id_ano_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.anos
    ADD CONSTRAINT anos_familia_id_ano_key UNIQUE (familia_id, ano);


--
-- Name: anos anos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.anos
    ADD CONSTRAINT anos_pkey PRIMARY KEY (id);


--
-- Name: aportes_meta aportes_meta_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aportes_meta
    ADD CONSTRAINT aportes_meta_pkey PRIMARY KEY (id);


--
-- Name: categorias categorias_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categorias
    ADD CONSTRAINT categorias_pkey PRIMARY KEY (id);


--
-- Name: config_app config_app_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.config_app
    ADD CONSTRAINT config_app_pkey PRIMARY KEY (chave);


--
-- Name: conhecimento conhecimento_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conhecimento
    ADD CONSTRAINT conhecimento_pkey PRIMARY KEY (id);


--
-- Name: consentimentos consentimentos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consentimentos
    ADD CONSTRAINT consentimentos_pkey PRIMARY KEY (id);


--
-- Name: contas_cartoes contas_cartoes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contas_cartoes
    ADD CONSTRAINT contas_cartoes_pkey PRIMARY KEY (id);


--
-- Name: conversas_ia conversas_ia_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conversas_ia
    ADD CONSTRAINT conversas_ia_pkey PRIMARY KEY (id);


--
-- Name: convites convites_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.convites
    ADD CONSTRAINT convites_codigo_key UNIQUE (codigo);


--
-- Name: convites convites_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.convites
    ADD CONSTRAINT convites_pkey PRIMARY KEY (id);


--
-- Name: dividas dividas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dividas
    ADD CONSTRAINT dividas_pkey PRIMARY KEY (id);


--
-- Name: espaco_configuracao espaco_configuracao_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.espaco_configuracao
    ADD CONSTRAINT espaco_configuracao_pkey PRIMARY KEY (familia_id);


--
-- Name: exportacoes exportacoes_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.exportacoes
    ADD CONSTRAINT exportacoes_codigo_key UNIQUE (codigo);


--
-- Name: exportacoes exportacoes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.exportacoes
    ADD CONSTRAINT exportacoes_pkey PRIMARY KEY (id);


--
-- Name: familias familias_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.familias
    ADD CONSTRAINT familias_pkey PRIMARY KEY (id);


--
-- Name: google_play_compras google_play_compras_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.google_play_compras
    ADD CONSTRAINT google_play_compras_pkey PRIMARY KEY (id);


--
-- Name: google_play_compras google_play_compras_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.google_play_compras
    ADD CONSTRAINT google_play_compras_token_hash_key UNIQUE (token_hash);


--
-- Name: historico historico_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.historico
    ADD CONSTRAINT historico_pkey PRIMARY KEY (id);


--
-- Name: ia_aprendizados ia_aprendizados_familia_id_usuario_id_chave_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ia_aprendizados
    ADD CONSTRAINT ia_aprendizados_familia_id_usuario_id_chave_key UNIQUE (familia_id, usuario_id, chave);


--
-- Name: ia_aprendizados ia_aprendizados_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ia_aprendizados
    ADD CONSTRAINT ia_aprendizados_pkey PRIMARY KEY (id);


--
-- Name: ia_conhecimento ia_conhecimento_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ia_conhecimento
    ADD CONSTRAINT ia_conhecimento_pkey PRIMARY KEY (id);


--
-- Name: ia_eventos ia_eventos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ia_eventos
    ADD CONSTRAINT ia_eventos_pkey PRIMARY KEY (id);


--
-- Name: ia_feedback ia_feedback_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ia_feedback
    ADD CONSTRAINT ia_feedback_pkey PRIMARY KEY (id);


--
-- Name: importacoes importacoes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.importacoes
    ADD CONSTRAINT importacoes_pkey PRIMARY KEY (id);


--
-- Name: internal_testers internal_testers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.internal_testers
    ADD CONSTRAINT internal_testers_pkey PRIMARY KEY (email);


--
-- Name: lancamento_divisoes lancamento_divisoes_lancamento_id_membro_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lancamento_divisoes
    ADD CONSTRAINT lancamento_divisoes_lancamento_id_membro_id_key UNIQUE (lancamento_id, membro_id);


--
-- Name: lancamento_divisoes lancamento_divisoes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lancamento_divisoes
    ADD CONSTRAINT lancamento_divisoes_pkey PRIMARY KEY (id);


--
-- Name: lancamento_tags lancamento_tags_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lancamento_tags
    ADD CONSTRAINT lancamento_tags_pkey PRIMARY KEY (lancamento_id, tag_id);


--
-- Name: lancamentos lancamentos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lancamentos
    ADD CONSTRAINT lancamentos_pkey PRIMARY KEY (id);


--
-- Name: login_recuperacao login_recuperacao_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.login_recuperacao
    ADD CONSTRAINT login_recuperacao_pkey PRIMARY KEY (user_id);


--
-- Name: login_usuarios login_usuarios_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.login_usuarios
    ADD CONSTRAINT login_usuarios_pkey PRIMARY KEY (user_id);


--
-- Name: login_usuarios login_usuarios_username_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.login_usuarios
    ADD CONSTRAINT login_usuarios_username_key UNIQUE (username);


--
-- Name: membros membros_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.membros
    ADD CONSTRAINT membros_pkey PRIMARY KEY (id);


--
-- Name: mensagens_ia mensagens_ia_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mensagens_ia
    ADD CONSTRAINT mensagens_ia_pkey PRIMARY KEY (id);


--
-- Name: meses meses_ano_id_mes_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.meses
    ADD CONSTRAINT meses_ano_id_mes_key UNIQUE (ano_id, mes);


--
-- Name: meses meses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.meses
    ADD CONSTRAINT meses_pkey PRIMARY KEY (id);


--
-- Name: metas metas_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.metas
    ADD CONSTRAINT metas_pkey PRIMARY KEY (id);


--
-- Name: negocio_agenda negocio_agenda_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.negocio_agenda
    ADD CONSTRAINT negocio_agenda_pkey PRIMARY KEY (id);


--
-- Name: negocio_equipe negocio_equipe_familia_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.negocio_equipe
    ADD CONSTRAINT negocio_equipe_familia_id_id_key UNIQUE (familia_id, id);


--
-- Name: negocio_equipe negocio_equipe_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.negocio_equipe
    ADD CONSTRAINT negocio_equipe_pkey PRIMARY KEY (id);


--
-- Name: negocio_servicos negocio_servicos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.negocio_servicos
    ADD CONSTRAINT negocio_servicos_pkey PRIMARY KEY (id);


--
-- Name: notificacoes notificacoes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notificacoes
    ADD CONSTRAINT notificacoes_pkey PRIMARY KEY (id);


--
-- Name: notificacoes notificacoes_usuario_id_chave_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notificacoes
    ADD CONSTRAINT notificacoes_usuario_id_chave_key UNIQUE (usuario_id, chave);


--
-- Name: orcamentos orcamentos_mes_id_categoria_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orcamentos
    ADD CONSTRAINT orcamentos_mes_id_categoria_id_key UNIQUE (mes_id, categoria_id);


--
-- Name: orcamentos orcamentos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orcamentos
    ADD CONSTRAINT orcamentos_pkey PRIMARY KEY (id);


--
-- Name: pagamentos pagamentos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagamentos
    ADD CONSTRAINT pagamentos_pkey PRIMARY KEY (id);


--
-- Name: patrimonio_itens patrimonio_itens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patrimonio_itens
    ADD CONSTRAINT patrimonio_itens_pkey PRIMARY KEY (id);


--
-- Name: patrimonio_snapshots patrimonio_snapshots_familia_id_data_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patrimonio_snapshots
    ADD CONSTRAINT patrimonio_snapshots_familia_id_data_key UNIQUE (familia_id, data);


--
-- Name: patrimonio_snapshots patrimonio_snapshots_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patrimonio_snapshots
    ADD CONSTRAINT patrimonio_snapshots_pkey PRIMARY KEY (id);


--
-- Name: perfis perfis_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perfis
    ADD CONSTRAINT perfis_pkey PRIMARY KEY (id);


--
-- Name: planos planos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.planos
    ADD CONSTRAINT planos_pkey PRIMARY KEY (id);


--
-- Name: recorrencias recorrencias_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recorrencias
    ADD CONSTRAINT recorrencias_pkey PRIMARY KEY (id);


--
-- Name: regras_categorizacao regras_categorizacao_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.regras_categorizacao
    ADD CONSTRAINT regras_categorizacao_pkey PRIMARY KEY (id);


--
-- Name: sugestoes sugestoes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sugestoes
    ADD CONSTRAINT sugestoes_pkey PRIMARY KEY (id);


--
-- Name: tags tags_familia_id_nome_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tags
    ADD CONSTRAINT tags_familia_id_nome_key UNIQUE (familia_id, nome);


--
-- Name: tags tags_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tags
    ADD CONSTRAINT tags_pkey PRIMARY KEY (id);


--
-- Name: tamandua_preferencias tamandua_preferencias_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tamandua_preferencias
    ADD CONSTRAINT tamandua_preferencias_pkey PRIMARY KEY (usuario_id, familia_id);


--
-- Name: ia_aprendizados_usuario_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ia_aprendizados_usuario_idx ON public.ia_aprendizados USING btree (usuario_id, familia_id);


--
-- Name: ia_conhecimento_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ia_conhecimento_status_idx ON public.ia_conhecimento USING btree (status, categoria, atualizado_em DESC);


--
-- Name: ia_conhecimento_tags_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ia_conhecimento_tags_idx ON public.ia_conhecimento USING gin (tags);


--
-- Name: ia_eventos_familia_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ia_eventos_familia_idx ON public.ia_eventos USING btree (familia_id, criado_em DESC);


--
-- Name: ia_eventos_usuario_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ia_eventos_usuario_idx ON public.ia_eventos USING btree (usuario_id, familia_id, criado_em DESC);


--
-- Name: ia_feedback_conversa_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ia_feedback_conversa_idx ON public.ia_feedback USING btree (conversa_id, criado_em DESC);


--
-- Name: ia_feedback_familia_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ia_feedback_familia_idx ON public.ia_feedback USING btree (familia_id, criado_em DESC);


--
-- Name: ia_feedback_mensagem_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ia_feedback_mensagem_idx ON public.ia_feedback USING btree (mensagem_id, criado_em DESC);


--
-- Name: ia_feedback_usuario_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ia_feedback_usuario_idx ON public.ia_feedback USING btree (usuario_id, familia_id, criado_em DESC);


--
-- Name: idx_google_play_compras_decidido_por; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_google_play_compras_decidido_por ON public.google_play_compras USING btree (decidido_por);


--
-- Name: idx_google_play_compras_familia_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_google_play_compras_familia_id ON public.google_play_compras USING btree (familia_id);


--
-- Name: idx_google_play_compras_usuario_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_google_play_compras_usuario_id ON public.google_play_compras USING btree (usuario_id);


--
-- Name: idx_hist_familia; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_hist_familia ON public.historico USING btree (familia_id, criado_em DESC);


--
-- Name: idx_lanc_categoria; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_lanc_categoria ON public.lancamentos USING btree (categoria_id);


--
-- Name: idx_lanc_conta; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_lanc_conta ON public.lancamentos USING btree (conta_id);


--
-- Name: idx_lanc_familia; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_lanc_familia ON public.lancamentos USING btree (familia_id);


--
-- Name: idx_lanc_mes; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_lanc_mes ON public.lancamentos USING btree (mes_id);


--
-- Name: idx_lanc_venc; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_lanc_venc ON public.lancamentos USING btree (familia_id, data_vencimento);


--
-- Name: idx_membros_familia; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_membros_familia ON public.membros USING btree (familia_id);


--
-- Name: idx_membros_usuario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_membros_usuario ON public.membros USING btree (usuario_id);


--
-- Name: idx_meses_familia; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_meses_familia ON public.meses USING btree (familia_id);


--
-- Name: idx_sug_mes; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_sug_mes ON public.sugestoes USING btree (mes_id);


--
-- Name: ix_acertos_de_membro; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_acertos_de_membro ON public.acertos USING btree (de_membro);


--
-- Name: ix_acertos_familia_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_acertos_familia_id ON public.acertos USING btree (familia_id);


--
-- Name: ix_acertos_para_membro; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_acertos_para_membro ON public.acertos USING btree (para_membro);


--
-- Name: ix_aportes_meta_familia_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_aportes_meta_familia_id ON public.aportes_meta USING btree (familia_id);


--
-- Name: ix_aportes_meta_membro_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_aportes_meta_membro_id ON public.aportes_meta USING btree (membro_id);


--
-- Name: ix_aportes_meta_meta_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_aportes_meta_meta_id ON public.aportes_meta USING btree (meta_id);


--
-- Name: ix_categorias_parent_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_categorias_parent_id ON public.categorias USING btree (parent_id);


--
-- Name: ix_consentimentos_usuario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_consentimentos_usuario ON public.consentimentos USING btree (usuario_id);


--
-- Name: ix_contas_cartoes_familia_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_contas_cartoes_familia_id ON public.contas_cartoes USING btree (familia_id);


--
-- Name: ix_conversas_busca; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_conversas_busca ON public.conversas_ia USING btree (familia_id, criado_em DESC);


--
-- Name: ix_conversas_ia_usuario_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_conversas_ia_usuario_id ON public.conversas_ia USING btree (usuario_id);


--
-- Name: ix_convites_criado_por; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_convites_criado_por ON public.convites USING btree (criado_por);


--
-- Name: ix_convites_familia_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_convites_familia_id ON public.convites USING btree (familia_id);


--
-- Name: ix_convites_usado_por; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_convites_usado_por ON public.convites USING btree (usado_por);


--
-- Name: ix_dividas_familia_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_dividas_familia_id ON public.dividas USING btree (familia_id);


--
-- Name: ix_exportacoes_criado_por; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_exportacoes_criado_por ON public.exportacoes USING btree (criado_por);


--
-- Name: ix_exportacoes_familia_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_exportacoes_familia_id ON public.exportacoes USING btree (familia_id);


--
-- Name: ix_familias_criado_por; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_familias_criado_por ON public.familias USING btree (criado_por);


--
-- Name: ix_importacoes_criado_por; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_importacoes_criado_por ON public.importacoes USING btree (criado_por);


--
-- Name: ix_importacoes_familia_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_importacoes_familia_id ON public.importacoes USING btree (familia_id);


--
-- Name: ix_importacoes_mes_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_importacoes_mes_id ON public.importacoes USING btree (mes_id);


--
-- Name: ix_lancamento_divisoes_familia_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_lancamento_divisoes_familia_id ON public.lancamento_divisoes USING btree (familia_id);


--
-- Name: ix_lancamento_divisoes_membro_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_lancamento_divisoes_membro_id ON public.lancamento_divisoes USING btree (membro_id);


--
-- Name: ix_lancamento_tags_familia_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_lancamento_tags_familia_id ON public.lancamento_tags USING btree (familia_id);


--
-- Name: ix_lancamento_tags_tag_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_lancamento_tags_tag_id ON public.lancamento_tags USING btree (tag_id);


--
-- Name: ix_lancamentos_conta_destino_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_lancamentos_conta_destino_id ON public.lancamentos USING btree (conta_destino_id);


--
-- Name: ix_lancamentos_criado_por; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_lancamentos_criado_por ON public.lancamentos USING btree (criado_por);


--
-- Name: ix_lancamentos_importacao_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_lancamentos_importacao_id ON public.lancamentos USING btree (importacao_id);


--
-- Name: ix_lancamentos_membro_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_lancamentos_membro_id ON public.lancamentos USING btree (membro_id);


--
-- Name: ix_lancamentos_recorrencia_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_lancamentos_recorrencia_id ON public.lancamentos USING btree (recorrencia_id);


--
-- Name: ix_mensagens_ia_conversa_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_mensagens_ia_conversa_id ON public.mensagens_ia USING btree (conversa_id);


--
-- Name: ix_mensagens_ia_familia_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_mensagens_ia_familia_id ON public.mensagens_ia USING btree (familia_id);


--
-- Name: ix_metas_familia_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_metas_familia_id ON public.metas USING btree (familia_id);


--
-- Name: ix_notificacoes_familia_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_notificacoes_familia_id ON public.notificacoes USING btree (familia_id);


--
-- Name: ix_orcamentos_categoria_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_orcamentos_categoria_id ON public.orcamentos USING btree (categoria_id);


--
-- Name: ix_orcamentos_familia_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_orcamentos_familia_id ON public.orcamentos USING btree (familia_id);


--
-- Name: ix_pagamentos_decidido_por; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_pagamentos_decidido_por ON public.pagamentos USING btree (decidido_por);


--
-- Name: ix_pagamentos_familia; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_pagamentos_familia ON public.pagamentos USING btree (familia_id);


--
-- Name: ix_pagamentos_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_pagamentos_status ON public.pagamentos USING btree (status, informado_em DESC);


--
-- Name: ix_pagamentos_usuario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_pagamentos_usuario ON public.pagamentos USING btree (usuario_id);


--
-- Name: ix_patrimonio_itens_familia_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_patrimonio_itens_familia_id ON public.patrimonio_itens USING btree (familia_id);


--
-- Name: ix_planos_conversa_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_planos_conversa_id ON public.planos USING btree (conversa_id);


--
-- Name: ix_planos_familia_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_planos_familia_id ON public.planos USING btree (familia_id);


--
-- Name: ix_planos_usuario_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_planos_usuario_id ON public.planos USING btree (usuario_id);


--
-- Name: ix_recorrencias_categoria_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_recorrencias_categoria_id ON public.recorrencias USING btree (categoria_id);


--
-- Name: ix_recorrencias_conta_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_recorrencias_conta_id ON public.recorrencias USING btree (conta_id);


--
-- Name: ix_recorrencias_familia_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_recorrencias_familia_id ON public.recorrencias USING btree (familia_id);


--
-- Name: ix_recorrencias_membro_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_recorrencias_membro_id ON public.recorrencias USING btree (membro_id);


--
-- Name: ix_regras_categorizacao_categoria_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_regras_categorizacao_categoria_id ON public.regras_categorizacao USING btree (categoria_id);


--
-- Name: ix_regras_categorizacao_familia_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_regras_categorizacao_familia_id ON public.regras_categorizacao USING btree (familia_id);


--
-- Name: ix_sugestoes_categoria_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_sugestoes_categoria_id ON public.sugestoes USING btree (categoria_id);


--
-- Name: ix_sugestoes_familia_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_sugestoes_familia_id ON public.sugestoes USING btree (familia_id);


--
-- Name: membros_usuario_unico_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX membros_usuario_unico_idx ON public.membros USING btree (usuario_id) WHERE (usuario_id IS NOT NULL);


--
-- Name: negocio_agenda_horario; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX negocio_agenda_horario ON public.negocio_agenda USING btree (familia_id, funcionario_id, dia, hora) WHERE ((funcionario_id IS NOT NULL) AND (NOT cancelado));


--
-- Name: negocio_agenda_periodo; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX negocio_agenda_periodo ON public.negocio_agenda USING btree (familia_id, dia, hora, id) WHERE (NOT cancelado);


--
-- Name: negocio_servicos_nome_ativo; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX negocio_servicos_nome_ativo ON public.negocio_servicos USING btree (familia_id, lower(btrim(nome))) WHERE ativo;


--
-- Name: uq_categorias; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_categorias ON public.categorias USING btree (familia_id, tipo, nome, COALESCE(parent_id, '00000000-0000-0000-0000-000000000000'::uuid));


--
-- Name: uq_pagamento_pendente; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_pagamento_pendente ON public.pagamentos USING btree (familia_id) WHERE (status = 'pendente'::text);


--
-- Name: aportes_meta aporte_meta_atualiza; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER aporte_meta_atualiza AFTER INSERT OR DELETE ON public.aportes_meta FOR EACH ROW EXECUTE FUNCTION public.trg_aporte_meta();


--
-- Name: categorias auditoria_categorias; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditoria_categorias AFTER INSERT OR DELETE OR UPDATE ON public.categorias FOR EACH ROW EXECUTE FUNCTION public.trg_auditoria();


--
-- Name: contas_cartoes auditoria_contas_cartoes; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditoria_contas_cartoes AFTER INSERT OR DELETE OR UPDATE ON public.contas_cartoes FOR EACH ROW EXECUTE FUNCTION public.trg_auditoria();


--
-- Name: dividas auditoria_dividas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditoria_dividas AFTER INSERT OR DELETE OR UPDATE ON public.dividas FOR EACH ROW EXECUTE FUNCTION public.trg_auditoria();


--
-- Name: lancamentos auditoria_lancamentos; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditoria_lancamentos AFTER INSERT OR DELETE OR UPDATE ON public.lancamentos FOR EACH ROW EXECUTE FUNCTION public.trg_auditoria();


--
-- Name: metas auditoria_metas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditoria_metas AFTER INSERT OR DELETE OR UPDATE ON public.metas FOR EACH ROW EXECUTE FUNCTION public.trg_auditoria();


--
-- Name: orcamentos auditoria_orcamentos; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditoria_orcamentos AFTER INSERT OR DELETE OR UPDATE ON public.orcamentos FOR EACH ROW EXECUTE FUNCTION public.trg_auditoria();


--
-- Name: recorrencias auditoria_recorrencias; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auditoria_recorrencias AFTER INSERT OR DELETE OR UPDATE ON public.recorrencias FOR EACH ROW EXECUTE FUNCTION public.trg_auditoria();


--
-- Name: lancamentos lancamentos_categoriza; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER lancamentos_categoriza BEFORE INSERT ON public.lancamentos FOR EACH ROW EXECUTE FUNCTION public.trg_categoriza();


--
-- Name: lancamentos lancamentos_mes_fechado; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER lancamentos_mes_fechado BEFORE INSERT OR DELETE OR UPDATE ON public.lancamentos FOR EACH ROW EXECUTE FUNCTION public.trg_bloqueia_mes_fechado();


--
-- Name: membros membros_protege; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER membros_protege BEFORE DELETE OR UPDATE ON public.membros FOR EACH ROW EXECUTE FUNCTION public.trg_membros_protege();


--
-- Name: espaco_configuracao preservar_agenda_negocio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER preservar_agenda_negocio BEFORE UPDATE ON public.espaco_configuracao FOR EACH ROW EXECUTE FUNCTION private.preservar_agenda_negocio();


--
-- Name: espaco_configuracao preservar_servicos_no_negocio; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER preservar_servicos_no_negocio BEFORE UPDATE ON public.espaco_configuracao FOR EACH ROW EXECUTE FUNCTION private.preservar_contexto_servicos();


--
-- Name: categorias set_atualizado_categorias; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_atualizado_categorias BEFORE UPDATE ON public.categorias FOR EACH ROW EXECUTE FUNCTION public.trg_set_atualizado_em();


--
-- Name: contas_cartoes set_atualizado_contas_cartoes; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_atualizado_contas_cartoes BEFORE UPDATE ON public.contas_cartoes FOR EACH ROW EXECUTE FUNCTION public.trg_set_atualizado_em();


--
-- Name: dividas set_atualizado_dividas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_atualizado_dividas BEFORE UPDATE ON public.dividas FOR EACH ROW EXECUTE FUNCTION public.trg_set_atualizado_em();


--
-- Name: lancamentos set_atualizado_lancamentos; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_atualizado_lancamentos BEFORE UPDATE ON public.lancamentos FOR EACH ROW EXECUTE FUNCTION public.trg_set_atualizado_em();


--
-- Name: metas set_atualizado_metas; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_atualizado_metas BEFORE UPDATE ON public.metas FOR EACH ROW EXECUTE FUNCTION public.trg_set_atualizado_em();


--
-- Name: orcamentos set_atualizado_orcamentos; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_atualizado_orcamentos BEFORE UPDATE ON public.orcamentos FOR EACH ROW EXECUTE FUNCTION public.trg_set_atualizado_em();


--
-- Name: patrimonio_itens set_atualizado_patrimonio_itens; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_atualizado_patrimonio_itens BEFORE UPDATE ON public.patrimonio_itens FOR EACH ROW EXECUTE FUNCTION public.trg_set_atualizado_em();


--
-- Name: recorrencias set_atualizado_recorrencias; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER set_atualizado_recorrencias BEFORE UPDATE ON public.recorrencias FOR EACH ROW EXECUTE FUNCTION public.trg_set_atualizado_em();


--
-- Name: membros trg_limitar_membros_por_plano; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_limitar_membros_por_plano BEFORE INSERT ON public.membros FOR EACH ROW EXECUTE FUNCTION public.limitar_membros_por_plano();


--
-- Name: membros trg_validar_familia_unica_por_usuario; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_validar_familia_unica_por_usuario BEFORE INSERT OR UPDATE OF usuario_id, familia_id ON public.membros FOR EACH ROW EXECUTE FUNCTION private.validar_familia_unica_por_usuario();


--
-- Name: acertos acertos_de_membro_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.acertos
    ADD CONSTRAINT acertos_de_membro_fkey FOREIGN KEY (de_membro) REFERENCES public.membros(id) ON DELETE CASCADE;


--
-- Name: acertos acertos_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.acertos
    ADD CONSTRAINT acertos_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: acertos acertos_para_membro_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.acertos
    ADD CONSTRAINT acertos_para_membro_fkey FOREIGN KEY (para_membro) REFERENCES public.membros(id) ON DELETE CASCADE;


--
-- Name: admins admins_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admins
    ADD CONSTRAINT admins_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.perfis(id) ON DELETE CASCADE;


--
-- Name: anos anos_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.anos
    ADD CONSTRAINT anos_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: aportes_meta aportes_meta_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aportes_meta
    ADD CONSTRAINT aportes_meta_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: aportes_meta aportes_meta_membro_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aportes_meta
    ADD CONSTRAINT aportes_meta_membro_id_fkey FOREIGN KEY (membro_id) REFERENCES public.membros(id) ON DELETE SET NULL;


--
-- Name: aportes_meta aportes_meta_meta_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aportes_meta
    ADD CONSTRAINT aportes_meta_meta_id_fkey FOREIGN KEY (meta_id) REFERENCES public.metas(id) ON DELETE CASCADE;


--
-- Name: categorias categorias_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categorias
    ADD CONSTRAINT categorias_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: categorias categorias_parent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categorias
    ADD CONSTRAINT categorias_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.categorias(id) ON DELETE CASCADE;


--
-- Name: consentimentos consentimentos_usuario_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consentimentos
    ADD CONSTRAINT consentimentos_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES public.perfis(id) ON DELETE CASCADE;


--
-- Name: contas_cartoes contas_cartoes_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contas_cartoes
    ADD CONSTRAINT contas_cartoes_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: conversas_ia conversas_ia_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conversas_ia
    ADD CONSTRAINT conversas_ia_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: conversas_ia conversas_ia_usuario_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conversas_ia
    ADD CONSTRAINT conversas_ia_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES public.perfis(id) ON DELETE SET NULL;


--
-- Name: convites convites_criado_por_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.convites
    ADD CONSTRAINT convites_criado_por_fkey FOREIGN KEY (criado_por) REFERENCES public.perfis(id);


--
-- Name: convites convites_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.convites
    ADD CONSTRAINT convites_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: convites convites_usado_por_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.convites
    ADD CONSTRAINT convites_usado_por_fkey FOREIGN KEY (usado_por) REFERENCES public.perfis(id);


--
-- Name: dividas dividas_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dividas
    ADD CONSTRAINT dividas_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: espaco_configuracao espaco_configuracao_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.espaco_configuracao
    ADD CONSTRAINT espaco_configuracao_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: exportacoes exportacoes_criado_por_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.exportacoes
    ADD CONSTRAINT exportacoes_criado_por_fkey FOREIGN KEY (criado_por) REFERENCES public.perfis(id);


--
-- Name: exportacoes exportacoes_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.exportacoes
    ADD CONSTRAINT exportacoes_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: familias familias_criado_por_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.familias
    ADD CONSTRAINT familias_criado_por_fkey FOREIGN KEY (criado_por) REFERENCES public.perfis(id);


--
-- Name: google_play_compras google_play_compras_decidido_por_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.google_play_compras
    ADD CONSTRAINT google_play_compras_decidido_por_fkey FOREIGN KEY (decidido_por) REFERENCES public.perfis(id);


--
-- Name: google_play_compras google_play_compras_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.google_play_compras
    ADD CONSTRAINT google_play_compras_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE RESTRICT;


--
-- Name: google_play_compras google_play_compras_usuario_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.google_play_compras
    ADD CONSTRAINT google_play_compras_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES public.perfis(id) ON DELETE RESTRICT;


--
-- Name: ia_aprendizados ia_aprendizados_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ia_aprendizados
    ADD CONSTRAINT ia_aprendizados_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: ia_aprendizados ia_aprendizados_usuario_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ia_aprendizados
    ADD CONSTRAINT ia_aprendizados_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES public.perfis(id) ON DELETE CASCADE;


--
-- Name: ia_eventos ia_eventos_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ia_eventos
    ADD CONSTRAINT ia_eventos_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: ia_eventos ia_eventos_usuario_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ia_eventos
    ADD CONSTRAINT ia_eventos_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES public.perfis(id) ON DELETE CASCADE;


--
-- Name: ia_feedback ia_feedback_conversa_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ia_feedback
    ADD CONSTRAINT ia_feedback_conversa_id_fkey FOREIGN KEY (conversa_id) REFERENCES public.conversas_ia(id) ON DELETE SET NULL;


--
-- Name: ia_feedback ia_feedback_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ia_feedback
    ADD CONSTRAINT ia_feedback_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: ia_feedback ia_feedback_mensagem_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ia_feedback
    ADD CONSTRAINT ia_feedback_mensagem_id_fkey FOREIGN KEY (mensagem_id) REFERENCES public.mensagens_ia(id) ON DELETE SET NULL;


--
-- Name: ia_feedback ia_feedback_usuario_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ia_feedback
    ADD CONSTRAINT ia_feedback_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES public.perfis(id) ON DELETE CASCADE;


--
-- Name: importacoes importacoes_criado_por_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.importacoes
    ADD CONSTRAINT importacoes_criado_por_fkey FOREIGN KEY (criado_por) REFERENCES public.perfis(id);


--
-- Name: importacoes importacoes_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.importacoes
    ADD CONSTRAINT importacoes_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: importacoes importacoes_mes_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.importacoes
    ADD CONSTRAINT importacoes_mes_id_fkey FOREIGN KEY (mes_id) REFERENCES public.meses(id) ON DELETE SET NULL;


--
-- Name: lancamento_divisoes lancamento_divisoes_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lancamento_divisoes
    ADD CONSTRAINT lancamento_divisoes_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: lancamento_divisoes lancamento_divisoes_lancamento_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lancamento_divisoes
    ADD CONSTRAINT lancamento_divisoes_lancamento_id_fkey FOREIGN KEY (lancamento_id) REFERENCES public.lancamentos(id) ON DELETE CASCADE;


--
-- Name: lancamento_divisoes lancamento_divisoes_membro_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lancamento_divisoes
    ADD CONSTRAINT lancamento_divisoes_membro_id_fkey FOREIGN KEY (membro_id) REFERENCES public.membros(id) ON DELETE CASCADE;


--
-- Name: lancamento_tags lancamento_tags_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lancamento_tags
    ADD CONSTRAINT lancamento_tags_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: lancamento_tags lancamento_tags_lancamento_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lancamento_tags
    ADD CONSTRAINT lancamento_tags_lancamento_id_fkey FOREIGN KEY (lancamento_id) REFERENCES public.lancamentos(id) ON DELETE CASCADE;


--
-- Name: lancamento_tags lancamento_tags_tag_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lancamento_tags
    ADD CONSTRAINT lancamento_tags_tag_id_fkey FOREIGN KEY (tag_id) REFERENCES public.tags(id) ON DELETE CASCADE;


--
-- Name: lancamentos lancamentos_categoria_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lancamentos
    ADD CONSTRAINT lancamentos_categoria_id_fkey FOREIGN KEY (categoria_id) REFERENCES public.categorias(id) ON DELETE SET NULL;


--
-- Name: lancamentos lancamentos_conta_destino_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lancamentos
    ADD CONSTRAINT lancamentos_conta_destino_id_fkey FOREIGN KEY (conta_destino_id) REFERENCES public.contas_cartoes(id) ON DELETE SET NULL;


--
-- Name: lancamentos lancamentos_conta_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lancamentos
    ADD CONSTRAINT lancamentos_conta_id_fkey FOREIGN KEY (conta_id) REFERENCES public.contas_cartoes(id) ON DELETE SET NULL;


--
-- Name: lancamentos lancamentos_criado_por_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lancamentos
    ADD CONSTRAINT lancamentos_criado_por_fkey FOREIGN KEY (criado_por) REFERENCES public.perfis(id);


--
-- Name: lancamentos lancamentos_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lancamentos
    ADD CONSTRAINT lancamentos_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: lancamentos lancamentos_importacao_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lancamentos
    ADD CONSTRAINT lancamentos_importacao_id_fkey FOREIGN KEY (importacao_id) REFERENCES public.importacoes(id) ON DELETE SET NULL;


--
-- Name: lancamentos lancamentos_membro_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lancamentos
    ADD CONSTRAINT lancamentos_membro_id_fkey FOREIGN KEY (membro_id) REFERENCES public.membros(id) ON DELETE SET NULL;


--
-- Name: lancamentos lancamentos_mes_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lancamentos
    ADD CONSTRAINT lancamentos_mes_id_fkey FOREIGN KEY (mes_id) REFERENCES public.meses(id) ON DELETE CASCADE;


--
-- Name: lancamentos lancamentos_recorrencia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lancamentos
    ADD CONSTRAINT lancamentos_recorrencia_id_fkey FOREIGN KEY (recorrencia_id) REFERENCES public.recorrencias(id) ON DELETE SET NULL;


--
-- Name: login_recuperacao login_recuperacao_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.login_recuperacao
    ADD CONSTRAINT login_recuperacao_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: login_usuarios login_usuarios_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.login_usuarios
    ADD CONSTRAINT login_usuarios_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: membros membros_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.membros
    ADD CONSTRAINT membros_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: membros membros_usuario_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.membros
    ADD CONSTRAINT membros_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES public.perfis(id) ON DELETE SET NULL;


--
-- Name: mensagens_ia mensagens_ia_conversa_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mensagens_ia
    ADD CONSTRAINT mensagens_ia_conversa_id_fkey FOREIGN KEY (conversa_id) REFERENCES public.conversas_ia(id) ON DELETE CASCADE;


--
-- Name: mensagens_ia mensagens_ia_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mensagens_ia
    ADD CONSTRAINT mensagens_ia_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: meses meses_ano_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.meses
    ADD CONSTRAINT meses_ano_id_fkey FOREIGN KEY (ano_id) REFERENCES public.anos(id) ON DELETE CASCADE;


--
-- Name: meses meses_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.meses
    ADD CONSTRAINT meses_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: metas metas_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.metas
    ADD CONSTRAINT metas_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: negocio_agenda negocio_agenda_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.negocio_agenda
    ADD CONSTRAINT negocio_agenda_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: negocio_agenda negocio_agenda_familia_id_funcionario_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.negocio_agenda
    ADD CONSTRAINT negocio_agenda_familia_id_funcionario_id_fkey FOREIGN KEY (familia_id, funcionario_id) REFERENCES public.negocio_equipe(familia_id, id);


--
-- Name: negocio_equipe negocio_equipe_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.negocio_equipe
    ADD CONSTRAINT negocio_equipe_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: negocio_servicos negocio_servicos_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.negocio_servicos
    ADD CONSTRAINT negocio_servicos_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: notificacoes notificacoes_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notificacoes
    ADD CONSTRAINT notificacoes_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: notificacoes notificacoes_usuario_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notificacoes
    ADD CONSTRAINT notificacoes_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES public.perfis(id) ON DELETE CASCADE;


--
-- Name: orcamentos orcamentos_categoria_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orcamentos
    ADD CONSTRAINT orcamentos_categoria_id_fkey FOREIGN KEY (categoria_id) REFERENCES public.categorias(id) ON DELETE CASCADE;


--
-- Name: orcamentos orcamentos_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orcamentos
    ADD CONSTRAINT orcamentos_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: orcamentos orcamentos_mes_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orcamentos
    ADD CONSTRAINT orcamentos_mes_id_fkey FOREIGN KEY (mes_id) REFERENCES public.meses(id) ON DELETE CASCADE;


--
-- Name: pagamentos pagamentos_decidido_por_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagamentos
    ADD CONSTRAINT pagamentos_decidido_por_fkey FOREIGN KEY (decidido_por) REFERENCES public.perfis(id);


--
-- Name: pagamentos pagamentos_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagamentos
    ADD CONSTRAINT pagamentos_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: pagamentos pagamentos_usuario_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pagamentos
    ADD CONSTRAINT pagamentos_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES public.perfis(id) ON DELETE SET NULL;


--
-- Name: patrimonio_itens patrimonio_itens_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patrimonio_itens
    ADD CONSTRAINT patrimonio_itens_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: patrimonio_snapshots patrimonio_snapshots_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patrimonio_snapshots
    ADD CONSTRAINT patrimonio_snapshots_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: perfis perfis_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.perfis
    ADD CONSTRAINT perfis_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: planos planos_conversa_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.planos
    ADD CONSTRAINT planos_conversa_id_fkey FOREIGN KEY (conversa_id) REFERENCES public.conversas_ia(id) ON DELETE SET NULL;


--
-- Name: planos planos_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.planos
    ADD CONSTRAINT planos_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: planos planos_usuario_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.planos
    ADD CONSTRAINT planos_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES public.perfis(id) ON DELETE SET NULL;


--
-- Name: recorrencias recorrencias_categoria_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recorrencias
    ADD CONSTRAINT recorrencias_categoria_id_fkey FOREIGN KEY (categoria_id) REFERENCES public.categorias(id) ON DELETE SET NULL;


--
-- Name: recorrencias recorrencias_conta_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recorrencias
    ADD CONSTRAINT recorrencias_conta_id_fkey FOREIGN KEY (conta_id) REFERENCES public.contas_cartoes(id) ON DELETE SET NULL;


--
-- Name: recorrencias recorrencias_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recorrencias
    ADD CONSTRAINT recorrencias_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: recorrencias recorrencias_membro_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recorrencias
    ADD CONSTRAINT recorrencias_membro_id_fkey FOREIGN KEY (membro_id) REFERENCES public.membros(id) ON DELETE SET NULL;


--
-- Name: regras_categorizacao regras_categorizacao_categoria_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.regras_categorizacao
    ADD CONSTRAINT regras_categorizacao_categoria_id_fkey FOREIGN KEY (categoria_id) REFERENCES public.categorias(id) ON DELETE CASCADE;


--
-- Name: regras_categorizacao regras_categorizacao_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.regras_categorizacao
    ADD CONSTRAINT regras_categorizacao_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: sugestoes sugestoes_categoria_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sugestoes
    ADD CONSTRAINT sugestoes_categoria_id_fkey FOREIGN KEY (categoria_id) REFERENCES public.categorias(id) ON DELETE SET NULL;


--
-- Name: sugestoes sugestoes_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sugestoes
    ADD CONSTRAINT sugestoes_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: sugestoes sugestoes_mes_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sugestoes
    ADD CONSTRAINT sugestoes_mes_id_fkey FOREIGN KEY (mes_id) REFERENCES public.meses(id) ON DELETE CASCADE;


--
-- Name: tags tags_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tags
    ADD CONSTRAINT tags_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: tamandua_preferencias tamandua_preferencias_familia_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tamandua_preferencias
    ADD CONSTRAINT tamandua_preferencias_familia_id_fkey FOREIGN KEY (familia_id) REFERENCES public.familias(id) ON DELETE CASCADE;


--
-- Name: tamandua_preferencias tamandua_preferencias_usuario_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tamandua_preferencias
    ADD CONSTRAINT tamandua_preferencias_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES public.perfis(id) ON DELETE CASCADE;


--
-- Name: app_flags; Type: ROW SECURITY; Schema: private; Owner: -
--

ALTER TABLE private.app_flags ENABLE ROW LEVEL SECURITY;

--
-- Name: acertos; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.acertos ENABLE ROW LEVEL SECURITY;

--
-- Name: acertos acertos_apagar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY acertos_apagar ON public.acertos FOR DELETE USING (private.pode_editar(familia_id));


--
-- Name: acertos acertos_editar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY acertos_editar ON public.acertos FOR UPDATE USING (private.pode_editar(familia_id)) WITH CHECK (private.pode_editar(familia_id));


--
-- Name: acertos acertos_inserir; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY acertos_inserir ON public.acertos FOR INSERT WITH CHECK (private.pode_editar(familia_id));


--
-- Name: acertos acertos_ler; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY acertos_ler ON public.acertos FOR SELECT USING (private.eh_membro(familia_id));


--
-- Name: admins; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.admins ENABLE ROW LEVEL SECURITY;

--
-- Name: admins admins_deny_client_access; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY admins_deny_client_access ON public.admins TO authenticated, anon USING (false) WITH CHECK (false);


--
-- Name: anos; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.anos ENABLE ROW LEVEL SECURITY;

--
-- Name: anos anos_apagar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY anos_apagar ON public.anos FOR DELETE USING (private.pode_editar(familia_id));


--
-- Name: anos anos_editar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY anos_editar ON public.anos FOR UPDATE USING (private.pode_editar(familia_id)) WITH CHECK (private.pode_editar(familia_id));


--
-- Name: anos anos_inserir; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY anos_inserir ON public.anos FOR INSERT WITH CHECK (private.pode_editar(familia_id));


--
-- Name: anos anos_ler; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY anos_ler ON public.anos FOR SELECT USING (private.eh_membro(familia_id));


--
-- Name: aportes_meta; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.aportes_meta ENABLE ROW LEVEL SECURITY;

--
-- Name: aportes_meta aportes_meta_apagar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY aportes_meta_apagar ON public.aportes_meta FOR DELETE USING (private.pode_editar(familia_id));


--
-- Name: aportes_meta aportes_meta_editar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY aportes_meta_editar ON public.aportes_meta FOR UPDATE USING (private.pode_editar(familia_id)) WITH CHECK (private.pode_editar(familia_id));


--
-- Name: aportes_meta aportes_meta_inserir; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY aportes_meta_inserir ON public.aportes_meta FOR INSERT WITH CHECK (private.pode_editar(familia_id));


--
-- Name: aportes_meta aportes_meta_ler; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY aportes_meta_ler ON public.aportes_meta FOR SELECT USING (private.eh_membro(familia_id));


--
-- Name: negocio_agenda cadastro; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY cadastro ON public.negocio_agenda FOR INSERT TO authenticated WITH CHECK ((public.is_internal_tester() AND (EXISTS ( SELECT 1
   FROM public.espaco_configuracao e
  WHERE ((e.familia_id = negocio_agenda.familia_id) AND (e.modo = 'negocio'::text)))) AND private.pode_editar(familia_id)));


--
-- Name: negocio_equipe cadastro; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY cadastro ON public.negocio_equipe FOR INSERT TO authenticated WITH CHECK ((public.is_internal_tester() AND (EXISTS ( SELECT 1
   FROM public.espaco_configuracao e
  WHERE ((e.familia_id = negocio_equipe.familia_id) AND (e.modo = 'negocio'::text)))) AND private.pode_editar(familia_id)));


--
-- Name: negocio_agenda cancelar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY cancelar ON public.negocio_agenda FOR UPDATE TO authenticated USING ((public.is_internal_tester() AND private.pode_editar(familia_id) AND (EXISTS ( SELECT 1
   FROM public.espaco_configuracao e
  WHERE ((e.familia_id = negocio_agenda.familia_id) AND (e.modo = 'negocio'::text)))))) WITH CHECK ((cancelado AND private.pode_editar(familia_id)));


--
-- Name: categorias; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.categorias ENABLE ROW LEVEL SECURITY;

--
-- Name: categorias categorias_apagar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY categorias_apagar ON public.categorias FOR DELETE USING (private.pode_editar(familia_id));


--
-- Name: categorias categorias_editar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY categorias_editar ON public.categorias FOR UPDATE USING (private.pode_editar(familia_id)) WITH CHECK (private.pode_editar(familia_id));


--
-- Name: categorias categorias_inserir; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY categorias_inserir ON public.categorias FOR INSERT WITH CHECK (private.pode_editar(familia_id));


--
-- Name: categorias categorias_ler; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY categorias_ler ON public.categorias FOR SELECT USING (private.eh_membro(familia_id));


--
-- Name: config_app; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.config_app ENABLE ROW LEVEL SECURITY;

--
-- Name: config_app config_ler_authenticated_allowlist; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY config_ler_authenticated_allowlist ON public.config_app FOR SELECT TO authenticated USING ((chave = ANY (ARRAY['pix_chave'::text, 'pix_dias'::text, 'pix_nome'::text, 'pix_cidade'::text, 'operador_nome'::text, 'operador_cnpj'::text, 'contato_email'::text, 'versao_termos'::text])));


--
-- Name: espaco_configuracao configuracao_membro; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY configuracao_membro ON public.espaco_configuracao FOR SELECT TO authenticated USING (private.eh_membro(familia_id));


--
-- Name: conhecimento; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.conhecimento ENABLE ROW LEVEL SECURITY;

--
-- Name: conhecimento conhecimento_ler; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY conhecimento_ler ON public.conhecimento FOR SELECT TO authenticated USING (true);


--
-- Name: consentimentos; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.consentimentos ENABLE ROW LEVEL SECURITY;

--
-- Name: consentimentos consentimentos_ler; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY consentimentos_ler ON public.consentimentos FOR SELECT USING ((usuario_id = ( SELECT auth.uid() AS uid)));


--
-- Name: contas_cartoes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.contas_cartoes ENABLE ROW LEVEL SECURITY;

--
-- Name: contas_cartoes contas_cartoes_apagar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY contas_cartoes_apagar ON public.contas_cartoes FOR DELETE USING (private.pode_editar(familia_id));


--
-- Name: contas_cartoes contas_cartoes_editar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY contas_cartoes_editar ON public.contas_cartoes FOR UPDATE USING (private.pode_editar(familia_id)) WITH CHECK (private.pode_editar(familia_id));


--
-- Name: contas_cartoes contas_cartoes_inserir; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY contas_cartoes_inserir ON public.contas_cartoes FOR INSERT WITH CHECK (private.pode_editar(familia_id));


--
-- Name: contas_cartoes contas_cartoes_ler; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY contas_cartoes_ler ON public.contas_cartoes FOR SELECT USING (private.eh_membro(familia_id));


--
-- Name: conversas_ia; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.conversas_ia ENABLE ROW LEVEL SECURITY;

--
-- Name: conversas_ia conversations_owner; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY conversations_owner ON public.conversas_ia TO authenticated USING (((usuario_id = ( SELECT auth.uid() AS uid)) AND private.eh_membro(familia_id))) WITH CHECK (((usuario_id = ( SELECT auth.uid() AS uid)) AND private.eh_membro(familia_id)));


--
-- Name: convites; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.convites ENABLE ROW LEVEL SECURITY;

--
-- Name: convites convites_apagar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY convites_apagar ON public.convites FOR DELETE USING (private.pode_editar(familia_id));


--
-- Name: convites convites_ler; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY convites_ler ON public.convites FOR SELECT USING (private.pode_editar(familia_id));


--
-- Name: google_play_compras deny_client_access_google_play_compras; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY deny_client_access_google_play_compras ON public.google_play_compras TO authenticated, anon USING (false) WITH CHECK (false);


--
-- Name: login_recuperacao deny_client_access_login_recuperacao; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY deny_client_access_login_recuperacao ON public.login_recuperacao TO authenticated, anon USING (false) WITH CHECK (false);


--
-- Name: login_usuarios deny_client_access_login_usuarios; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY deny_client_access_login_usuarios ON public.login_usuarios TO authenticated, anon USING (false) WITH CHECK (false);


--
-- Name: dividas; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.dividas ENABLE ROW LEVEL SECURITY;

--
-- Name: dividas dividas_apagar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY dividas_apagar ON public.dividas FOR DELETE USING (private.pode_editar(familia_id));


--
-- Name: dividas dividas_editar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY dividas_editar ON public.dividas FOR UPDATE USING (private.pode_editar(familia_id)) WITH CHECK (private.pode_editar(familia_id));


--
-- Name: dividas dividas_inserir; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY dividas_inserir ON public.dividas FOR INSERT WITH CHECK (private.pode_editar(familia_id));


--
-- Name: dividas dividas_ler; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY dividas_ler ON public.dividas FOR SELECT USING (private.eh_membro(familia_id));


--
-- Name: espaco_configuracao; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.espaco_configuracao ENABLE ROW LEVEL SECURITY;

--
-- Name: exportacoes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.exportacoes ENABLE ROW LEVEL SECURITY;

--
-- Name: exportacoes exportacoes_apagar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY exportacoes_apagar ON public.exportacoes FOR DELETE USING (private.pode_editar(familia_id));


--
-- Name: exportacoes exportacoes_ler; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY exportacoes_ler ON public.exportacoes FOR SELECT USING (private.eh_membro(familia_id));


--
-- Name: familias; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.familias ENABLE ROW LEVEL SECURITY;

--
-- Name: familias familias_apagar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY familias_apagar ON public.familias FOR DELETE USING (private.eh_dono(id));


--
-- Name: familias familias_editar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY familias_editar ON public.familias FOR UPDATE USING (private.eh_dono(id)) WITH CHECK (private.eh_dono(id));


--
-- Name: familias familias_ler; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY familias_ler ON public.familias FOR SELECT USING (private.eh_membro_base(id));


--
-- Name: google_play_compras; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.google_play_compras ENABLE ROW LEVEL SECURITY;

--
-- Name: historico; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.historico ENABLE ROW LEVEL SECURITY;

--
-- Name: historico historico_ler; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY historico_ler ON public.historico FOR SELECT USING (private.eh_membro(familia_id));


--
-- Name: ia_aprendizados; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ia_aprendizados ENABLE ROW LEVEL SECURITY;

--
-- Name: ia_aprendizados ia_aprendizados_self_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ia_aprendizados_self_delete ON public.ia_aprendizados FOR DELETE TO authenticated USING (((usuario_id = ( SELECT auth.uid() AS uid)) AND private.eh_membro(familia_id)));


--
-- Name: ia_aprendizados ia_aprendizados_self_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ia_aprendizados_self_insert ON public.ia_aprendizados FOR INSERT TO authenticated WITH CHECK (((usuario_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM public.membros m
  WHERE ((m.familia_id = ia_aprendizados.familia_id) AND (m.usuario_id = ( SELECT auth.uid() AS uid)))))));


--
-- Name: ia_aprendizados ia_aprendizados_self_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ia_aprendizados_self_read ON public.ia_aprendizados FOR SELECT TO authenticated USING (((usuario_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM public.membros m
  WHERE ((m.familia_id = ia_aprendizados.familia_id) AND (m.usuario_id = ( SELECT auth.uid() AS uid)))))));


--
-- Name: ia_aprendizados ia_aprendizados_self_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ia_aprendizados_self_update ON public.ia_aprendizados FOR UPDATE TO authenticated USING (((usuario_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM public.membros m
  WHERE ((m.familia_id = ia_aprendizados.familia_id) AND (m.usuario_id = ( SELECT auth.uid() AS uid))))))) WITH CHECK (((usuario_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM public.membros m
  WHERE ((m.familia_id = ia_aprendizados.familia_id) AND (m.usuario_id = ( SELECT auth.uid() AS uid)))))));


--
-- Name: ia_conhecimento; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ia_conhecimento ENABLE ROW LEVEL SECURITY;

--
-- Name: ia_conhecimento ia_conhecimento_authenticated_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ia_conhecimento_authenticated_read ON public.ia_conhecimento FOR SELECT TO authenticated USING ((status = 'ativo'::text));


--
-- Name: ia_eventos; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ia_eventos ENABLE ROW LEVEL SECURITY;

--
-- Name: ia_eventos ia_eventos_self_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ia_eventos_self_insert ON public.ia_eventos FOR INSERT TO authenticated WITH CHECK (((usuario_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM public.membros m
  WHERE ((m.familia_id = ia_eventos.familia_id) AND (m.usuario_id = ( SELECT auth.uid() AS uid)))))));


--
-- Name: ia_eventos ia_eventos_self_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ia_eventos_self_read ON public.ia_eventos FOR SELECT TO authenticated USING (((usuario_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM public.membros m
  WHERE ((m.familia_id = ia_eventos.familia_id) AND (m.usuario_id = ( SELECT auth.uid() AS uid)))))));


--
-- Name: ia_feedback; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ia_feedback ENABLE ROW LEVEL SECURITY;

--
-- Name: ia_feedback ia_feedback_self_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ia_feedback_self_insert ON public.ia_feedback FOR INSERT TO authenticated WITH CHECK (((usuario_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM public.membros m
  WHERE ((m.familia_id = ia_feedback.familia_id) AND (m.usuario_id = ( SELECT auth.uid() AS uid)))))));


--
-- Name: ia_feedback ia_feedback_self_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ia_feedback_self_read ON public.ia_feedback FOR SELECT TO authenticated USING (((usuario_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM public.membros m
  WHERE ((m.familia_id = ia_feedback.familia_id) AND (m.usuario_id = ( SELECT auth.uid() AS uid)))))));


--
-- Name: importacoes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.importacoes ENABLE ROW LEVEL SECURITY;

--
-- Name: importacoes importacoes_apagar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY importacoes_apagar ON public.importacoes FOR DELETE USING (private.pode_editar(familia_id));


--
-- Name: importacoes importacoes_editar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY importacoes_editar ON public.importacoes FOR UPDATE USING (private.pode_editar(familia_id)) WITH CHECK (private.pode_editar(familia_id));


--
-- Name: importacoes importacoes_inserir; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY importacoes_inserir ON public.importacoes FOR INSERT WITH CHECK (private.pode_editar(familia_id));


--
-- Name: importacoes importacoes_ler; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY importacoes_ler ON public.importacoes FOR SELECT USING (private.eh_membro(familia_id));


--
-- Name: internal_testers; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.internal_testers ENABLE ROW LEVEL SECURITY;

--
-- Name: internal_testers internal_testers_self_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY internal_testers_self_read ON public.internal_testers FOR SELECT TO authenticated USING ((lower(email) = lower(COALESCE(( SELECT (auth.jwt() ->> 'email'::text)), ''::text))));


--
-- Name: lancamento_divisoes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.lancamento_divisoes ENABLE ROW LEVEL SECURITY;

--
-- Name: lancamento_divisoes lancamento_divisoes_apagar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY lancamento_divisoes_apagar ON public.lancamento_divisoes FOR DELETE USING (private.pode_editar(familia_id));


--
-- Name: lancamento_divisoes lancamento_divisoes_editar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY lancamento_divisoes_editar ON public.lancamento_divisoes FOR UPDATE USING (private.pode_editar(familia_id)) WITH CHECK (private.pode_editar(familia_id));


--
-- Name: lancamento_divisoes lancamento_divisoes_inserir; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY lancamento_divisoes_inserir ON public.lancamento_divisoes FOR INSERT WITH CHECK (private.pode_editar(familia_id));


--
-- Name: lancamento_divisoes lancamento_divisoes_ler; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY lancamento_divisoes_ler ON public.lancamento_divisoes FOR SELECT USING (private.eh_membro(familia_id));


--
-- Name: lancamento_tags; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.lancamento_tags ENABLE ROW LEVEL SECURITY;

--
-- Name: lancamento_tags lancamento_tags_apagar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY lancamento_tags_apagar ON public.lancamento_tags FOR DELETE USING (private.pode_editar(familia_id));


--
-- Name: lancamento_tags lancamento_tags_editar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY lancamento_tags_editar ON public.lancamento_tags FOR UPDATE USING (private.pode_editar(familia_id)) WITH CHECK (private.pode_editar(familia_id));


--
-- Name: lancamento_tags lancamento_tags_inserir; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY lancamento_tags_inserir ON public.lancamento_tags FOR INSERT WITH CHECK (private.pode_editar(familia_id));


--
-- Name: lancamento_tags lancamento_tags_ler; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY lancamento_tags_ler ON public.lancamento_tags FOR SELECT USING (private.eh_membro(familia_id));


--
-- Name: lancamentos; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.lancamentos ENABLE ROW LEVEL SECURITY;

--
-- Name: lancamentos lancamentos_apagar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY lancamentos_apagar ON public.lancamentos FOR DELETE TO authenticated USING ((private.pode_editar(familia_id) AND (EXISTS ( SELECT 1
   FROM public.meses m
  WHERE ((m.id = lancamentos.mes_id) AND (m.familia_id = lancamentos.familia_id) AND (m.status = 'aberto'::text))))));


--
-- Name: lancamentos lancamentos_editar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY lancamentos_editar ON public.lancamentos FOR UPDATE TO authenticated USING ((private.pode_editar(familia_id) AND (EXISTS ( SELECT 1
   FROM public.meses m
  WHERE ((m.id = lancamentos.mes_id) AND (m.familia_id = lancamentos.familia_id) AND (m.status = 'aberto'::text)))))) WITH CHECK ((private.pode_editar(familia_id) AND (EXISTS ( SELECT 1
   FROM public.meses m
  WHERE ((m.id = lancamentos.mes_id) AND (m.familia_id = lancamentos.familia_id) AND (m.status = 'aberto'::text))))));


--
-- Name: lancamentos lancamentos_inserir; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY lancamentos_inserir ON public.lancamentos FOR INSERT TO authenticated WITH CHECK ((private.pode_editar(familia_id) AND (EXISTS ( SELECT 1
   FROM public.meses m
  WHERE ((m.id = lancamentos.mes_id) AND (m.familia_id = lancamentos.familia_id) AND (m.status = 'aberto'::text))))));


--
-- Name: lancamentos lancamentos_ler; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY lancamentos_ler ON public.lancamentos FOR SELECT USING (private.eh_membro(familia_id));


--
-- Name: negocio_agenda leitura; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY leitura ON public.negocio_agenda FOR SELECT TO authenticated USING ((public.is_internal_tester() AND (EXISTS ( SELECT 1
   FROM public.espaco_configuracao e
  WHERE ((e.familia_id = negocio_agenda.familia_id) AND (e.modo = 'negocio'::text)))) AND private.eh_membro(familia_id)));


--
-- Name: negocio_equipe leitura; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY leitura ON public.negocio_equipe FOR SELECT TO authenticated USING ((public.is_internal_tester() AND (EXISTS ( SELECT 1
   FROM public.espaco_configuracao e
  WHERE ((e.familia_id = negocio_equipe.familia_id) AND (e.modo = 'negocio'::text)))) AND private.eh_membro(familia_id)));


--
-- Name: login_recuperacao; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.login_recuperacao ENABLE ROW LEVEL SECURITY;

--
-- Name: login_usuarios; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.login_usuarios ENABLE ROW LEVEL SECURITY;

--
-- Name: membros; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.membros ENABLE ROW LEVEL SECURITY;

--
-- Name: membros membros_apagar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY membros_apagar ON public.membros FOR DELETE USING (private.eh_dono(familia_id));


--
-- Name: membros membros_editar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY membros_editar ON public.membros FOR UPDATE USING (private.pode_editar(familia_id)) WITH CHECK (private.pode_editar(familia_id));


--
-- Name: membros membros_inserir; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY membros_inserir ON public.membros FOR INSERT WITH CHECK ((private.pode_editar(familia_id) AND (usuario_id IS NULL) AND (papel <> 'dono'::text)));


--
-- Name: membros membros_ler; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY membros_ler ON public.membros FOR SELECT USING (private.eh_membro_base(familia_id));


--
-- Name: membros membros_preservar_historico; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY membros_preservar_historico ON public.membros AS RESTRICTIVE FOR DELETE TO authenticated USING ((saiu_em IS NULL));


--
-- Name: mensagens_ia; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.mensagens_ia ENABLE ROW LEVEL SECURITY;

--
-- Name: meses; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.meses ENABLE ROW LEVEL SECURITY;

--
-- Name: meses meses_apagar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY meses_apagar ON public.meses FOR DELETE USING (private.pode_editar(familia_id));


--
-- Name: meses meses_editar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY meses_editar ON public.meses FOR UPDATE USING (private.pode_editar(familia_id)) WITH CHECK (private.pode_editar(familia_id));


--
-- Name: meses meses_inserir; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY meses_inserir ON public.meses FOR INSERT WITH CHECK (private.pode_editar(familia_id));


--
-- Name: meses meses_ler; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY meses_ler ON public.meses FOR SELECT USING (private.eh_membro(familia_id));


--
-- Name: mensagens_ia messages_conversation_owner; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY messages_conversation_owner ON public.mensagens_ia TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.conversas_ia c
  WHERE ((c.id = mensagens_ia.conversa_id) AND (c.familia_id = mensagens_ia.familia_id) AND (c.usuario_id = ( SELECT auth.uid() AS uid)) AND private.eh_membro(c.familia_id))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.conversas_ia c
  WHERE ((c.id = mensagens_ia.conversa_id) AND (c.familia_id = mensagens_ia.familia_id) AND (c.usuario_id = ( SELECT auth.uid() AS uid)) AND private.eh_membro(c.familia_id)))));


--
-- Name: metas; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.metas ENABLE ROW LEVEL SECURITY;

--
-- Name: metas metas_apagar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY metas_apagar ON public.metas FOR DELETE USING (private.pode_editar(familia_id));


--
-- Name: metas metas_editar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY metas_editar ON public.metas FOR UPDATE USING (private.pode_editar(familia_id)) WITH CHECK (private.pode_editar(familia_id));


--
-- Name: metas metas_inserir; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY metas_inserir ON public.metas FOR INSERT WITH CHECK (private.pode_editar(familia_id));


--
-- Name: metas metas_ler; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY metas_ler ON public.metas FOR SELECT USING (private.eh_membro(familia_id));


--
-- Name: negocio_agenda; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.negocio_agenda ENABLE ROW LEVEL SECURITY;

--
-- Name: negocio_equipe; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.negocio_equipe ENABLE ROW LEVEL SECURITY;

--
-- Name: negocio_servicos; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.negocio_servicos ENABLE ROW LEVEL SECURITY;

--
-- Name: notificacoes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.notificacoes ENABLE ROW LEVEL SECURITY;

--
-- Name: notificacoes notificacoes_apagar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY notificacoes_apagar ON public.notificacoes FOR DELETE USING ((usuario_id = ( SELECT auth.uid() AS uid)));


--
-- Name: notificacoes notificacoes_editar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY notificacoes_editar ON public.notificacoes FOR UPDATE USING ((usuario_id = ( SELECT auth.uid() AS uid))) WITH CHECK ((usuario_id = ( SELECT auth.uid() AS uid)));


--
-- Name: notificacoes notificacoes_ler; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY notificacoes_ler ON public.notificacoes FOR SELECT USING ((usuario_id = ( SELECT auth.uid() AS uid)));


--
-- Name: orcamentos; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.orcamentos ENABLE ROW LEVEL SECURITY;

--
-- Name: orcamentos orcamentos_apagar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY orcamentos_apagar ON public.orcamentos FOR DELETE USING (private.pode_editar(familia_id));


--
-- Name: orcamentos orcamentos_editar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY orcamentos_editar ON public.orcamentos FOR UPDATE USING (private.pode_editar(familia_id)) WITH CHECK (private.pode_editar(familia_id));


--
-- Name: orcamentos orcamentos_inserir; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY orcamentos_inserir ON public.orcamentos FOR INSERT WITH CHECK (private.pode_editar(familia_id));


--
-- Name: orcamentos orcamentos_ler; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY orcamentos_ler ON public.orcamentos FOR SELECT USING (private.eh_membro(familia_id));


--
-- Name: pagamentos; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.pagamentos ENABLE ROW LEVEL SECURITY;

--
-- Name: pagamentos pagamentos_informar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY pagamentos_informar ON public.pagamentos FOR INSERT TO authenticated WITH CHECK ((private.eh_dono_base(familia_id) AND (status = 'pendente'::text) AND (usuario_id = ( SELECT auth.uid() AS uid)) AND (plano = ANY (ARRAY['pro'::text, 'max'::text, 'ultra'::text])) AND (valor =
CASE
    WHEN (plano = 'max'::text) THEN (30)::numeric
    WHEN (plano = 'ultra'::text) THEN (50)::numeric
    ELSE (20)::numeric
END) AND ((char_length(TRIM(BOTH FROM pagador_nome)) >= 2) AND (char_length(TRIM(BOTH FROM pagador_nome)) <= 120)) AND ((horario_informado IS NULL) OR (char_length(horario_informado) <= 40))));


--
-- Name: pagamentos pagamentos_ler; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY pagamentos_ler ON public.pagamentos FOR SELECT USING ((private.eh_dono_base(familia_id) OR private.eh_admin()));


--
-- Name: patrimonio_itens; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.patrimonio_itens ENABLE ROW LEVEL SECURITY;

--
-- Name: patrimonio_itens patrimonio_itens_apagar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY patrimonio_itens_apagar ON public.patrimonio_itens FOR DELETE USING (private.pode_editar(familia_id));


--
-- Name: patrimonio_itens patrimonio_itens_editar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY patrimonio_itens_editar ON public.patrimonio_itens FOR UPDATE USING (private.pode_editar(familia_id)) WITH CHECK (private.pode_editar(familia_id));


--
-- Name: patrimonio_itens patrimonio_itens_inserir; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY patrimonio_itens_inserir ON public.patrimonio_itens FOR INSERT WITH CHECK (private.pode_editar(familia_id));


--
-- Name: patrimonio_itens patrimonio_itens_ler; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY patrimonio_itens_ler ON public.patrimonio_itens FOR SELECT USING (private.eh_membro(familia_id));


--
-- Name: patrimonio_snapshots; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.patrimonio_snapshots ENABLE ROW LEVEL SECURITY;

--
-- Name: patrimonio_snapshots patrimonio_snapshots_apagar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY patrimonio_snapshots_apagar ON public.patrimonio_snapshots FOR DELETE USING (private.pode_editar(familia_id));


--
-- Name: patrimonio_snapshots patrimonio_snapshots_editar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY patrimonio_snapshots_editar ON public.patrimonio_snapshots FOR UPDATE USING (private.pode_editar(familia_id)) WITH CHECK (private.pode_editar(familia_id));


--
-- Name: patrimonio_snapshots patrimonio_snapshots_inserir; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY patrimonio_snapshots_inserir ON public.patrimonio_snapshots FOR INSERT WITH CHECK (private.pode_editar(familia_id));


--
-- Name: patrimonio_snapshots patrimonio_snapshots_ler; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY patrimonio_snapshots_ler ON public.patrimonio_snapshots FOR SELECT USING (private.eh_membro(familia_id));


--
-- Name: perfis; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.perfis ENABLE ROW LEVEL SECURITY;

--
-- Name: perfis perfis_editar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY perfis_editar ON public.perfis FOR UPDATE USING ((id = ( SELECT auth.uid() AS uid))) WITH CHECK ((id = ( SELECT auth.uid() AS uid)));


--
-- Name: perfis perfis_ler; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY perfis_ler ON public.perfis FOR SELECT USING ((id = ( SELECT auth.uid() AS uid)));


--
-- Name: planos; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.planos ENABLE ROW LEVEL SECURITY;

--
-- Name: planos planos_apagar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY planos_apagar ON public.planos FOR DELETE USING (private.pode_editar(familia_id));


--
-- Name: planos planos_editar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY planos_editar ON public.planos FOR UPDATE USING (private.pode_editar(familia_id)) WITH CHECK (private.pode_editar(familia_id));


--
-- Name: planos planos_inserir; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY planos_inserir ON public.planos FOR INSERT WITH CHECK (private.pode_editar(familia_id));


--
-- Name: planos planos_ler; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY planos_ler ON public.planos FOR SELECT USING (private.eh_membro(familia_id));


--
-- Name: recorrencias; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.recorrencias ENABLE ROW LEVEL SECURITY;

--
-- Name: recorrencias recorrencias_apagar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY recorrencias_apagar ON public.recorrencias FOR DELETE USING (private.pode_editar(familia_id));


--
-- Name: recorrencias recorrencias_editar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY recorrencias_editar ON public.recorrencias FOR UPDATE USING (private.pode_editar(familia_id)) WITH CHECK (private.pode_editar(familia_id));


--
-- Name: recorrencias recorrencias_inserir; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY recorrencias_inserir ON public.recorrencias FOR INSERT WITH CHECK (private.pode_editar(familia_id));


--
-- Name: recorrencias recorrencias_ler; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY recorrencias_ler ON public.recorrencias FOR SELECT USING (private.eh_membro(familia_id));


--
-- Name: regras_categorizacao; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.regras_categorizacao ENABLE ROW LEVEL SECURITY;

--
-- Name: regras_categorizacao regras_categorizacao_apagar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY regras_categorizacao_apagar ON public.regras_categorizacao FOR DELETE USING (private.pode_editar(familia_id));


--
-- Name: regras_categorizacao regras_categorizacao_editar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY regras_categorizacao_editar ON public.regras_categorizacao FOR UPDATE USING (private.pode_editar(familia_id)) WITH CHECK (private.pode_editar(familia_id));


--
-- Name: regras_categorizacao regras_categorizacao_inserir; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY regras_categorizacao_inserir ON public.regras_categorizacao FOR INSERT WITH CHECK (private.pode_editar(familia_id));


--
-- Name: regras_categorizacao regras_categorizacao_ler; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY regras_categorizacao_ler ON public.regras_categorizacao FOR SELECT USING (private.eh_membro(familia_id));


--
-- Name: negocio_servicos servicos_do_espaco; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY servicos_do_espaco ON public.negocio_servicos FOR SELECT TO authenticated USING ((private.eh_membro(familia_id) AND public.is_internal_tester() AND (EXISTS ( SELECT 1
   FROM public.espaco_configuracao e
  WHERE ((e.familia_id = negocio_servicos.familia_id) AND (e.modo = 'negocio'::text))))));


--
-- Name: sugestoes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.sugestoes ENABLE ROW LEVEL SECURITY;

--
-- Name: sugestoes sugestoes_apagar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY sugestoes_apagar ON public.sugestoes FOR DELETE USING (private.pode_editar(familia_id));


--
-- Name: sugestoes sugestoes_editar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY sugestoes_editar ON public.sugestoes FOR UPDATE USING (private.pode_editar(familia_id)) WITH CHECK (private.pode_editar(familia_id));


--
-- Name: sugestoes sugestoes_inserir; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY sugestoes_inserir ON public.sugestoes FOR INSERT WITH CHECK (private.pode_editar(familia_id));


--
-- Name: sugestoes sugestoes_ler; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY sugestoes_ler ON public.sugestoes FOR SELECT USING (private.eh_membro(familia_id));


--
-- Name: tags; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tags ENABLE ROW LEVEL SECURITY;

--
-- Name: tags tags_apagar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tags_apagar ON public.tags FOR DELETE USING (private.pode_editar(familia_id));


--
-- Name: tags tags_editar; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tags_editar ON public.tags FOR UPDATE USING (private.pode_editar(familia_id)) WITH CHECK (private.pode_editar(familia_id));


--
-- Name: tags tags_inserir; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tags_inserir ON public.tags FOR INSERT WITH CHECK (private.pode_editar(familia_id));


--
-- Name: tags tags_ler; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tags_ler ON public.tags FOR SELECT USING (private.eh_membro(familia_id));


--
-- Name: tamandua_preferencias tamandua_preferences_owner; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tamandua_preferences_owner ON public.tamandua_preferencias TO authenticated USING (((usuario_id = ( SELECT auth.uid() AS uid)) AND private.eh_membro(familia_id))) WITH CHECK (((usuario_id = ( SELECT auth.uid() AS uid)) AND private.eh_membro(familia_id)));


--
-- Name: tamandua_preferencias; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tamandua_preferencias ENABLE ROW LEVEL SECURITY;

--
-- Name: SCHEMA private; Type: ACL; Schema: -; Owner: -
--

GRANT USAGE ON SCHEMA private TO authenticated;


--
-- Name: SCHEMA public; Type: ACL; Schema: -; Owner: -
--

GRANT USAGE ON SCHEMA public TO postgres;
GRANT USAGE ON SCHEMA public TO anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA public TO service_role;


--
-- Name: FUNCTION aceitar_convite(p_codigo text); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.aceitar_convite(p_codigo text) FROM PUBLIC;
GRANT ALL ON FUNCTION private.aceitar_convite(p_codigo text) TO authenticated;
GRANT ALL ON FUNCTION private.aceitar_convite(p_codigo text) TO service_role;


--
-- Name: FUNCTION aceitar_sugestao(p_sug uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.aceitar_sugestao(p_sug uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.aceitar_sugestao(p_sug uuid) TO authenticated;
GRANT ALL ON FUNCTION private.aceitar_sugestao(p_sug uuid) TO service_role;


--
-- Name: FUNCTION admin_listar_compras_google_play(p_status text); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.admin_listar_compras_google_play(p_status text) FROM PUBLIC;
GRANT ALL ON FUNCTION private.admin_listar_compras_google_play(p_status text) TO authenticated;


--
-- Name: FUNCTION admin_listar_pagamentos(p_status text); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.admin_listar_pagamentos(p_status text) FROM PUBLIC;
GRANT ALL ON FUNCTION private.admin_listar_pagamentos(p_status text) TO authenticated;
GRANT ALL ON FUNCTION private.admin_listar_pagamentos(p_status text) TO service_role;


--
-- Name: FUNCTION admin_resumo(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.admin_resumo() FROM PUBLIC;
GRANT ALL ON FUNCTION private.admin_resumo() TO authenticated;
GRANT ALL ON FUNCTION private.admin_resumo() TO service_role;


--
-- Name: FUNCTION admin_salvar_config(p_itens jsonb); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.admin_salvar_config(p_itens jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION private.admin_salvar_config(p_itens jsonb) TO authenticated;
GRANT ALL ON FUNCTION private.admin_salvar_config(p_itens jsonb) TO service_role;


--
-- Name: FUNCTION apagar_mes(p_mes uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.apagar_mes(p_mes uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.apagar_mes(p_mes uuid) TO authenticated;
GRANT ALL ON FUNCTION private.apagar_mes(p_mes uuid) TO service_role;


--
-- Name: FUNCTION apagar_todos_meses(p_ano uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.apagar_todos_meses(p_ano uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.apagar_todos_meses(p_ano uuid) TO authenticated;
GRANT ALL ON FUNCTION private.apagar_todos_meses(p_ano uuid) TO service_role;


--
-- Name: FUNCTION aprovar_compra_google_play(p_id uuid, p_dias integer); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.aprovar_compra_google_play(p_id uuid, p_dias integer) FROM PUBLIC;
GRANT ALL ON FUNCTION private.aprovar_compra_google_play(p_id uuid, p_dias integer) TO authenticated;


--
-- Name: FUNCTION aprovar_pagamento(p_id uuid, p_dias integer); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.aprovar_pagamento(p_id uuid, p_dias integer) FROM PUBLIC;
GRANT ALL ON FUNCTION private.aprovar_pagamento(p_id uuid, p_dias integer) TO authenticated;
GRANT ALL ON FUNCTION private.aprovar_pagamento(p_id uuid, p_dias integer) TO service_role;


--
-- Name: FUNCTION copiar_mes_anterior(p_mes uuid, p_cartoes boolean); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.copiar_mes_anterior(p_mes uuid, p_cartoes boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION private.copiar_mes_anterior(p_mes uuid, p_cartoes boolean) TO authenticated;
GRANT ALL ON FUNCTION private.copiar_mes_anterior(p_mes uuid, p_cartoes boolean) TO service_role;


--
-- Name: FUNCTION criar_compromisso_v3(p_familia uuid, p_data_inicio date, p_descricao text, p_valor_base numeric, p_total integer, p_categoria uuid, p_membro uuid, p_natureza text, p_status text); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.criar_compromisso_v3(p_familia uuid, p_data_inicio date, p_descricao text, p_valor_base numeric, p_total integer, p_categoria uuid, p_membro uuid, p_natureza text, p_status text) FROM PUBLIC;
GRANT ALL ON FUNCTION private.criar_compromisso_v3(p_familia uuid, p_data_inicio date, p_descricao text, p_valor_base numeric, p_total integer, p_categoria uuid, p_membro uuid, p_natureza text, p_status text) TO authenticated;


--
-- Name: FUNCTION criar_convite(p_familia uuid, p_papel text, p_email text); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.criar_convite(p_familia uuid, p_papel text, p_email text) FROM PUBLIC;
GRANT ALL ON FUNCTION private.criar_convite(p_familia uuid, p_papel text, p_email text) TO authenticated;
GRANT ALL ON FUNCTION private.criar_convite(p_familia uuid, p_papel text, p_email text) TO service_role;


--
-- Name: FUNCTION criar_familia(p_nome text); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.criar_familia(p_nome text) FROM PUBLIC;
GRANT ALL ON FUNCTION private.criar_familia(p_nome text) TO authenticated;
GRANT ALL ON FUNCTION private.criar_familia(p_nome text) TO service_role;


--
-- Name: FUNCTION criar_parcelado_v2(p_familia uuid, p_data_inicio date, p_descricao text, p_valor_total numeric, p_total integer, p_categoria uuid, p_membro uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.criar_parcelado_v2(p_familia uuid, p_data_inicio date, p_descricao text, p_valor_total numeric, p_total integer, p_categoria uuid, p_membro uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.criar_parcelado_v2(p_familia uuid, p_data_inicio date, p_descricao text, p_valor_total numeric, p_total integer, p_categoria uuid, p_membro uuid) TO authenticated;
GRANT ALL ON FUNCTION private.criar_parcelado_v2(p_familia uuid, p_data_inicio date, p_descricao text, p_valor_total numeric, p_total integer, p_categoria uuid, p_membro uuid) TO service_role;


--
-- Name: FUNCTION desfazer(p_hist bigint); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.desfazer(p_hist bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION private.desfazer(p_hist bigint) TO authenticated;
GRANT ALL ON FUNCTION private.desfazer(p_hist bigint) TO service_role;


--
-- Name: FUNCTION eh_admin(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.eh_admin() FROM PUBLIC;
GRANT ALL ON FUNCTION private.eh_admin() TO authenticated;
GRANT ALL ON FUNCTION private.eh_admin() TO service_role;


--
-- Name: FUNCTION eh_dono(fam uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.eh_dono(fam uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.eh_dono(fam uuid) TO authenticated;
GRANT ALL ON FUNCTION private.eh_dono(fam uuid) TO service_role;


--
-- Name: FUNCTION eh_dono_base(fam uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.eh_dono_base(fam uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.eh_dono_base(fam uuid) TO authenticated;
GRANT ALL ON FUNCTION private.eh_dono_base(fam uuid) TO service_role;


--
-- Name: FUNCTION eh_membro(fam uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.eh_membro(fam uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.eh_membro(fam uuid) TO authenticated;
GRANT ALL ON FUNCTION private.eh_membro(fam uuid) TO service_role;


--
-- Name: FUNCTION eh_membro_base(fam uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.eh_membro_base(fam uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.eh_membro_base(fam uuid) TO authenticated;
GRANT ALL ON FUNCTION private.eh_membro_base(fam uuid) TO service_role;


--
-- Name: FUNCTION excluir_minha_conta(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.excluir_minha_conta() FROM PUBLIC;
GRANT ALL ON FUNCTION private.excluir_minha_conta() TO authenticated;
GRANT ALL ON FUNCTION private.excluir_minha_conta() TO service_role;


--
-- Name: FUNCTION exportar_tudo(p_familia uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.exportar_tudo(p_familia uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.exportar_tudo(p_familia uuid) TO authenticated;
GRANT ALL ON FUNCTION private.exportar_tudo(p_familia uuid) TO service_role;


--
-- Name: FUNCTION fechar_ano(p_ano uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.fechar_ano(p_ano uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.fechar_ano(p_ano uuid) TO authenticated;
GRANT ALL ON FUNCTION private.fechar_ano(p_ano uuid) TO service_role;


--
-- Name: FUNCTION fechar_mes(p_mes uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.fechar_mes(p_mes uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.fechar_mes(p_mes uuid) TO authenticated;
GRANT ALL ON FUNCTION private.fechar_mes(p_mes uuid) TO service_role;


--
-- Name: FUNCTION garantir_mes(p_fam uuid, p_ano integer, p_mes integer); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.garantir_mes(p_fam uuid, p_ano integer, p_mes integer) FROM PUBLIC;
GRANT ALL ON FUNCTION private.garantir_mes(p_fam uuid, p_ano integer, p_mes integer) TO authenticated;
GRANT ALL ON FUNCTION private.garantir_mes(p_fam uuid, p_ano integer, p_mes integer) TO service_role;


--
-- Name: FUNCTION gerar_alertas_tendencia(p_mes uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.gerar_alertas_tendencia(p_mes uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.gerar_alertas_tendencia(p_mes uuid) TO authenticated;


--
-- Name: FUNCTION gerar_checape(p_mes uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.gerar_checape(p_mes uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.gerar_checape(p_mes uuid) TO authenticated;
GRANT ALL ON FUNCTION private.gerar_checape(p_mes uuid) TO service_role;


--
-- Name: FUNCTION gerar_lembretes(p_familia uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.gerar_lembretes(p_familia uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.gerar_lembretes(p_familia uuid) TO authenticated;
GRANT ALL ON FUNCTION private.gerar_lembretes(p_familia uuid) TO service_role;


--
-- Name: FUNCTION gerar_lembretes_interno(p_familia uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.gerar_lembretes_interno(p_familia uuid) FROM PUBLIC;


--
-- Name: FUNCTION gerar_recorrencias(p_mes uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.gerar_recorrencias(p_mes uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.gerar_recorrencias(p_mes uuid) TO authenticated;
GRANT ALL ON FUNCTION private.gerar_recorrencias(p_mes uuid) TO service_role;


--
-- Name: FUNCTION importar_itens(p_mes uuid, p_itens jsonb, p_modo text); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.importar_itens(p_mes uuid, p_itens jsonb, p_modo text) FROM PUBLIC;
GRANT ALL ON FUNCTION private.importar_itens(p_mes uuid, p_itens jsonb, p_modo text) TO authenticated;
GRANT ALL ON FUNCTION private.importar_itens(p_mes uuid, p_itens jsonb, p_modo text) TO service_role;


--
-- Name: FUNCTION ler_exportacao(p_codigo text); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.ler_exportacao(p_codigo text) FROM PUBLIC;
GRANT ALL ON FUNCTION private.ler_exportacao(p_codigo text) TO authenticated;
GRANT ALL ON FUNCTION private.ler_exportacao(p_codigo text) TO service_role;


--
-- Name: FUNCTION modo_teste_gratuito(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.modo_teste_gratuito() FROM PUBLIC;
GRANT ALL ON FUNCTION private.modo_teste_gratuito() TO authenticated;


--
-- Name: FUNCTION pagar_todas_contas(p_mes uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.pagar_todas_contas(p_mes uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.pagar_todas_contas(p_mes uuid) TO authenticated;
GRANT ALL ON FUNCTION private.pagar_todas_contas(p_mes uuid) TO service_role;


--
-- Name: FUNCTION pagar_todo_ano(p_ano uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.pagar_todo_ano(p_ano uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.pagar_todo_ano(p_ano uuid) TO authenticated;
GRANT ALL ON FUNCTION private.pagar_todo_ano(p_ano uuid) TO service_role;


--
-- Name: FUNCTION pode_editar(fam uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.pode_editar(fam uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.pode_editar(fam uuid) TO authenticated;
GRANT ALL ON FUNCTION private.pode_editar(fam uuid) TO service_role;


--
-- Name: FUNCTION preservar_agenda_negocio(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.preservar_agenda_negocio() FROM PUBLIC;


--
-- Name: FUNCTION preservar_contexto_servicos(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.preservar_contexto_servicos() FROM PUBLIC;


--
-- Name: FUNCTION reabrir_mes(p_mes uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.reabrir_mes(p_mes uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.reabrir_mes(p_mes uuid) TO authenticated;
GRANT ALL ON FUNCTION private.reabrir_mes(p_mes uuid) TO service_role;


--
-- Name: FUNCTION recusar_compra_google_play(p_id uuid, p_nota text); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.recusar_compra_google_play(p_id uuid, p_nota text) FROM PUBLIC;
GRANT ALL ON FUNCTION private.recusar_compra_google_play(p_id uuid, p_nota text) TO authenticated;


--
-- Name: FUNCTION recusar_pagamento(p_id uuid, p_nota text); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.recusar_pagamento(p_id uuid, p_nota text) FROM PUBLIC;
GRANT ALL ON FUNCTION private.recusar_pagamento(p_id uuid, p_nota text) TO authenticated;
GRANT ALL ON FUNCTION private.recusar_pagamento(p_id uuid, p_nota text) TO service_role;


--
-- Name: FUNCTION salvar_valores_lancamentos(p_familia uuid, p_mes uuid, p_itens jsonb); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.salvar_valores_lancamentos(p_familia uuid, p_mes uuid, p_itens jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION private.salvar_valores_lancamentos(p_familia uuid, p_mes uuid, p_itens jsonb) TO authenticated;


--
-- Name: FUNCTION tem_acesso(fam uuid); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.tem_acesso(fam uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.tem_acesso(fam uuid) TO authenticated;
GRANT ALL ON FUNCTION private.tem_acesso(fam uuid) TO service_role;


--
-- Name: FUNCTION validar_familia_unica_por_usuario(); Type: ACL; Schema: private; Owner: -
--

REVOKE ALL ON FUNCTION private.validar_familia_unica_por_usuario() FROM PUBLIC;


--
-- Name: FUNCTION aceitar_convite(p_codigo text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.aceitar_convite(p_codigo text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.aceitar_convite(p_codigo text) TO service_role;
GRANT ALL ON FUNCTION public.aceitar_convite(p_codigo text) TO authenticated;


--
-- Name: FUNCTION aceitar_sugestao(p_sug uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.aceitar_sugestao(p_sug uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.aceitar_sugestao(p_sug uuid) TO service_role;
GRANT ALL ON FUNCTION public.aceitar_sugestao(p_sug uuid) TO authenticated;


--
-- Name: FUNCTION admin_liberar_familia(p_familia uuid, p_dias integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_liberar_familia(p_familia uuid, p_dias integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_liberar_familia(p_familia uuid, p_dias integer) TO service_role;


--
-- Name: FUNCTION admin_listar_compras_google_play(p_status text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_listar_compras_google_play(p_status text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_listar_compras_google_play(p_status text) TO service_role;
GRANT ALL ON FUNCTION public.admin_listar_compras_google_play(p_status text) TO authenticated;


--
-- Name: FUNCTION admin_listar_familias(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_listar_familias() FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_listar_familias() TO service_role;


--
-- Name: FUNCTION admin_listar_pagamentos(p_status text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_listar_pagamentos(p_status text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_listar_pagamentos(p_status text) TO service_role;
GRANT ALL ON FUNCTION public.admin_listar_pagamentos(p_status text) TO authenticated;


--
-- Name: FUNCTION admin_resumo(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_resumo() FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_resumo() TO service_role;
GRANT ALL ON FUNCTION public.admin_resumo() TO authenticated;


--
-- Name: FUNCTION admin_salvar_config(p_itens jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.admin_salvar_config(p_itens jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.admin_salvar_config(p_itens jsonb) TO service_role;
GRANT ALL ON FUNCTION public.admin_salvar_config(p_itens jsonb) TO authenticated;


--
-- Name: FUNCTION apagar_mes(p_mes uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.apagar_mes(p_mes uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.apagar_mes(p_mes uuid) TO service_role;
GRANT ALL ON FUNCTION public.apagar_mes(p_mes uuid) TO authenticated;


--
-- Name: FUNCTION apagar_todos_meses(p_ano uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.apagar_todos_meses(p_ano uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.apagar_todos_meses(p_ano uuid) TO service_role;
GRANT ALL ON FUNCTION public.apagar_todos_meses(p_ano uuid) TO authenticated;


--
-- Name: FUNCTION aprovar_compra_google_play(p_id uuid, p_dias integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.aprovar_compra_google_play(p_id uuid, p_dias integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.aprovar_compra_google_play(p_id uuid, p_dias integer) TO service_role;
GRANT ALL ON FUNCTION public.aprovar_compra_google_play(p_id uuid, p_dias integer) TO authenticated;


--
-- Name: FUNCTION aprovar_pagamento(p_id uuid, p_dias integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.aprovar_pagamento(p_id uuid, p_dias integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.aprovar_pagamento(p_id uuid, p_dias integer) TO service_role;
GRANT ALL ON FUNCTION public.aprovar_pagamento(p_id uuid, p_dias integer) TO authenticated;


--
-- Name: FUNCTION arquivar_servico_negocio(p_familia uuid, p_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.arquivar_servico_negocio(p_familia uuid, p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.arquivar_servico_negocio(p_familia uuid, p_id uuid) TO service_role;
GRANT ALL ON FUNCTION public.arquivar_servico_negocio(p_familia uuid, p_id uuid) TO authenticated;


--
-- Name: FUNCTION ativar_compra_google_play_verificada(p_compra uuid, p_usuario uuid, p_familia uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ativar_compra_google_play_verificada(p_compra uuid, p_usuario uuid, p_familia uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ativar_compra_google_play_verificada(p_compra uuid, p_usuario uuid, p_familia uuid) TO service_role;


--
-- Name: FUNCTION configurar_meu_espaco(p_modo text, p_segmento text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.configurar_meu_espaco(p_modo text, p_segmento text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.configurar_meu_espaco(p_modo text, p_segmento text) TO service_role;
GRANT ALL ON FUNCTION public.configurar_meu_espaco(p_modo text, p_segmento text) TO authenticated;


--
-- Name: FUNCTION confirmar_importacao(p_importacao uuid, p_mes uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.confirmar_importacao(p_importacao uuid, p_mes uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.confirmar_importacao(p_importacao uuid, p_mes uuid) TO service_role;


--
-- Name: FUNCTION consume_auth_rate_limit(p_bucket_key text, p_max_attempts integer, p_window_seconds integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.consume_auth_rate_limit(p_bucket_key text, p_max_attempts integer, p_window_seconds integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.consume_auth_rate_limit(p_bucket_key text, p_max_attempts integer, p_window_seconds integer) TO service_role;


--
-- Name: FUNCTION copiar_mes_anterior(p_mes uuid, p_cartoes boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.copiar_mes_anterior(p_mes uuid, p_cartoes boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.copiar_mes_anterior(p_mes uuid, p_cartoes boolean) TO service_role;
GRANT ALL ON FUNCTION public.copiar_mes_anterior(p_mes uuid, p_cartoes boolean) TO authenticated;


--
-- Name: FUNCTION copiar_orcamento(p_de uuid, p_para uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.copiar_orcamento(p_de uuid, p_para uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.copiar_orcamento(p_de uuid, p_para uuid) TO service_role;


--
-- Name: FUNCTION criar_compromisso_v3(p_familia uuid, p_data_inicio date, p_descricao text, p_valor_base numeric, p_total integer, p_categoria uuid, p_membro uuid, p_natureza text, p_status text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.criar_compromisso_v3(p_familia uuid, p_data_inicio date, p_descricao text, p_valor_base numeric, p_total integer, p_categoria uuid, p_membro uuid, p_natureza text, p_status text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.criar_compromisso_v3(p_familia uuid, p_data_inicio date, p_descricao text, p_valor_base numeric, p_total integer, p_categoria uuid, p_membro uuid, p_natureza text, p_status text) TO service_role;
GRANT ALL ON FUNCTION public.criar_compromisso_v3(p_familia uuid, p_data_inicio date, p_descricao text, p_valor_base numeric, p_total integer, p_categoria uuid, p_membro uuid, p_natureza text, p_status text) TO authenticated;


--
-- Name: FUNCTION criar_convite(p_familia uuid, p_papel text, p_email text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.criar_convite(p_familia uuid, p_papel text, p_email text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.criar_convite(p_familia uuid, p_papel text, p_email text) TO service_role;
GRANT ALL ON FUNCTION public.criar_convite(p_familia uuid, p_papel text, p_email text) TO authenticated;


--
-- Name: FUNCTION criar_familia(p_nome text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.criar_familia(p_nome text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.criar_familia(p_nome text) TO service_role;
GRANT ALL ON FUNCTION public.criar_familia(p_nome text) TO authenticated;


--
-- Name: FUNCTION criar_parcelado(p_mes uuid, p_descricao text, p_valor_parcela numeric, p_total integer, p_categoria uuid, p_conta uuid, p_membro uuid, p_dia integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.criar_parcelado(p_mes uuid, p_descricao text, p_valor_parcela numeric, p_total integer, p_categoria uuid, p_conta uuid, p_membro uuid, p_dia integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.criar_parcelado(p_mes uuid, p_descricao text, p_valor_parcela numeric, p_total integer, p_categoria uuid, p_conta uuid, p_membro uuid, p_dia integer) TO service_role;


--
-- Name: FUNCTION criar_parcelado_v2(p_familia uuid, p_data_inicio date, p_descricao text, p_valor_total numeric, p_total integer, p_categoria uuid, p_membro uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.criar_parcelado_v2(p_familia uuid, p_data_inicio date, p_descricao text, p_valor_total numeric, p_total integer, p_categoria uuid, p_membro uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.criar_parcelado_v2(p_familia uuid, p_data_inicio date, p_descricao text, p_valor_total numeric, p_total integer, p_categoria uuid, p_membro uuid) TO service_role;
GRANT ALL ON FUNCTION public.criar_parcelado_v2(p_familia uuid, p_data_inicio date, p_descricao text, p_valor_total numeric, p_total integer, p_categoria uuid, p_membro uuid) TO authenticated;


--
-- Name: FUNCTION desfazer(p_hist bigint); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.desfazer(p_hist bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.desfazer(p_hist bigint) TO service_role;
GRANT ALL ON FUNCTION public.desfazer(p_hist bigint) TO authenticated;


--
-- Name: FUNCTION dividir_lancamento(p_lanc uuid, p_modo text, p_valores jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.dividir_lancamento(p_lanc uuid, p_modo text, p_valores jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.dividir_lancamento(p_lanc uuid, p_modo text, p_valores jsonb) TO service_role;


--
-- Name: FUNCTION eh_admin(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.eh_admin() FROM PUBLIC;
GRANT ALL ON FUNCTION public.eh_admin() TO service_role;
GRANT ALL ON FUNCTION public.eh_admin() TO authenticated;


--
-- Name: FUNCTION eh_dono(fam uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.eh_dono(fam uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.eh_dono(fam uuid) TO service_role;
GRANT ALL ON FUNCTION public.eh_dono(fam uuid) TO authenticated;


--
-- Name: FUNCTION eh_dono_base(fam uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.eh_dono_base(fam uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.eh_dono_base(fam uuid) TO service_role;
GRANT ALL ON FUNCTION public.eh_dono_base(fam uuid) TO authenticated;


--
-- Name: FUNCTION eh_membro(fam uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.eh_membro(fam uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.eh_membro(fam uuid) TO service_role;
GRANT ALL ON FUNCTION public.eh_membro(fam uuid) TO authenticated;


--
-- Name: FUNCTION eh_membro_base(fam uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.eh_membro_base(fam uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.eh_membro_base(fam uuid) TO service_role;
GRANT ALL ON FUNCTION public.eh_membro_base(fam uuid) TO authenticated;


--
-- Name: FUNCTION excluir_minha_conta(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.excluir_minha_conta() FROM PUBLIC;
GRANT ALL ON FUNCTION public.excluir_minha_conta() TO service_role;
GRANT ALL ON FUNCTION public.excluir_minha_conta() TO authenticated;


--
-- Name: FUNCTION exportar_familia(p_familia uuid, p_ano integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.exportar_familia(p_familia uuid, p_ano integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.exportar_familia(p_familia uuid, p_ano integer) TO service_role;


--
-- Name: FUNCTION exportar_tudo(p_familia uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.exportar_tudo(p_familia uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.exportar_tudo(p_familia uuid) TO service_role;
GRANT ALL ON FUNCTION public.exportar_tudo(p_familia uuid) TO authenticated;


--
-- Name: FUNCTION fechar_ano(p_ano uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.fechar_ano(p_ano uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fechar_ano(p_ano uuid) TO service_role;
GRANT ALL ON FUNCTION public.fechar_ano(p_ano uuid) TO authenticated;


--
-- Name: FUNCTION fechar_mes(p_mes uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.fechar_mes(p_mes uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fechar_mes(p_mes uuid) TO service_role;
GRANT ALL ON FUNCTION public.fechar_mes(p_mes uuid) TO authenticated;


--
-- Name: FUNCTION garantir_mes(p_fam uuid, p_ano integer, p_mes integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.garantir_mes(p_fam uuid, p_ano integer, p_mes integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.garantir_mes(p_fam uuid, p_ano integer, p_mes integer) TO service_role;
GRANT ALL ON FUNCTION public.garantir_mes(p_fam uuid, p_ano integer, p_mes integer) TO authenticated;


--
-- Name: FUNCTION gerar_checape(p_mes uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.gerar_checape(p_mes uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.gerar_checape(p_mes uuid) TO service_role;
GRANT ALL ON FUNCTION public.gerar_checape(p_mes uuid) TO authenticated;


--
-- Name: FUNCTION gerar_lembretes(p_familia uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.gerar_lembretes(p_familia uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.gerar_lembretes(p_familia uuid) TO service_role;
GRANT ALL ON FUNCTION public.gerar_lembretes(p_familia uuid) TO authenticated;


--
-- Name: FUNCTION gerar_recorrencias(p_mes uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.gerar_recorrencias(p_mes uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.gerar_recorrencias(p_mes uuid) TO service_role;
GRANT ALL ON FUNCTION public.gerar_recorrencias(p_mes uuid) TO authenticated;


--
-- Name: FUNCTION handle_novo_usuario(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.handle_novo_usuario() FROM PUBLIC;
GRANT ALL ON FUNCTION public.handle_novo_usuario() TO service_role;


--
-- Name: FUNCTION importar_itens(p_mes uuid, p_itens jsonb, p_modo text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.importar_itens(p_mes uuid, p_itens jsonb, p_modo text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.importar_itens(p_mes uuid, p_itens jsonb, p_modo text) TO service_role;
GRANT ALL ON FUNCTION public.importar_itens(p_mes uuid, p_itens jsonb, p_modo text) TO authenticated;


--
-- Name: FUNCTION is_internal_tester(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_internal_tester() FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_internal_tester() TO service_role;
GRANT ALL ON FUNCTION public.is_internal_tester() TO authenticated;


--
-- Name: FUNCTION ler_exportacao(p_codigo text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.ler_exportacao(p_codigo text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ler_exportacao(p_codigo text) TO service_role;
GRANT ALL ON FUNCTION public.ler_exportacao(p_codigo text) TO authenticated;


--
-- Name: FUNCTION limitar_membros_por_plano(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.limitar_membros_por_plano() FROM PUBLIC;
GRANT ALL ON FUNCTION public.limitar_membros_por_plano() TO service_role;


--
-- Name: FUNCTION pagar_todas_contas(p_mes uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pagar_todas_contas(p_mes uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pagar_todas_contas(p_mes uuid) TO service_role;
GRANT ALL ON FUNCTION public.pagar_todas_contas(p_mes uuid) TO authenticated;


--
-- Name: FUNCTION pagar_todo_ano(p_ano uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pagar_todo_ano(p_ano uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pagar_todo_ano(p_ano uuid) TO service_role;
GRANT ALL ON FUNCTION public.pagar_todo_ano(p_ano uuid) TO authenticated;


--
-- Name: FUNCTION plano_quitacao(p_familia uuid, p_metodo text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.plano_quitacao(p_familia uuid, p_metodo text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.plano_quitacao(p_familia uuid, p_metodo text) TO service_role;


--
-- Name: FUNCTION pode_editar(fam uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.pode_editar(fam uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pode_editar(fam uuid) TO service_role;
GRANT ALL ON FUNCTION public.pode_editar(fam uuid) TO authenticated;


--
-- Name: FUNCTION reabrir_mes(p_mes uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.reabrir_mes(p_mes uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.reabrir_mes(p_mes uuid) TO service_role;
GRANT ALL ON FUNCTION public.reabrir_mes(p_mes uuid) TO authenticated;


--
-- Name: FUNCTION recusar_compra_google_play(p_id uuid, p_nota text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.recusar_compra_google_play(p_id uuid, p_nota text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.recusar_compra_google_play(p_id uuid, p_nota text) TO service_role;
GRANT ALL ON FUNCTION public.recusar_compra_google_play(p_id uuid, p_nota text) TO authenticated;


--
-- Name: FUNCTION recusar_pagamento(p_id uuid, p_nota text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.recusar_pagamento(p_id uuid, p_nota text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.recusar_pagamento(p_id uuid, p_nota text) TO service_role;
GRANT ALL ON FUNCTION public.recusar_pagamento(p_id uuid, p_nota text) TO authenticated;


--
-- Name: FUNCTION registrar_atendimento(p_familia uuid, p_mes uuid, p_servico uuid, p_evento uuid, p_dia date); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.registrar_atendimento(p_familia uuid, p_mes uuid, p_servico uuid, p_evento uuid, p_dia date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.registrar_atendimento(p_familia uuid, p_mes uuid, p_servico uuid, p_evento uuid, p_dia date) TO service_role;
GRANT ALL ON FUNCTION public.registrar_atendimento(p_familia uuid, p_mes uuid, p_servico uuid, p_evento uuid, p_dia date) TO authenticated;


--
-- Name: FUNCTION registrar_patrimonio(p_familia uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.registrar_patrimonio(p_familia uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.registrar_patrimonio(p_familia uuid) TO service_role;


--
-- Name: FUNCTION rodar_lembretes_agendados(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.rodar_lembretes_agendados() FROM PUBLIC;
GRANT ALL ON FUNCTION public.rodar_lembretes_agendados() TO service_role;


--
-- Name: FUNCTION sair_minha_familia(p_familia uuid, p_sucessor uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sair_minha_familia(p_familia uuid, p_sucessor uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sair_minha_familia(p_familia uuid, p_sucessor uuid) TO service_role;
GRANT ALL ON FUNCTION public.sair_minha_familia(p_familia uuid, p_sucessor uuid) TO authenticated;


--
-- Name: FUNCTION salvar_servico_negocio(p_familia uuid, p_nome text, p_materiais numeric, p_minutos integer, p_custo_hora numeric, p_custo_fixo numeric, p_taxas numeric, p_margem numeric, p_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.salvar_servico_negocio(p_familia uuid, p_nome text, p_materiais numeric, p_minutos integer, p_custo_hora numeric, p_custo_fixo numeric, p_taxas numeric, p_margem numeric, p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.salvar_servico_negocio(p_familia uuid, p_nome text, p_materiais numeric, p_minutos integer, p_custo_hora numeric, p_custo_fixo numeric, p_taxas numeric, p_margem numeric, p_id uuid) TO service_role;
GRANT ALL ON FUNCTION public.salvar_servico_negocio(p_familia uuid, p_nome text, p_materiais numeric, p_minutos integer, p_custo_hora numeric, p_custo_fixo numeric, p_taxas numeric, p_margem numeric, p_id uuid) TO authenticated;


--
-- Name: FUNCTION salvar_valores_lancamentos(p_familia uuid, p_mes uuid, p_itens jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.salvar_valores_lancamentos(p_familia uuid, p_mes uuid, p_itens jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.salvar_valores_lancamentos(p_familia uuid, p_mes uuid, p_itens jsonb) TO service_role;
GRANT ALL ON FUNCTION public.salvar_valores_lancamentos(p_familia uuid, p_mes uuid, p_itens jsonb) TO authenticated;


--
-- Name: FUNCTION tamandua_contexto_financeiro(p_mes integer, p_ano integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.tamandua_contexto_financeiro(p_mes integer, p_ano integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.tamandua_contexto_financeiro(p_mes integer, p_ano integer) TO service_role;
GRANT ALL ON FUNCTION public.tamandua_contexto_financeiro(p_mes integer, p_ano integer) TO authenticated;


--
-- Name: FUNCTION tamandua_salvar_conversa(p_conversa uuid, p_mensagem text, p_resposta text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.tamandua_salvar_conversa(p_conversa uuid, p_mensagem text, p_resposta text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.tamandua_salvar_conversa(p_conversa uuid, p_mensagem text, p_resposta text) TO service_role;
GRANT ALL ON FUNCTION public.tamandua_salvar_conversa(p_conversa uuid, p_mensagem text, p_resposta text) TO authenticated;


--
-- Name: FUNCTION tamandua_salvar_conversa_vinculada(p_vinculo uuid, p_familia uuid, p_conversa uuid, p_mensagem text, p_resposta text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.tamandua_salvar_conversa_vinculada(p_vinculo uuid, p_familia uuid, p_conversa uuid, p_mensagem text, p_resposta text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.tamandua_salvar_conversa_vinculada(p_vinculo uuid, p_familia uuid, p_conversa uuid, p_mensagem text, p_resposta text) TO service_role;
GRANT ALL ON FUNCTION public.tamandua_salvar_conversa_vinculada(p_vinculo uuid, p_familia uuid, p_conversa uuid, p_mensagem text, p_resposta text) TO authenticated;


--
-- Name: FUNCTION tem_acesso(fam uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.tem_acesso(fam uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.tem_acesso(fam uuid) TO service_role;
GRANT ALL ON FUNCTION public.tem_acesso(fam uuid) TO authenticated;


--
-- Name: FUNCTION trg_aporte_meta(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.trg_aporte_meta() FROM PUBLIC;
GRANT ALL ON FUNCTION public.trg_aporte_meta() TO service_role;


--
-- Name: FUNCTION trg_auditoria(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.trg_auditoria() FROM PUBLIC;
GRANT ALL ON FUNCTION public.trg_auditoria() TO service_role;


--
-- Name: FUNCTION trg_bloqueia_mes_fechado(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.trg_bloqueia_mes_fechado() FROM PUBLIC;
GRANT ALL ON FUNCTION public.trg_bloqueia_mes_fechado() TO authenticated;
GRANT ALL ON FUNCTION public.trg_bloqueia_mes_fechado() TO service_role;


--
-- Name: FUNCTION trg_categoriza(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.trg_categoriza() FROM PUBLIC;
GRANT ALL ON FUNCTION public.trg_categoriza() TO service_role;


--
-- Name: FUNCTION trg_membros_protege(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.trg_membros_protege() FROM PUBLIC;
GRANT ALL ON FUNCTION public.trg_membros_protege() TO service_role;


--
-- Name: FUNCTION trg_set_atualizado_em(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.trg_set_atualizado_em() FROM PUBLIC;
GRANT ALL ON FUNCTION public.trg_set_atualizado_em() TO authenticated;
GRANT ALL ON FUNCTION public.trg_set_atualizado_em() TO service_role;


--
-- Name: TABLE acertos; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.acertos TO authenticated;
GRANT ALL ON TABLE public.acertos TO service_role;


--
-- Name: TABLE admins; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.admins TO service_role;


--
-- Name: TABLE anos; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.anos TO authenticated;
GRANT ALL ON TABLE public.anos TO service_role;


--
-- Name: TABLE aportes_meta; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.aportes_meta TO authenticated;
GRANT ALL ON TABLE public.aportes_meta TO service_role;


--
-- Name: TABLE categorias; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.categorias TO authenticated;
GRANT ALL ON TABLE public.categorias TO service_role;


--
-- Name: TABLE config_app; Type: ACL; Schema: public; Owner: -
--

GRANT MAINTAIN ON TABLE public.config_app TO authenticated;
GRANT ALL ON TABLE public.config_app TO service_role;


--
-- Name: COLUMN config_app.chave; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(chave) ON TABLE public.config_app TO authenticated;


--
-- Name: COLUMN config_app.valor; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(valor) ON TABLE public.config_app TO authenticated;


--
-- Name: TABLE conhecimento; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.conhecimento TO authenticated;
GRANT ALL ON TABLE public.conhecimento TO service_role;


--
-- Name: TABLE consentimentos; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.consentimentos TO authenticated;
GRANT ALL ON TABLE public.consentimentos TO service_role;


--
-- Name: TABLE contas_cartoes; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.contas_cartoes TO authenticated;
GRANT ALL ON TABLE public.contas_cartoes TO service_role;


--
-- Name: TABLE conversas_ia; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.conversas_ia TO authenticated;
GRANT ALL ON TABLE public.conversas_ia TO service_role;


--
-- Name: TABLE convites; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.convites TO authenticated;
GRANT ALL ON TABLE public.convites TO service_role;


--
-- Name: TABLE dividas; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.dividas TO authenticated;
GRANT ALL ON TABLE public.dividas TO service_role;


--
-- Name: TABLE espaco_configuracao; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,MAINTAIN ON TABLE public.espaco_configuracao TO authenticated;
GRANT ALL ON TABLE public.espaco_configuracao TO service_role;


--
-- Name: TABLE exportacoes; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.exportacoes TO authenticated;
GRANT ALL ON TABLE public.exportacoes TO service_role;


--
-- Name: TABLE familias; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN ON TABLE public.familias TO authenticated;
GRANT ALL ON TABLE public.familias TO service_role;


--
-- Name: COLUMN familias.meta_reducao_cartao; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(meta_reducao_cartao) ON TABLE public.familias TO authenticated;


--
-- Name: TABLE google_play_compras; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.google_play_compras TO service_role;


--
-- Name: TABLE historico; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.historico TO authenticated;
GRANT ALL ON TABLE public.historico TO service_role;


--
-- Name: SEQUENCE historico_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.historico_id_seq TO authenticated;
GRANT ALL ON SEQUENCE public.historico_id_seq TO service_role;


--
-- Name: TABLE ia_aprendizados; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.ia_aprendizados TO authenticated;
GRANT ALL ON TABLE public.ia_aprendizados TO service_role;


--
-- Name: TABLE ia_conhecimento; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.ia_conhecimento TO authenticated;
GRANT ALL ON TABLE public.ia_conhecimento TO service_role;


--
-- Name: TABLE ia_eventos; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.ia_eventos TO authenticated;
GRANT ALL ON TABLE public.ia_eventos TO service_role;


--
-- Name: TABLE ia_feedback; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.ia_feedback TO authenticated;
GRANT ALL ON TABLE public.ia_feedback TO service_role;


--
-- Name: TABLE importacoes; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.importacoes TO authenticated;
GRANT ALL ON TABLE public.importacoes TO service_role;


--
-- Name: TABLE internal_testers; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.internal_testers TO service_role;


--
-- Name: COLUMN internal_testers.email; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(email) ON TABLE public.internal_testers TO authenticated;


--
-- Name: COLUMN internal_testers.acesso_ate; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(acesso_ate) ON TABLE public.internal_testers TO authenticated;


--
-- Name: TABLE lancamento_divisoes; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.lancamento_divisoes TO authenticated;
GRANT ALL ON TABLE public.lancamento_divisoes TO service_role;


--
-- Name: TABLE lancamento_tags; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.lancamento_tags TO authenticated;
GRANT ALL ON TABLE public.lancamento_tags TO service_role;


--
-- Name: TABLE lancamentos; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.lancamentos TO authenticated;
GRANT ALL ON TABLE public.lancamentos TO service_role;


--
-- Name: TABLE login_recuperacao; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.login_recuperacao TO service_role;


--
-- Name: TABLE login_usuarios; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.login_usuarios TO service_role;


--
-- Name: TABLE membros; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,DELETE,MAINTAIN ON TABLE public.membros TO authenticated;
GRANT ALL ON TABLE public.membros TO service_role;


--
-- Name: COLUMN membros.familia_id; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT(familia_id) ON TABLE public.membros TO authenticated;


--
-- Name: COLUMN membros.nome; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT(nome),UPDATE(nome) ON TABLE public.membros TO authenticated;


--
-- Name: COLUMN membros.papel; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT(papel),UPDATE(papel) ON TABLE public.membros TO authenticated;


--
-- Name: COLUMN membros.renda_mensal; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT(renda_mensal),UPDATE(renda_mensal) ON TABLE public.membros TO authenticated;


--
-- Name: TABLE mensagens_ia; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.mensagens_ia TO authenticated;
GRANT ALL ON TABLE public.mensagens_ia TO service_role;


--
-- Name: TABLE meses; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.meses TO authenticated;
GRANT ALL ON TABLE public.meses TO service_role;


--
-- Name: TABLE metas; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.metas TO authenticated;
GRANT ALL ON TABLE public.metas TO service_role;


--
-- Name: TABLE negocio_agenda; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.negocio_agenda TO service_role;
GRANT SELECT,INSERT ON TABLE public.negocio_agenda TO authenticated;


--
-- Name: COLUMN negocio_agenda.cancelado; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(cancelado) ON TABLE public.negocio_agenda TO authenticated;


--
-- Name: TABLE negocio_equipe; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.negocio_equipe TO service_role;
GRANT SELECT,INSERT ON TABLE public.negocio_equipe TO authenticated;


--
-- Name: TABLE negocio_servicos; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.negocio_servicos TO service_role;
GRANT SELECT ON TABLE public.negocio_servicos TO authenticated;


--
-- Name: TABLE notificacoes; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.notificacoes TO authenticated;
GRANT ALL ON TABLE public.notificacoes TO service_role;


--
-- Name: TABLE orcamentos; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.orcamentos TO authenticated;
GRANT ALL ON TABLE public.orcamentos TO service_role;


--
-- Name: TABLE pagamentos; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,MAINTAIN ON TABLE public.pagamentos TO authenticated;
GRANT ALL ON TABLE public.pagamentos TO service_role;


--
-- Name: TABLE patrimonio_itens; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.patrimonio_itens TO authenticated;
GRANT ALL ON TABLE public.patrimonio_itens TO service_role;


--
-- Name: TABLE patrimonio_snapshots; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.patrimonio_snapshots TO authenticated;
GRANT ALL ON TABLE public.patrimonio_snapshots TO service_role;


--
-- Name: TABLE perfis; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.perfis TO authenticated;
GRANT ALL ON TABLE public.perfis TO service_role;


--
-- Name: TABLE planos; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.planos TO authenticated;
GRANT ALL ON TABLE public.planos TO service_role;


--
-- Name: TABLE recorrencias; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.recorrencias TO authenticated;
GRANT ALL ON TABLE public.recorrencias TO service_role;


--
-- Name: TABLE regras_categorizacao; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.regras_categorizacao TO authenticated;
GRANT ALL ON TABLE public.regras_categorizacao TO service_role;


--
-- Name: TABLE sugestoes; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.sugestoes TO authenticated;
GRANT ALL ON TABLE public.sugestoes TO service_role;


--
-- Name: TABLE tags; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.tags TO authenticated;
GRANT ALL ON TABLE public.tags TO service_role;


--
-- Name: TABLE tamandua_preferencias; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.tamandua_preferencias TO authenticated;
GRANT ALL ON TABLE public.tamandua_preferencias TO service_role;


--
-- Name: TABLE v_cartoes_mes; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.v_cartoes_mes TO authenticated;
GRANT ALL ON TABLE public.v_cartoes_mes TO service_role;


--
-- Name: TABLE v_resumo_mes; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.v_resumo_mes TO authenticated;
GRANT ALL ON TABLE public.v_resumo_mes TO service_role;


--
-- Name: TABLE v_fluxo_anual; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.v_fluxo_anual TO authenticated;
GRANT ALL ON TABLE public.v_fluxo_anual TO service_role;


--
-- Name: TABLE v_gastos_categoria; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.v_gastos_categoria TO authenticated;
GRANT ALL ON TABLE public.v_gastos_categoria TO service_role;


--
-- Name: TABLE v_resumo_anual; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.v_resumo_anual TO authenticated;
GRANT ALL ON TABLE public.v_resumo_anual TO service_role;


--
-- Name: TABLE v_meta_cartao; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.v_meta_cartao TO authenticated;
GRANT ALL ON TABLE public.v_meta_cartao TO service_role;


--
-- Name: TABLE v_orcamento_mes; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.v_orcamento_mes TO authenticated;
GRANT ALL ON TABLE public.v_orcamento_mes TO service_role;


--
-- Name: TABLE v_saldo_contas; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.v_saldo_contas TO authenticated;
GRANT ALL ON TABLE public.v_saldo_contas TO service_role;


--
-- Name: TABLE v_patrimonio; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.v_patrimonio TO authenticated;
GRANT ALL ON TABLE public.v_patrimonio TO service_role;


--
-- Name: TABLE v_saldo_membros; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLE public.v_saldo_membros TO authenticated;
GRANT ALL ON TABLE public.v_saldo_membros TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT SELECT,INSERT,DELETE,MAINTAIN,UPDATE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO service_role;


--
-- PostgreSQL database dump complete
--

\unrestrict a7eONHXVhtIovAS1mi9xXymTOM2v25XR1W434XbPOtN7t9hrbjwEnnyECZPOFit

