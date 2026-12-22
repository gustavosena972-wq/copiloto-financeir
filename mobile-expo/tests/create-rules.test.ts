import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseDate, parseMoney, validate } from '../lib/create-rules.ts';

test('parseMoney aceita formatos brasileiros', () => {
  assert.equal(parseMoney('1.234,56'), 1234.56);
  assert.equal(parseMoney('1234,5'), 1234.5);
  assert.equal(parseMoney('R$ 89'), 89);
  assert.equal(parseMoney('US$ 1.234,56'), 1234.56);
  assert.equal(parseMoney('€ 12,5'), 12.5);
  assert.ok(Number.isNaN(parseMoney('1,234.56')));
  assert.equal(parseMoney('89.90'), 89.9);
  assert.equal(parseMoney('1.000'), 1000);
  assert.ok(Number.isNaN(parseMoney('')));
  assert.ok(Number.isNaN(parseMoney('abc')));
  assert.ok(Number.isNaN(parseMoney('1,234,5')));
});

test('parseDate rejeita datas inexistentes', () => {
  assert.equal(parseDate('05/01/2027'), '2027-01-05');
  assert.equal(parseDate('31/02/2027'), null);
  assert.equal(parseDate('2027-01-05'), null);
});

const base = { kind: 'despesa' as const, amountText: '120,00', description: 'Mercado', dateText: '21/12/2026', categoryId: null, status: 'pago' as const, installments: 1 };

test('validate segue as regras do app atual', () => {
  assert.equal(validate(base), null);
  assert.match(validate({ ...base, description: ' ' })!, /descrição/);
  assert.match(validate({ ...base, description: 'x'.repeat(161) })!, /160/);
  assert.match(validate({ ...base, amountText: '0' })!, /maior que zero/);
  assert.match(validate({ ...base, dateText: '30/02/2026' })!, /data/);
  assert.match(validate({ ...base, installments: 31 })!, /30 parcelas/);
  assert.match(validate({ ...base, kind: 'receita', installments: 3 })!, /só para despesas/);
  assert.equal(validate({ ...base, installments: 12 }), null);
});
