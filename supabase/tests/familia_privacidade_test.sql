-- Roda em uma cópia do banco: psql -v ON_ERROR_STOP=1 -f este_arquivo
begin;
create function pg_temp.sou(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true) $$;
create function pg_temp.ok(c boolean, m text) returns void language plpgsql as $$
  begin if c is not true then raise exception 'FALHOU: %', m; end if; raise notice 'ok: %', m; end $$;
create function pg_temp.nega(q text, m text) returns void language plpgsql as $$
  begin begin execute q; exception when others then raise notice 'ok: % (%)', m, sqlerrm; return; end; raise exception 'FALHOU: %', m; end $$;
alter table auth.users disable trigger user;
insert into auth.users(id, email) values ('00000000-0000-0000-0000-00000000000a','a@x'),('00000000-0000-0000-0000-00000000000b','b@x'),('00000000-0000-0000-0000-00000000000c','c@x');
insert into public.perfis(id, nome) values ('00000000-0000-0000-0000-00000000000a','Ana'),('00000000-0000-0000-0000-00000000000b','Bia'),('00000000-0000-0000-0000-00000000000c','Caio') on conflict (id) do update set nome = excluded.nome;
insert into private.app_flags(chave, valor) values ('modo_teste_gratuito','true') on conflict do nothing;
create temp table v(k text primary key, id uuid, t text); grant all on v to authenticated;
grant execute on all functions in schema pg_temp to authenticated;
set local role authenticated;

select pg_temp.sou('00000000-0000-0000-0000-00000000000a');
insert into v select 'fam', public.criar_familia('Casa');
insert into v select 'conv1', null, public.criar_convite((select id from v where k='fam'),'editor');
insert into v select 'conv2', null, public.criar_convite((select id from v where k='fam'),'editor');
insert into v select 'conv3', null, public.criar_convite((select id from v where k='fam'),'editor');
insert into v select 'mes', public.garantir_mes((select id from v where k='fam'), 2026, 12);
insert into v select 'carteira', id from contas_cartoes where familia_id=(select id from v where k='fam');
select pg_temp.sou('00000000-0000-0000-0000-00000000000b');
select public.aceitar_convite((select t from v where k='conv1'));
set constraints all immediate; set constraints all deferred;

-- Bia cria uma conta particular e anota nela
with n as (insert into contas_cartoes(familia_id,nome,tipo,saldo_inicial,particular_de) values ((select id from v where k='fam'),'Só da Bia','conta',100,auth.uid()) returning id) insert into v select 'part', id from n;
with n as (insert into categorias(familia_id,nome,tipo,grupo) values ((select id from v where k='fam'),'Presentes','despesa','variaveis') returning id) insert into v select 'cat', id from n;
with n as (insert into tags(familia_id,nome) values ((select id from v where k='fam'),'Segredo') returning id) insert into v select 'tag', id from n;
with n as (insert into lancamentos(familia_id,mes_id,descricao,valor,tipo,status,conta_id,categoria_id,criado_por,data_vencimento,data_pagamento) values ((select id from v where k='fam'),(select id from v where k='mes'),'Presente surpresa',50,'despesa','pago',(select id from v where k='part'),(select id from v where k='cat'),auth.uid(),'2026-12-10','2026-12-10') returning id) insert into v select 'gasto', id from n;
insert into lancamento_tags(lancamento_id,tag_id,familia_id) select (select id from v where k='gasto'),(select id from v where k='tag'),(select id from v where k='fam');
insert into lancamentos(familia_id,mes_id,descricao,valor,tipo,status,conta_id,conta_destino_id,criado_por,data_vencimento) values ((select id from v where k='fam'),(select id from v where k='mes'),'Mesada',30,'transferencia','pago',(select id from v where k='carteira'),(select id from v where k='part'),auth.uid(),'2026-12-11');
insert into recorrencias(familia_id,descricao,tipo,valor,conta_id,categoria_id,frequencia,dia_mes,data_inicio) values ((select id from v where k='fam'),'Clube secreto','despesa',20,(select id from v where k='part'),(select id from v where k='cat'),'mensal',5,'2026-01-01');
select public.gerar_recorrencias((select id from v where k='mes'));
select pg_temp.ok((select count(*) from lancamentos)=3, 'Bia vê os 3 lançamentos dela');
insert into v select 'grupo', public.criar_compromisso_v3((select id from v where k='fam'),'2026-12-12','Anel em 2x',200,2,null,null,'compra','pendente');
update lancamentos set conta_id=(select id from v where k='part') where grupo_parcelas=(select id from v where k='grupo');

-- Ana é a responsável e não pode ver nada disso
select pg_temp.sou('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok((select count(*) from contas_cartoes)=1, 'Ana não vê a conta');
select pg_temp.ok((select array_agg(descricao) from lancamentos)=array['Mesada'], 'Ana só vê a transferência que mexe na conta da família');
select pg_temp.ok((select count(*) from recorrencias)=0, 'Ana não vê a conta fixa');
select pg_temp.ok((select count(*) from lancamento_tags)=0, 'Ana não vê a etiqueta usada');
select pg_temp.ok((select count(*) from historico where coalesce(dados_antes,'{}')::text||coalesce(dados_depois,'{}')::text ~ 'surpresa|Só da Bia|Clube|Anel')=0, 'nada no histórico');
select pg_temp.ok(public.exportar_tudo((select id from v where k='fam'))::text !~ 'surpresa|Só da Bia|Clube|Anel', 'nada na cópia dos dados');
select pg_temp.ok((select sum(despesas) from v_resumo_mes)=0, 'nada nos totais');
select public.gerar_checape((select id from v where k='mes')); 
select pg_temp.ok((select count(*) from sugestoes where base_calculo::text ~ '50|200')=0, 'nada nas análises');
select pg_temp.nega(format('insert into lancamentos(familia_id,mes_id,descricao,valor,tipo,conta_id) values (%L,%L,''x'',1,''despesa'',%L)',(select id from v where k='fam'),(select id from v where k='mes'),(select id from v where k='part')), 'Ana não anota na conta da Bia');
select pg_temp.nega(format('insert into contas_cartoes(familia_id,nome,tipo,particular_de) values (%L,''x'',''conta'',''00000000-0000-0000-0000-00000000000b'')',(select id from v where k='fam')), 'Ana não cria conta em nome da Bia');
update contas_cartoes set particular_de=null; delete from lancamentos where id=(select id from v where k='gasto');
select public.pagar_todas_contas((select id from v where k='mes'));
select pg_temp.nega('select private.lancamentos_ocultos()', 'Ana não chama a função interna');
select pg_temp.nega('select * from private.lancamentos_comuns', 'Ana não lê a visão interna');
select pg_temp.sou('00000000-0000-0000-0000-00000000000b');
select pg_temp.ok((select count(*) from lancamentos where descricao='Presente surpresa')=1, 'Ana não apagou o gasto da Bia');
select pg_temp.ok((select count(*) from lancamentos where status='pendente' and descricao ~ 'Anel|Clube')=3, 'Ana não marcou como pago o que é da Bia');
select pg_temp.ok(public.exportar_tudo((select id from v where k='fam'))::text ~ 'surpresa', 'a cópia da Bia tem o que é dela');
insert into lancamentos(familia_id,mes_id,descricao,valor,tipo,conta_id,criado_por) values ((select id from v where k='fam'),(select id from v where k='mes'),'Pão',5,'despesa',(select id from v where k='carteira'),auth.uid());
select pg_temp.nega('select public.remover_da_familia(id) from membros where papel=''dono''', 'Bia não tira a responsável');
-- Ana não toma para si uma conta em que a Bia anotou
select pg_temp.sou('00000000-0000-0000-0000-00000000000a');
select pg_temp.nega('update contas_cartoes set particular_de=auth.uid()', 'conta usada por duas pessoas não vira particular');
-- transformar uma conta antiga em particular limpa o histórico
with n as (insert into contas_cartoes(familia_id,nome,tipo) values ((select id from v where k='fam'),'Poupança da Ana','conta') returning id) insert into v select 'pa', id from n;
insert into lancamentos(familia_id,mes_id,descricao,valor,tipo,conta_id,criado_por) values ((select id from v where k='fam'),(select id from v where k='mes'),'Dentista',90,'despesa',(select id from v where k='pa'),auth.uid());
update contas_cartoes set particular_de=auth.uid() where id=(select id from v where k='pa');
select pg_temp.sou('00000000-0000-0000-0000-00000000000b');
select pg_temp.ok((select count(*) from historico where coalesce(dados_antes,'{}')::text||coalesce(dados_depois,'{}')::text ~ 'Dentista|Poupança da Ana')=0, 'histórico antigo limpo');
select pg_temp.ok((select count(*) from lancamentos where descricao='Dentista')=0, 'Bia deixou de ver');

-- Ana fecha o mês e tira a Bia
select pg_temp.sou('00000000-0000-0000-0000-00000000000a');
select public.fechar_mes((select id from v where k='mes'));
select public.remover_da_familia(id) from membros where nome='Bia';
select pg_temp.ok((select count(*) from convites where usado_por is null)=0, 'convites em aberto cancelados');
select pg_temp.sou('00000000-0000-0000-0000-00000000000b');
select pg_temp.ok((select count(*) from lancamentos)+(select count(*) from contas_cartoes)+(select count(*) from membros)=0, 'Bia perdeu o acesso na hora');
select pg_temp.nega(format('select public.aceitar_convite(%L)',(select t from v where k='conv3')), 'convite antigo não serve mais');
insert into v select 'nova', public.criar_familia('Só Bia');
set constraints all immediate; set constraints all deferred;
select pg_temp.ok((select count(*) from contas_cartoes where nome='Só da Bia' and familia_id=(select id from v where k='nova'))=1, 'Bia levou a conta particular');
select pg_temp.ok((select saldo_inicial from contas_cartoes where nome='Só da Bia')=130, 'saldo inclui a transferência da família');
select pg_temp.ok((select count(*) from lancamentos l join meses m on m.id=l.mes_id where m.familia_id=l.familia_id and l.familia_id=(select id from v where k='nova'))=4, 'e os 4 lançamentos, nos meses certos');
select pg_temp.ok((select c.familia_id=l.familia_id and c.nome='Presentes' from lancamentos l join categorias c on c.id=l.categoria_id where l.descricao='Presente surpresa'), 'com a categoria');
select pg_temp.ok((select t.nome from lancamento_tags x join tags t on t.id=x.tag_id)='Segredo', 'e a etiqueta');
select pg_temp.ok((select familia_id from recorrencias)=(select id from v where k='nova'), 'e a conta fixa');
select pg_temp.sou('00000000-0000-0000-0000-00000000000a');
select pg_temp.ok((select count(*) from lancamentos where descricao in ('Mesada','Pão'))=2, 'o que era da família ficou');
select public.reabrir_mes((select id from v where k='mes'));

-- Caio entra, Ana passa a responsabilidade e sai; depois apaga a conta
insert into v select 'conv4', null, public.criar_convite((select id from v where k='fam'),'editor');
select pg_temp.sou('00000000-0000-0000-0000-00000000000c');
select public.aceitar_convite((select t from v where k='conv4'));
set constraints all immediate; set constraints all deferred;
select pg_temp.ok((select count(*) from lancamentos where descricao='Dentista')=0, 'Caio não vê o particular da Ana');
select pg_temp.sou('00000000-0000-0000-0000-00000000000a');
select public.sair_minha_familia((select id from v where k='fam'),(select id from membros where nome='Caio'));
select public.excluir_minha_conta();
reset role;
select pg_temp.ok((select count(*) from public.lancamentos where descricao='Dentista')=0 and (select count(*) from public.contas_cartoes where nome='Poupança da Ana')=0, 'conta excluída apaga o particular');
set local role authenticated;
select pg_temp.sou('00000000-0000-0000-0000-00000000000b');
select public.fechar_mes(m.id) from meses m join anos a on a.id=m.ano_id where a.ano=2026 and m.mes=12;
delete from contas_cartoes where nome='Só da Bia';
select pg_temp.ok((select count(*) from lancamentos)=0, 'apagar a conta particular apaga o que há nela');
select public.excluir_minha_conta();
rollback;
