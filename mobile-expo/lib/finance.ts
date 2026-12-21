import { supabase } from './supabase';

export type Bill = { id: string; title: string; detail: string; amount: number };
export type CategoryShare = { name: string; amount: number; share: number };
export type MonthSummary = {
  monthLabel: string;
  balance: number;
  income: number;
  expenses: number;
  upcoming: Bill[];
  categories: CategoryShare[];
  trialDaysLeft: number | null;
};

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export function monthLabel(year: number, month: number): string {
  const name = MONTHS[month - 1];
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} de ${year}`;
}

export const brl = (value: number) =>
  value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const shortDate = (iso: string) => {
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
};

export type Row = {
  id: string;
  tipo: string;
  descricao: string;
  valor: number;
  status: string;
  data_vencimento: string | null;
  data_pagamento?: string | null;
  categoria_id: string | null;
};

export type MonthContext = {
  familyId: string;
  monthId: string | null;
  trialDaysLeft: number | null;
};

/** Resolves the signed-in user's family and the id of one month (null if the month does not exist yet). */
export async function resolveMonth(year: number, month: number): Promise<MonthContext> {
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) throw new Error('Sessão expirada. Entre novamente.');

  const { data: member, error: memberError } = await supabase
    .from('membros')
    .select('familia_id,familias(acesso_ate)')
    .eq('usuario_id', user.id)
    .maybeSingle();
  if (memberError) throw memberError;
  if (!member) throw new Error('Sua conta ainda não tem uma família.');

  const context: MonthContext = {
    familyId: member.familia_id,
    monthId: null,
    trialDaysLeft: trialDays(user.created_at, member.familias),
  };
  const { data: yearRow } = await supabase
    .from('anos').select('id').eq('familia_id', member.familia_id).eq('ano', year).maybeSingle();
  if (!yearRow) return context;
  const { data: monthRow } = await supabase
    .from('meses').select('id').eq('ano_id', yearRow.id).eq('mes', month).maybeSingle();
  return { ...context, monthId: monthRow?.id ?? null };
}

/** Loads the month's transactions and the family's categories, read-only. */
export async function loadMonthRows(ctx: MonthContext) {
  if (!ctx.monthId) return { rows: [] as Row[], cats: [] as { id: string; nome: string }[] };
  const [{ data: rows, error: rowsError }, { data: cats, error: catsError }] = await Promise.all([
    supabase.from('lancamentos')
      .select('id,tipo,descricao,valor,status,data_vencimento,data_pagamento,categoria_id')
      .eq('mes_id', ctx.monthId),
    supabase.from('categorias').select('id,nome').eq('familia_id', ctx.familyId),
  ]);
  if (rowsError) throw rowsError;
  if (catsError) throw catsError;
  return { rows: (rows ?? []) as Row[], cats: cats ?? [] };
}

/** Loads the signed-in family's figures for one month, read-only. */
export async function loadMonthSummary(year: number, month: number): Promise<MonthSummary> {
  const ctx = await resolveMonth(year, month);
  const { rows, cats } = await loadMonthRows(ctx);
  return summarize(year, month, rows, cats, ctx.trialDaysLeft);
}

function trialDays(createdAt: string, family: unknown): number | null {
  const accessUntil = (family as { acesso_ate?: string | null } | null)?.acesso_ate;
  if (accessUntil && new Date(accessUntil) > new Date()) return null;
  const end = new Date(createdAt).getTime() + 7 * 864e5;
  const left = Math.ceil((end - Date.now()) / 864e5);
  return left > 0 ? left : 0;
}

export function summarize(
  year: number, month: number, rows: Row[], cats: { id: string; nome: string }[], trialDaysLeft: number | null,
): MonthSummary {
  const income = rows.filter(r => r.tipo === 'receita').reduce((a, r) => a + Number(r.valor), 0);
  const expenseRows = rows.filter(r => r.tipo === 'despesa');
  const expenses = expenseRows.reduce((a, r) => a + Number(r.valor), 0);
  const catName = new Map(cats.map(c => [c.id, c.nome]));

  const today = new Date(); today.setHours(0, 0, 0, 0);
  const limit = new Date(today.getTime() + 7 * 864e5);
  const upcoming = expenseRows
    .filter(r => r.status !== 'pago' && r.data_vencimento)
    .filter(r => { const d = new Date(`${r.data_vencimento}T00:00:00`); return d <= limit; })
    .sort((a, b) => String(a.data_vencimento).localeCompare(String(b.data_vencimento)))
    .slice(0, 5)
    .map(r => ({
      id: r.id,
      title: r.descricao,
      detail: `${catName.get(r.categoria_id ?? '') ?? 'Sem categoria'} · vence ${shortDate(String(r.data_vencimento))}`,
      amount: Number(r.valor),
    }));

  const byCat = new Map<string, number>();
  for (const r of expenseRows) {
    const name = catName.get(r.categoria_id ?? '') ?? 'Sem categoria';
    byCat.set(name, (byCat.get(name) ?? 0) + Number(r.valor));
  }
  const categories = [...byCat.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([name, amount]) => ({ name, amount, share: expenses > 0 ? amount / expenses : 0 }));

  return { monthLabel: monthLabel(year, month), balance: income - expenses, income, expenses, upcoming, categories, trialDaysLeft };
}

/** Sample figures for the preview build, shown only with ?demo=1. */
export const DEMO_SUMMARY: MonthSummary = {
  monthLabel: 'Dezembro de 2026',
  balance: 3330,
  income: 8450,
  expenses: 5120,
  upcoming: [
    { id: '1', title: 'Aluguel', detail: 'Moradia · vence 05/01', amount: 1800 },
    { id: '2', title: 'Conta de luz', detail: 'Casa · vence 07/01', amount: 210.4 },
    { id: '3', title: 'Cartão de crédito', detail: 'Cartões · vence 08/01', amount: 1312.9 },
  ],
  categories: [
    { name: 'Moradia', amount: 1945, share: 0.38 },
    { name: 'Alimentação', amount: 1382, share: 0.27 },
    { name: 'Transporte', amount: 973, share: 0.19 },
  ],
  trialDaysLeft: 5,
};
