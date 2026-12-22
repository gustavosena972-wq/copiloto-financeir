// Pure calculations for the dashboard and reports. No imports at runtime, so
// they run in Node tests as they are.
import type { Account, Budget, Category, Tx } from './types';

export const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const monthLabel = (y: number, m: number) => `${cap(MONTHS[m - 1])} de ${y}`;

export const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const pad = (n: number) => String(n).padStart(2, '0');
export const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const isoToday = () => isoOf(new Date());
export const shiftMonth = (y: number, m: number, delta: number) => {
  const d = new Date(y, m - 1 + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
};
/** yyyy-mm-dd → dd/mm */
export const shortDate = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');

/** An unpaid expense past its due date counts as overdue, even if the row says "pendente". */
export function effectiveStatus(tx: Pick<Tx, 'kind' | 'status' | 'date'>, today = isoToday()) {
  if (tx.status === 'pago') return 'pago' as const;
  if (tx.kind === 'despesa' && tx.date && tx.date < today) return 'atrasado' as const;
  return tx.status;
}

export function totals(items: Tx[]) {
  let income = 0, expenses = 0, toPay = 0, toReceive = 0;
  for (const t of items) {
    if (t.kind === 'receita') { income += t.amount; if (t.status !== 'pago') toReceive += t.amount; }
    if (t.kind === 'despesa') { expenses += t.amount; if (t.status !== 'pago') toPay += t.amount; }
  }
  const r = (v: number) => Math.round(v * 100) / 100;
  return { income: r(income), expenses: r(expenses), balance: r(income - expenses), toPay: r(toPay), toReceive: r(toReceive) };
}

export type Slice = { id: string | null; name: string; color: string; amount: number; share: number };
export const PALETTE = ['#101114', '#0f6fb8', '#8b919b', '#b9dcf7', '#4a4f58', '#5aa5dc', '#1f3f5c', '#c9cdd3'];

/** Expenses grouped by category, biggest first; the rest folded into "Outras" after `top`. */
export function byCategory(items: Tx[], cats: Category[], top = 5): Slice[] {
  const name = new Map(cats.map(c => [c.id, c]));
  const sums = new Map<string | null, number>();
  let total = 0;
  for (const t of items) {
    if (t.kind !== 'despesa') continue;
    sums.set(t.categoryId, (sums.get(t.categoryId) ?? 0) + t.amount);
    total += t.amount;
  }
  const sorted = [...sums.entries()].sort((a, b) => b[1] - a[1]);
  const head = sorted.slice(0, top);
  const rest = sorted.slice(top).reduce((a, [, v]) => a + v, 0);
  const slices: Slice[] = head.map(([id, amount], k) => ({
    id, amount, share: total ? amount / total : 0,
    name: id ? name.get(id)?.nome ?? 'Sem categoria' : 'Sem categoria',
    color: (id && name.get(id)?.cor) || PALETTE[k % PALETTE.length],
  }));
  if (rest > 0) slices.push({ id: 'outras', name: 'Outras', color: '#a1a1aa', amount: rest, share: total ? rest / total : 0 });
  return slices;
}

export type MonthBar = { year: number; month: number; label: string; income: number; expenses: number };

/** Income and expenses per month for a list of entries spanning several months. */
export function byMonth(items: Tx[], months: { year: number; month: number }[]): MonthBar[] {
  return months.map(({ year, month }) => {
    const t = totals(items.filter(x => x.year === year && x.month === month));
    return { year, month, label: MONTHS_SHORT[month - 1], income: t.income, expenses: t.expenses };
  });
}

/** The last `n` months ending at (y, m), oldest first. */
export const lastMonths = (y: number, m: number, n: number) =>
  Array.from({ length: n }, (_, k) => shiftMonth(y, m, k - n + 1));

export type BudgetLine = { category: Category; planned: number; spent: number; left: number; ratio: number };

export function budgetLines(items: Tx[], cats: Category[], budgets: Budget[]): BudgetLine[] {
  const planned = new Map(budgets.map(b => [b.categoryId, b.planned]));
  return cats
    .filter(c => c.tipo === 'despesa')
    .map(c => {
      const spent = items.filter(t => t.kind === 'despesa' && t.categoryId === c.id).reduce((a, t) => a + t.amount, 0);
      const p = planned.get(c.id) ?? 0;
      return { category: c, planned: p, spent, left: p - spent, ratio: p > 0 ? spent / p : 0 };
    })
    .sort((a, b) => (b.planned > 0 ? 1 : 0) - (a.planned > 0 ? 1 : 0) || b.spent - a.spent);
}

const clampDay = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(Math.min(d, new Date(y, m, 0).getDate()))}`;

/**
 * The bill that closes in month `m`: purchases from last month's closing day up to the
 * day before this month's. `due` is this month when the due day comes after closing, else next month.
 * Null when the card has no closing day; the bill is then the calendar month.
 */
export function billCycle(card: Pick<Account, 'diaFechamento' | 'diaVencimento'>, y: number, m: number) {
  if (!card.diaFechamento) return null;
  const prev = shiftMonth(y, m, -1);
  const dueAt = card.diaVencimento && card.diaVencimento <= card.diaFechamento ? shiftMonth(y, m, 1) : { year: y, month: m };
  return {
    from: clampDay(prev.year, prev.month, card.diaFechamento),
    closes: clampDay(y, m, card.diaFechamento),
    due: card.diaVencimento ? clampDay(dueAt.year, dueAt.month, card.diaVencimento) : null,
  };
}

/** The card's purchases in one bill. `items` must cover the chosen month and the one before it. */
export function cardBill(items: Tx[], card: Account, y: number, m: number) {
  const c = billCycle(card, y, m);
  const list = items.filter(t => t.accountId === card.id && t.kind === 'despesa'
    && (c && t.date ? t.date >= c.from && t.date < c.closes : t.year === y && t.month === m));
  const total = list.reduce((a, t) => a + t.amount, 0);
  const open = list.filter(t => t.status !== 'pago').reduce((a, t) => a + t.amount, 0);
  return { items: list, cycle: c, total: Math.round(total * 100) / 100, open: Math.round(open * 100) / 100, paid: list.length > 0 && open === 0 };
}

export type TxFilter = 'todos' | 'entradas' | 'saidas' | 'apagar';
export function filterTxs(items: Tx[], f: { kind: TxFilter; search?: string; categoryId?: string | null; tagId?: string | null; accountId?: string | null }) {
  const q = (f.search ?? '').trim().toLowerCase();
  return items.filter(t => {
    if (f.kind === 'entradas' && t.kind !== 'receita') return false;
    if (f.kind === 'saidas' && t.kind !== 'despesa') return false;
    if (f.kind === 'apagar' && !(t.kind === 'despesa' && t.status !== 'pago')) return false;
    if (f.categoryId && t.categoryId !== f.categoryId) return false;
    if (f.tagId && !t.tagIds.includes(f.tagId)) return false;
    if (f.accountId && t.accountId !== f.accountId) return false;
    if (q && !t.title.toLowerCase().includes(q)) return false;
    return true;
  });
}

const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
export function dayLabel(date: string | null, today = isoToday()): string {
  if (!date) return 'Sem data';
  const [y, m, d] = date.split('-').map(Number);
  const base = `${d} de ${MONTHS[m - 1]}`;
  if (date === today) return `Hoje, ${base}`;
  const t = new Date(`${today}T00:00:00`);
  if (date === isoOf(new Date(t.getTime() - 864e5))) return `Ontem, ${base}`;
  return `${WEEKDAYS[new Date(y, m - 1, d).getDay()]}, ${base}`;
}
export function groupByDay(items: Tx[], today = isoToday()) {
  const map = new Map<string, Tx[]>();
  for (const t of items) map.set(t.date ?? '', [...(map.get(t.date ?? '') ?? []), t]);
  return [...map.entries()]
    .sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : b.localeCompare(a)))
    .map(([key, list]) => ({ date: key || null, label: dayLabel(key || null, today), items: list, net: list.reduce((a, t) => a + (t.kind === 'receita' ? t.amount : t.kind === 'despesa' ? -t.amount : 0), 0) }));
}
