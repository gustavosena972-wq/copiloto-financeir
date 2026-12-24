// The emergency reserve: how many months the family could live on what is saved.
import type { Goal } from './types';

export type Reserve = { perMonth: number; goal: Goal | null; saved: number; months: number };

/** `perMonth` is what a month usually costs. Null while there is not enough written down to know it. */
export function reserveOf(perMonth: number, goals: Goal[]): Reserve | null {
  if (perMonth <= 0) return null;
  const all = goals.filter(g => g.tipo === 'reserva_emergencia');
  const saved = all.reduce((a, g) => a + g.atual, 0);
  return { perMonth, goal: all[0] ?? null, saved, months: saved / perMonth };
}

/** A target easy to remember, never below what the months cost. */
export function reserveTarget(perMonth: number, months: number): number {
  const v = perMonth * months;
  const step = v >= 5000 ? 500 : v >= 1000 ? 100 : 50;
  return Math.ceil(v / step) * step;
}

export function coverText(months: number): string {
  if (months < 0.5) return 'Cobre menos de meio mês dos seus gastos';
  const half = Math.floor(months * 2) / 2;
  const whole = Math.floor(half);
  if (whole < 1) return 'Cobre meio mês dos seus gastos';
  return `Cobre ${whole} ${whole === 1 ? 'mês' : 'meses'}${half > whole ? ' e meio' : ''} dos seus gastos`;
}
