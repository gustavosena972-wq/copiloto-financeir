// Decides which notifications the phone should show. No side effects: lib/notify.ts schedules them.
import type { Access, Recurrence, Tx } from './types';
import { cap, MONTHS, pad, shiftMonth, toPayList } from './stats.ts';

export type ReminderPrefs = { on: boolean; asked: boolean; contas: boolean; conferir: boolean; mes: boolean; plano: boolean; promo: boolean; hour: number };
export const DEFAULT_PREFS: ReminderPrefs = { on: false, asked: false, contas: true, conferir: true, mes: true, plano: true, promo: false, hour: 9 }; // offers only for who asks
export type Reminder = { id: string; at: Date; title: string; body: string; href: string };

const EVERY: Record<Recurrence['frequencia'], number> = { mensal: 1, bimestral: 2, trimestral: 3, semestral: 6, anual: 12 };
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const names = (list: string[]) => (list.length === 1 ? list[0] : list.length === 2 ? `${list[0]} e ${list[1]}` : `${list[0]}, ${list[1]} e mais ${list.length - 2}`);

/** Amounts stay out of the text on purpose: a notification can be read on a locked screen. */
export function planReminders({ txs, recurrences, access, prefs, over = null, limit = null, now = new Date() }: {
  txs: Tx[]; recurrences: (Recurrence & { cartao?: boolean })[]; // `cartao`: paid with the card's bill
  access: Pick<Access, 'state' | 'until' | 'daysLeft' | 'role' | 'renews' | 'yearly'> | null; prefs: ReminderPrefs;
  /** A category that is above the person's normal, to say something useful instead of a generic call. */
  over?: string | null;
  /** A category that is close to the limit the person chose, or past it. */
  limit?: string | null; now?: Date;
}): Reminder[] {
  const list: Reminder[] = [];
  const at = (y: number, m: number, d: number, hour = prefs.hour) => new Date(y, m - 1, d, hour, 0, 0);
  const add = (r: Reminder) => { if (r.at.getTime() > now.getTime() + 60_000) list.push(r); };
  const inDays = (n: number, hour = prefs.hour) => at(now.getFullYear(), now.getMonth() + 1, now.getDate() + n, hour);

  if (prefs.contas) {
    const byDay = new Map<string, string[]>();
    const put = (date: string, title: string) => { const l = byDay.get(date) ?? []; if (!l.some(x => plain(x) === plain(title))) l.push(title); byDay.set(date, l); };
    for (const b of toPayList(txs)) put(b.date, b.title);
    // Repeating bills nobody has written down yet for this month or the next.
    for (const k of [0, 1]) {
      const p = shiftMonth(now.getFullYear(), now.getMonth() + 1, k);
      for (const r of recurrences) {
        if (!r.ativa || r.tipo !== 'despesa' || !r.diaMes || r.cartao) continue;
        if (r.dataInicio) {
          const [sy, sm] = r.dataInicio.split('-').map(Number);
          if ((p.year * 12 + p.month - sy * 12 - sm) % EVERY[r.frequencia] !== 0) continue;
        }
        if (txs.some(t => t.year === p.year && t.month === p.month && plain(t.title) === plain(r.descricao))) continue;
        const day = Math.min(r.diaMes, new Date(p.year, p.month, 0).getDate());
        const date = `${p.year}-${pad(p.month)}-${pad(day)}`;
        if (!r.dataInicio || date >= r.dataInicio) put(date, r.descricao);
      }
    }
    for (const [date, titles] of byDay) {
      const [y, m, d] = date.split('-').map(Number);
      const many = titles.length > 1;
      add({ id: `vespera-${date}`, at: at(y, m, d - 1), title: many ? 'Contas para amanhã' : 'Conta para amanhã', body: `${names(titles)} ${many ? 'vencem' : 'vence'} amanhã.`, href: '/lancamentos?ver=apagar' });
      add({ id: `dia-${date}`, at: at(y, m, d), title: many ? 'Vencem hoje' : 'Vence hoje', body: `${names(titles)}. Já pagou? Marque no app.`, href: '/lancamentos?ver=apagar' });
    }
  }
  if (prefs.conferir) {
    // Planned again each time the app opens, so they only arrive when the person has been away.
    add({ id: 'conferir-3', at: inDays(3, 19), title: 'Vamos conferir seu mês?', body: limit ? `Seu limite de ${limit} está perto do fim. Vem ver como está.` : over ? `Seus gastos com ${over} passaram do seu normal. Vem ver como está.` : 'Faz 3 dias que você não aparece por aqui. Leva um minutinho.', href: '/inicio' });
    add({ id: 'conferir-10', at: inDays(10, 19), title: 'O Zelo está guardando seu lugar', body: 'Anote os gastos da semana e veja como está o mês.', href: '/inicio' });
  }
  if (prefs.mes) {
    const next = shiftMonth(now.getFullYear(), now.getMonth() + 1, 1);
    add({ id: 'mes', at: at(next.year, next.month, 1, 10), title: `${cap(MONTHS[now.getMonth()])} fechou`, body: 'O Zelo já olhou tudo. Veja como foi e onde dá para melhorar.', href: '/inicio' });
  }
  if (prefs.plano && access) {
    const end = access.state === 'trial' && access.role === 'dono' && access.daysLeft !== null ? new Date(now.getTime() + access.daysLeft * 864e5)
      : access.state === 'paid' && access.until && access.role === 'dono' ? new Date(access.until) : null;
    const what = access.state === 'trial' ? 'seus dias grátis' : 'seu plano';
    // Being charged is never a surprise: a week before in the yearly plan, 3 days before in the monthly one.
    if (end && access.renews) {
      const n = access.yearly ? 7 : 3;
      add({ id: 'renova', at: at(end.getFullYear(), end.getMonth() + 1, end.getDate() - n, 10), title: `Seu plano renova em ${n} dias`, body: 'O Google Play cobra sozinho. Se não quiser continuar, cancele antes na tela Planos.', href: '/planos' });
    } else if (end) for (const n of [3, 1]) {
      add({ id: `plano-${n}`, at: at(end.getFullYear(), end.getMonth() + 1, end.getDate() - n, 10), title: n === 1 ? `Amanhã acaba ${what}`.replace('acaba seus', 'acabam seus') : `Faltam ${n} dias para acabar ${what}`, body: 'O que você anotou fica guardado. Veja os planos.', href: '/planos' });
    }
  }
  return list.sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, 40);
}
