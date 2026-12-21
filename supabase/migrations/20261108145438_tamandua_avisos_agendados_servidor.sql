-- Exported from production supabase_migrations (version 20261108145438). Do not edit by hand.

-- Avisos do Tamanduá sem o app aberto: um agendador externo (GitHub Actions) chama esta função
-- todo dia. Ela gera os mesmos lembretes de vencimento/atraso, para todas as famílias com acesso,
-- sem depender de usuário logado. Só o service_role consegue executá-la.
create or replace function private.gerar_lembretes_interno(p_familia uuid)
returns integer language plpgsql security definer
set search_path to 'pg_catalog', 'public', 'private', 'pg_temp' as $function$
declare qtd int := 0; n int;
begin
  update lancamentos set status = 'atrasado'
   where familia_id = p_familia and tipo = 'despesa' and status = 'pendente'
     and data_vencimento < current_date
     and mes_id in (select id from meses where status = 'aberto');

  insert into notificacoes (usuario_id, familia_id, tipo, titulo, mensagem, chave)
  select mb.usuario_id, l.familia_id, 'vencimento', 'Conta a vencer: ' || l.descricao,
         'Vence em ' || to_char(l.data_vencimento, 'DD/MM') || ' — R$ ' || l.valor::text,
         'venc:' || l.id || ':' || l.data_vencimento
  from lancamentos l
  join membros mb on mb.familia_id = l.familia_id and mb.usuario_id is not null
  where l.familia_id = p_familia and l.tipo = 'despesa' and l.status <> 'pago'
    and l.data_vencimento between current_date and current_date + 3
  on conflict (usuario_id, chave) do nothing;
  get diagnostics n = row_count; qtd := qtd + n;

  insert into notificacoes (usuario_id, familia_id, tipo, titulo, mensagem, chave)
  select mb.usuario_id, l.familia_id, 'atraso', 'Conta atrasada: ' || l.descricao,
         'Venceu em ' || to_char(l.data_vencimento, 'DD/MM') || ' — R$ ' || l.valor::text,
         'atraso:' || l.id
  from lancamentos l
  join membros mb on mb.familia_id = l.familia_id and mb.usuario_id is not null
  where l.familia_id = p_familia and l.tipo = 'despesa' and l.status = 'atrasado'
  on conflict (usuario_id, chave) do nothing;
  get diagnostics n = row_count; qtd := qtd + n;
  return qtd;
end $function$;

revoke all on function private.gerar_lembretes_interno(uuid) from public, anon, authenticated;

create or replace function public.rodar_lembretes_agendados()
returns integer language plpgsql security definer
set search_path to 'pg_catalog', 'public', 'private', 'pg_temp' as $function$
declare fam record; total int := 0;
begin
  for fam in select f.id from familias f where private.tem_acesso(f.id) loop
    total := total + private.gerar_lembretes_interno(fam.id);
  end loop;
  return total;
end $function$;

revoke all on function public.rodar_lembretes_agendados() from public, anon, authenticated;
grant execute on function public.rodar_lembretes_agendados() to service_role;
