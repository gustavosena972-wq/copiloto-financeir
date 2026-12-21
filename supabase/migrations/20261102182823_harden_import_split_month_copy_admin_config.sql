-- Exported from production supabase_migrations (version 20261102182823). Do not edit by hand.


create or replace function public.confirmar_importacao(p_importacao uuid, p_mes uuid)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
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
$function$;

create or replace function public.copiar_mes_anterior(p_mes uuid, p_cartoes boolean default false)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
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
$function$;

create or replace function public.dividir_lancamento(p_lanc uuid, p_modo text, p_valores jsonb default null::jsonb)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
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
  if st is distinct from 'aberto' then raise exception 'mês fechado: reabra antes de dividir'; end if;
  if p_modo not in ('fixo','proporcional','igual') then raise exception 'modo de divisão inválido'; end if;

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
$function$;

create or replace function public.admin_salvar_config(p_itens jsonb)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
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
$function$;
