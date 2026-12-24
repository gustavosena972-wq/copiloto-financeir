import assert from 'node:assert/strict';
import { test } from 'node:test';

import { spellOut, type Understood } from '../lib/spell-out.ts';

const today = '2026-12-24';
const say = (u: Partial<Understood>) => spellOut({ kind: 'despesa', amount: 200, title: 'Mercado', date: today, today, installments: 1, status: 'pago', category: null, account: null, ...u }).replace(/\u00a0/g, ' ');

test('the character writes a proper sentence', () => {
  assert.equal(say({ installments: 2, category: 'Alimentação' }), 'Gasto de R$ 200,00: Mercado, hoje, em 2 vezes. Categoria: Alimentação. Está certo?');
  assert.equal(say({ date: '2026-12-23', installments: 3, status: 'pendente', category: 'Compras', account: { name: 'Nubank', card: true } }), 'Gasto de R$ 200,00: Mercado, ontem, em 3 vezes. Categoria: Compras; cartão: Nubank. Está certo?');
  assert.equal(say({ title: 'Condomínio', date: '2027-01-10', status: 'pendente' }), 'Conta a pagar de R$ 200,00: Condomínio, 10 de janeiro de 2027. Está certo?');
  assert.equal(say({ kind: 'receita', title: 'Salário', amount: 3500, account: { name: 'Itaú', card: false } }), 'Entrada de R$ 3.500,00: Salário, hoje. Conta: Itaú. Está certo?');
  assert.equal(say({ date: '2026-12-01' }), 'Gasto de R$ 200,00: Mercado, 1º de dezembro. Está certo?');
});
test('and asks for what is missing', () => {
  assert.equal(say({ amount: null }), 'Gasto: Mercado, hoje. Qual foi o valor?');
  assert.equal(say({ title: '' }), 'Gasto de R$ 200,00, hoje. Com o que foi?');
  assert.equal(say({ title: '', amount: null }), 'Não entendi. O que foi e qual foi o valor?');
});
