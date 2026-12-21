-- Exported from production supabase_migrations (version 20261103154854). Do not edit by hand.


create or replace function private.gerar_alertas_tendencia(p_mes uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  fam uuid;
  ano_atual integer;
  mes_atual integer;
  r record;
  qtd integer := 0;
begin
  select m.familia_id, a.ano, m.mes
    into fam, ano_atual, mes_atual
  from public.meses m
  join public.anos a on a.id = m.ano_id
  where m.id = p_mes;

  if fam is null or not public.pode_editar(fam) then
    raise exception 'sem permissão';
  end if;

  for r in
    select c.id as categoria_id,
           c.nome,
           sum(l.valor) as atual,
           hist.media,
           hist.meses_comparados
    from public.lancamentos l
    join public.categorias c on c.id = l.categoria_id
    left join lateral (
      select avg(x.total) as media, count(*)::integer as meses_comparados
      from (
        select m2.id, sum(l2.valor) as total
        from public.meses m2
        join public.anos a2 on a2.id = m2.ano_id
        join public.lancamentos l2 on l2.mes_id = m2.id
        where m2.familia_id = fam
          and (a2.ano * 12 + m2.mes) < (ano_atual * 12 + mes_atual)
          and (a2.ano * 12 + m2.mes) >= (ano_atual * 12 + mes_atual - 3)
          and l2.categoria_id = c.id
          and l2.tipo = 'despesa'
        group by m2.id
      ) x
    ) hist on true
    where l.mes_id = p_mes
      and l.tipo = 'despesa'
    group by c.id, c.nome, hist.media, hist.meses_comparados
  loop
    if r.media is not null
       and r.media > 0
       and r.atual > r.media * 1.20
       and r.atual - r.media >= 50 then
      insert into public.sugestoes
        (familia_id, mes_id, tipo, titulo, explicacao, categoria_id, economia_estimada, base_calculo)
      values
        (fam, p_mes, 'alerta',
         r.nome || ' acima da média dos últimos meses',
         'Este mês está ' ||
           round(((r.atual - r.media) / r.media) * 100, 1)::text ||
           '% acima da média dos últimos ' || r.meses_comparados ||
           ' mês(es) com movimentação. Compare os lançamentos para entender o aumento.',
         r.categoria_id,
         round(r.atual - r.media, 2),
         jsonb_build_object(
           'gasto_atual', round(r.atual, 2),
           'media_historica', round(r.media, 2),
           'meses_comparados', r.meses_comparados,
           'aumento_percentual', round(((r.atual - r.media) / r.media) * 100, 1)
         ));
      qtd := qtd + 1;
    end if;
  end loop;

  return qtd;
end;
$$;

create or replace function public.gerar_checape(p_mes uuid)
returns integer
language plpgsql
security definer
set search_path = public, private
as $$
declare
  total integer;
  tendencias integer;
begin
  total := private.gerar_checape(p_mes);
  tendencias := private.gerar_alertas_tendencia(p_mes);
  return total + tendencias;
end;
$$;
