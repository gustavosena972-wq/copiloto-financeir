-- 1) An account with a Google Play purchase could not be deleted: the receipt blocked it (ON DELETE RESTRICT).
--    The receipt stays, to stop the same token being used twice and for refunds, but loses its link to the person and family.
alter table public.google_play_compras
  alter column usuario_id drop not null,
  alter column familia_id drop not null,
  drop constraint google_play_compras_usuario_id_fkey,
  drop constraint google_play_compras_familia_id_fkey,
  add constraint google_play_compras_usuario_id_fkey
    foreign key (usuario_id) references public.perfis(id) on delete set null,
  add constraint google_play_compras_familia_id_fkey
    foreign key (familia_id) references public.familias(id) on delete set null;

-- 2) Login attempt counters (hashes of username and IP) were kept forever. Old ones are now removed after 30 days.
create or replace function app_private.limpar_tentativas_antigas()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'pg_temp'
as $$
begin
  delete from app_private.auth_rate_limits where updated_at < now() - interval '30 days';
  return null;
end;
$$;

revoke all on function app_private.limpar_tentativas_antigas() from public;

drop trigger if exists limpar_tentativas_antigas on app_private.auth_rate_limits;
create trigger limpar_tentativas_antigas
  after insert on app_private.auth_rate_limits
  for each statement execute function app_private.limpar_tentativas_antigas();
