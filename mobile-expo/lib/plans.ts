// The plans on sale. The real price always comes from Google Play; these are shown only where it is not available.
import type { PlanKey } from './types';

export type Cycle = 'mensal' | 'anual';
export type Plan = { key: PlanKey; product: string; name: string; people: string; price: Record<Cycle, number>; perks: string[] };

export const PLANS: Plan[] = [
  {
    key: 'max', product: 'zelo_familia', name: 'Família', people: 'Até 6 pessoas', price: { mensal: 24.9, anual: 179.9 },
    perks: ['Cada pessoa com o próprio login', 'Veja quem anotou cada gasto', 'Contas que só você vê', 'Tudo do plano Pessoal'],
  },
  {
    key: 'pro', product: 'zelo_pessoal', name: 'Pessoal', people: 'Até 2 pessoas', price: { mensal: 16.9, anual: 119.9 },
    perks: ['Gastos, contas, cartões e metas', 'Limite de gasto por categoria', 'Reserva para emergência calculada para você', 'Contas fixas anotadas sozinhas', 'Relatórios e importação de extrato'],
  },
];

/** What the yearly plan really costs per month and how much it saves, from the prices being shown. */
export function yearly(month: number, year: number) {
  const saves = Math.floor((1 - year / (month * 12)) * 100);
  return { perMonth: Math.ceil((year / 12) * 100) / 100, saves: saves > 0 ? saves : 0 };
}
