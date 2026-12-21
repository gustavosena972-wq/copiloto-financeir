-- Exported from production supabase_migrations (version 20261221024857). Do not edit by hand.

-- 7-day free trial enforced on the server, counted from the creation of the owner's account
-- (leaving and creating another family does not restart it).
create or replace function private.em_teste_gratis(fam uuid)
returns boolean
language sql
stable
security definer
set search_path to 'pg_catalog', 'public', 'private', 'pg_temp'
as $$
  select exists (
    select 1
    from public.familias f
    join auth.users u on u.id = f.criado_por
    where f.id = fam
      and u.created_at > now() - interval '7 days'
  );
$$;

revoke all on function private.em_teste_gratis(uuid) from public;

grant execute on function private.em_teste_gratis(uuid) to authenticated, service_role;

-- Full access: free test mode, paid access, admin, internal tester or trial window.
-- Only adds cases to the previous rule; nobody loses access.
create or replace function private.tem_acesso(fam uuid)
returns boolean
language sql
stable
security definer
set search_path to 'pg_catalog', 'public', 'private', 'pg_temp'
as $$
  select private.modo_teste_gratuito()
      or exists (select 1 from familias where id = fam and acesso_ate > now())
      or eh_admin()
      or public.is_internal_tester()
      or private.em_teste_gratis(fam);
$$;

-- Read-only after access ends: members keep reading their own family data.
-- Writes still go through private.pode_editar(), which requires tem_acesso().
create or replace function private.eh_membro(fam uuid)
returns boolean
language sql
stable
security definer
set search_path to 'pg_catalog', 'public', 'private', 'pg_temp'
as $$
  select eh_membro_base(fam);
$$;
