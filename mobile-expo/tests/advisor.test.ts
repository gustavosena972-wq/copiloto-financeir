import assert from 'node:assert/strict';
import { test } from 'node:test';

import { advisor } from '../lib/advisor.ts';
import { DEFAULT_PREFS, planReminders } from '../lib/reminders.ts';
import { promoToNotify, validPromos } from '../lib/promo.ts';
import type { Category, Recurrence, Tx } from '../lib/types.ts';

const today = '2026-12-20';
const cats: Category[] = [
  { id: 'casa', nome: 'Moradia', tipo: 'despesa', cor: null },
  { id: 'lazer', nome: 'Lazer', tipo: 'despesa', cor: null },
  { id: 'saude', nome: 'Saúde', tipo: 'despesa', cor: null },
];
let n = 0;
const tx = (date: string, amount: number, categoryId: string | null, extra: Partial<Tx> = {}): Tx => {
  const [year, month] = date.split('-').map(Number);
  return { id: String(n++), kind: 'despesa', title: 'Gasto', amount, date, year, month, status: date <= today ? 'pago' : 'pendente', paidAt: null, categoryId, accountId: null, tagIds: [], installment: null, recurrent: false, note: null, ...extra };
};
const pay = (date: string, amount = 3000) => tx(date, amount, null, { kind: 'receita', title: 'Salário' });
// Two equal months: 3000 in, 1000 rent on day 5, 200 leisure on day 10, 300 leisure on day 25.
const past = ['2026-10', '2026-11'].flatMap(m => [pay(`${m}-05`), tx(`${m}-05`, 1000, 'casa'), tx(`${m}-10`, 200, 'lazer'), tx(`${m}-25`, 300, 'lazer')]);
const now = [pay('2026-12-05'), tx('2026-12-05', 1000, 'casa'), tx('2026-12-10', 500, 'lazer')];
const make = (txs: Tx[], extra = {}) => advisor({ txs, cats, goals: [], access: null, today, ...extra });
const say = (b: ReturnType<typeof make>) => b.tips().map(t => t.text).join(' ').replace(/\u00a0/g, ' ');

test('forecast sets aside what usually still comes this month', () => {
  // 3000 - 1500 noted - 300 usual after day 20 = 1200
  assert.equal(make([...past, ...now]).forecast, 1200);
  // Already written down: not counted twice.
  assert.equal(make([...past, ...now, tx('2026-12-28', 300, 'lazer')]).forecast, 1200);
  // One month of history is not enough to guess.
  assert.equal(make([...past.slice(0, 4), ...now]).forecast, 1500);
});

test('daily allowance uses the days that are left, today included', () => {
  assert.deepEqual(make([...past, ...now]).canSpend, { total: 1200, perDay: 100, daysLeft: 12, lastDay: 31 });
  assert.equal(make(past).canSpend, null); // no money in yet: nothing to compare with
  assert.match(say(make([...past, pay('2026-12-05', 500), tx('2026-12-05', 1000, 'casa')])), /Cuidado: nesse ritmo, vão faltar R\$ 800/);
});

test('savings compare with the same days and leave essentials alone', () => {
  const s = make([...past, ...now]).savings();
  assert.equal(s[0].name, 'Lazer');
  assert.equal(s[0].perMonth, 300); // 500 until day 20, against 200
  assert.ok(!s.some(x => x.name === 'Moradia'));
  assert.equal(make([...past, ...now, tx('2026-12-11', 900, 'saude')]).savings().some(x => x.name === 'Saúde'), false);
});

test('goal: monthly amount against what is usually left', () => {
  const goals = [{ id: 'g', nome: 'Viagem', tipo: 'sonho' as const, alvo: 6000, atual: 0, prazo: '2027-06-20' }] as never;
  // 6000 in 6 months = 1000; usually 3000 - 1500 = 1500 is left
  const t = say(make([...past, ...now], { goals }));
  assert.match(t, /guarde R\$ 1\.000 por mês/); assert.match(t, /então dá!/);
});

test('reminders and empty accounts', () => {
  const late = tx('2026-12-18', 80, null, { title: 'Luz', status: 'pendente' });
  const b = make([...now, late, tx('2026-12-22', 50, null, { title: 'Água' })], { access: { state: 'trial', daysLeft: 3, until: null, role: 'dono' } });
  assert.match(b.tips()[0].text, /Faltam 3 dias/);
  assert.match(b.tips()[1].text, /Luz venceu há 2 dias/);
  assert.match(b.tips()[2].text, /Água vence em 2 dias/);
  assert.ok(b.tips().every(t => !/NaN|undefined|Infinity/.test(t.text)));
  assert.equal(make([]).tips().length, 1);
  // A month that just ended is summed up in the first week.
  assert.match(say(make(past, { today: '2026-12-01' })), /Novembro fechou: entrou R\$ 3\.000 e saiu R\$ 1\.500\. Sobrou R\$ 1\.500!/);
});

test('phone reminders: day before, same day, no amounts, nothing in the past', () => {
  const at = new Date(2026, 11, 20, 12);
  const rec: Recurrence = { id: 'r', descricao: 'Aluguel', tipo: 'despesa', valor: 900, categoryId: null, accountId: null, frequencia: 'mensal', diaMes: 31, dataInicio: '2026-01-31', ativa: true };
  const args = { txs: [tx('2026-12-22', 50, null, { title: 'Água' }), tx('2026-12-22', 70, null, { title: 'Luz' }), tx('2026-12-10', 9, null, { title: 'Velha', status: 'pendente' })], recurrences: [rec], access: { state: 'trial' as const, daysLeft: 5, until: null, role: 'dono' as const }, prefs: { ...DEFAULT_PREFS, on: true }, now: at };
  const list = planReminders(args as never);
  const ids = list.map(r => r.id);
  assert.deepEqual(ids.filter(i => /2026-12/.test(i)), ['vespera-2026-12-22', 'dia-2026-12-22', 'vespera-2026-12-31', 'dia-2026-12-31']);
  assert.equal(list[0].body, 'Água e Luz vencem amanhã.');
  assert.ok(ids.includes('plano-3') && ids.includes('plano-1') && ids.includes('conferir-3') && ids.includes('mes'));
  assert.ok(list.every(r => r.at > at && !/R\$|\d,\d\d/.test(r.title + r.body)));
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(planReminders({ ...args, prefs: { ...DEFAULT_PREFS, contas: false, conferir: false, mes: false, plano: false } } as never).length, 0);
});

test('offers: only valid and new ones, only during the day, and only for who asked', () => {
  const p = (id: number, inicio: string, fim: string) => ({ id, titulo: 'Oferta', texto: 'Desconto', inicio, fim });
  const list = [p(1, '2026-12-01T00:00:00Z', '2026-12-10T00:00:00Z'), p(2, '2026-12-15T00:00:00Z', '2026-12-31T00:00:00Z'), p(3, '2027-01-02T00:00:00Z', '2027-01-09T00:00:00Z')];
  const noon = new Date(2026, 11, 20, 12);
  assert.deepEqual(validPromos(list, noon).map(x => x.id), [2]);
  assert.equal(promoToNotify(list, [], noon)?.id, 2);
  assert.equal(promoToNotify(list, [2], noon), null);
  assert.equal(promoToNotify(list, [], new Date(2026, 11, 20, 3)), null);
  assert.equal(DEFAULT_PREFS.promo, false);
});

test('first month: only the sum, and it says it is still learning', () => {
  const [y, m] = today.split('-').map(Number);
  const one = (kind: Tx['kind'], amount: number) => ({ id: kind, kind, title: 'x', amount, date: today, year: y, month: m, status: 'pago', categoryId: null, accountId: null, tagIds: [], note: null, installment: null }) as unknown as Tx;
  const said = make([one('receita', 2000), one('despesa', 500)]).tips().find(t => t.key === 'fim')?.text ?? '';
  assert.match(said, /1\.500/);
  assert.match(said, /aprendendo/);
});
