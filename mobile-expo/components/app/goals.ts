import { Gem, PiggyBank, ShieldCheck, Target } from 'lucide-react-native';

import type { GoalType } from '@/lib/types';

export const GOAL_ICON: Record<GoalType, typeof Target> = { economia: PiggyBank, reserva_emergencia: ShieldCheck, sonho: Gem };
export const GOAL_LABEL: Record<GoalType, string> = { economia: 'Economia', reserva_emergencia: 'Reserva de emergência', sonho: 'Sonho' };

/** How much to save per month to reach the goal by its deadline. */
export function perMonth(alvo: number, atual: number, prazo: string | null): number | null {
  if (!prazo || atual >= alvo) return null;
  const now = new Date();
  const [y, m] = prazo.split('-').map(Number);
  const months = Math.max(1, (y - now.getFullYear()) * 12 + (m - (now.getMonth() + 1)));
  return (alvo - atual) / months;
}
