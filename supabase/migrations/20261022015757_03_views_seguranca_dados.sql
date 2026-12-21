-- Exported from production supabase_migrations (version 20261022015757). Do not edit by hand.


create view v_resumo_mes with (security_invoker = true) as
select m.familia_id, m.id as mes_id, a.ano, m.mes, m.status,
       coalesce(sum(l.valor) filter (where l.tipo = 'receita'), 0) as receitas,
       coalesce(sum(l.valor) filter (where l.tipo = 'despesa'), 0) as despesas,
       coalesce(sum(l.valor) filter (where l.tipo = 'receita'), 0)
         - coalesce(sum(l.valor) filter (where l.tipo = 'despesa'), 0) as saldo,
       coalesce(sum(l.valor) filter (where l.tipo = 'despesa' and l.status <> 'pago'), 0) as a_pagar,
       coalesce(sum(l.valor) filter (where l.tipo = 'despesa' and l.status = 'pago'), 0) as pago
from meses m join anos a on a.id = m.ano_id
left join lancamentos l on l.mes_id = m.id
group by m.familia_id, m.id, a.ano, m.mes, m.status;

create view v_fluxo_anual with (security_invoker = true) as
select familia_id, ano, mes, receitas, despesas, saldo,
       sum(saldo) over (partition by familia_id, ano order by mes) as saldo_acumulado
from v_resumo_mes;

create view v_gastos_categoria with (security_invoker = true) as
select l.familia_id, l.mes_id, c.id as categoria_id, c.nome as categoria, c.parent_id, c.cor,
       sum(l.valor) as total,
       round(100 * sum(l.valor) / nullif(sum(sum(l.valor)) over (partition by l.mes_id), 0), 1) as percentual
from lancamentos l join categorias c on c.id = l.categoria_id
where l.tipo = 'despesa'
group by l.familia_id, l.mes_id, c.id, c.nome, c.parent_id, c.cor;

create view v_orcamento_mes with (security_invoker = true) as
select o.familia_id, o.mes_id, m.ano_id, m.mes, o.categoria_id, c.nome as categoria, c.modo_orcamento,
       o.valor_planejado,
       coalesce(g.gasto, 0) as gasto,
       o.valor_planejado - coalesce(g.gasto, 0) as restante,
       case when c.modo_orcamento = 'rollover'
            then sum(o.valor_planejado - coalesce(g.gasto, 0)) over (partition by m.ano_id, o.categoria_id order by m.mes)
            else o.valor_planejado - coalesce(g.gasto, 0) end as disponivel
from orcamentos o
join meses m on m.id = o.mes_id
join categorias c on c.id = o.categoria_id
left join (select mes_id, categoria_id, sum(valor) as gasto from lancamentos
           where tipo = 'despesa' group by mes_id, categoria_id) g
  on g.mes_id = o.mes_id and g.categoria_id = o.categoria_id;

create view v_saldo_contas with (security_invoker = true) as
select c.familia_id, c.id as conta_id, c.nome, c.tipo,
       c.saldo_inicial + coalesce(sum(case
         when l.tipo = 'receita'       and l.conta_id = c.id and l.status = 'pago' then l.valor
         when l.tipo = 'despesa'       and l.conta_id = c.id and l.status = 'pago' then -l.valor
         when l.tipo = 'transferencia' and l.conta_id = c.id then -l.valor
         when l.tipo = 'transferencia' and l.conta_destino_id = c.id then l.valor
         else 0 end), 0) as saldo_atual
from contas_cartoes c
left join lancamentos l on l.conta_id = c.id or l.conta_destino_id = c.id
where c.tipo <> 'cartao' and c.ativa
group by c.familia_id, c.id, c.nome, c.tipo, c.saldo_inicial;

create view v_cartoes_mes with (security_invoker = true) as
select l.familia_id, l.mes_id, c.id as conta_id, c.nome, c.limite, c.dia_fechamento, c.dia_vencimento,
       sum(l.valor) as fatura,
       round(100 * sum(l.valor) / nullif(c.limite, 0), 1) as percentual_limite
from lancamentos l join contas_cartoes c on c.id = l.conta_id
where c.tipo = 'cartao' and l.tipo = 'despesa'
group by l.familia_id, l.mes_id, c.id, c.nome, c.limite, c.dia_fechamento, c.dia_vencimento;

create view v_patrimonio with (security_invoker = true) as
select familia_id, ativos, passivos, ativos - passivos as liquido from (
  select f.id as familia_id,
    coalesce((select sum(valor) from patrimonio_itens where familia_id = f.id and tipo = 'ativo'), 0)
      + coalesce((select sum(saldo_atual) from v_saldo_contas where familia_id = f.id), 0) as ativos,
    coalesce((select sum(valor) from patrimonio_itens where familia_id = f.id and tipo = 'passivo'), 0)
      + coalesce((select sum(saldo_devedor) from dividas where familia_id = f.id and ativa), 0) as passivos
  from familias f
) t;

create view v_saldo_membros with (security_invoker = true) as
select m.familia_id, m.id as membro_id, m.nome,
       coalesce(p.pago, 0) - coalesce(d.devido, 0) + coalesce(a1.enviado, 0) - coalesce(a2.recebido, 0) as saldo
from membros m
left join (select l.membro_id, sum(l.valor) as pago from lancamentos l
           where l.tipo = 'despesa' and exists (select 1 from lancamento_divisoes x where x.lancamento_id = l.id)
           group by l.membro_id) p on p.membro_id = m.id
left join (select membro_id, sum(valor) as devido from lancamento_divisoes group by membro_id) d on d.membro_id = m.id
left join (select de_membro, sum(valor) as enviado from acertos group by de_membro) a1 on a1.de_membro = m.id
left join (select para_membro, sum(valor) as recebido from acertos group by para_membro) a2 on a2.para_membro = m.id;

do $do$
declare t text;
begin
  foreach t in array array['perfis','familias','membros','convites','anos','meses','categorias','tags',
    'contas_cartoes','recorrencias','importacoes','lancamentos','lancamento_tags','regras_categorizacao',
    'orcamentos','metas','aportes_meta','dividas','patrimonio_itens','patrimonio_snapshots',
    'lancamento_divisoes','acertos','sugestoes','notificacoes','conhecimento','conversas_ia',
    'mensagens_ia','exportacoes','historico']
  loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $do$;

create policy perfis_ler on perfis for select using (id = auth.uid());
create policy perfis_editar on perfis for update using (id = auth.uid());

create policy familias_ler on familias for select using (eh_membro(id));
create policy familias_editar on familias for update using (eh_dono(id));
create policy familias_apagar on familias for delete using (eh_dono(id));

create policy membros_ler on membros for select using (eh_membro(familia_id));
create policy membros_inserir on membros for insert
  with check (pode_editar(familia_id) and usuario_id is null and papel <> 'dono');
create policy membros_editar on membros for update using (pode_editar(familia_id));
create policy membros_apagar on membros for delete using (eh_dono(familia_id));

create policy convites_ler on convites for select using (pode_editar(familia_id));
create policy convites_apagar on convites for delete using (pode_editar(familia_id));

do $do$
declare t text;
begin
  foreach t in array array['anos','meses','categorias','tags','contas_cartoes','recorrencias','importacoes',
    'lancamentos','lancamento_tags','regras_categorizacao','orcamentos','metas','aportes_meta','dividas',
    'patrimonio_itens','patrimonio_snapshots','lancamento_divisoes','acertos','sugestoes',
    'conversas_ia','mensagens_ia']
  loop
    execute format('create policy %I on %I for select using (eh_membro(familia_id))', t || '_ler', t);
    execute format('create policy %I on %I for insert with check (pode_editar(familia_id))', t || '_inserir', t);
    execute format('create policy %I on %I for update using (pode_editar(familia_id))', t || '_editar', t);
    execute format('create policy %I on %I for delete using (pode_editar(familia_id))', t || '_apagar', t);
  end loop;
end $do$;

create policy notificacoes_ler on notificacoes for select using (usuario_id = auth.uid());
create policy notificacoes_editar on notificacoes for update using (usuario_id = auth.uid());
create policy notificacoes_apagar on notificacoes for delete using (usuario_id = auth.uid());

create policy conhecimento_ler on conhecimento for select to authenticated using (true);

create policy exportacoes_ler on exportacoes for select using (eh_membro(familia_id));
create policy exportacoes_apagar on exportacoes for delete using (pode_editar(familia_id));

create policy historico_ler on historico for select using (eh_membro(familia_id));

insert into storage.buckets (id, name, public) values
  ('orcamentos', 'orcamentos', false), ('comprovantes', 'comprovantes', false)
on conflict (id) do nothing;

create policy storage_ler on storage.objects for select to authenticated
  using (bucket_id in ('orcamentos','comprovantes') and (storage.foldername(name))[1] in
    (select familia_id::text from membros where usuario_id = auth.uid()));
create policy storage_enviar on storage.objects for insert to authenticated
  with check (bucket_id in ('orcamentos','comprovantes') and (storage.foldername(name))[1] in
    (select familia_id::text from membros where usuario_id = auth.uid() and papel in ('dono','editor')));
create policy storage_apagar on storage.objects for delete to authenticated
  using (bucket_id in ('orcamentos','comprovantes') and (storage.foldername(name))[1] in
    (select familia_id::text from membros where usuario_id = auth.uid() and papel in ('dono','editor')));

insert into conhecimento (titulo, categoria, conteudo) values
('Regra 50/30/20', 'orçamento',
 'Referência simples: cerca de 50% da renda para necessidades, 30% para desejos e 20% para poupança e quitação de dívidas. É um ponto de partida, não uma lei: ajuste à sua realidade.'),
('Reserva de emergência', 'poupança',
 'Costuma-se recomendar guardar o equivalente a 3 a 6 meses de despesas essenciais em aplicação com liquidez diária e baixo risco, antes de buscar investimentos mais arriscados.'),
('Avalanche x bola de neve', 'dívidas',
 'Avalanche: pagar primeiro a dívida com maior taxa de juros, o que gasta menos juros no total. Bola de neve: quitar primeiro a menor dívida, o que dá motivação rápida. Em ambos, pague o mínimo das demais.'),
('Rotativo do cartão', 'dívidas',
 'O crédito rotativo do cartão e o cheque especial estão entre as dívidas mais caras. Se não der para pagar a fatura inteira, compare com parcelar a fatura ou um empréstimo de juros menores, e evite entrar no rotativo.'),
('Como sair do vermelho', 'dívidas',
 'Passos: 1) liste todas as dívidas com saldo e juros; 2) corte gastos não essenciais; 3) negocie prazos e juros (renegociações e feirões); 4) escolha avalanche ou bola de neve; 5) evite novas dívidas até quitar.'),
('Orçamento base zero', 'orçamento',
 'Cada real da renda recebe uma função (gasto, poupança ou dívida) até a renda menos as destinações chegar a zero. Ajuda a ver para onde o dinheiro vai antes de gastar.'),
('Saldo que sobra de uma categoria', 'orçamento',
 'No orçamento com rollover, o que não foi gasto numa categoria passa para o mês seguinte. No orçamento flexível, o valor volta ao total livre do mês.'),
('Assinaturas e gastos recorrentes', 'cortes',
 'Revise assinaturas, planos e serviços a cada trimestre. Cancele o que não usa e compare preços. Pequenos valores recorrentes somam bastante ao longo do ano.'),
('Compras parceladas', 'cartão',
 'Parcelas comprometem a renda dos meses futuros. Antes de parcelar, some as parcelas já existentes e confira se o total mensal de parcelas cabe no orçamento.'),
('Diferença entre CDB, Tesouro Selic e poupança', 'investimentos',
 'São opções de renda fixa com características diferentes de rentabilidade, liquidez e garantia. Compare taxas atuais, prazo e liquidez antes de escolher; isto é informação geral, não recomendação individual.');

do $do$
declare f record;
begin
  for f in select oid::regprocedure as sig from pg_proc
           where pronamespace = 'public'::regnamespace and prokind = 'f'
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $do$;
