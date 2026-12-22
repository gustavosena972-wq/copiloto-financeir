-- Subscriptions (monthly and yearly) that Google Play renews. Only the server writes here, after asking Google.
create table public.google_play_assinaturas (
  id uuid primary key default gen_random_uuid(),
  familia_id uuid references public.familias(id) on delete set null,
  usuario_id uuid references public.perfis(id) on delete set null,
  produto_id text not null check (produto_id in ('zelo_pessoal', 'zelo_familia')),
  plano_base text,
  plano text not null check (plano in ('pro', 'max')),
  pacote text not null,
  token_compra text not null,
  token_hash text not null unique,
  pedido_google text,
  estado text not null,
  renova boolean not null default false,
  expira_em timestamptz not null,
  substituida boolean not null default false,
  criado_em timestamptz not null default now(),
  conferida_em timestamptz not null default now()
);
create index google_play_assinaturas_familia on public.google_play_assinaturas (familia_id);
create index google_play_assinaturas_usuario on public.google_play_assinaturas (usuario_id);

alter table public.google_play_assinaturas enable row level security;
revoke all on public.google_play_assinaturas from public, anon, authenticated;
grant select, insert, update on public.google_play_assinaturas to service_role;
create policy google_play_assinaturas_sem_acesso on public.google_play_assinaturas
  as restrictive for all to anon, authenticated using (false) with check (false);

-- Saves what Google answered and moves the family's access to the same date.
create function public.registrar_assinatura_google_play(
  p_usuario uuid, p_familia uuid, p_produto text, p_plano text, p_plano_base text, p_pacote text,
  p_token text, p_token_hash text, p_pedido text, p_estado text, p_renova boolean, p_expira timestamptz, p_substitui_hash text default null
) returns timestamptz
language plpgsql security definer
set search_path to 'pg_catalog', 'public', 'pg_temp'
as $$
declare
  fam public.familias;
  atual public.google_play_assinaturas;
  datas timestamptz[];
  fim timestamptz;
  outra public.google_play_assinaturas;
begin
  -- One at a time per family: two phones may confirm together.
  select * into fam from public.familias where id = p_familia for update;
  if not found then raise exception 'família inexistente'; end if;

  select * into atual from public.google_play_assinaturas where token_hash = p_token_hash for update;
  if found and (atual.familia_id is distinct from p_familia or atual.usuario_id is distinct from p_usuario) then
    raise exception 'assinatura de outra conta' using errcode = '42501';
  end if;
  if not found and not exists (select 1 from public.membros where usuario_id = p_usuario and familia_id = p_familia) then
    raise exception 'vínculo familiar inválido' using errcode = '42501';
  end if;

  -- Dates the access got from subscriptions. Time given another way (by the team, or an old purchase) is kept.
  select coalesce(array_agg(expira_em), '{}') into datas from public.google_play_assinaturas where familia_id = p_familia;

  if p_substitui_hash is not null then
    update public.google_play_assinaturas set substituida = true, renova = false
      where token_hash = p_substitui_hash and familia_id = p_familia;
  end if;

  insert into public.google_play_assinaturas as a
    (familia_id, usuario_id, produto_id, plano, plano_base, pacote, token_compra, token_hash, pedido_google, estado, renova, expira_em)
  values (p_familia, p_usuario, p_produto, p_plano, p_plano_base, p_pacote, p_token, p_token_hash, p_pedido, p_estado, p_renova, p_expira)
  on conflict (token_hash) do update set
    produto_id = excluded.produto_id, plano = excluded.plano, plano_base = excluded.plano_base, pedido_google = excluded.pedido_google,
    estado = excluded.estado, renova = excluded.renova and not a.substituida, expira_em = excluded.expira_em, conferida_em = now();

  select * into outra from public.google_play_assinaturas
    where familia_id = p_familia and not substituida order by expira_em desc limit 1;
  fim := outra.expira_em;
  if fam.acesso_ate is not null and not (fam.acesso_ate = any (datas)) then fim := greatest(fam.acesso_ate, fim); end if;

  update public.familias
    set acesso_ate = fim, plano = case when outra.expira_em > now() then outra.plano else plano end
    where id = p_familia;
  return fim;
end;
$$;
revoke all on function public.registrar_assinatura_google_play(uuid, uuid, text, text, text, text, text, text, text, text, boolean, timestamptz, text) from public, anon, authenticated;
grant execute on function public.registrar_assinatura_google_play(uuid, uuid, text, text, text, text, text, text, text, text, boolean, timestamptz, text) to service_role;

-- What the app shows: does my family's plan renew by itself, and in which period?
create function public.minha_assinatura() returns jsonb
language sql stable security definer
set search_path to 'pg_catalog', 'public', 'pg_temp'
as $$
  select jsonb_build_object('renova', a.renova, 'plano_base', a.plano_base, 'expira_em', a.expira_em)
  from public.google_play_assinaturas a
  join public.membros m on m.familia_id = a.familia_id
  where m.usuario_id = (select auth.uid()) and not a.substituida and a.expira_em > now()
  order by a.expira_em desc limit 1;
$$;
revoke all on function public.minha_assinatura() from public, anon;
grant execute on function public.minha_assinatura() to authenticated;
