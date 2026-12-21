import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseAmount, parseAnyDate, parseCsv, parseOfx, parseStatement } from '../lib/import-parse.ts';
import { billCycle, budgetLines, byCategory, cardBill, effectiveStatus, filterTxs, totals } from '../lib/stats.ts';
import type { Tx } from '../lib/types.ts';

test('parseAmount reads Brazilian and international formats', () => {
  assert.equal(parseAmount('1.234,56'), 1234.56);
  assert.equal(parseAmount('-89,90'), -89.9);
  assert.equal(parseAmount('1,234.56'), 1234.56);
  assert.equal(parseAmount('(45,00)'), -45);
  assert.equal(parseAmount('R$ 10'), 10);
  assert.ok(Number.isNaN(parseAmount('abc')));
});

test('parseAnyDate accepts common bank formats and rejects impossible dates', () => {
  assert.equal(parseAnyDate('05/12/2026'), '2026-12-05');
  assert.equal(parseAnyDate('2026-12-05'), '2026-12-05');
  assert.equal(parseAnyDate('20261205120000[-3:BRT]'), '2026-12-05');
  assert.equal(parseAnyDate('31/02/2026'), null);
});

test('parseOfx reads SGML statements', () => {
  const ofx = `OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261203<TRNAMT>-52.30<FITID>1<MEMO>PADARIA CENTRAL
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261205<TRNAMT>6500.00<FITID>2<NAME>SALARIO
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
  assert.deepEqual(parseOfx(ofx), [
    { tipo: 'despesa', valor: 52.3, descricao: 'PADARIA CENTRAL', data: '2026-12-03' },
    { tipo: 'receita', valor: 6500, descricao: 'SALARIO', data: '2026-12-05' },
  ]);
});

test('parseCsv finds columns by name, with ; and quoted cells', () => {
  const csv = 'Data;Histórico;Valor\n03/12/2026;"Mercado; filial 2";-120,50\n05/12/2026;Pix recebido;300,00\n;linha ruim;1\n';
  assert.deepEqual(parseCsv(csv), [
    { tipo: 'despesa', valor: 120.5, descricao: 'Mercado; filial 2', data: '2026-12-03' },
    { tipo: 'receita', valor: 300, descricao: 'Pix recebido', data: '2026-12-05' },
  ]);
  const split = 'date,description,credit,debit\n2026-12-01,Loja,,49.90\n';
  assert.equal(parseStatement('x.csv', split).length, 0, 'credit/debit in English is not mapped');
  const pt = 'data,descricao,credito,debito\n2026-12-01,Loja,,49.90\n';
  assert.deepEqual(parseStatement('x.csv', pt), [{ tipo: 'despesa', valor: 49.9, descricao: 'Loja', data: '2026-12-01' }]);
});

const tx = (p: Partial<Tx>): Tx => ({
  id: 'x', kind: 'despesa', title: 'T', amount: 10, status: 'pago', date: '2026-12-10', paidAt: null, month: 12, year: 2026,
  categoryId: null, accountId: null, tagIds: [], installment: null, recurrent: false, note: null, ...p,
});

test('totals, overdue status and filters', () => {
  const items = [
    tx({ id: 'a', kind: 'receita', amount: 1000 }),
    tx({ id: 'b', amount: 200, status: 'pendente', date: '2026-12-01', categoryId: 'c1', tagIds: ['t1'] }),
    tx({ id: 'c', amount: 50.25, title: 'Padaria', categoryId: 'c2', accountId: 'k1' }),
  ];
  assert.deepEqual(totals(items), { income: 1000, expenses: 250.25, balance: 749.75, toPay: 200, toReceive: 0 });
  assert.equal(effectiveStatus(items[1], '2026-12-05'), 'atrasado');
  assert.deepEqual(filterTxs(items, { kind: 'apagar' }).map(t => t.id), ['b']);
  assert.deepEqual(filterTxs(items, { kind: 'todos', search: 'pada' }).map(t => t.id), ['c']);
  assert.deepEqual(filterTxs(items, { kind: 'todos', tagId: 't1' }).map(t => t.id), ['b']);
  const cats = [{ id: 'c1', nome: 'Casa', tipo: 'despesa' as const, cor: null }, { id: 'c2', nome: 'Comida', tipo: 'despesa' as const, cor: null }];
  const slices = byCategory(items, cats);
  assert.equal(slices[0].name, 'Casa');
  assert.ok(Math.abs(slices.reduce((a, s) => a + s.share, 0) - 1) < 1e-9);
  const lines = budgetLines(items, cats, [{ categoryId: 'c1', planned: 150 }]);
  assert.equal(lines[0].category.id, 'c1');
  assert.equal(lines[0].left, -50);
  const card = { id: 'k1', nome: 'Cartão', tipo: 'cartao' as const, saldoInicial: 0, limite: 1000, diaFechamento: null, diaVencimento: 8, ativa: true };
  assert.deepEqual({ ...cardBill(items, card, 2026, 12), items: undefined, cycle: undefined }, { items: undefined, cycle: undefined, total: 50.25, open: 0, paid: true });
});

test('card bill follows the closing day', () => {
  const card = { id: 'k1', nome: 'Cartão', tipo: 'cartao' as const, saldoInicial: 0, limite: null, diaFechamento: 20, diaVencimento: 5, ativa: true };
  assert.deepEqual(billCycle(card, 2026, 12), { from: '2026-11-20', closes: '2026-12-20', due: '2027-01-05' });
  assert.deepEqual(billCycle({ diaFechamento: 31, diaVencimento: null }, 2026, 3), { from: '2026-02-28', closes: '2026-03-31', due: null });
  const buy = (id: string, date: string, month: number) => tx({ id, accountId: 'k1', amount: 10, status: 'pendente', date, month });
  const items = [buy('antes', '2026-11-19', 11), buy('a', '2026-11-20', 11), buy('b', '2026-12-19', 12), buy('proxima', '2026-12-20', 12)];
  assert.deepEqual(cardBill(items, card, 2026, 12).items.map(t => t.id), ['a', 'b']);
});
