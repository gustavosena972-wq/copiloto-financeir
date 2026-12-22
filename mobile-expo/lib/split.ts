// Splitting an expense in equal parts, and who owes whom in the family.
import type { SharedSpend } from './types';

const cents = (v: number) => Math.round(v * 100);

/** Equal parts that add up to the exact amount: the first ones carry the leftover cents. */
export function equalParts(amount: number, ids: string[]): { id: string; amount: number }[] {
  const total = cents(amount);
  const base = Math.floor(total / ids.length);
  const extra = total - base * ids.length;
  return ids.map((id, k) => ({ id, amount: (base + (k < extra ? 1 : 0)) / 100 })).filter(p => p.amount > 0);
}

export type Debt = { from: string; to: string; amount: number };

/** The fewest payments that settle everyone. An installment or a bill only counts from its date on, or once it is paid. */
export function debts(shared: Pick<SharedSpend, 'spends' | 'payments'>, today: string): Debt[] {
  const balance = new Map<string, number>(); // in cents; positive: has money to receive
  const add = (id: string, v: number) => balance.set(id, (balance.get(id) ?? 0) + v);
  for (const s of shared.spends) {
    if (!s.paid && (!s.date || s.date > today)) continue;
    for (const p of s.parts) { add(s.paidBy, cents(p.amount)); add(p.id, -cents(p.amount)); }
  }
  for (const p of shared.payments) { add(p.from, cents(p.amount)); add(p.to, -cents(p.amount)); }
  const order = (a: [string, number], b: [string, number]) => Math.abs(b[1]) - Math.abs(a[1]) || a[0].localeCompare(b[0]);
  const owe = [...balance].filter(([, v]) => v < 0).sort(order);
  const get = [...balance].filter(([, v]) => v > 0).sort(order);
  const out: Debt[] = [];
  for (let i = 0, j = 0; i < owe.length && j < get.length;) {
    const v = Math.min(-owe[i][1], get[j][1]);
    out.push({ from: owe[i][0], to: get[j][0], amount: v / 100 });
    owe[i][1] += v; get[j][1] -= v;
    if (!owe[i][1]) i++;
    if (!get[j][1]) j++;
  }
  return out;
}
