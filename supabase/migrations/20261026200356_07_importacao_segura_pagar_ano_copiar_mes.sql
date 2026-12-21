-- Exported from production supabase_migrations (version 20261026200356). Do not edit by hand.


-- Importação atômica e sem duplicar: cliques repetidos viram uma única importação
create or replace function importar_itens(p_mes uuid, p_itens jsonb, p_modo text default 'mesclar')
returns jsonb language plpgsql security definer set search_path = public as $$
declare fam uuid; st text; ins int := 0; total int;
begin
  select familia_id, status into fam, st from meses where id = p_mes;
  if fam is null or not pode_editar(fam) then raise exception 'sem permissão'; end if;
  if st = 'fechado' then raise exception 'mês fechado: reabra para importar'; end if;
  perform pg_advisory_xact_lock(hashtext(p_mes::text));
  total := jsonb_array_length(p_itens);
  if p_modo = 'substituir' then delete from lancamentos where mes_id = p_mes; end if;

  with novos as (
    select e->>'tipo' as tipo, e->>'descricao' as descricao, (e->>'valor')::numeric as valor,
           nullif(e->>'categoria_id','')::uuid as categoria_id, nullif(e->>'parcela_atual','')::int as pa,
           nullif(e->>'parcelas_total','')::int as pt, nullif(e->>'observacao','') as obs, ord,
           row_number() over (partition by e->>'tipo', e->>'descricao', (e->>'valor')::numeric order by ord) as rn
    from jsonb_array_elements(p_itens) with ordinality t(e, ord)),
  ex as (select tipo, descricao, valor, count(*) as c from lancamentos where mes_id = p_mes group by 1,2,3)
  insert into lancamentos (familia_id, mes_id, tipo, descricao, valor, categoria_id, parcela_atual, parcelas_total,
                           observacao, status, origem, criado_por)
  select fam, p_mes, n.tipo, n.descricao, n.valor, n.categoria_id, n.pa, n.pt, n.obs, 'pendente', 'importacao_arquivo', auth.uid()
  from novos n left join ex on ex.tipo = n.tipo and ex.descricao = n.descricao and ex.valor = n.valor
  where n.rn > coalesce(ex.c, 0) order by n.ord;
  get diagnostics ins = row_count;
  return jsonb_build_object('inseridos', ins, 'ja_existiam', total - ins);
end $$;

-- Pagar tudo do ano (só meses abertos)
create or replace function pagar_todo_ano(p_ano uuid) returns int
language plpgsql security definer set search_path = public as $$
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

-- Começar o mês a partir do anterior (como o pai copia a aba): parcelas avançam, finalizadas não voltam
create or replace function copiar_mes_anterior(p_mes uuid, p_cartoes boolean default false) returns int
language plpgsql security definer set search_path = public as $$
declare fam uuid; v_ano int; v_mes int; st text; prev uuid; qtd int;
begin
  select m.familia_id, a.ano, m.mes, m.status into fam, v_ano, v_mes, st
    from meses m join anos a on a.id = m.ano_id where m.id = p_mes;
  if not pode_editar(fam) then raise exception 'sem permissão'; end if;
  if st = 'fechado' then raise exception 'mês fechado: reabra para editar'; end if;
  select m2.id into prev from meses m2 join anos a2 on a2.id = m2.ano_id
   where m2.familia_id = fam and a2.ano*12 + m2.mes = v_ano*12 + v_mes - 1;
  if prev is null then raise exception 'não existe um mês anterior para copiar'; end if;
  perform pg_advisory_xact_lock(hashtext(p_mes::text));
  insert into lancamentos (familia_id, mes_id, membro_id, categoria_id, conta_id, tipo, descricao, valor,
                           data_vencimento, status, parcela_atual, parcelas_total, grupo_parcelas, observacao, origem, criado_por)
  select l.familia_id, p_mes, l.membro_id, l.categoria_id, l.conta_id, l.tipo, l.descricao, l.valor,
         case when l.data_vencimento is not null then (l.data_vencimento + interval '1 month')::date end,
         'pendente', case when l.parcelas_total is not null then coalesce(l.parcela_atual,0) + 1 end,
         l.parcelas_total, l.grupo_parcelas, l.observacao, 'recorrencia', auth.uid()
  from lancamentos l left join categorias c on c.id = l.categoria_id
  where l.mes_id = prev and l.tipo <> 'transferencia'
    and (l.parcelas_total is null or coalesce(l.parcela_atual,1) < l.parcelas_total)
    and (p_cartoes or coalesce(c.grupo,'') <> 'cartoes')
    and not exists (select 1 from lancamentos x where x.mes_id = p_mes and x.tipo = l.tipo and lower(x.descricao) = lower(l.descricao));
  get diagnostics qtd = row_count;
  return qtd;
end $$;

revoke execute on function importar_itens(uuid, jsonb, text), pagar_todo_ano(uuid), copiar_mes_anterior(uuid, boolean) from public, anon;
grant execute on function importar_itens(uuid, jsonb, text), pagar_todo_ano(uuid), copiar_mes_anterior(uuid, boolean) to authenticated;
