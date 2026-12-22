import assert from 'node:assert/strict';
import { test } from 'node:test';

import { accessNotice } from '../lib/access-notice.ts';
import { advisor } from '../lib/advisor.ts';
import { extraFixed, fixedStart, monthHasFixed } from '../lib/fixed-rules.ts';
import { PLANS, yearly } from '../lib/plans.ts';
import { DEFAULT_PREFS, planReminders } from '../lib/reminders.ts';
import { effectiveStatus, toPayList, withCards } from '../lib/stats.ts';
import type { Account, Recurrence, Tx } from '../lib/types.ts';

const card = (diaFechamento: number | null, diaVencimento: number | null): Account =>
  ({ id: 'k', nome: 'Roxo', tipo: 'cartao', saldoInicial: 0, limite: null, diaFechamento, diaVencimento, ativa: true });
let n = 0;
const tx = (date: string, extra: Partial<Tx> = {}): Tx => {
  const [year, month] = date.split('-').map(Number);
  return { id: `t${n++}`, kind: 'despesa', title: 'Mercado', amount: 50, status: 'pendente', date, paidAt: null, year, month, categoryId: null, accountId: 'k', tagIds: [], installment: null, recurrent: false, note: null, ...extra };
};

test('a card purchase is late only when its bill is', () => {
  const [a, b] = withCards([tx('2026-12-20'), tx('2026-12-28')], [card(25, 5)]);
  assert.deepEqual(a.card, { id: 'k', nome: 'Roxo', due: '2027-01-05', year: 2026, month: 12 });
  assert.equal(b.card!.due, '2027-02-05'); // on or after the closing day: next bill
  assert.equal(effectiveStatus(a, '2026-12-22'), 'pendente');
  assert.equal(effectiveStatus(a, '2027-01-05'), 'pendente');
  assert.equal(effectiveStatus(a, '2027-01-06'), 'atrasado');
  // Due after closing in the same month.
  assert.equal(withCards([tx('2026-12-02')], [card(3, 10)])[0].card!.due, '2026-12-10');
  assert.equal(withCards([tx('2026-12-03')], [card(3, 10)])[0].card!.due, '2027-01-10');
  // Short month, and no closing day.
  assert.equal(withCards([tx('2027-01-20')], [card(null, 31)])[0].card!.due, '2027-02-28');
  // No days informed: the app does not know, so it never says it is late.
  assert.equal(effectiveStatus(withCards([tx('2026-01-02')], [card(null, null)])[0], '2026-12-22'), 'pendente');
  // Paid ones and other accounts stay as they are.
  assert.equal(withCards([tx('2026-12-20', { status: 'pago' })], [card(25, 5)])[0].card, undefined);
  assert.equal(effectiveStatus(tx('2026-12-20', { accountId: null }), '2026-12-22'), 'atrasado');
});

test('the bill is one line, one tip and one reminder', () => {
  const txs = withCards([tx('2026-12-10'), tx('2026-12-20', { amount: 70.1 }), tx('2026-12-24', { title: 'Luz', accountId: null })], [card(25, 28)]);
  assert.deepEqual(toPayList(txs, '2026-12-22').map(x => [x.title, x.amount, x.date]), [['Luz', 50, '2026-12-24'], ['Fatura Roxo', 120.1, '2026-12-28']]);
  const tips = advisor({ txs, cats: [], goals: [], access: null, today: '2026-12-27' }).tips();
  assert.match(tips.find(t => t.key === 'vence')!.text, /Fatura Roxo vence amanhã/);
  const list = planReminders({ txs, recurrences: [], access: null, prefs: { ...DEFAULT_PREFS, on: true, conferir: false, mes: false }, now: new Date(2026, 11, 22, 12) });
  assert.deepEqual(list.map(r => r.id), ['vespera-2026-12-24', 'dia-2026-12-24', 'vespera-2026-12-28', 'dia-2026-12-28'].filter(id => id !== 'x'));
});

test('repeating bills: every period, and on a card only the bill reminds', () => {
  const r = (extra: Partial<Recurrence> & { cartao?: boolean }) => ({ id: 'r', descricao: 'IPVA', tipo: 'despesa' as const, valor: 1, categoryId: null, accountId: null, frequencia: 'anual' as const, diaMes: 20, dataInicio: '2026-01-10', ativa: true, ...extra });
  const ids = (x: ReturnType<typeof r>) => planReminders({ txs: [], recurrences: [x], access: null, prefs: { ...DEFAULT_PREFS, on: true, conferir: false, mes: false }, now: new Date(2026, 11, 22, 12) }).map(i => i.id);
  assert.deepEqual(ids(r({})), ['vespera-2027-01-20', 'dia-2027-01-20']);
  assert.deepEqual(ids(r({ dataInicio: '2026-03-10' })), []);
  assert.deepEqual(ids(r({ cartao: true })), []);
});

test('fixed bills: written once, never twice, never born late', () => {
  assert.equal(monthHasFixed([tx('2026-12-05'), tx('2026-12-05', { recurrent: true })]), true);
  const mine = tx('2026-12-05', { title: 'aluguel ', status: 'pago' });
  const made = [tx('2026-12-05', { title: 'Aluguel', recurrent: true }), tx('2026-12-15', { title: 'Internet', recurrent: true })];
  assert.deepEqual(extraFixed([mine], made).map(t => t.title), ['Aluguel']);
  assert.equal(fixedStart(22, '2026-12-22'), '2026-12-22');
  assert.equal(fixedStart(5, '2026-12-22'), '2027-01-01');
});

test('a plan that renews warns about the charge, not about an end', () => {
  const access = { state: 'paid' as const, until: '2027-01-02T12:00:00Z', daysLeft: null, role: 'dono', renews: true, yearly: false };
  assert.equal(accessNotice(access, Date.parse('2027-01-01T12:00:00Z')), null);
  assert.ok(accessNotice({ ...access, renews: false }, Date.parse('2027-01-01T12:00:00Z')));
  const plan = (a: typeof access) => planReminders({ txs: [], recurrences: [], access: a, prefs: { ...DEFAULT_PREFS, on: true, conferir: false, mes: false }, now: new Date(2026, 11, 22, 12) }).map(r => `${r.id} ${r.at.getDate()} ${r.title}`);
  assert.deepEqual(plan(access), ['renova 30 Seu plano renova em 3 dias']);
  assert.deepEqual(plan({ ...access, yearly: true }), ['renova 26 Seu plano renova em 7 dias']);
});

test('yearly price: per month and saving', () => {
  assert.deepEqual(PLANS.map(p => yearly(p.price.mensal, p.price.anual)), [{ perMonth: 15, saves: 39 }, { perMonth: 10, saves: 40 }]);
  assert.equal(yearly(10, 130).saves, 0);
});
