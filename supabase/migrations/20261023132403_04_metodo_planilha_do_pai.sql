-- Exported from production supabase_migrations (version 20261023132403). Do not edit by hand.


alter table categorias add column grupo text not null default 'variaveis'
  check (grupo in ('fixas','cartoes','retirada','variaveis','receita'));
alter table familias add column meta_reducao_cartao numeric(5,2) not null default 10;
alter table anos add column poupanca_inicial numeric(14,2) not null default 0;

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

  insert into categorias (familia_id, nome, tipo, essencial, cor, grupo) values
    (fam,'Moradia','despesa',true,'#6366f1','fixas'),(fam,'Contas básicas','despesa',true,'#14b8a6','fixas'),
    (fam,'Educação','despesa',true,'#3b82f6','fixas'),(fam,'Saúde','despesa',true,'#ef4444','fixas'),
    (fam,'Assinaturas','despesa',false,'#f97316','fixas'),(fam,'Dívidas','despesa',false,'#dc2626','fixas'),
    (fam,'Alimentação','despesa',true,'#22c55e','variaveis'),(fam,'Transporte','despesa',true,'#f59e0b','variaveis'),
    (fam,'Lazer','despesa',false,'#ec4899','variaveis'),(fam,'Compras','despesa',false,'#eab308','variaveis'),
    (fam,'Outros','despesa',false,'#64748b','variaveis'),
    (fam,'Cartão de crédito','despesa',false,'#a855f7','cartoes'),
    (fam,'Retirada mensal','despesa',false,'#0ea5e9','retirada'),
    (fam,'Salário','receita',false,'#16a34a','receita'),(fam,'Renda extra','receita',false,'#0ea5e9','receita');

  insert into categorias (familia_id, nome, tipo, essencial, parent_id, grupo)
  select fam, s.nome, 'despesa', p.essencial, p.id, p.grupo
  from (values
    ('Moradia','Aluguel/Financiamento'),('Moradia','Condomínio'),('Moradia','IPTU'),
    ('Alimentação','Supermercado'),('Alimentação','Restaurantes'),
    ('Transporte','Combustível'),('Transporte','Transporte público'),('Transporte','Seguro veicular'),
    ('Contas básicas','Luz'),('Contas básicas','Água'),('Contas básicas','Internet'),('Contas básicas','Celular'),
    ('Saúde','Plano de saúde'),('Saúde','Farmácia'),
    ('Assinaturas','Streaming'),('Assinaturas','TV a cabo'),('Lazer','Viagens')
  ) as s(pai, nome)
  join categorias p on p.familia_id = fam and p.nome = s.pai and p.parent_id is null and p.tipo = 'despesa';

  insert into contas_cartoes (familia_id, nome, tipo) values (fam, 'Carteira', 'dinheiro');
  return fam;
end $$;

-- Resumo anual no formato da planilha do pai
create view v_resumo_anual with (security_invoker = true) as
with b as (
  select m.familia_id, m.ano_id, m.id as mes_id, a.ano, m.mes, m.status, a.poupanca_inicial,
    coalesce(sum(l.valor) filter (where l.tipo='receita'),0) as receita,
    coalesce(sum(l.valor) filter (where l.tipo='despesa' and c.grupo='fixas'),0) as fixas,
    coalesce(sum(l.valor) filter (where l.tipo='despesa' and c.grupo='cartoes'),0) as cartoes,
    coalesce(sum(l.valor) filter (where l.tipo='despesa' and c.grupo='retirada'),0) as retiradas,
    coalesce(sum(l.valor) filter (where l.tipo='despesa' and (c.grupo='variaveis' or c.grupo is null)),0) as outras
  from meses m join anos a on a.id = m.ano_id
  left join lancamentos l on l.mes_id = m.id
  left join categorias c on c.id = l.categoria_id
  group by m.familia_id, m.ano_id, m.id, a.ano, m.mes, m.status, a.poupanca_inicial
), t as (
  select b.*, (fixas+cartoes+retiradas+outras) as total_despesas from b
)
select t.*, receita - total_despesas as saldo,
  case when total_despesas > 0 then round(100*cartoes/total_despesas,1) else 0 end as pct_cartoes,
  poupanca_inicial + sum(receita - total_despesas) over (partition by ano_id order by mes) as poupanca_acumulada
from t;

-- Meta de redução do cartão (mês-base = primeiro mês do ano com cartão > 0)
create view v_meta_cartao with (security_invoker = true) as
select r.familia_id, r.mes_id, r.ano, r.mes, r.cartoes as real,
  case when r.mes >= r.mes_base then round(r.base * power(1 - f.meta_reducao_cartao/100.0, r.mes - r.mes_base), 2) end as meta,
  r.mes_base, r.base
from (
  select v.*, first_value(cartoes) over w as base, first_value(mes) over w as mes_base
  from v_resumo_anual v
  window w as (partition by ano_id order by case when cartoes > 0 then 0 else 1 end, mes)
) r join familias f on f.id = r.familia_id;

-- Ao fechar o ano, a poupança acumulada vira o saldo inicial do próximo
create or replace function fechar_ano(p_ano uuid) returns uuid
language plpgsql security definer set search_path = public as $$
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

revoke execute on function criar_familia(text), fechar_ano(uuid) from public, anon;
grant execute on function criar_familia(text), fechar_ano(uuid) to authenticated;
