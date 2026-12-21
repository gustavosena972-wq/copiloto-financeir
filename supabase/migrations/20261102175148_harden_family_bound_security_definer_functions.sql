-- Exported from production supabase_migrations (version 20261102175148). Do not edit by hand.

create or replace function public.aceitar_sugestao(p_sug uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  s public.sugestoes;
begin
  select * into s from public.sugestoes where id = p_sug for update;
  if not found or not public.pode_editar(s.familia_id) then
    raise exception 'sem permissão';
  end if;

  if s.tipo = 'corte' and s.categoria_id is not null and s.base_calculo ? 'total_categoria' then
    update public.categorias
       set meta_mensal = (s.base_calculo->>'total_categoria')::numeric - coalesce(s.economia_estimada,0)
     where id = s.categoria_id
       and familia_id = s.familia_id;
    if not found then
      raise exception 'categoria não pertence à família da sugestão';
    end if;
  end if;

  update public.sugestoes set status = 'aceita' where id = p_sug;
end
$function$;

create or replace function public.copiar_orcamento(p_de uuid, p_para uuid)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  fam_destino uuid;
  fam_origem uuid;
  qtd integer;
begin
  select familia_id into fam_destino from public.meses where id = p_para;
  if fam_destino is null or not public.pode_editar(fam_destino) then
    raise exception 'sem permissão no mês de destino';
  end if;

  select familia_id into fam_origem from public.meses where id = p_de;
  if fam_origem is null or fam_origem <> fam_destino then
    raise exception 'o mês de origem precisa pertencer à mesma família';
  end if;

  if not exists (select 1 from public.orcamentos where mes_id = p_de) then
    return 0;
  end if;

  if exists (
    select 1 from public.orcamentos o
    left join public.categorias c on c.id = o.categoria_id and c.familia_id = fam_destino
    where o.mes_id = p_de and c.id is null
  ) then
    raise exception 'orçamento de origem contém categoria inválida';
  end if;

  insert into public.orcamentos (familia_id, mes_id, categoria_id, valor_planejado)
  select fam_destino, p_para, categoria_id, valor_planejado
    from public.orcamentos
   where mes_id = p_de and familia_id = fam_destino
  on conflict (mes_id, categoria_id)
  do update set valor_planejado = excluded.valor_planejado;
  get diagnostics qtd = row_count;
  return qtd;
end
$function$;

create or replace function public.aprovar_pagamento(p_id uuid, p_dias integer default 30)
returns timestamptz
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  p public.pagamentos;
  novo timestamptz;
begin
  if auth.uid() is null or not public.eh_admin() then
    raise exception 'sem permissão';
  end if;
  if p_dias is null or p_dias < 1 or p_dias > 3650 then
    raise exception 'dias inválidos';
  end if;

  select * into p from public.pagamentos
   where id = p_id and status = 'pendente'
   for update;
  if not found then
    raise exception 'pagamento não encontrado ou já decidido';
  end if;

  update public.familias
     set acesso_ate = greatest(coalesce(acesso_ate, now()), now()) + make_interval(days => p_dias)
   where id = p.familia_id
   returning acesso_ate into novo;
  if not found then
    raise exception 'família do pagamento não encontrada';
  end if;

  update public.pagamentos
     set status = 'aprovado', dias_concedidos = p_dias,
         decidido_em = now(), decidido_por = auth.uid()
   where id = p_id;
  return novo;
end
$function$;
