// Pure rules for the fixed bills. No imports at runtime, so they run in Node tests as they are.
import type { Tx } from './types';

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export const monthHasFixed = (month: Tx[]) => month.some(t => t.recurrent);

/** Of the bills just written, the ones the person had already noted by hand (same name and kind). */
export const extraFixed = (before: Tx[], created: Tx[]) =>
  created.filter(c => c.recurrent && c.status !== 'pago' && before.some(b => !b.recurrent && b.kind === c.kind && plain(b.title) === plain(c.title)));

/** First day a new fixed bill counts. When its day already passed this month, it starts next month instead of being born late. */
export function fixedStart(day: number, today: string): string {
  const [y, m, d] = today.split('-').map(Number);
  if (day >= d) return today;
  const next = new Date(y, m, 1);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-01`;
}
