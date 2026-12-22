import assert from 'node:assert/strict';
import { test } from 'node:test';

import { compareMonths } from '../lib/stats.ts';
import type { Tx } from '../lib/types.ts';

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
