-- Exported from production supabase_migrations (version 20261022015725). Do not edit by hand.


create or replace function eh_membro(fam uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from membros where familia_id = fam and usuario_id = auth.uid());
$$;

create or replace function pode_editar(fam uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from membros
    where familia_id = fam and usuario_id = auth.uid() and papel in ('dono','editor'));
$$;

create or replace function eh_dono(fam uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from membros
    where familia_id = fam and usuario_id = auth.uid() and papel = 'dono');
$$;

create or replace function trg_set_atualizado_em() returns trigger
language plpgsql as $$
begin new.atualizado_em := now(); return new; end $$;

do $do$
declare t text;
begin
  foreach t in array array['lancamentos','categorias','contas_cartoes','recorrencias',
                           'orcamentos','metas','dividas','patrimonio_itens']
  loop
    execute format('create trigger %I before update on %I for each row execute function trg_set_atualizado_em()',
                   'set_atualizado_' || t, t);
  end loop;
end $do$;

create or replace function handle_novo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into perfis (id, nome) values (new.id, coalesce(new.raw_user_meta_data->>'nome',''))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_novo_usuario();

create or replace function trg_auditoria() returns trigger
language plpgsql security definer set search_path = public as $$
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

do $do$
declare t text;
begin
  foreach t in array array['lancamentos','categorias','contas_cartoes','recorrencias',
                           'orcamentos','metas','dividas']
  loop
    execute format('create trigger %I after insert or update or delete on %I for each row execute function trg_auditoria()',
                   'auditoria_' || t, t);
  end loop;
end $do$;

create or replace function trg_bloqueia_mes_fechado() returns trigger
language plpgsql as $$
declare st text;
begin
  select status into st from meses where id = coalesce(new.mes_id, old.mes_id);
  if st = 'fechado' then raise exception 'mês fechado: reabra para editar'; end if;
  return coalesce(new, old);
end $$;
create trigger lancamentos_mes_fechado before insert or update or delete on lancamentos
  for each row execute function trg_bloqueia_mes_fechado();

create or replace function trg_categoriza() returns trigger
language plpgsql security definer set search_path = public as $$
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
create trigger lancamentos_categoriza before insert on lancamentos
  for each row execute function trg_categoriza();

create or replace function trg_membros_protege() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE'
     and (new.papel is distinct from old.papel or new.usuario_id is distinct from old.usuario_id)
     and not eh_dono(old.familia_id) then
    raise exception 'apenas o dono altera papéis';
  end if;
  if tg_op = 'DELETE' and old.papel = 'dono'
     and exists (select 1 from familias where id = old.familia_id)
     and (select count(*) from membros where familia_id = old.familia_id and papel = 'dono') <= 1 then
    raise exception 'a família precisa de ao menos um dono';
  end if;
  return coalesce(new, old);
end $$;
create trigger membros_protege before update or delete on membros
  for each row execute function trg_membros_protege();

create or replace function criar_familia(p_nome text) returns uuid
language plpgsql security definer set search_path = public as $$
declare fam uuid; ano_uuid uuid; m int;
begin
  if auth.uid() is null then raise exception 'não autenticado'; end if;

  insert into familias (nome, criado_por) values (p_nome, auth.uid()) returning id into fam;

  insert into membros (familia_id, usuario_id, nome, papel)
  select fam, auth.uid(), coalesce(nullif(nome,''),'Eu'), 'dono' from perfis where id = auth.uid();

  insert into anos (familia_id, ano) values (fam, extract(year from now())::int) returning id into ano_uuid;
  for m in 1..12 loop
    insert into meses (ano_id, familia_id, mes) values (ano_uuid, fam, m);
  end loop;

  insert into categorias (familia_id, nome, tipo, essencial, cor) values
    (fam,'Moradia','despesa',true,'#6366f1'),(fam,'Alimentação','despesa',true,'#22c55e'),
    (fam,'Transporte','despesa',true,'#f59e0b'),(fam,'Saúde','despesa',true,'#ef4444'),
    (fam,'Educação','despesa',true,'#3b82f6'),(fam,'Contas básicas','despesa',true,'#14b8a6'),
    (fam,'Cartão de crédito','despesa',false,'#a855f7'),(fam,'Lazer','despesa',false,'#ec4899'),
    (fam,'Assinaturas','despesa',false,'#f97316'),(fam,'Compras','despesa',false,'#eab308'),
    (fam,'Dívidas','despesa',false,'#dc2626'),(fam,'Outros','despesa',false,'#64748b'),
    (fam,'Salário','receita',false,'#16a34a'),(fam,'Renda extra','receita',false,'#0ea5e9');

  insert into categorias (familia_id, nome, tipo, essencial, parent_id)
  select fam, s.nome, 'despesa', p.essencial, p.id
  from (values
    ('Moradia','Aluguel/Financiamento'),('Moradia','Condomínio'),
    ('Alimentação','Supermercado'),('Alimentação','Restaurantes'),
    ('Transporte','Combustível'),('Transporte','Transporte público'),
    ('Contas básicas','Luz'),('Contas básicas','Água'),('Contas básicas','Internet'),
    ('Saúde','Plano de saúde'),('Saúde','Farmácia'),
    ('Assinaturas','Streaming'),('Lazer','Viagens')
  ) as s(pai, nome)
  join categorias p on p.familia_id = fam and p.nome = s.pai and p.parent_id is null and p.tipo = 'despesa';

  insert into contas_cartoes (familia_id, nome, tipo) values (fam, 'Carteira', 'dinheiro');
  return fam;
end $$;

create or replace function garantir_mes(p_fam uuid, p_ano int, p_mes int) returns uuid
language plpgsql security definer set search_path = public as $$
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

create or replace function fechar_mes(p_mes uuid) returns void
language plpgsql security definer set search_path = public as $$
declare fam uuid;
begin
  select familia_id into fam from meses where id = p_mes;
  if not pode_editar(fam) then raise exception 'sem permissão'; end if;
  update meses set status = 'fechado', fechado_em = now() where id = p_mes;
end $$;

create or replace function reabrir_mes(p_mes uuid) returns void
language plpgsql security definer set search_path = public as $$
declare fam uuid;
begin
  select familia_id into fam from meses where id = p_mes;
  if not eh_dono(fam) then raise exception 'apenas o dono reabre meses'; end if;
  update meses set status = 'aberto', fechado_em = null where id = p_mes;
end $$;

create or replace function fechar_ano(p_ano uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare fam uuid; ano_num int; novo uuid;
begin
  select familia_id, ano into fam, ano_num from anos where id = p_ano;
  if not eh_dono(fam) then raise exception 'apenas o dono fecha o ano'; end if;
  update meses set status = 'fechado', fechado_em = now() where ano_id = p_ano and status = 'aberto';
  update anos set status = 'fechado', fechado_em = now() where id = p_ano;
  perform garantir_mes(fam, ano_num + 1, 1);
  select id into novo from anos where familia_id = fam and ano = ano_num + 1;
  return novo;
end $$;

create or replace function pagar_todas_contas(p_mes uuid) returns int
language plpgsql security definer set search_path = public as $$
declare fam uuid; qtd int;
begin
  select familia_id into fam from meses where id = p_mes;
  if not pode_editar(fam) then raise exception 'sem permissão'; end if;
  update lancamentos set status = 'pago', data_pagamento = coalesce(data_pagamento, current_date)
   where mes_id = p_mes and tipo = 'despesa' and status <> 'pago';
  get diagnostics qtd = row_count;
  return qtd;
end $$;

create or replace function apagar_mes(p_mes uuid) returns int
language plpgsql security definer set search_path = public as $$
declare fam uuid; qtd int;
begin
  select familia_id into fam from meses where id = p_mes;
  if not pode_editar(fam) then raise exception 'sem permissão'; end if;
  delete from sugestoes where mes_id = p_mes;
  delete from lancamentos where mes_id = p_mes;
  get diagnostics qtd = row_count;
  return qtd;
end $$;

create or replace function apagar_todos_meses(p_ano uuid) returns int
language plpgsql security definer set search_path = public as $$
declare fam uuid; qtd int := 0; r record; n int;
begin
  select familia_id into fam from anos where id = p_ano;
  if not eh_dono(fam) then raise exception 'apenas o dono apaga todos os meses'; end if;
  for r in select id from meses where ano_id = p_ano loop
    n := apagar_mes(r.id);
    qtd := qtd + n;
  end loop;
  return qtd;
end $$;

create or replace function gerar_recorrencias(p_mes uuid) returns int
language plpgsql security definer set search_path = public as $$
declare fam uuid; v_ano int; v_mes int; ini date; fim date; qtd int;
begin
  select m.familia_id, a.ano, m.mes into fam, v_ano, v_mes
    from meses m join anos a on a.id = m.ano_id where m.id = p_mes;
  if not pode_editar(fam) then raise exception 'sem permissão'; end if;
  ini := make_date(v_ano, v_mes, 1);
  fim := (ini + interval '1 month')::date - 1;

  insert into lancamentos (familia_id, mes_id, membro_id, categoria_id, conta_id, tipo, descricao, valor,
                           data_vencimento, status, recorrencia_id, recorrente, origem, criado_por)
  select r.familia_id, p_mes, r.membro_id, r.categoria_id, r.conta_id, r.tipo, r.descricao, r.valor,
         make_date(v_ano, v_mes, least(r.dia_mes, extract(day from fim)::int)),
         'pendente', r.id, true, 'recorrencia', auth.uid()
  from recorrencias r
  where r.familia_id = fam and r.ativa
    and r.data_inicio <= fim and (r.data_fim is null or r.data_fim >= ini)
    and (((v_ano*12 + v_mes) - (extract(year from r.data_inicio)::int*12 + extract(month from r.data_inicio)::int))
         % case r.frequencia when 'mensal' then 1 when 'bimestral' then 2
                             when 'trimestral' then 3 when 'semestral' then 6 else 12 end) = 0
    and not exists (select 1 from lancamentos x where x.mes_id = p_mes and x.recorrencia_id = r.id);
  get diagnostics qtd = row_count;
  return qtd;
end $$;

create or replace function criar_parcelado(
  p_mes uuid, p_descricao text, p_valor_parcela numeric, p_total int,
  p_categoria uuid default null, p_conta uuid default null, p_membro uuid default null, p_dia int default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare fam uuid; v_ano int; v_mes int; grp uuid := gen_random_uuid();
        i int; t int; ty int; tm int; mid uuid; ultimo int; venc date;
begin
  select m.familia_id, a.ano, m.mes into fam, v_ano, v_mes
    from meses m join anos a on a.id = m.ano_id where m.id = p_mes;
  if not pode_editar(fam) then raise exception 'sem permissão'; end if;
  for i in 1..p_total loop
    t := (v_ano*12 + v_mes - 1) + (i - 1);
    ty := t / 12; tm := t % 12 + 1;
    mid := garantir_mes(fam, ty, tm);
    ultimo := extract(day from ((make_date(ty, tm, 1) + interval '1 month')::date - 1))::int;
    venc := make_date(ty, tm, least(coalesce(p_dia, extract(day from current_date)::int), ultimo));
    insert into lancamentos (familia_id, mes_id, membro_id, categoria_id, conta_id, tipo, descricao, valor,
                             data_vencimento, parcela_atual, parcelas_total, grupo_parcelas, origem, criado_por)
    values (fam, mid, p_membro, p_categoria, p_conta, 'despesa', p_descricao, p_valor_parcela,
            venc, i, p_total, grp, 'parcelamento', auth.uid());
  end loop;
  return grp;
end $$;

create or replace function confirmar_importacao(p_importacao uuid, p_mes uuid) returns int
language plpgsql security definer set search_path = public as $$
declare imp importacoes; item jsonb; qtd int := 0; tp text;
begin
  select * into imp from importacoes where id = p_importacao;
  if not found or not pode_editar(imp.familia_id) then raise exception 'sem permissão'; end if;
  if imp.status = 'confirmada' then raise exception 'importação já confirmada'; end if;
  for item in select jsonb_array_elements(imp.itens_extraidos) loop
    tp := coalesce(item->>'tipo', 'despesa');
    insert into lancamentos (familia_id, mes_id, tipo, descricao, valor, data_vencimento, categoria_id,
                             origem, importacao_id, criado_por)
    values (imp.familia_id, p_mes, tp, item->>'descricao', (item->>'valor')::numeric,
            nullif(item->>'data','')::date,
            (select id from categorias where familia_id = imp.familia_id and tipo = tp
               and lower(nome) = lower(item->>'categoria') limit 1),
            'importacao_foto', imp.id, auth.uid());
    qtd := qtd + 1;
  end loop;
  update importacoes set status = 'confirmada', mes_id = p_mes where id = p_importacao;
  return qtd;
end $$;

create or replace function dividir_lancamento(p_lanc uuid, p_modo text, p_valores jsonb default null)
returns void
language plpgsql security definer set search_path = public as $$
declare l lancamentos; total_renda numeric; n int; resto numeric; r record; v numeric; i int := 0; soma numeric := 0;
begin
  select * into l from lancamentos where id = p_lanc;
  if not found or not pode_editar(l.familia_id) then raise exception 'sem permissão'; end if;
  select count(*), coalesce(sum(renda_mensal),0) into n, total_renda from membros where familia_id = l.familia_id;
  delete from lancamento_divisoes where lancamento_id = p_lanc;
  resto := l.valor;
  for r in select * from membros where familia_id = l.familia_id order by criado_em, id loop
    i := i + 1;
    if p_modo = 'fixo' then
      v := coalesce((p_valores->>(r.id::text))::numeric, 0);
    elsif p_modo = 'proporcional' and total_renda > 0 then
      v := round(l.valor * coalesce(r.renda_mensal,0) / total_renda, 2);
    else
      v := round(l.valor / n, 2);
    end if;
    if i = n and p_modo <> 'fixo' then v := resto; end if;
    resto := resto - v; soma := soma + v;
    insert into lancamento_divisoes (familia_id, lancamento_id, membro_id, valor)
    values (l.familia_id, p_lanc, r.id, v);
  end loop;
  if p_modo = 'fixo' and soma <> l.valor then raise exception 'os valores fixos não somam o total do lançamento'; end if;
end $$;

create or replace function criar_convite(p_familia uuid, p_papel text default 'editor', p_email text default null)
returns text
language plpgsql security definer set search_path = public as $$
declare cod text := upper(substr(replace(gen_random_uuid()::text,'-',''),1,8));
begin
  if not pode_editar(p_familia) then raise exception 'sem permissão'; end if;
  insert into convites (familia_id, codigo, papel, email, criado_por)
  values (p_familia, cod, p_papel, p_email, auth.uid());
  return cod;
end $$;

create or replace function aceitar_convite(p_codigo text) returns uuid
language plpgsql security definer set search_path = public as $$
declare c convites;
begin
  if auth.uid() is null then raise exception 'não autenticado'; end if;
  select * into c from convites where codigo = upper(p_codigo) and usado_por is null and expira_em > now();
  if not found then raise exception 'convite inválido ou expirado'; end if;
  if exists (select 1 from membros where familia_id = c.familia_id and usuario_id = auth.uid()) then
    return c.familia_id;
  end if;
  insert into membros (familia_id, usuario_id, nome, papel)
  select c.familia_id, auth.uid(), coalesce(nullif(nome,''),'Membro'), c.papel from perfis where id = auth.uid();
  update convites set usado_por = auth.uid() where id = c.id;
  return c.familia_id;
end $$;

create or replace function exportar_familia(p_familia uuid, p_ano int) returns text
language plpgsql security definer set search_path = public as $$
declare cod text := upper(substr(replace(gen_random_uuid()::text,'-',''),1,10)); dados jsonb;
begin
  if not eh_membro(p_familia) then raise exception 'sem permissão'; end if;
  select jsonb_build_object(
    'ano', p_ano,
    'categorias', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from categorias c where c.familia_id = p_familia),
    'contas', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from contas_cartoes c where c.familia_id = p_familia),
    'membros', (select coalesce(jsonb_agg(jsonb_build_object('nome', m.nome, 'renda_mensal', m.renda_mensal)), '[]')
                from membros m where m.familia_id = p_familia),
    'lancamentos', (select coalesce(jsonb_agg(to_jsonb(l)), '[]') from lancamentos l
                    join meses me on me.id = l.mes_id join anos a on a.id = me.ano_id
                    where l.familia_id = p_familia and a.ano = p_ano)
  ) into dados;
  insert into exportacoes (familia_id, codigo, dados, criado_por) values (p_familia, cod, dados, auth.uid());
  return cod;
end $$;

create or replace function ler_exportacao(p_codigo text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d jsonb;
begin
  if auth.uid() is null then raise exception 'não autenticado'; end if;
  select dados into d from exportacoes where codigo = upper(p_codigo) and expira_em > now();
  if d is null then raise exception 'código inválido ou expirado'; end if;
  return d;
end $$;

create or replace function desfazer(p_hist bigint) returns void
language plpgsql security definer set search_path = public as $$
declare h historico; r lancamentos;
begin
  select * into h from historico where id = p_hist and tabela = 'lancamentos';
  if not found or not pode_editar(h.familia_id) then raise exception 'sem permissão ou registro inválido'; end if;
  if h.acao = 'INSERT' then
    delete from lancamentos where id = h.registro_id;
  elsif h.acao = 'DELETE' then
    insert into lancamentos select * from jsonb_populate_record(null::lancamentos, h.dados_antes);
  else
    r := jsonb_populate_record(null::lancamentos, h.dados_antes);
    update lancamentos set membro_id = r.membro_id, categoria_id = r.categoria_id, conta_id = r.conta_id,
      conta_destino_id = r.conta_destino_id, tipo = r.tipo, descricao = r.descricao, valor = r.valor,
      valor_previsto = r.valor_previsto, data_vencimento = r.data_vencimento,
      data_pagamento = r.data_pagamento, status = r.status, observacao = r.observacao
    where id = h.registro_id;
  end if;
end $$;

create or replace function copiar_orcamento(p_de uuid, p_para uuid) returns int
language plpgsql security definer set search_path = public as $$
declare fam uuid; qtd int;
begin
  select familia_id into fam from meses where id = p_para;
  if not pode_editar(fam) then raise exception 'sem permissão'; end if;
  insert into orcamentos (familia_id, mes_id, categoria_id, valor_planejado)
  select familia_id, p_para, categoria_id, valor_planejado from orcamentos where mes_id = p_de
  on conflict (mes_id, categoria_id) do update set valor_planejado = excluded.valor_planejado;
  get diagnostics qtd = row_count;
  return qtd;
end $$;

create or replace function plano_quitacao(p_familia uuid, p_metodo text default 'avalanche')
returns table (ordem int, divida_id uuid, nome text, saldo_devedor numeric, taxa_juros_mensal numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not eh_membro(p_familia) then raise exception 'sem permissão'; end if;
  return query
    select (row_number() over (order by
              case when p_metodo = 'avalanche' then d.taxa_juros_mensal end desc nulls last,
              case when p_metodo <> 'avalanche' then d.saldo_devedor end asc nulls last))::int,
           d.id, d.nome, d.saldo_devedor, d.taxa_juros_mensal
    from dividas d where d.familia_id = p_familia and d.ativa;
end $$;

create or replace function registrar_patrimonio(p_familia uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a numeric; p numeric;
begin
  if not pode_editar(p_familia) then raise exception 'sem permissão'; end if;
  select ativos, passivos into a, p from v_patrimonio where familia_id = p_familia;
  insert into patrimonio_snapshots (familia_id, ativos, passivos, liquido)
  values (p_familia, coalesce(a,0), coalesce(p,0), coalesce(a,0) - coalesce(p,0))
  on conflict (familia_id, data) do update
    set ativos = excluded.ativos, passivos = excluded.passivos, liquido = excluded.liquido;
end $$;

create or replace function gerar_lembretes(p_familia uuid) returns int
language plpgsql security definer set search_path = public as $$
declare qtd int := 0; n int;
begin
  if not eh_membro(p_familia) then raise exception 'sem permissão'; end if;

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
end $$;

create or replace function gerar_checape(p_mes uuid) returns int
language plpgsql security definer set search_path = public as $$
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
  select coalesce(sum(l.valor),0) into cartao from lancamentos l join contas_cartoes c on c.id = l.conta_id
    where l.mes_id = p_mes and l.tipo = 'despesa' and c.tipo = 'cartao';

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

create or replace function aceitar_sugestao(p_sug uuid) returns void
language plpgsql security definer set search_path = public as $$
declare s sugestoes;
begin
  select * into s from sugestoes where id = p_sug;
  if not found or not pode_editar(s.familia_id) then raise exception 'sem permissão'; end if;
  if s.tipo = 'corte' and s.categoria_id is not null and s.base_calculo ? 'total_categoria' then
    update categorias set meta_mensal = (s.base_calculo->>'total_categoria')::numeric - coalesce(s.economia_estimada,0)
     where id = s.categoria_id;
  end if;
  update sugestoes set status = 'aceita' where id = p_sug;
end $$;
