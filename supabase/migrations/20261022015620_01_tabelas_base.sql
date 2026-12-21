-- Exported from production supabase_migrations (version 20261022015620). Do not edit by hand.


create table perfis (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null default '',
  moeda text not null default 'BRL',
  criado_em timestamptz not null default now()
);

create table familias (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  criado_por uuid not null references perfis(id),
  criado_em timestamptz not null default now()
);

create table membros (
  id uuid primary key default gen_random_uuid(),
  familia_id uuid not null references familias(id) on delete cascade,
  usuario_id uuid references perfis(id) on delete set null,
  nome text not null,
  papel text not null default 'editor' check (papel in ('dono','editor','leitor')),
  renda_mensal numeric(12,2),
  criado_em timestamptz not null default now()
);
create index idx_membros_familia on membros(familia_id);
create index idx_membros_usuario on membros(usuario_id);

create table convites (
  id uuid primary key default gen_random_uuid(),
  familia_id uuid not null references familias(id) on delete cascade,
  codigo text not null unique,
  papel text not null default 'editor' check (papel in ('editor','leitor')),
  email text,
  expira_em timestamptz not null default now() + interval '7 days',
  usado_por uuid references perfis(id),
  criado_por uuid references perfis(id),
  criado_em timestamptz not null default now()
);

create table anos (
  id uuid primary key default gen_random_uuid(),
  familia_id uuid not null references familias(id) on delete cascade,
  ano int not null,
  status text not null default 'aberto' check (status in ('aberto','fechado')),
  fechado_em timestamptz,
  unique (familia_id, ano)
);

create table meses (
  id uuid primary key default gen_random_uuid(),
  ano_id uuid not null references anos(id) on delete cascade,
  familia_id uuid not null references familias(id) on delete cascade,
  mes int not null check (mes between 1 and 12),
  status text not null default 'aberto' check (status in ('aberto','fechado')),
  fechado_em timestamptz,
  unique (ano_id, mes)
);
create index idx_meses_familia on meses(familia_id);

create table categorias (
  id uuid primary key default gen_random_uuid(),
  familia_id uuid not null references familias(id) on delete cascade,
  parent_id uuid references categorias(id) on delete cascade,
  nome text not null,
  tipo text not null default 'despesa' check (tipo in ('receita','despesa')),
  essencial boolean not null default false,
  cor text,
  icone text,
  meta_mensal numeric(12,2),
  modo_orcamento text not null default 'flex' check (modo_orcamento in ('flex','rollover')),
  atualizado_em timestamptz not null default now()
);
create unique index uq_categorias on categorias
  (familia_id, tipo, nome, coalesce(parent_id,'00000000-0000-0000-0000-000000000000'::uuid));

create table tags (
  id uuid primary key default gen_random_uuid(),
  familia_id uuid not null references familias(id) on delete cascade,
  nome text not null,
  unique (familia_id, nome)
);

create table contas_cartoes (
  id uuid primary key default gen_random_uuid(),
  familia_id uuid not null references familias(id) on delete cascade,
  nome text not null,
  tipo text not null default 'conta' check (tipo in ('conta','cartao','dinheiro','investimento')),
  saldo_inicial numeric(12,2) not null default 0,
  limite numeric(12,2),
  dia_fechamento int check (dia_fechamento between 1 and 31),
  dia_vencimento int check (dia_vencimento between 1 and 31),
  ativa boolean not null default true,
  atualizado_em timestamptz not null default now()
);

create table recorrencias (
  id uuid primary key default gen_random_uuid(),
  familia_id uuid not null references familias(id) on delete cascade,
  descricao text not null,
  tipo text not null default 'despesa' check (tipo in ('receita','despesa')),
  valor numeric(12,2) not null check (valor >= 0),
  categoria_id uuid references categorias(id) on delete set null,
  conta_id uuid references contas_cartoes(id) on delete set null,
  membro_id uuid references membros(id) on delete set null,
  frequencia text not null default 'mensal' check (frequencia in ('mensal','bimestral','trimestral','semestral','anual')),
  dia_mes int not null default 1 check (dia_mes between 1 and 31),
  data_inicio date not null default current_date,
  data_fim date,
  ativa boolean not null default true,
  atualizado_em timestamptz not null default now()
);

create table importacoes (
  id uuid primary key default gen_random_uuid(),
  familia_id uuid not null references familias(id) on delete cascade,
  mes_id uuid references meses(id) on delete set null,
  arquivo_path text,
  tipo_arquivo text not null default 'foto' check (tipo_arquivo in ('foto','pdf','excel','csv')),
  status text not null default 'processando'
    check (status in ('processando','aguardando_revisao','confirmada','descartada','erro')),
  itens_extraidos jsonb not null default '[]'::jsonb,
  erro text,
  criado_por uuid references perfis(id),
  criado_em timestamptz not null default now()
);

create table lancamentos (
  id uuid primary key default gen_random_uuid(),
  familia_id uuid not null references familias(id) on delete cascade,
  mes_id uuid not null references meses(id) on delete cascade,
  membro_id uuid references membros(id) on delete set null,
  categoria_id uuid references categorias(id) on delete set null,
  conta_id uuid references contas_cartoes(id) on delete set null,
  conta_destino_id uuid references contas_cartoes(id) on delete set null,
  tipo text not null default 'despesa' check (tipo in ('receita','despesa','transferencia')),
  descricao text not null,
  valor numeric(12,2) not null check (valor >= 0),
  valor_previsto numeric(12,2),
  data_vencimento date,
  data_pagamento date,
  status text not null default 'pendente' check (status in ('pendente','pago','atrasado')),
  parcela_atual int,
  parcelas_total int,
  grupo_parcelas uuid,
  recorrencia_id uuid references recorrencias(id) on delete set null,
  recorrente boolean not null default false,
  origem text not null default 'manual'
    check (origem in ('manual','importacao_foto','importacao_arquivo','recorrencia','parcelamento')),
  importacao_id uuid references importacoes(id) on delete set null,
  anexo_path text,
  observacao text,
  criado_por uuid references perfis(id),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index idx_lanc_mes on lancamentos(mes_id);
create index idx_lanc_familia on lancamentos(familia_id);
create index idx_lanc_categoria on lancamentos(categoria_id);
create index idx_lanc_conta on lancamentos(conta_id);
create index idx_lanc_venc on lancamentos(familia_id, data_vencimento);

create table lancamento_tags (
  lancamento_id uuid not null references lancamentos(id) on delete cascade,
  tag_id uuid not null references tags(id) on delete cascade,
  familia_id uuid not null references familias(id) on delete cascade,
  primary key (lancamento_id, tag_id)
);

create table regras_categorizacao (
  id uuid primary key default gen_random_uuid(),
  familia_id uuid not null references familias(id) on delete cascade,
  padrao text not null,
  categoria_id uuid not null references categorias(id) on delete cascade,
  prioridade int not null default 0
);

create table orcamentos (
  id uuid primary key default gen_random_uuid(),
  familia_id uuid not null references familias(id) on delete cascade,
  mes_id uuid not null references meses(id) on delete cascade,
  categoria_id uuid not null references categorias(id) on delete cascade,
  valor_planejado numeric(12,2) not null default 0,
  atualizado_em timestamptz not null default now(),
  unique (mes_id, categoria_id)
);

create table metas (
  id uuid primary key default gen_random_uuid(),
  familia_id uuid not null references familias(id) on delete cascade,
  nome text not null,
  tipo text not null default 'economia' check (tipo in ('economia','reserva_emergencia','sonho')),
  valor_alvo numeric(12,2) not null,
  valor_atual numeric(12,2) not null default 0,
  prazo date,
  atualizado_em timestamptz not null default now()
);

create table aportes_meta (
  id uuid primary key default gen_random_uuid(),
  familia_id uuid not null references familias(id) on delete cascade,
  meta_id uuid not null references metas(id) on delete cascade,
  valor numeric(12,2) not null,
  data date not null default current_date,
  membro_id uuid references membros(id) on delete set null
);

create or replace function trg_aporte_meta() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update metas set valor_atual = valor_atual + new.valor where id = new.meta_id;
  elsif tg_op = 'DELETE' then
    update metas set valor_atual = valor_atual - old.valor where id = old.meta_id;
  end if;
  return coalesce(new, old);
end $$;
create trigger aporte_meta_atualiza after insert or delete on aportes_meta
  for each row execute function trg_aporte_meta();

create table dividas (
  id uuid primary key default gen_random_uuid(),
  familia_id uuid not null references familias(id) on delete cascade,
  nome text not null,
  credor text,
  saldo_devedor numeric(12,2) not null,
  taxa_juros_mensal numeric(6,3) not null default 0,
  pagamento_minimo numeric(12,2) not null default 0,
  ativa boolean not null default true,
  atualizado_em timestamptz not null default now()
);

create table patrimonio_itens (
  id uuid primary key default gen_random_uuid(),
  familia_id uuid not null references familias(id) on delete cascade,
  tipo text not null check (tipo in ('ativo','passivo')),
  nome text not null,
  categoria text,
  valor numeric(14,2) not null,
  atualizado_em timestamptz not null default now()
);

create table patrimonio_snapshots (
  id uuid primary key default gen_random_uuid(),
  familia_id uuid not null references familias(id) on delete cascade,
  data date not null default current_date,
  ativos numeric(14,2) not null,
  passivos numeric(14,2) not null,
  liquido numeric(14,2) not null,
  unique (familia_id, data)
);

create table lancamento_divisoes (
  id uuid primary key default gen_random_uuid(),
  familia_id uuid not null references familias(id) on delete cascade,
  lancamento_id uuid not null references lancamentos(id) on delete cascade,
  membro_id uuid not null references membros(id) on delete cascade,
  valor numeric(12,2) not null,
  unique (lancamento_id, membro_id)
);

create table acertos (
  id uuid primary key default gen_random_uuid(),
  familia_id uuid not null references familias(id) on delete cascade,
  de_membro uuid not null references membros(id) on delete cascade,
  para_membro uuid not null references membros(id) on delete cascade,
  valor numeric(12,2) not null check (valor > 0),
  data date not null default current_date,
  observacao text
);

create table sugestoes (
  id uuid primary key default gen_random_uuid(),
  familia_id uuid not null references familias(id) on delete cascade,
  mes_id uuid not null references meses(id) on delete cascade,
  tipo text not null default 'corte' check (tipo in ('corte','alerta','dica')),
  titulo text not null,
  explicacao text not null,
  categoria_id uuid references categorias(id) on delete set null,
  economia_estimada numeric(12,2),
  base_calculo jsonb,
  status text not null default 'nova' check (status in ('nova','aceita','ignorada')),
  criado_em timestamptz not null default now()
);
create index idx_sug_mes on sugestoes(mes_id);

create table notificacoes (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references perfis(id) on delete cascade,
  familia_id uuid not null references familias(id) on delete cascade,
  tipo text not null default 'vencimento',
  titulo text not null,
  mensagem text,
  chave text not null,
  lida boolean not null default false,
  criado_em timestamptz not null default now(),
  unique (usuario_id, chave)
);

create table conhecimento (
  id uuid primary key default gen_random_uuid(),
  titulo text not null,
  categoria text not null,
  conteudo text not null
);

create table conversas_ia (
  id uuid primary key default gen_random_uuid(),
  familia_id uuid not null references familias(id) on delete cascade,
  usuario_id uuid references perfis(id) on delete set null,
  titulo text,
  criado_em timestamptz not null default now()
);

create table mensagens_ia (
  id uuid primary key default gen_random_uuid(),
  familia_id uuid not null references familias(id) on delete cascade,
  conversa_id uuid not null references conversas_ia(id) on delete cascade,
  papel text not null check (papel in ('usuario','assistente')),
  conteudo text not null,
  criado_em timestamptz not null default now()
);

create table exportacoes (
  id uuid primary key default gen_random_uuid(),
  familia_id uuid not null references familias(id) on delete cascade,
  codigo text not null unique,
  dados jsonb not null,
  criado_por uuid references perfis(id),
  expira_em timestamptz not null default now() + interval '7 days',
  criado_em timestamptz not null default now()
);

create table historico (
  id bigint generated always as identity primary key,
  familia_id uuid not null,
  tabela text not null,
  registro_id uuid,
  acao text not null,
  dados_antes jsonb,
  dados_depois jsonb,
  usuario_id uuid,
  criado_em timestamptz not null default now()
);
create index idx_hist_familia on historico(familia_id, criado_em desc);
