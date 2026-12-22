-- Família: contas que só a pessoa vê, tirar alguém e levar o que é particular ao sair.
-- Uma conta é particular quando particular_de está preenchido; tudo o que foi anotado nela também é.

alter table public.contas_cartoes
  add column if not exists particular_de uuid references public.perfis(id) on delete cascade;
create index if not exists ix_contas_cartoes_particular_de on public.contas_cartoes (particular_de) where particular_de is not null;

-- Contas particulares das outras pessoas da minha família.
create or replace function private.contas_ocultas()
returns setof uuid language sql stable security definer
set search_path to 'pg_catalog', 'public', 'private', 'pg_temp'
as $$
  select c.id from public.contas_cartoes c
    join public.membros m on m.familia_id = c.familia_id and m.usuario_id = auth.uid()
   where c.particular_de is not null and c.particular_de <> auth.uid();
$$;
revoke all on function private.contas_ocultas() from public;
grant execute on function private.contas_ocultas() to authenticated;

-- Uma transferência entre uma conta da família e uma particular continua visível, para o saldo da família fechar.
drop policy if exists contas_cartoes_particular on public.contas_cartoes;
create policy contas_cartoes_particular on public.contas_cartoes as restrictive for all to authenticated
  using (particular_de is null or particular_de = (select auth.uid()))
  with check (particular_de is null or particular_de = (select auth.uid()));

drop policy if exists lancamentos_particular on public.lancamentos;
create policy lancamentos_particular on public.lancamentos as restrictive for all to authenticated
  using (coalesce(not (conta_id = any (array(select private.contas_ocultas()))
    and (conta_destino_id is null or conta_destino_id = any (array(select private.contas_ocultas())))), true))
  with check (coalesce(not (conta_id = any (array(select private.contas_ocultas()))
    and (conta_destino_id is null or conta_destino_id = any (array(select private.contas_ocultas())))), true));

drop policy if exists recorrencias_particular on public.recorrencias;
create policy recorrencias_particular on public.recorrencias as restrictive for all to authenticated
  using (coalesce(not (conta_id = any (array(select private.contas_ocultas()))), true))
  with check (coalesce(not (conta_id = any (array(select private.contas_ocultas()))), true));

drop policy if exists lancamento_tags_particular on public.lancamento_tags;
create policy lancamento_tags_particular on public.lancamento_tags as restrictive for all to authenticated
  using (exists (select 1 from public.lancamentos l where l.id = lancamento_id))
  with check (exists (select 1 from public.lancamentos l where l.id = lancamento_id));

drop policy if exists lancamento_divisoes_particular on public.lancamento_divisoes;
create policy lancamento_divisoes_particular on public.lancamento_divisoes as restrictive for all to authenticated
  using (exists (select 1 from public.lancamentos l where l.id = lancamento_id))
  with check (exists (select 1 from public.lancamentos l where l.id = lancamento_id));

-- Estas funções rodavam acima das regras das tabelas. Agora obedecem a elas: cada pessoa só mexe no que vê.
alter function private.apagar_mes(uuid) security invoker;
alter function private.apagar_todos_meses(uuid) security invoker;
alter function private.copiar_mes_anterior(uuid, boolean) security invoker;
alter function private.fechar_ano(uuid) security invoker;
alter function private.pagar_todas_contas(uuid) security invoker;
alter function private.pagar_todo_ano(uuid) security invoker;
alter function private.salvar_valores_lancamentos(uuid, uuid, jsonb) security invoker;
alter function private.importar_itens(uuid, jsonb, text) security invoker;
alter function private.gerar_recorrencias(uuid) security invoker;

-- Avisos e análises que a família inteira lê usam só o que é da família.
create or replace view private.lancamentos_comuns as
  select l.* from public.lancamentos l
   where not (exists (select 1 from public.contas_cartoes c where c.id = l.conta_id and c.particular_de is not null)
     and (l.conta_destino_id is null
       or exists (select 1 from public.contas_cartoes d where d.id = l.conta_destino_id and d.particular_de is not null)));
revoke all on private.lancamentos_comuns from public, anon, authenticated;

do $$
declare f regprocedure; antes text; depois text;
begin
  foreach f in array array['private.gerar_checape(uuid)', 'private.gerar_alertas_tendencia(uuid)',
      'private.gerar_lembretes(uuid)', 'private.gerar_lembretes_interno(uuid)']::regprocedure[] loop
    antes := pg_get_functiondef(f);
    depois := regexp_replace(antes, '\m(from|join)(\s+)(public\.)?lancamentos\M', '\1\2private.lancamentos_comuns', 'gi');
    if depois = antes and antes !~ 'lancamentos_comuns' then raise exception 'nada para trocar em %', f; end if;
    execute depois;
  end loop;

  antes := pg_get_functiondef('private.exportar_tudo(uuid)'::regprocedure);
  if antes !~ 'contas_ocultas' then
    depois := regexp_replace(antes, '(FROM public\.contas_cartoes x\s+WHERE x\.familia_id = p_familia)',
      '\1 AND x.id <> ALL (ARRAY(SELECT private.contas_ocultas()))');
    depois := regexp_replace(depois, '(FROM public\.recorrencias x\s+WHERE x\.familia_id = p_familia)',
      '\1 AND coalesce(x.conta_id <> ALL (ARRAY(SELECT private.contas_ocultas())), true)');
    depois := regexp_replace(depois, '(FROM public\.lancamentos x\s+WHERE x\.familia_id = p_familia)',
      '\1 AND x.id <> ALL (ARRAY(SELECT private.lancamentos_ocultos()))');
    depois := regexp_replace(depois, '(FROM public\.(lancamento_tags|lancamento_divisoes) x\s+WHERE x\.familia_id = p_familia)',
      '\1 AND x.lancamento_id <> ALL (ARRAY(SELECT private.lancamentos_ocultos()))', 'g');
    if (select count(*) from regexp_matches(depois, '(contas_ocultas|lancamentos_ocultos)', 'g')) <> 5 then
      raise exception 'exportar_tudo mudou; confira a troca';
    end if;
    execute depois;
  end if;
end $$;

create or replace function private.lancamentos_ocultos()
returns setof uuid language sql stable security definer
set search_path to 'pg_catalog', 'public', 'private', 'pg_temp'
as $$
  select l.id from public.lancamentos l
   where l.conta_id in (select private.contas_ocultas())
     and (l.conta_destino_id is null or l.conta_destino_id in (select private.contas_ocultas()));
$$;
revoke all on function private.lancamentos_ocultos() from public;

-- O histórico de alterações é lido por toda a família, então o que é particular não entra nele.
create or replace function public.trg_auditoria()
returns trigger language plpgsql security definer
set search_path to 'pg_catalog', 'public', 'private', 'pg_temp'
as $$
declare j jsonb; fam uuid; oculto boolean := false;
begin
  j := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  fam := (j->>'familia_id')::uuid;
  if tg_table_name = 'contas_cartoes' then
    oculto := j->>'particular_de' is not null;
  elsif tg_table_name in ('lancamentos', 'recorrencias') and j->>'conta_id' is not null then
    oculto := exists (select 1 from contas_cartoes c where c.id = (j->>'conta_id')::uuid and c.particular_de is not null)
      and (j->>'conta_destino_id' is null
        or exists (select 1 from contas_cartoes c where c.id = (j->>'conta_destino_id')::uuid and c.particular_de is not null));
  end if;
  if oculto then
    if tg_op <> 'DELETE' then
      delete from historico where familia_id = fam and tabela = tg_table_name and registro_id = (j->>'id')::uuid;
    end if;
    return null;
  end if;
  insert into historico (familia_id, tabela, registro_id, acao, dados_antes, dados_depois, usuario_id)
  values (fam, tg_table_name, (j->>'id')::uuid, tg_op,
          case when tg_op = 'DELETE' then to_jsonb(old)
               when tg_op = 'UPDATE' and not private.era_particular(tg_table_name, to_jsonb(old)) then to_jsonb(old) end,
          case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end,
          auth.uid());
  return null;
end $$;

create or replace function private.era_particular(p_tabela text, p_linha jsonb)
returns boolean language sql stable security definer
set search_path to 'pg_catalog', 'public', 'private', 'pg_temp'
as $$
  select case when p_tabela = 'contas_cartoes' then p_linha->>'particular_de' is not null
    when p_tabela in ('lancamentos', 'recorrencias') then exists (
      select 1 from public.contas_cartoes c where c.id = (p_linha->>'conta_id')::uuid and c.particular_de is not null)
    else false end;
$$;
revoke all on function private.era_particular(text, jsonb) from public;

-- Regras para marcar e desmarcar.
create or replace function private.conta_particular_regras()
returns trigger language plpgsql security definer
set search_path to 'pg_catalog', 'public', 'private', 'pg_temp'
as $$
begin
  if auth.uid() is null or current_setting('zelo.mudanca', true) = '1' then return new; end if;
  if tg_op = 'UPDATE' and new.particular_de is not distinct from old.particular_de then return new; end if;
  if new.particular_de is null then return new; end if;
  if new.particular_de <> auth.uid() then
    raise exception 'Só você pode deixar uma conta particular para você.';
  end if;
  if tg_op = 'UPDATE' and exists (
    select 1 from lancamentos l where (l.conta_id = new.id or l.conta_destino_id = new.id)
       and l.criado_por is not null and l.criado_por <> auth.uid()) then
    raise exception 'Outra pessoa da família já anotou nesta conta. Crie uma conta nova para usar só você.';
  end if;
  return new;
end $$;
revoke all on function private.conta_particular_regras() from public;
drop trigger if exists conta_particular_regras on public.contas_cartoes;
create trigger conta_particular_regras before insert or update on public.contas_cartoes
  for each row execute function private.conta_particular_regras();

-- Ao virar particular, some também dos registros que a família já podia ler.
create or replace function private.conta_particular_limpa()
returns trigger language plpgsql security definer
set search_path to 'pg_catalog', 'public', 'private', 'pg_temp'
as $$
begin
  delete from historico h where h.familia_id = new.familia_id and (
    (h.tabela = 'contas_cartoes' and h.registro_id = new.id)
    or (h.tabela in ('lancamentos', 'recorrencias')
      and (h.dados_antes->>'conta_id' = new.id::text or h.dados_depois->>'conta_id' = new.id::text)));
  delete from notificacoes n where n.familia_id = new.familia_id and n.usuario_id <> new.particular_de
    and split_part(n.chave, ':', 2) in (select l.id::text from lancamentos l where l.conta_id = new.id);
  return null;
end $$;
revoke all on function private.conta_particular_limpa() from public;
drop trigger if exists conta_particular_limpa on public.contas_cartoes;
create trigger conta_particular_limpa after update of particular_de on public.contas_cartoes
  for each row when (new.particular_de is not null and old.particular_de is null)
  execute function private.conta_particular_limpa();

-- As mudanças abaixo valem também para meses fechados; só as funções deste arquivo ligam este sinal.
create or replace function public.trg_bloqueia_mes_fechado()
returns trigger language plpgsql
set search_path to 'pg_catalog', 'public', 'private', 'pg_temp'
as $$
declare st text;
begin
  if current_setting('zelo.mudanca', true) = '1' then return coalesce(new, old); end if;
  select status into st from meses where id = coalesce(new.mes_id, old.mes_id);
  if st = 'fechado' then raise exception 'mês fechado: reabra para editar'; end if;
  return coalesce(new, old);
end $$;

-- Apagar uma conta particular apaga o que há nela. Sem isto, os gastos ficariam sem conta e apareceriam para a família.
create or replace function private.conta_particular_apaga()
returns trigger language plpgsql security definer
set search_path to 'pg_catalog', 'public', 'private', 'pg_temp'
as $$
begin
  perform set_config('zelo.mudanca', '1', true);
  delete from recorrencias where conta_id = old.id;
  delete from lancamentos l where l.conta_id = old.id and (l.conta_destino_id is null or exists (
    select 1 from contas_cartoes c where c.id = l.conta_destino_id and c.particular_de is not null));
  perform set_config('zelo.mudanca', '', true);
  return old;
end $$;
revoke all on function private.conta_particular_apaga() from public;
drop trigger if exists conta_particular_apaga on public.contas_cartoes;
create trigger conta_particular_apaga before delete on public.contas_cartoes
  for each row when (old.particular_de is not null) execute function private.conta_particular_apaga();

-- Quem entra em outra família (ou volta a usar só para si) leva as contas particulares que tinha.
create or replace function private.levar_particulares()
returns trigger language plpgsql security definer
set search_path to 'pg_catalog', 'public', 'private', 'pg_temp'
as $$
declare contas uuid[]; r record; v_ano uuid;
begin
  select array_agg(id) into contas from contas_cartoes where particular_de = new.usuario_id and familia_id <> new.familia_id;
  if contas is null then return null; end if;
  perform set_config('zelo.mudanca', '1', true);

  -- Transferências com contas da família ficam lá; o saldo da conta particular guarda o efeito delas.
  update contas_cartoes c set saldo_inicial = c.saldo_inicial
    + coalesce((select sum(l.valor) from lancamentos l where l.conta_destino_id = c.id and l.tipo = 'transferencia'
        and l.status = 'pago' and not coalesce(l.conta_id = any (contas), false)), 0)
    - coalesce((select sum(l.valor) from lancamentos l where l.conta_id = c.id and l.tipo = 'transferencia'
        and l.status = 'pago' and l.conta_destino_id is not null and l.conta_destino_id <> all (contas)), 0)
   where c.id = any (contas);
  update lancamentos set conta_destino_id = null
   where conta_destino_id = any (contas) and not coalesce(conta_id = any (contas), false);
  update lancamentos set conta_id = null
   where conta_id = any (contas) and conta_destino_id is not null and conta_destino_id <> all (contas);

  for r in select distinct a.ano from lancamentos l join meses m on m.id = l.mes_id join anos a on a.id = m.ano_id
            where l.conta_id = any (contas) loop
    insert into anos (familia_id, ano) values (new.familia_id, r.ano) on conflict do nothing;
    select id into v_ano from anos where familia_id = new.familia_id and ano = r.ano;
    insert into meses (ano_id, familia_id, mes) select v_ano, new.familia_id, g from generate_series(1, 12) g on conflict do nothing;
  end loop;

  insert into categorias (familia_id, nome, tipo, essencial, cor, icone, grupo)
  select distinct on (c.nome, c.tipo) new.familia_id, c.nome, c.tipo, c.essencial, c.cor, c.icone, c.grupo from categorias c
   where c.id in (select categoria_id from lancamentos where conta_id = any (contas)
                  union select categoria_id from recorrencias where conta_id = any (contas))
     and not exists (select 1 from categorias n where n.familia_id = new.familia_id and n.nome = c.nome and n.tipo = c.tipo);
  insert into tags (familia_id, nome)
  select distinct new.familia_id, t.nome from lancamento_tags lt join tags t on t.id = lt.tag_id
    join lancamentos l on l.id = lt.lancamento_id where l.conta_id = any (contas)
  on conflict do nothing;

  update contas_cartoes set familia_id = new.familia_id where id = any (contas);
  update recorrencias x set familia_id = new.familia_id, membro_id = null,
         categoria_id = private.mesma_categoria(x.categoria_id, new.familia_id)
   where x.conta_id = any (contas);
  delete from lancamento_divisoes d using lancamentos l where l.id = d.lancamento_id and l.conta_id = any (contas);
  update lancamento_tags lt set familia_id = new.familia_id,
         tag_id = (select n.id from tags n join tags o on o.nome = n.nome where o.id = lt.tag_id and n.familia_id = new.familia_id)
    from lancamentos l where l.id = lt.lancamento_id and l.conta_id = any (contas);
  update lancamentos l set familia_id = new.familia_id, membro_id = null, importacao_id = null,
         recorrencia_id = (select x.id from recorrencias x where x.id = l.recorrencia_id and x.familia_id = new.familia_id),
         categoria_id = private.mesma_categoria(l.categoria_id, new.familia_id),
         mes_id = (select m2.id from meses m1 join anos a1 on a1.id = m1.ano_id
                     join anos a2 on a2.ano = a1.ano and a2.familia_id = new.familia_id
                     join meses m2 on m2.ano_id = a2.id and m2.mes = m1.mes where m1.id = l.mes_id)
   where l.conta_id = any (contas);
  perform set_config('zelo.mudanca', '', true);
  return null;
end $$;
revoke all on function private.levar_particulares() from public;

create or replace function private.mesma_categoria(p_categoria uuid, p_familia uuid)
returns uuid language sql stable security definer
set search_path to 'pg_catalog', 'public', 'private', 'pg_temp'
as $$
  select n.id from public.categorias o join public.categorias n on n.nome = o.nome and n.tipo = o.tipo
   where o.id = p_categoria and n.familia_id = p_familia order by (n.parent_id is not null), n.id limit 1;
$$;
revoke all on function private.mesma_categoria(uuid, uuid) from public;

-- No fim da transação, quando a família nova já tem as próprias categorias.
drop trigger if exists levar_particulares on public.membros;
create constraint trigger levar_particulares after insert on public.membros
  deferrable initially deferred for each row when (new.usuario_id is not null)
  execute function private.levar_particulares();

-- O responsável tira uma pessoa. O que era da família fica; o que era particular espera por ela.
create or replace function public.remover_da_familia(p_membro uuid)
returns void language plpgsql security definer
set search_path to 'pg_catalog', 'public', 'private', 'pg_temp'
as $$
declare alvo public.membros%rowtype;
begin
  if auth.uid() is null then raise exception 'Sessão obrigatória.' using errcode = '42501'; end if;
  select * into alvo from membros where id = p_membro and saiu_em is null for update;
  if not found or not private.eh_dono_base(alvo.familia_id) then
    raise exception 'Só o responsável pela família pode tirar alguém.' using errcode = '42501';
  end if;
  if alvo.papel = 'dono' then raise exception 'O responsável não pode ser tirado da família.'; end if;
  update membros set usuario_id = null, saiu_em = now() where id = alvo.id;
  -- Um convite antigo não pode servir para a pessoa voltar.
  delete from convites where familia_id = alvo.familia_id and usado_por is null;
end $$;
revoke all on function public.remover_da_familia(uuid) from public, anon;
grant execute on function public.remover_da_familia(uuid) to authenticated;
