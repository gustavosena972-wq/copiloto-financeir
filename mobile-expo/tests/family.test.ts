import assert from 'node:assert/strict';
import { test } from 'node:test';

import { debts, equalParts } from '../lib/split.ts';
import { compareMonths } from '../lib/stats.ts';
import type { Tx } from '../lib/types.ts';

test('equal parts add up to the cent', () => {
  assert.deepEqual(equalParts(100, ['a', 'b', 'c']).map(p => p.amount), [33.34, 33.33, 33.33]);
  assert.deepEqual(equalParts(0.01, ['a', 'b']), [{ id: 'a', amount: 0.01 }]); // a part of zero is not kept
  for (const v of [0.07, 19.99, 1234.56]) assert.equal(Math.round(equalParts(v, ['a', 'b', 'c', 'd', 'e']).reduce((s, p) => s + p.amount * 100, 0)), Math.round(v * 100));
});

const spend = (paidBy: string, amount: number, among: string[], date = '2026-12-10', paid = true) => ({ paidBy, date, paid, parts: equalParts(amount, among) });

test('who owes whom', () => {
  const today = '2026-12-22';
  assert.deepEqual(debts({ spends: [spend('a', 100, ['a', 'b'])], payments: [] }, today), [{ from: 'b', to: 'a', amount: 50 }]);
  // Expenses on both sides cancel out.
  assert.deepEqual(debts({ spends: [spend('a', 100, ['a', 'b']), spend('b', 60, ['a', 'b'])], payments: [] }, today), [{ from: 'b', to: 'a', amount: 20 }]);
  // Three people, one payment each at most.
  assert.deepEqual(debts({ spends: [spend('a', 90, ['a', 'b', 'c']), spend('b', 30, ['b', 'c'])], payments: [] }, today), [{ from: 'c', to: 'a', amount: 45 }, { from: 'b', to: 'a', amount: 15 }]);
  // Settling clears it.
  assert.deepEqual(debts({ spends: [spend('a', 100, ['a', 'b'])], payments: [{ from: 'b', to: 'a', amount: 50 }] }, today), []);
  // Paid for someone else only.
  assert.deepEqual(debts({ spends: [spend('a', 40, ['b'])], payments: [] }, today), [{ from: 'b', to: 'a', amount: 40 }]);
  // Next installments wait for their month; a card purchase already made counts.
  assert.deepEqual(debts({ spends: [spend('a', 10, ['b'], '2027-01-10', false), spend('a', 10, ['b'], '2026-12-10', false)], payments: [] }, today), [{ from: 'b', to: 'a', amount: 10 }]);
});

let n = 0;
const tx = (date: string, amount: number, categoryId: string | null, extra: Partial<Tx> = {}): Tx => {
  const [year, month] = date.split('-').map(Number);
  return { id: `t${n++}`, kind: 'despesa', title: 'x', amount, status: 'pago', date, paidAt: date, year, month, categoryId, accountId: null, tagIds: [], installment: null, recurrent: false, note: null, ...extra };
};
const cats = [{ id: 'm', nome: 'Mercado', tipo: 'despesa' as const, cor: null }, { id: 'l', nome: 'Lazer', tipo: 'despesa' as const, cor: null }];

test('this month next to the one before', () => {
  const items = [tx('2026-12-05', 300, 'm'), tx('2026-12-30', 999, 'm'), tx('2026-11-05', 200, 'm'), tx('2026-11-28', 500, 'm'), tx('2026-11-10', 80, 'l'), tx('2026-12-01', 5000, null, { kind: 'receita' })];
  const now = compareMonths(items, cats, 2026, 12, '2026-12-22'); // both only up to the 22nd
  assert.equal(now.day, 22); assert.equal(now.now, 300); assert.equal(now.before, 280);
  assert.deepEqual(now.list.map(c => [c.name, c.now - c.before]), [['Mercado', 100], ['Lazer', -80]]);
  const past = compareMonths(items, cats, 2026, 12, '2027-01-03'); // a finished month counts whole
  assert.equal(past.day, null); assert.equal(past.now, 1299); assert.equal(past.before, 780);
  assert.equal(compareMonths([tx('2026-12-20', 10, 'm')], cats, 2027, 1, '2027-01-31').before, 10); // across the year
});
