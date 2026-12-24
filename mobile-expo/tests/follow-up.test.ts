import assert from 'node:assert/strict';
import { test } from 'node:test';

import { type Filled, followUp } from '../lib/follow-up.ts';
import type { Category } from '../lib/types.ts';

const cats = ['Alimentação', 'Compras', 'Saúde'].map((nome): Category => ({ id: nome, nome, tipo: 'despesa', cor: null }));
const ctx = { cats, accounts: [], history: [], today: '2026-12-24' };
const full: Filled = { kind: 'despesa', amount: 200, title: 'Mercado', date: '2026-12-24', categoryId: 'Alimentação', accountId: null, status: 'pago', installments: 1 };
const change = (text: string, had: Filled, want: Partial<Filled>) => { const r = followUp(text, had, ctx); assert.deepEqual(r, { is: 'mudou', now: { ...had, ...want } }, text); };

test('"Está certo?"', () => {
  for (const s of ['sim', 'está certo', 'pode salvar', 'quero salvar', 'sim, pode salvar', 'isso mesmo', 'salvar']) assert.equal(followUp(s, full, ctx).is, 'sim', s);
  for (const s of ['não', 'está errado', 'não está certo']) assert.equal(followUp(s, full, ctx).is, 'nao', s);
  change('não, foi 150 reais', full, { amount: 150 });
  change('foi ontem', full, { date: '2026-12-23' });
  change('parcelei em 3 vezes', full, { installments: 3 });
  change('não, foi na farmácia', full, { title: 'Farmácia', categoryId: 'Saúde' });
  assert.equal(followUp('padaria, 30 reais', full, ctx).is, 'nova');
});
test('"Qual foi o valor?" and "Com o que foi?"', () => {
  for (const s of ['200 reais', 'foi 200', 'duzentos', 'foi duzentos reais', 'custou R$ 200']) change(s, { ...full, amount: null }, { amount: 200 });
  change('200 reais em 2 vezes', { ...full, amount: null }, { amount: 200, installments: 2 });
  change('farmácia', { ...full, title: '', categoryId: null }, { title: 'Farmácia', categoryId: 'Saúde' });
  change('foi com um tênis', { ...full, title: '', categoryId: null }, { title: 'Tênis', categoryId: 'Compras' });
});
