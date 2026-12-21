import { loadMonthRows, monthLabel, resolveMonth, Row } from './finance';

export type TxKind = 'receita' | 'despesa' | 'transferencia';
export type TxStatus = 'pendente' | 'pago' | 'atrasado';
export type Tx = {
  id: string;
  kind: TxKind;
  title: string;
  category: string;
  amount: number;
  status: TxStatus;
  date: string | null; // yyyy-mm-dd used to group the list
};
export type TxFilter = 'todos' | 'entradas' | 'saidas' | 'apagar';
export type DayGroup = { date: string | null; label: string; items: Tx[] };
export type MonthTransactions = { monthLabel: string; items: Tx[]; income: number; expenses: number; toPay: number };

const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

const isoToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** A pending expense whose due date has passed counts as overdue, even if the row still says "pendente". */
export function effectiveStatus(tx: Pick<Tx, 'kind' | 'status' | 'date'>, today = isoToday()): TxStatus {
  if (tx.status === 'pago') return 'pago';
  if (tx.kind === 'despesa' && tx.date && tx.date < today) return 'atrasado';
  return tx.status;
}

export function toTx(row: Row, catName: Map<string, string>): Tx {
  const kind = (['receita', 'despesa', 'transferencia'].includes(row.tipo) ? row.tipo : 'despesa') as TxKind;
  return {
    id: row.id,
    kind,
    title: row.descricao,
    category: catName.get(row.categoria_id ?? '') ?? (kind === 'receita' ? 'Receita' : 'Sem categoria'),
    amount: Number(row.valor),
    status: (['pendente', 'pago', 'atrasado'].includes(row.status) ? row.status : 'pendente') as TxStatus,
    date: row.data_vencimento ?? row.data_pagamento ?? null,
  };
}

export function totals(items: Tx[]) {
  const income = items.filter(t => t.kind === 'receita').reduce((a, t) => a + t.amount, 0);
  const expenses = items.filter(t => t.kind === 'despesa').reduce((a, t) => a + t.amount, 0);
  const toPay = items.filter(t => t.kind === 'despesa' && t.status !== 'pago').reduce((a, t) => a + t.amount, 0);
  return { income, expenses, toPay };
}

export function applyFilter(items: Tx[], filter: TxFilter): Tx[] {
  if (filter === 'entradas') return items.filter(t => t.kind === 'receita');
  if (filter === 'saidas') return items.filter(t => t.kind === 'despesa');
  if (filter === 'apagar') return items.filter(t => t.kind === 'despesa' && t.status !== 'pago');
  return items;
}

export function dayLabel(date: string | null, today = isoToday()): string {
  if (!date) return 'Sem data';
  const [y, m, d] = date.split('-').map(Number);
  const base = `${d} de ${MONTHS[m - 1]}`;
  if (date === today) return `Hoje, ${base}`;
  const t = new Date(`${today}T00:00:00`);
  const yesterday = new Date(t.getTime() - 864e5);
  const yIso = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
  if (date === yIso) return `Ontem, ${base}`;
  return `${WEEKDAYS[new Date(y, m - 1, d).getDay()]}, ${base}`;
}

/** Newest day first; rows without a date go last. */
export function groupByDay(items: Tx[], today = isoToday()): DayGroup[] {
  const map = new Map<string, Tx[]>();
  for (const t of items) {
    const key = t.date ?? '';
    map.set(key, [...(map.get(key) ?? []), t]);
  }
  return [...map.entries()]
    .sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : b.localeCompare(a)))
    .map(([key, list]) => ({ date: key || null, label: dayLabel(key || null, today), items: list }));
}

export async function loadMonthTransactions(year: number, month: number): Promise<MonthTransactions> {
  const ctx = await resolveMonth(year, month);
  const { rows, cats } = await loadMonthRows(ctx);
  const catName = new Map(cats.map(c => [c.id, c.nome]));
  const items = rows.map(r => toTx(r, catName));
  return { monthLabel: monthLabel(year, month), items, ...totals(items) };
}

const demo: Tx[] = [
  { id: 'd1', kind: 'receita', title: 'Salário', category: 'Receita', amount: 6500, status: 'pago', date: '2026-12-21' },
  { id: 'd2', kind: 'despesa', title: 'Supermercado', category: 'Alimentação', amount: 412.3, status: 'pago', date: '2026-12-21' },
  { id: 'd3', kind: 'despesa', title: 'Transporte por app', category: 'Transporte', amount: 38.9, status: 'pago', date: '2026-12-19' },
  { id: 'd4', kind: 'despesa', title: 'Farmácia', category: 'Saúde', amount: 76, status: 'pago', date: '2026-12-19' },
  { id: 'd5', kind: 'despesa', title: 'Internet', category: 'Casa', amount: 119.9, status: 'pendente', date: '2026-12-15' },
  { id: 'd6', kind: 'receita', title: 'Trabalho extra', category: 'Receita', amount: 1950, status: 'pago', date: '2026-12-15' },
  { id: 'd7', kind: 'despesa', title: 'Aluguel', category: 'Moradia', amount: 1800, status: 'pendente', date: '2026-12-28' },
];

/** Sample data for the preview build, shown only with ?demo=1. */
export const DEMO_TRANSACTIONS: MonthTransactions = { monthLabel: 'Dezembro de 2026', items: demo, ...totals(demo) };
