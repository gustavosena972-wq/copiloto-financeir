-- Exported from production supabase_migrations (version 20261027010510). Do not edit by hand.


alter table familias add column acesso_ate timestamptz;

create table admins (user_id uuid primary key references perfis(id) on delete cascade);
alter table admins enable row level security;

create table pagamentos (
  id uuid primary key default gen_random_uuid(),
  familia_id uuid not null references familias(id) on delete cascade,
  usuario_id uuid references perfis(id) on delete set null,
  valor numeric(10,2) not null default 20,
  status text not null default 'pendente' check (status in ('pendente','aprovado','recusado')),
  pagador_nome text not null check (char_length(pagador_nome) between 2 and 120),
  horario_informado text check (char_length(horario_informado) <= 60),
  nota text check (char_length(nota) <= 300),
  dias_concedidos int,
  informado_em timestamptz not null default now(),
  decidido_em timestamptz,
  decidido_por uuid references perfis(id)
);
create unique index uq_pagamento_pendente on pagamentos(familia_id) where status = 'pendente';
create index ix_pagamentos_familia on pagamentos(familia_id);
create index ix_pagamentos_status on pagamentos(status, informado_em desc);
create index ix_pagamentos_usuario on pagamentos(usuario_id);
create index ix_pagamentos_decidido_por on pagamentos(decidido_por);
alter table pagamentos enable row level security;

-- ===== helpers (sem trava de pagamento) =====
create or replace function eh_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where user_id = (select auth.uid()));
$$;
create or replace function eh_membro_base(fam uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from membros where familia_id = fam and usuario_id = (select auth.uid()));
$$;
create or replace function eh_dono_base(fam uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from membros where familia_id = fam and usuario_id = (select auth.uid()) and papel = 'dono');
$$;
create or replace function tem_acesso(fam uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from familias where id = fam and acesso_ate > now()) or eh_admin();
$$;

-- ===== helpers usados pelas regras de todos os dados: agora exigem acesso pago =====
create or replace function eh_membro(fam uuid) returns boolean language sql stable security definer set search_path = public as $$
  select eh_membro_base(fam) and tem_acesso(fam);
$$;
create or replace function pode_editar(fam uuid) returns boolean language sql stable security definer set search_path = public as $$
  select tem_acesso(fam) and exists (select 1 from membros where familia_id = fam and usuario_id = (select auth.uid()) and papel in ('dono','editor'));
$$;
create or replace function eh_dono(fam uuid) returns boolean language sql stable security definer set search_path = public as $$
  select eh_dono_base(fam) and tem_acesso(fam);
$$;

-- a tela de pagamento precisa enxergar a própria família e os membros mesmo sem acesso pago
drop policy familias_ler on familias;
create policy familias_ler on familias for select using (eh_membro_base(id));
drop policy membros_ler on membros;
create policy membros_ler on membros for select using (eh_membro_base(familia_id));

create policy pagamentos_ler on pagamentos for select using (eh_dono_base(familia_id) or eh_admin());
create policy pagamentos_informar on pagamentos for insert
  with check (eh_dono_base(familia_id) and status = 'pendente' and usuario_id = (select auth.uid()));

-- ===== funções do administrador =====
create or replace function admin_listar_pagamentos(p_status text default 'pendente')
returns table (id uuid, familia text, email text, pagador_nome text, horario_informado text, nota text, valor numeric, status text, informado_em timestamptz, acesso_ate timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not eh_admin() then raise exception 'sem permissão'; end if;
  return query
    select p.id, f.nome, u.email::text, p.pagador_nome, p.horario_informado, p.nota, p.valor, p.status, p.informado_em, f.acesso_ate
    from pagamentos p join familias f on f.id = p.familia_id left join auth.users u on u.id = p.usuario_id
    where p_status = 'todos' or p.status = p_status
    order by p.informado_em desc limit 200;
end $$;

create or replace function aprovar_pagamento(p_id uuid, p_dias int default 30) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare p pagamentos; novo timestamptz;
begin
  if not eh_admin() then raise exception 'sem permissão'; end if;
  if p_dias < 1 or p_dias > 3650 then raise exception 'dias inválidos'; end if;
  select * into p from pagamentos where id = p_id and status = 'pendente' for update;
  if not found then raise exception 'pagamento não encontrado ou já decidido'; end if;
  update familias set acesso_ate = greatest(coalesce(acesso_ate, now()), now()) + make_interval(days => p_dias)
   where id = p.familia_id returning acesso_ate into novo;
  update pagamentos set status = 'aprovado', dias_concedidos = p_dias, decidido_em = now(), decidido_por = auth.uid() where id = p_id;
  return novo;
end $$;

create or replace function recusar_pagamento(p_id uuid, p_nota text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not eh_admin() then raise exception 'sem permissão'; end if;
  update pagamentos set status = 'recusado', nota = coalesce(left(p_nota,300), nota), decidido_em = now(), decidido_por = auth.uid()
   where id = p_id and status = 'pendente';
  if not found then raise exception 'pagamento não encontrado ou já decidido'; end if;
end $$;

create or replace function admin_liberar_familia(p_familia uuid, p_dias int) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare novo timestamptz;
begin
  if not eh_admin() then raise exception 'sem permissão'; end if;
  update familias set acesso_ate = greatest(coalesce(acesso_ate, now()), now()) + make_interval(days => p_dias)
   where id = p_familia returning acesso_ate into novo;
  return novo;
end $$;

create or replace function admin_resumo() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not eh_admin() then raise exception 'sem permissão'; end if;
  return jsonb_build_object(
    'contas', (select count(*) from auth.users),
    'familias', (select count(*) from familias),
    'ativas', (select count(*) from familias where acesso_ate > now()),
    'vencidas', (select count(*) from familias where acesso_ate <= now()),
    'sem_pagamento', (select count(*) from familias where acesso_ate is null),
    'pendentes', (select count(*) from pagamentos where status = 'pendente'),
    'receita_total', (select coalesce(sum(valor),0) from pagamentos where status = 'aprovado'),
    'receita_30d', (select coalesce(sum(valor),0) from pagamentos where status = 'aprovado' and decidido_em > now() - interval '30 days'),
    'vencem_7d', (select count(*) from familias where acesso_ate between now() and now() + interval '7 days'));
end $$;

-- ===== o dono do projeto: administrador e acesso livre =====
insert into admins (user_id) select id from auth.users order by created_at limit 1 on conflict do nothing;
update familias set acesso_ate = '2099-12-31' where criado_por in (select user_id from admins);

-- ===== permissões =====
do $do$
declare f record;
begin
  for f in select oid::regprocedure as sig from pg_proc
           where pronamespace = 'public'::regnamespace and prokind = 'f'
             and proname in ('eh_admin','eh_membro_base','eh_dono_base','tem_acesso','eh_membro','pode_editar','eh_dono',
                             'admin_listar_pagamentos','aprovar_pagamento','recusar_pagamento','admin_liberar_familia','admin_resumo')
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $do$;
