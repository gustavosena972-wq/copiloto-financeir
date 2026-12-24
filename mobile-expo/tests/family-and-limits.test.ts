import assert from 'node:assert/strict';
import { test } from 'node:test';

import { accessNotice } from '../lib/access-notice.ts';
import { inviteCode, inviteMessage } from '../lib/invite.ts';
import { afterExpense, limitsOf, suggestLimits } from '../lib/limits.ts';
import { people } from '../lib/people.ts';
import { coverText, reserveOf, reserveTarget } from '../lib/reserve.ts';
import { byPerson, filterTxs } from '../lib/stats.ts';
import type { Category, Goal, Member, Tx } from '../lib/types.ts';

const tx = (amount: number, extra: Partial<Tx> = {}): Tx => ({ id: String(amount), kind: 'despesa', title: 'Gasto', amount, date: '2026-12-10', year: 2026, month: 12, status: 'pago', paidAt: null, categoryId: 'm', accountId: null, tagIds: [], installment: null, recurrent: false, note: null, byId: 'a', ...extra });
const cat = (limite: number | null): Category => ({ id: 'm', nome: 'Mercado', tipo: 'despesa', cor: null, limite });
const plain = (s: string) => s.replace(/\u00a0/g, ' ');
const member = (nome: string, userId: string | null, eu = false): Member => ({ id: nome, nome, papel: 'editor', eu, login: !!userId, userId });

test('invite: the code is found inside the pasted message, whatever happens to the line breaks', () => {
  const code = 'AB12CD34EF56AB12CD34EF56';
  const m = inviteMessage(code);
  for (const t of [m, m.replace(/\n/g, ''), m.replace(/\n/g, ' '), code.toLowerCase(), ` ${code} `]) assert.equal(inviteCode(t), code);
  assert.equal(inviteCode(''), '');
  assert.equal(inviteCode('abc'), 'ABC'); // the server answers that it is not valid
});

test('people: names only when there is someone else, and twins get the whole name', () => {
  const alone = people([member('Rui Dias', 'a', true)]);
  assert.equal(alone.many, false); assert.equal(alone.other('a'), undefined); assert.equal(alone.other('x'), undefined);
  const two = people([member('Rui Dias', 'a', true), member('Ana Lima', 'b'), member('Zeca', null)]);
  assert.equal(two.other('a'), undefined); assert.equal(two.other('b'), 'Ana'); assert.equal(two.other('gone'), 'Quem já saiu'); assert.equal(two.nameOf('a'), 'Você');
  assert.equal(people([member('Rui', 'a', true), member('Ana Lima', 'b'), member('Ana Reis', 'c')]).nameOf('c'), 'Ana Reis');
  const items = [tx(30), tx(70, { byId: 'b' }), tx(900, { kind: 'receita', byId: 'b' })];
  assert.deepEqual(byPerson(items, two.nameOf).map(s => [s.name, s.amount, s.share]), [['Ana', 70, 0.7], ['Você', 30, 0.3]]);
  assert.equal(filterTxs(items, { kind: 'saidas', byId: 'b' } as never).length, 1);
});

test('limits: only expenses of the category count, and the words follow the situation', () => {
  const say = (spent: number) => plain(afterExpense(limitsOf([tx(spent), tx(999, { categoryId: 'x' }), tx(999, { kind: 'receita' })], [cat(500)])[0]));
  assert.equal(say(200), 'Ainda dá para gastar R$ 300,00 em Mercado');
  assert.equal(say(450), 'Atenção: só restam R$ 50,00 em Mercado');
  assert.equal(say(500), 'Você chegou no limite de Mercado');
  assert.equal(say(520.1), 'Você passou R$ 20,10 do limite de Mercado');
  assert.deepEqual(limitsOf([tx(10)], [cat(null)]), []);
  assert.deepEqual(suggestLimits(487).map(s => s.value), [490, 440]);
  assert.deepEqual(suggestLimits(8), []);
});

test('reserve: target from the usual month and how long it lasts', () => {
  assert.equal(reserveOf(0, []), null);
  const goal: Goal = { id: 'r', nome: 'Reserva', tipo: 'reserva_emergencia', alvo: 9000, atual: 4500, prazo: null } as Goal;
  assert.equal(reserveOf(3000, [goal])!.months, 1.5);
  assert.equal(reserveTarget(2987, 3), 9000); assert.equal(reserveTarget(300, 3), 900);
  assert.equal(coverText(0.2), 'Cobre menos de meio mês dos seus gastos');
  assert.equal(coverText(0.6), 'Cobre meio mês dos seus gastos');
  assert.equal(coverText(1.5), 'Cobre 1 mês e meio dos seus gastos');
  assert.equal(coverText(3.1), 'Cobre 3 meses dos seus gastos');
});

test('access: who does not fit in the plan is told so, and a guest is not sent to buy', () => {
  const a = { state: 'paid' as const, until: '2027-06-01', daysLeft: null, role: 'editor', renews: true };
  assert.match(accessNotice({ ...a, fits: false, memberLimit: 2 })!.title, /para 2 pessoas/);
  assert.equal(accessNotice({ ...a, fits: true, memberLimit: 2 }), null);
  const t = accessNotice({ ...a, state: 'trial', daysLeft: 2, until: null, renews: false })!;
  assert.equal(t.action, null); assert.match(t.title, /da família/);
});
