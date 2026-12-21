-- Exported from production supabase_migrations (version 20261028191539). Do not edit by hand.


-- Criar família é idempotente: pedidos repetidos ou simultâneos devolvem sempre a mesma família
create or replace function criar_familia(p_nome text) returns uuid
language plpgsql security definer set search_path = public as $$
declare fam uuid; ano_uuid uuid; m int;
begin
  if auth.uid() is null then raise exception 'não autenticado'; end if;
  perform pg_advisory_xact_lock(hashtext('criar_familia:' || auth.uid()::text));
  select familia_id into fam from membros where usuario_id = auth.uid() and papel = 'dono' order by criado_em limit 1;
  if fam is not null then return fam; end if;

  insert into familias (nome, criado_por) values (left(coalesce(nullif(trim(p_nome),''),'Minha família'), 80), auth.uid()) returning id into fam;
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

-- Lista de famílias para o painel separado do dono do app
create or replace function admin_listar_familias()
returns table (id uuid, familia text, email text, acesso_ate timestamptz, criado_em timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not eh_admin() then raise exception 'sem permissão'; end if;
  return query
    select f.id, f.nome, u.email::text, f.acesso_ate, f.criado_em
    from familias f left join auth.users u on u.id = f.criado_por
    order by f.criado_em desc limit 300;
end $$;

revoke execute on function criar_familia(text), admin_listar_familias() from public, anon;
grant execute on function criar_familia(text), admin_listar_familias() to authenticated;
