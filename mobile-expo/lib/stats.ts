// Pure calculations for the dashboard and reports. No imports at runtime, so
// they run in Node tests as they are.
import type { Account, Category, Tx } from './types';

export const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const monthLabel = (y: number, m: number) => `${cap(MONTHS[m - 1])} de ${y}`;

export const CURRENCIES = [
  { code: 'BRL', name: 'Real', symbol: 'R$' }, { code: 'USD', name: 'Dólar', symbol: 'US$' }, { code: 'EUR', name: 'Euro', symbol: '€' },
  { code: 'GBP', name: 'Libra', symbol: '£' }, { code: 'JPY', name: 'Iene', symbol: 'JP¥' }, { code: 'ARS', name: 'Peso argentino', symbol: 'ARS' },
  { code: 'CLP', name: 'Peso chileno', symbol: 'CLP' }, { code: 'UYU', name: 'Peso uruguaio', symbol: 'UYU' }, { code: 'PYG', name: 'Guarani', symbol: 'PYG' },
  { code: 'CAD', name: 'Dólar canadense', symbol: 'CA$' }, { code: 'CHF', name: 'Franco suíço', symbol: 'CHF' },
] as const;
let currency: (typeof CURRENCIES)[number] = CURRENCIES[0];
const currencyListeners = new Set<() => void>();
/** The currency the person chose. It only changes the symbol: amounts are never converted. */
export const getCurrency = () => currency;
export const onCurrency = (f: () => void) => { currencyListeners.add(f); return () => { currencyListeners.delete(f); }; };
export function setCurrency(code: string | null | undefined) {
  const next = CURRENCIES.find(c => c.code === code) ?? CURRENCIES[0];
  if (next === currency) return;
  currency = next;
  currencyListeners.forEach(f => f());
}
/** "Valor" → "Valor (R$)", with the chosen currency. */
export const inMoney = (label: string) => `${label} (${currency.symbol})`;

/** An amount in the chosen currency. */
export const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: currency.code });
/** Always in reais: the price of the plans. */
export const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const pad = (n: number) => String(n).padStart(2, '0');
export const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const isoToday = () => isoOf(new Date());
export const shiftMonth = (y: number, m: number, delta: number) => {
  const d = new Date(y, m - 1 + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
};
/** yyyy-mm-dd → dd/mm */
export const shortDate = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');

/** The day an expense has to be paid. A card purchase is paid with the bill, not on the day it was made. */
export const dueOf = (tx: Pick<Tx, 'date' | 'card'>) => (tx.card ? tx.card.due : tx.date);

/** An unpaid expense past its due date counts as overdue, even if the row says "pendente". */
export function effectiveStatus(tx: Pick<Tx, 'kind' | 'status' | 'date' | 'card'>, today = isoToday()) {
  if (tx.status === 'pago') return 'pago' as const;
  const due = dueOf(tx);
  if (tx.kind === 'despesa' && due && due < today) return 'atrasado' as const;
  return tx.card ? 'pendente' as const : tx.status;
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
export const PALETTE = ['#101114', '#1d63d8', '#f2a93b', '#8b919b', '#12805c', '#4a4f58', '#7a5af0', '#c9cdd3'];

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

/** Expenses grouped by who wrote them down, biggest first. */
export function byPerson(items: Tx[], nameOf: (id: string | null | undefined) => string): Slice[] {
  const sums = new Map<string, number>();
  for (const t of items) if (t.kind === 'despesa') { const n = nameOf(t.byId); sums.set(n, (sums.get(n) ?? 0) + t.amount); }
  const total = [...sums.values()].reduce((a, v) => a + v, 0);
  return [...sums.entries()].sort((a, b) => b[1] - a[1]).map(([name, amount], k) => ({ id: name, name, amount, share: total ? amount / total : 0, color: PALETTE[k % PALETTE.length] }));
}

export type CategoryChange = { id: string | null; name: string; now: number; before: number };
/** Each category's expenses next to the month before. In the current month both count only up to today's day. */
export function compareMonths(items: Tx[], cats: Category[], y: number, m: number, today = isoToday()) {
  const prev = shiftMonth(y, m, -1);
  const [ty, tm, td] = today.split('-').map(Number);
  const day = ty === y && tm === m ? td : null;
  const spent = (yy: number, mm: number) => {
    const out = new Map<string | null, number>();
    for (const t of items) {
      if (t.kind !== 'despesa' || t.year !== yy || t.month !== mm) continue;
      if (day && t.date && Number(t.date.slice(8, 10)) > day) continue;
      out.set(t.categoryId, (out.get(t.categoryId) ?? 0) + t.amount);
    }
    return out;
  };
  const a = spent(y, m); const b = spent(prev.year, prev.month);
  const name = new Map(cats.map(c => [c.id, c.nome]));
  const list: CategoryChange[] = [...new Set([...a.keys(), ...b.keys()])]
    .map(id => ({ id, name: (id && name.get(id)) || 'Sem categoria', now: a.get(id) ?? 0, before: b.get(id) ?? 0 }))
    .filter(c => Math.abs(c.now - c.before) >= 0.01)
    .sort((x, z) => Math.abs(z.now - z.before) - Math.abs(x.now - x.before));
  const total = (s: Map<string | null, number>) => [...s.values()].reduce((x, v) => x + v, 0);
  return { day, list, now: total(a), before: total(b) };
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

export type MonthTip = { key: string; text: string };

/** What is worth knowing about the month, most useful first. */
export function monthTips(items: Tx[], before: Tx[], cats: Category[], month: { year: number; month: number }, today = isoToday()): MonthTip[] {
  const t = totals(items);
  const tips: MonthTip[] = [];
  const late = toPayList(items, today).filter(x => x.late);
  if (late.length) tips.push({ key: 'atrasado', text: `${late.length === 1 ? 'Tem 1 conta atrasada' : `Tem ${late.length} contas atrasadas`}: ${brl(late.reduce((a, x) => a + x.amount, 0))}.` });
  if (t.toPay > 0) tips.push({ key: 'pagar', text: `Ainda falta pagar ${brl(t.toPay)} neste mês.` });
  if (t.balance >= 0) tips.push({ key: 'sobra', text: t.balance > 0 ? `Pelo que você anotou, sobram ${brl(t.balance)}.` : 'Pelo que você anotou, entra e sai o mesmo valor.' });
  else tips.push({ key: 'falta', text: `Pelo que você anotou, faltam ${brl(-t.balance)} para fechar o mês.` });
  // In the current month only the same days are compared, or the past would always look worse.
  const now = today.slice(0, 7) === `${month.year}-${pad(month.month)}`;
  const day = today.slice(8, 10);
  const upTo = (list: Tx[]) => list.filter(x => x.kind === 'despesa' && (!now || !x.date || x.date.slice(8, 10) <= day)).reduce((a, x) => a + x.amount, 0);
  const [a, b] = [upTo(items), upTo(before)];
  if (a > 0 && b > 0 && Math.abs(a - b) >= 1) tips.push({ key: 'comparar', text: `${now ? `Até o dia ${Number(day)}, você` : 'Você'} gastou ${brl(Math.abs(a - b))} ${a < b ? 'a menos' : 'a mais'} que no mês anterior.` });
  const top = byCategory(items, cats, 1)[0];
  if (top?.id) tips.push({ key: 'maior', text: `Seu maior gasto é ${top.name}: ${brl(top.amount)}.` });
  return tips;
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

/** Tells each unpaid card purchase which bill it belongs to and when that bill is due. */
export function withCards(items: Tx[], accounts: Account[]): Tx[] {
  const cards = new Map(accounts.filter(a => a.tipo === 'cartao').map(a => [a.id, a]));
  if (!cards.size) return items;
  return items.map(t => {
    const c = t.kind === 'despesa' && t.status !== 'pago' && t.accountId ? cards.get(t.accountId) : undefined;
    if (!c) return t;
    let bill = { year: t.year, month: t.month };
    let due: string | null = null;
    if (c.diaFechamento && t.date) {
      const [y, m] = t.date.split('-').map(Number);
      bill = t.date < billCycle(c, y, m)!.closes ? { year: y, month: m } : shiftMonth(y, m, 1);
      due = billCycle(c, bill.year, bill.month)!.due;
    } else if (c.diaVencimento) {
      const next = shiftMonth(t.year, t.month, 1); // no closing day: the month's purchases are due in the next one
      due = clampDay(next.year, next.month, c.diaVencimento);
    }
    return { ...t, card: { id: c.id, nome: c.nome, due, ...bill } };
  });
}

export type ToPay = { key: string; title: string; amount: number; date: string; late: boolean; tx: Tx; card: Tx['card'] };
/** What is left to pay, by due date: each bill is one line, and so is each open card bill. */
export function toPayList(items: Tx[], today = isoToday()): ToPay[] {
  const map = new Map<string, ToPay>();
  for (const t of items) {
    const date = dueOf(t);
    if (t.kind !== 'despesa' || t.status === 'pago' || !date) continue;
    const key = t.card ? `${t.card.id}-${t.card.year}-${t.card.month}` : t.id;
    const cur = map.get(key);
    if (cur) cur.amount = Math.round((cur.amount + t.amount) * 100) / 100;
    else map.set(key, { key, title: t.card ? `Fatura ${t.card.nome}` : t.title, amount: t.amount, date, late: date < today, tx: t, card: t.card });
  }
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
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
export function filterTxs(items: Tx[], f: { kind: TxFilter; search?: string; categoryId?: string | null; tagId?: string | null; accountId?: string | null; byId?: string | null }) {
  const q = (f.search ?? '').trim().toLowerCase();
  return items.filter(t => {
    if (f.kind === 'entradas' && t.kind !== 'receita') return false;
    if (f.kind === 'saidas' && t.kind !== 'despesa') return false;
    if (f.kind === 'apagar' && !(t.kind === 'despesa' && t.status !== 'pago')) return false;
    if (f.categoryId && t.categoryId !== f.categoryId) return false;
    if (f.tagId && !t.tagIds.includes(f.tagId)) return false;
    if (f.accountId && t.accountId !== f.accountId) return false;
    if (f.byId && t.byId !== f.byId) return false;
    if (q && !t.title.toLowerCase().includes(q)) return false;
    return true;
  });
}

const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
export const weekday = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return WEEKDAYS[new Date(y, m - 1, d).getDay()]; };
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
