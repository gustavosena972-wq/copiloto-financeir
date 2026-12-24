// The most the person wants to spend per category in a month, and how the month is going against it.
import type { Category, Tx } from './types';
import { brl } from './stats.ts';

export type Limit = { categoryId: string; name: string; limit: number; spent: number; left: number; ratio: number };
/** From here on it is time to warn. */
export const NEAR = 0.8;

const cents = (v: number) => Math.round(v * 100) / 100;

/** The limits of one month, the tightest first. `month` holds only that month's entries. */
export function limitsOf(month: Tx[], cats: Category[]): Limit[] {
  return cats.filter(c => c.tipo === 'despesa' && c.limite).map(c => {
    const spent = cents(month.filter(t => t.kind === 'despesa' && t.categoryId === c.id).reduce((a, t) => a + t.amount, 0));
    return { categoryId: c.id, name: c.nome, limit: c.limite!, spent, left: cents(c.limite! - spent), ratio: spent / c.limite! };
  }).sort((a, b) => b.ratio - a.ratio);
}

export const limitText = (l: Limit) => (l.left > 0 ? `Restam ${brl(l.left)}` : l.left === 0 ? 'Chegou no limite' : `Passou ${brl(-l.left)}`);

/** Said right after an expense is saved, when its category has a limit. */
export function afterExpense(l: Limit): string {
  if (l.left < 0) return `Você passou ${brl(-l.left)} do limite de ${l.name}`;
  if (l.left === 0) return `Você chegou no limite de ${l.name}`;
  return `${l.ratio >= NEAR ? 'Atenção: só restam' : 'Ainda dá para gastar'} ${brl(l.left)} em ${l.name}`;
}

/** Round values to choose from, based on what the person usually spends. */
export function suggestLimits(usual: number): { label: string; value: number }[] {
  if (usual < 20) return [];
  const step = usual >= 200 ? 10 : 5;
  const round = (v: number) => Math.round(v / step) * step;
  const same = round(usual); const less = round(usual * 0.9);
  return [{ label: 'O de sempre', value: same }, ...(less < same ? [{ label: '10% a menos', value: less }] : [])];
}
