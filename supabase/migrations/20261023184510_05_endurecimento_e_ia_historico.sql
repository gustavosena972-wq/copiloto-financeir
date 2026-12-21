-- Exported from production supabase_migrations (version 20261023184510). Do not edit by hand.


-- 1) Segurança: search_path fixo e funções de gatilho fora da API
alter function trg_bloqueia_mes_fechado() set search_path = public;
alter function trg_set_atualizado_em() set search_path = public;
revoke execute on function trg_aporte_meta(), trg_auditoria(), trg_categoriza(), trg_membros_protege(), handle_novo_usuario()
  from public, anon, authenticated;

-- 2) Desempenho: auth.uid() avaliado uma vez por consulta
drop policy perfis_ler on perfis;
drop policy perfis_editar on perfis;
create policy perfis_ler on perfis for select using (id = (select auth.uid()));
create policy perfis_editar on perfis for update using (id = (select auth.uid()));
drop policy notificacoes_ler on notificacoes;
drop policy notificacoes_editar on notificacoes;
drop policy notificacoes_apagar on notificacoes;
create policy notificacoes_ler on notificacoes for select using (usuario_id = (select auth.uid()));
create policy notificacoes_editar on notificacoes for update using (usuario_id = (select auth.uid()));
create policy notificacoes_apagar on notificacoes for delete using (usuario_id = (select auth.uid()));

-- 3) IA estilo "Claude": personalização e planos salvos
alter table perfis add column instrucoes_ia text check (char_length(instrucoes_ia) <= 1500);
alter table conversas_ia add column fixada boolean not null default false;
create table planos (
  id uuid primary key default gen_random_uuid(),
  familia_id uuid not null references familias(id) on delete cascade,
  usuario_id uuid references perfis(id) on delete set null,
  conversa_id uuid references conversas_ia(id) on delete set null,
  titulo text not null,
  conteudo text not null,
  criado_em timestamptz not null default now()
);
alter table planos enable row level security;
create policy planos_ler on planos for select using (eh_membro(familia_id));
create policy planos_inserir on planos for insert with check (pode_editar(familia_id));
create policy planos_editar on planos for update using (pode_editar(familia_id));
create policy planos_apagar on planos for delete using (pode_editar(familia_id));
create index ix_conversas_busca on conversas_ia (familia_id, criado_em desc);

-- 4) Índices em todas as chaves estrangeiras que ainda não têm
do $do$
declare r record;
begin
  for r in
    select c.conrelid::regclass::text as tbl, a.attname as col
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and c.connamespace = 'public'::regnamespace and array_length(c.conkey,1) = 1
      and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1])
  loop
    execute format('create index if not exists %I on public.%I (%I)',
      'ix_' || replace(r.tbl,'public.','') || '_' || r.col, replace(r.tbl,'public.',''), r.col);
  end loop;
end $do$;
