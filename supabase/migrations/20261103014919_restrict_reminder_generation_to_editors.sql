-- Exported from production supabase_migrations (version 20261103014919). Do not edit by hand.

CREATE OR REPLACE FUNCTION public.gerar_lembretes(p_familia uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare qtd int := 0; n int;
begin
  if not pode_editar(p_familia) then raise exception 'sem permissão'; end if;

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
