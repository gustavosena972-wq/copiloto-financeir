import { Car, Gem, GraduationCap, House, type LucideIcon, PartyPopper, PiggyBank, Plane, ReceiptText, ShieldCheck, Smartphone } from 'lucide-react-native';

import type { GoalType } from '@/lib/types';

/** Ready ideas for a new goal: they fill in the name, and the person still decides how much. */
export const GOAL_IDEAS: { nome: string; tipo: GoalType }[] = [
  { nome: 'Viagem', tipo: 'sonho' }, { nome: 'Reserva de emergência', tipo: 'reserva_emergencia' }, { nome: 'Carro', tipo: 'sonho' }, { nome: 'Casa', tipo: 'sonho' },
  { nome: 'Celular', tipo: 'economia' }, { nome: 'Estudos', tipo: 'economia' }, { nome: 'Festa', tipo: 'sonho' }, { nome: 'Quitar uma dívida', tipo: 'economia' },
];

const RULES: [RegExp, LucideIcon][] = [
  [/viag|ferias|praia/, Plane], [/carro|moto|veicul/, Car], [/casa|apart|imovel|reforma|movel/, House], [/celular|notebook|computador/, Smartphone],
  [/estud|curso|facul|escola/, GraduationCap], [/festa|casament|anivers/, PartyPopper], [/divida|quitar|empresti/, ReceiptText],
];
const BY_TYPE: Record<GoalType, LucideIcon> = { economia: PiggyBank, reserva_emergencia: ShieldCheck, sonho: Gem };

export function goalIcon(nome: string, tipo: GoalType): LucideIcon {
  const plain = nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return RULES.find(([re]) => re.test(plain))?.[1] ?? BY_TYPE[tipo];
}

/** How much to save per month to reach the goal by its deadline. */
export function perMonth(alvo: number, atual: number, prazo: string | null): number | null {
  if (!prazo || atual >= alvo) return null;
  const now = new Date();
  const [y, m] = prazo.split('-').map(Number);
  const months = Math.max(1, (y - now.getFullYear()) * 12 + (m - (now.getMonth() + 1)));
  return (alvo - atual) / months;
}
