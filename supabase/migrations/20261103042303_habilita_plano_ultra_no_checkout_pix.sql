-- Exported from production supabase_migrations (version 20261103042303). Do not edit by hand.


alter table public.familias
  drop constraint if exists familias_plano_check;
alter table public.familias
  add constraint familias_plano_check
  check (plano = any (array['pro'::text, 'max'::text, 'ultra'::text]));

alter table public.pagamentos
  drop constraint if exists pagamentos_plano_check;
alter table public.pagamentos
  add constraint pagamentos_plano_check
  check (plano = any (array['pro'::text, 'max'::text, 'ultra'::text]));

drop policy if exists pagamentos_informar on public.pagamentos;
create policy pagamentos_informar
on public.pagamentos
for insert
to authenticated
with check (
  private.eh_dono_base(familia_id)
  and status = 'pendente'
  and usuario_id = (select auth.uid())
  and plano = any (array['pro'::text, 'max'::text, 'ultra'::text])
  and valor = case
    when plano = 'max' then 30::numeric
    when plano = 'ultra' then 50::numeric
    else 20::numeric
  end
  and char_length(trim(pagador_nome)) between 2 and 120
  and (horario_informado is null or char_length(horario_informado) <= 40)
);

create or replace function private.aprovar_pagamento(p_id uuid, p_dias integer default 30)
returns timestamptz
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  p public.pagamentos;
  novo timestamptz;
  valor_esperado numeric;
begin
  if auth.uid() is null or not public.eh_admin() then
    raise exception 'sem permissão';
  end if;

  if p_dias is null or p_dias < 1 or p_dias > 3650 then
    raise exception 'dias inválidos';
  end if;

  select * into p
  from public.pagamentos
  where id = p_id and status = 'pendente'
  for update;

  if not found then
    raise exception 'pagamento não encontrado ou já decidido';
  end if;

  valor_esperado := case
    when p.plano = 'max' then 30
    when p.plano = 'ultra' then 50
    else 20
  end;

  if p.plano not in ('pro','max','ultra') or p.valor <> valor_esperado then
    raise exception 'plano ou valor do pagamento inválido';
  end if;

  update public.familias
  set plano = p.plano,
      acesso_ate = greatest(coalesce(acesso_ate, now()), now()) + make_interval(days => p_dias)
  where id = p.familia_id
  returning acesso_ate into novo;

  if not found then
    raise exception 'família do pagamento não encontrada';
  end if;

  update public.pagamentos
  set status = 'aprovado',
      dias_concedidos = p_dias,
      decidido_em = now(),
      decidido_por = auth.uid()
  where id = p_id;

  return novo;
end;
$function$;
