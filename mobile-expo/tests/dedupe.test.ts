import assert from 'node:assert/strict';
import { test } from 'node:test';

import { findDuplicates, parseBackup } from '../lib/dedupe.ts';
import type { Tx } from '../lib/types.ts';

const tx = (over: Partial<Tx>): Tx => ({
  id: 'x', kind: 'despesa', title: 'Mercado Bom Preço', amount: 312.87, status: 'pago', date: '2026-12-05', paidAt: '2026-12-05',
  month: 12, year: 2026, categoryId: null, accountId: null, tagIds: [], installment: null, recurrent: false, note: null, ...over,
});

test('marks lines already in the app, ignoring accents and case', () => {
  const dup = findDuplicates(
    [
      { tipo: 'despesa', descricao: 'MERCADO BOM PRECO', valor: 312.87, data: '2026-12-05' },
      { tipo: 'despesa', descricao: 'Posto Shell', valor: 180, data: '2026-12-04' },
    ],
    [tx({})],
  );
  assert.deepEqual([...dup], [0]);
});

test('two identical lines are only both duplicates if both exist', () => {
  const item = { tipo: 'despesa' as const, descricao: 'Café', valor: 8, data: '2026-12-01' };
  const dup = findDuplicates([item, item], [tx({ title: 'Café', amount: 8, date: '2026-12-01', paidAt: null })]);
  assert.deepEqual([...dup], [0]);
});

test('reads transactions from a backup and drops broken rows', () => {
  const text = JSON.stringify({ lancamentos: [
    { tipo: 'receita', descricao: 'Salário', valor: '5000.00', data_vencimento: '2026-12-05' },
    { tipo: 'transferencia', descricao: 'x', valor: 10, data_vencimento: '2026-12-05' },
    { tipo: 'despesa', descricao: '', valor: 10, data_vencimento: '2026-12-05' },
  ] });
  assert.deepEqual(parseBackup(text), [{ tipo: 'receita', descricao: 'Salário', valor: 5000, data: '2026-12-05' }]);
  assert.throws(() => parseBackup('nao e json'), /backup/);
});
