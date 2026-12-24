import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { accountOf, alreadyThere, authorOf, choices, entryOf, firstAnswer, type Item, nameKey, pairOf, refunded, samePerson, toItem } from '../lib/bank-inbox.ts';
import { BANKS } from '../lib/banks.ts';
import type { Account, Category, Tx } from '../lib/types.ts';

const at = new Date(2026, 11, 24, 10, 30).getTime();
const read = (text: string, pkg = 'com.nu.production', when = at) => toItem({ id: 'n', pkg, text, at: when }, true);
const must = (text: string, pkg?: string, when?: number): Item => { const i = read(text, pkg, when); assert.ok(i, text); return i; };
const acc = (id: string, nome: string, tipo: Account['tipo']): Account => ({ id, nome, tipo, saldoInicial: 0, limite: null, diaFechamento: null, diaVencimento: null, ativa: true, particular: false });
const accounts = [acc('card', 'Nubank', 'cartao'), acc('nu', 'Conta Nubank', 'conta'), acc('it', 'Itaú', 'conta'), acc('di', 'Carteira', 'dinheiro')];
const cats: Category[] = [{ id: 'far', nome: 'Farmácia', tipo: 'despesa', cor: null }, { id: 'sal', nome: 'Salário', tipo: 'receita', cor: null }];
const tx = (t: Partial<Tx>): Tx => ({ id: 't', kind: 'despesa', title: 'X', amount: 10, status: 'pago', date: '2026-12-24', paidAt: null, month: 12, year: 2026, categoryId: null, accountId: null, tagIds: [], installment: null, recurrent: false, note: null, ...t });
const ctx = { cats, accounts, history: [] as Tx[] };

test('always asks, and marks the answer only when it is known', () => {
  const buy = must('Compra aprovada de R$ 45,90 em PADARIA SOL');
  assert.equal(choices(buy).length, 4);
  assert.equal(firstAnswer(buy, undefined), 'gasto');
  const pix = must('Você recebeu um Pix de R$ 150,00 de Ana Souza');
  assert.equal(firstAnswer(pix, undefined), null);
  assert.equal(entryOf(pix, null, ctx), null); // nothing is saved without an answer
  assert.equal(firstAnswer(pix, 'emprestado'), 'emprestado');
  assert.equal(firstAnswer(pix, 'emprestei'), null); // an answer of the other side does not fit
  assert.equal(nameKey(pix), 'entrada:ana souza');
});

test('the answer decides the side and the name', () => {
  const inn = must('Você recebeu um Pix de R$ 150,00 de Ana Souza'); const out = must('Pix enviado: R$ 80,00 para João Silva');
  const t = (i: Item, a: Parameters<typeof entryOf>[1]) => { const e = entryOf(i, a, ctx); return e && `${e.kind} ${e.title} ${e.accountId}`; };
  assert.equal(t(inn, 'ganho'), 'receita Ana Souza nu');
  assert.equal(t(inn, 'emprestado'), 'receita Emprestado de Ana Souza nu');
  assert.equal(t(inn, 'devolucao'), 'receita Devolução de Ana Souza nu');
  assert.equal(t(inn, 'meu'), null);
  assert.equal(t(out, 'emprestei'), 'despesa Emprestei para João Silva nu');
  assert.equal(t(out, 'paguei'), 'despesa Devolvi para João Silva nu');
});

test('card, debit and dates', () => {
  const card = entryOf(must('Compra aprovada no crédito de R$ 300,00 em 3x em DROGARIA SOL'), 'gasto', ctx)!;
  assert.deepEqual([card.accountId, card.status, card.installments], ['card', 'pendente', 3]);
  const debit = entryOf(must('Compra no débito de R$ 20,00 em BAR aprovada'), 'gasto', ctx)!;
  assert.deepEqual([debit.accountId, debit.status], ['nu', 'pago']);
  assert.equal(entryOf(must('Compra no crédito aprovada: R$ 9,00 em BAR', 'com.itau'), 'gasto', ctx)!.accountId, null);
  assert.equal(must('Boleto de R$ 120,00 de CEMIG vence amanhã').date, '2026-12-25');
  assert.equal(must('Pix agendado: R$ 55,00 para Lívia em 02/01').date, '2027-01-02');
  assert.equal(must('Boleto de R$ 50,00 vence dia 5').date, '2027-01-05');
  assert.equal(must('Compra de R$ 10,00 aprovada em BAR dia 31/12', undefined, new Date(2027, 0, 1).getTime()).date, '2026-12-31');
  assert.equal(entryOf(must('Boleto de R$ 120,00 de CEMIG vence amanhã'), null, ctx)!.status, 'pendente');
});

test('nothing twice', () => {
  const pay = must('Pagamento de boleto de R$ 180,00 realizado para ENEL'); const e = entryOf(pay, 'gasto', ctx)!;
  assert.equal(alreadyThere(e, pay, [tx({ id: 'open', title: 'Conta de luz', amount: 180, status: 'pendente', date: '2026-12-28' })])?.id, 'open');
  assert.equal(alreadyThere(e, pay, [tx({ id: 'done', amount: 180 })])?.id, 'done');
  assert.equal(alreadyThere(e, pay, [tx({ amount: 180, date: '2026-12-10' }), tx({ amount: 181 }), tx({ amount: 180, kind: 'receita' })]), null);
  const three = must('Compra aprovada no crédito de R$ 100,00 em 3x em LOJA AZUL');
  assert.equal(alreadyThere(entryOf(three, 'gasto', ctx)!, three, [tx({ id: 'p1', amount: 33.33, installment: { n: 1, total: 3 }, status: 'pendente' })])?.id, 'p1');
});

test('a refund finds its purchase, and only its own', () => {
  const r = must('Estorno de R$ 45,90 de PADARIA SOL');
  assert.equal(refunded(r, [tx({ id: 'a', title: 'Padaria Sol', amount: 45.9, date: '2026-12-20' })])?.id, 'a');
  assert.equal(refunded(r, [tx({ title: 'Farmácia', amount: 45.9 }), tx({ title: 'Padaria Sol', amount: 40 })]), null);
  assert.equal(entryOf(r, null, ctx)!.title, 'Estorno de Padaria Sol');
});

test('what never becomes a question', () => {
  for (const t of ['Compra recusada: R$ 45,90 em PADARIA SOL', 'Você guardou R$ 100,00 na caixinha Viagem', 'Sua fatura fechou em R$ 900,00', 'Ganhe R$ 20,00 de cashback']) assert.equal(read(t), null, t);
  assert.equal(toItem({ id: 'n', pkg: 'com.itau', text: 'Pagamento da fatura de R$ 900,00 realizado', at }, false), null);
});

test('the phone looks for the same banks the app names', () => {
  const xml = readFileSync(new URL('../modules/bank-notices/android/src/main/AndroidManifest.xml', import.meta.url), 'utf8');
  assert.deepEqual([...xml.matchAll(/<package android:name="([^"]+)"/g)].map(m => m[1]), BANKS.map(b => b.pkg));
  assert.equal(new Set(BANKS.map(b => b.pkg)).size, BANKS.length);
});

test('who is on the other side: the person, someone, a company or a bank', () => {
  const me = 'Gustavo Souza Lima';
  for (const w of ['GUSTAVO SOUZA LIMA', 'Gustavo S Lima', 'Gustavo Lima', 'Gustavo Souza de Lima Junior']) assert.ok(samePerson(me, w), w);
  for (const w of ['Gustavo', 'Gustavo Pereira', 'Ana Souza Lima', 'Gustavo Souza Prado']) assert.ok(!samePerson(me, w), w);
  assert.ok(!samePerson('Gustavo', 'Gustavo Lima')); // only a first name in the profile: ask
  const who = (text: string) => { const i = must(text); return `${i.who}/${authorOf(i, me)}`; };
  assert.equal(who('Você recebeu um Pix de R$ 50,00 de GUSTAVO S LIMA'), 'Gustavo S Lima/voce');
  assert.equal(who('Você recebeu um Pix de R$ 50,00 de Ana Souza - NU PAGAMENTOS S.A.'), 'Ana Souza/pessoa');
  assert.equal(who('Você recebeu um Pix de R$ 50,00 de Ana Souza (Banco Inter)'), 'Ana Souza/pessoa');
  assert.equal(who('Você recebeu um Pix de R$ 50,00 de Ana Souza do Banco Inter'), 'Ana Souza/pessoa');
  assert.equal(who('Pix recebido de BANCO INTER S.A. no valor de R$ 50,00'), 'Banco Inter S.A/banco');
  assert.equal(who('Pix enviado: R$ 50,00 para Nubank'), 'Nubank/banco');
  assert.equal(who('Pix enviado: R$ 50,00 para Santander Silva'), 'Santander Silva/pessoa');
  assert.equal(who('Compra aprovada: R$ 50,00 em FARMACIA SOL'), 'Farmacia Sol/empresa');
});

test('own money between two banks is recognised, someone else is not', () => {
  const me = 'Gustavo Souza Lima'; const id = (i: Item, k: string) => ({ ...i, id: k });
  const out = id(must('Você enviou um Pix de R$ 300,00', 'br.com.intermedium'), 'a');
  const inn = id(must('Você recebeu um Pix de R$ 300,00', 'com.nu.production', at + 60_000), 'b');
  assert.equal(pairOf(out, [out, inn], me)?.id, 'b'); assert.equal(pairOf(inn, [out, inn], me)?.id, 'a');
  assert.equal(firstAnswer(out, 'gasto', true), 'meu');
  const ana = id(must('Você recebeu um Pix de R$ 300,00 de Ana Souza', 'com.nu.production', at), 'c');
  assert.equal(pairOf(out, [out, ana], me), null);
  assert.equal(pairOf(out, [out, { ...inn, at: at + 3600_000 }], me), null); // an hour later
  assert.equal(pairOf(out, [out, { ...inn, pkg: out.pkg }], me), null); // the same bank
  assert.equal(pairOf(out, [out, { ...inn, amount: 299 }], me), null);
});

test('each bank goes to its own account', () => {
  const list = [...accounts, acc('int', 'Banco Inter', 'conta'), acc('bb', 'BB', 'conta'), acc('pp', 'PicPay', 'conta')];
  const to = (pkg: string, chosen = {}) => accountOf(must('Pix enviado: R$ 80,00 para João Silva', pkg), list, 'despesa', chosen)?.id ?? null;
  assert.deepEqual(['com.nu.production', 'br.com.intermedium', 'com.itau', 'br.com.bb.android', 'com.picpay', 'com.bradesco'].map(p => to(p)), ['nu', 'int', 'it', 'bb', 'pp', null]);
  assert.equal(to('com.bradesco', { 'com.bradesco': 'di' }), 'di');
});
