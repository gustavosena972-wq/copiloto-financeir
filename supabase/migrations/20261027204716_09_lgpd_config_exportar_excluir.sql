-- Exported from production supabase_migrations (version 20261027204716). Do not edit by hand.


-- Configurações editáveis pelo administrador (Pix, dados legais). Leitura pública: nada aqui é segredo.
create table config_app (chave text primary key, valor text not null);
alter table config_app enable row level security;
create policy config_ler on config_app for select to anon, authenticated using (true);
insert into config_app (chave, valor) values
  ('pix_chave','<redacted>'),('pix_valor','20'),('pix_dias','30'),
  ('pix_nome','COPILOTO FINANCEIRO'),('pix_cidade','CONTAGEM'),
  ('operador_nome',''),('operador_cnpj','<redacted>'),('contato_email','<redacted>'),('versao_termos','1');

create or replace function admin_salvar_config(p_itens jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare k text; v text;
  permitidas text[] := array['pix_chave','pix_valor','pix_dias','pix_nome','pix_cidade','operador_nome','operador_cnpj','contato_email','versao_termos'];
begin
  if not eh_admin() then raise exception 'sem permissão'; end if;
  for k, v in select key, value from jsonb_each_text(p_itens) loop
    if not (k = any(permitidas)) then raise exception 'configuração inválida: %', k; end if;
    if k = 'pix_valor' and (v::numeric <= 0 or v::numeric > 1000) then raise exception 'valor inválido'; end if;
    if k = 'pix_dias' and (v::int < 1 or v::int > 3650) then raise exception 'dias inválidos'; end if;
    if k = 'pix_chave' and char_length(v) not between 5 and 77 then raise exception 'chave Pix inválida'; end if;
    insert into config_app (chave, valor) values (k, left(v, 200)) on conflict (chave) do update set valor = excluded.valor;
  end loop;
end $$;

-- Registro do aceite dos Termos e da Política (prova de consentimento)
create table consentimentos (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references perfis(id) on delete cascade,
  versao text not null,
  aceito_em timestamptz not null default now()
);
create index ix_consentimentos_usuario on consentimentos(usuario_id);
alter table consentimentos enable row level security;
create policy consentimentos_ler on consentimentos for select using (usuario_id = (select auth.uid()));

create or replace function handle_novo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into perfis (id, nome) values (new.id, coalesce(new.raw_user_meta_data->>'nome',''))
  on conflict (id) do nothing;
  if coalesce(new.raw_user_meta_data->>'aceitou_termos','') <> '' then
    insert into consentimentos (usuario_id, versao) values (new.id, new.raw_user_meta_data->>'aceitou_termos');
  end if;
  return new;
end $$;

-- Portabilidade (LGPD art. 18): todos os dados da família em um JSON
create or replace function exportar_tudo(p_familia uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not eh_membro(p_familia) then raise exception 'sem permissão'; end if;
  return jsonb_build_object(
    'exportado_em', now(),
    'familia', (select to_jsonb(f) - 'acesso_ate' from familias f where f.id = p_familia),
    'membros', (select coalesce(jsonb_agg(to_jsonb(x) - 'usuario_id'), '[]') from membros x where x.familia_id = p_familia),
    'anos', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from anos x where x.familia_id = p_familia),
    'meses', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from meses x where x.familia_id = p_familia),
    'categorias', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from categorias x where x.familia_id = p_familia),
    'contas_cartoes', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from contas_cartoes x where x.familia_id = p_familia),
    'lancamentos', (select coalesce(jsonb_agg(to_jsonb(x) - 'criado_por'), '[]') from lancamentos x where x.familia_id = p_familia),
    'recorrencias', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from recorrencias x where x.familia_id = p_familia),
    'orcamentos', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from orcamentos x where x.familia_id = p_familia),
    'metas', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from metas x where x.familia_id = p_familia),
    'aportes_meta', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from aportes_meta x where x.familia_id = p_familia),
    'dividas', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from dividas x where x.familia_id = p_familia),
    'patrimonio_itens', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from patrimonio_itens x where x.familia_id = p_familia));
end $$;

-- Eliminação (LGPD art. 18): apaga a conta e os dados da família quando a pessoa é a única usuária
create or replace function excluir_minha_conta() returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); r record;
begin
  if uid is null then raise exception 'não autenticado'; end if;
  if exists (select 1 from membros d join membros o on o.familia_id = d.familia_id
             where d.usuario_id = uid and d.papel = 'dono' and o.usuario_id is not null and o.usuario_id <> uid) then
    raise exception 'Você é dono de uma família que tem outras pessoas com login. Remova-as ou peça para uma delas assumir antes de excluir a conta.';
  end if;
  delete from familias where id in (select familia_id from membros where usuario_id = uid and papel = 'dono');
  delete from membros where usuario_id = uid;
  for r in
    select c.conrelid::regclass::text as tbl, a.attname as col
    from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and c.confrelid = 'public.perfis'::regclass and c.confdeltype = 'a' and not a.attnotnull
  loop
    execute format('update %s set %I = null where %I = $1', r.tbl, r.col, r.col) using uid;
  end loop;
  delete from auth.users where id = uid;
end $$;

do $do$
declare f record;
begin
  for f in select oid::regprocedure as sig from pg_proc
           where pronamespace = 'public'::regnamespace and proname in ('admin_salvar_config','exportar_tudo','excluir_minha_conta')
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $do$;
revoke execute on function handle_novo_usuario() from public, anon, authenticated;
