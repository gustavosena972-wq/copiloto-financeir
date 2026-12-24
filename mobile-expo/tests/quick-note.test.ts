import assert from 'node:assert/strict';
import { test } from 'node:test';

import { learn, type Note, readNote } from '../lib/quick-note.ts';
import type { Category, Tx } from '../lib/types.ts';

const cat = (id: string, nome: string, tipo: 'receita' | 'despesa' = 'despesa'): Category => ({ id, nome, tipo, cor: null });
// The categories a new family gets.
const cats = [cat('mor', 'Moradia'), cat('bas', 'Contas básicas'), cat('edu', 'Educação'), cat('sau', 'Saúde'), cat('ass', 'Assinaturas'), cat('ali', 'Alimentação'), cat('sup', 'Supermercado'), cat('res', 'Restaurantes'),
  cat('tra', 'Transporte'), cat('com', 'Combustível'), cat('pub', 'Transporte público'), cat('laz', 'Lazer'), cat('cmp', 'Compras'), cat('far', 'Farmácia'), cat('luz', 'Luz'), cat('car', 'Cartão de crédito'), cat('sal', 'Salário', 'receita'), cat('ext', 'Renda extra', 'receita')];
const accounts = [{ id: 'nu', nome: 'Nubank', tipo: 'cartao' as const, ativa: true }, { id: 'cc', nome: 'Conta do Itaú', tipo: 'conta' as const, ativa: true }, { id: 'di', nome: 'Carteira', tipo: 'dinheiro' as const, ativa: true }];
const today = '2026-12-24'; // a Thursday
const past = (title: string, amount: number, categoryId: string | null, extra: Partial<Tx> = {}): Tx => ({ id: title + amount, kind: 'despesa', title, amount, date: '2026-12-10', year: 2026, month: 12, status: 'pago', paidAt: null, categoryId, accountId: null, tagIds: [], installment: null, recurrent: false, note: null, ...extra });
const read = (s: string, history: Tx[] = []) => readNote(s, { cats, accounts, history, today });
const is = (s: string, want: Partial<Note>, history: Tx[] = []) => {
  const got = read(s, history);
  for (const k of Object.keys(want) as (keyof Note)[]) assert.equal(got[k], want[k], `"${s}" → ${k}: ${JSON.stringify(got)}`);
};

test('phrase: name, amount and category', () => {
  is('mercado 50', { title: 'Mercado', amount: 50, categoryId: 'sup', kind: 'despesa', date: null, status: null, installments: 1 });
  is('Gastei 32,90 na padaria', { title: 'Padaria', amount: 32.9, categoryId: 'sup', kind: 'despesa' });
  is('gastei cinquenta reais no mercado', { title: 'Mercado', amount: 50 });
  is('paguei duzentos e trinta e cinco reais de luz', { title: 'Luz', amount: 235, categoryId: 'luz' });
  is('uber 18.50', { title: 'Uber', amount: 18.5, categoryId: 'tra' });
  is('99 pop 20', { title: '99 pop', amount: 20 });
  is('R$ 1.234,56 aluguel', { title: 'Aluguel', amount: 1234.56, categoryId: 'mor' });
  is('almoço 12 reais e 50 centavos', { title: 'Almoço', amount: 12.5, categoryId: 'res' });
  is('comprei um tênis por 300 reais', { title: 'Tênis', amount: 300, categoryId: 'cmp' });
  is('ônibus 5', { title: 'Ônibus', amount: 5, categoryId: 'pub' });
  is('presente da mãe 80', { title: 'Presente da mãe', amount: 80, categoryId: 'cmp' });
  is('remédio 18 e 50', { title: 'Remédio', amount: 18.5, categoryId: 'far' });
  is('mercado 50 e 90 centavos', { title: 'Mercado', amount: 50.9 });
  is('mercado cinquenta e dois', { title: 'Mercado', amount: 52 });
  is('2 pizzas 80', { title: '2 pizzas', amount: 80 });
  is('emprestei 100 pro Pedro', { title: 'Emprestei 100 pro Pedro'.replace('100 ', ''), amount: 100, kind: 'despesa' });
  is('transferi 200 pro João', { title: 'João', amount: 200, kind: 'despesa' });
  is('netflix 55,90 todo mês', { title: 'Netflix', amount: 55.9, categoryId: 'ass' });
  is('paguei a fatura do cartão 900', { title: 'Fatura do cartão', amount: 900, categoryId: 'car', accountId: null });
  is('comprei pão', { title: 'Pão', amount: null, categoryId: 'sup', kind: 'despesa' });
  is('😀 pizza 40', { title: 'Pizza', amount: 40 });
  is('pizza', { title: 'Pizza', amount: null, categoryId: 'res' });
  is('50', { title: '', amount: 50 });
  is('', { title: '', amount: null, kind: null });
});

test('phrase: money that comes in', () => {
  is('recebi 3 mil de salário', { title: 'Salário', amount: 3000, categoryId: 'sal', kind: 'receita' });
  is('salário 2.500', { title: 'Salário', amount: 2500, kind: 'receita' });
  is('recebi 2 mil e 500 de salário', { amount: 2500, kind: 'receita' });
  is('ganhei 150 de um bico', { title: 'Bico', amount: 150, categoryId: 'ext', kind: 'receita' });
  is('vou receber 400 dia 30', { amount: 400, date: '2026-12-30', status: 'pendente', kind: 'receita' });
});

test('phrase: when', () => {
  is('mercado 50 ontem', { title: 'Mercado', date: '2026-12-23' });
  is('anteontem uber 20', { title: 'Uber', date: '2026-12-22' });
  is('farmácia 30 na segunda', { title: 'Farmácia', date: '2026-12-21' });
  is('farmácia 30 terça-feira', { title: 'Farmácia', date: '2026-12-22' });
  is('cinema 40 dia 12', { title: 'Cinema', date: '2026-12-12', amount: 40 });
  is('cinema 40 dia 28', { title: 'Cinema', date: '2026-11-28' });
  is('cinema 40 em 03/11', { title: 'Cinema', date: '2026-11-03', amount: 40 });
  is('luz 180 vence dia 10', { title: 'Luz', date: '2027-01-10', status: 'pendente', kind: 'despesa' });
  is('internet 100 amanhã', { title: 'Internet', date: '2026-12-25', status: 'pendente', categoryId: 'bas' });
  is('mercado 50 em 31/02', { date: null });
});

test('phrase: the way the phone writes what was spoken', () => {
  is('gastei R$ 50 no mercado no dia 20 de dezembro', { title: 'Mercado', amount: 50, date: '2026-12-20' });
  is('Mercado 50 reais dia primeiro', { title: 'Mercado', amount: 50, date: '2026-12-01' });
  is('Mercado 50 reais 3 de novembro', { title: 'Mercado', amount: 50, date: '2026-11-03' });
  is('comprei uma geladeira de R$ 3.000 em duas vezes', { title: 'Geladeira', amount: 3000, installments: 2 });
  is('Recebi meu salário de R$ 2.500', { title: 'Salário', amount: 2500, kind: 'receita', categoryId: 'sal' });
  is('Gasolina 100 reais.', { title: 'Gasolina', amount: 100 });
  is('Eu gastei 15 reais com lanche hoje', { title: 'Lanche', amount: 15, date: today });
  is('Paguei R$ 89,90 de internet', { title: 'Internet', amount: 89.9, categoryId: 'bas' });
});

test('phrase: installments and which money', () => {
  is('geladeira 3000 em 10x no nubank', { title: 'Geladeira', amount: 3000, installments: 10, accountId: 'nu', status: 'pendente' });
  is('sofá 3x de 200', { title: 'Sofá', amount: 600, installments: 3 });
  is('mercado 80 no cartão', { title: 'Mercado', amount: 80, accountId: 'nu', status: 'pendente' });
  is('feira 40 em dinheiro', { title: 'Feira', accountId: 'di', status: null });
  is('mercado 60 no pix', { title: 'Mercado', accountId: 'cc' });
  is('mercado 60 no itaú', { title: 'Mercado', accountId: 'cc' });
  is('gasolina 100 em 2 vezes', { title: 'Gasolina', amount: 100, installments: 2, categoryId: 'com' });
});

test('notice copied from the bank', () => {
  is('Compra aprovada no seu CARTAO FINAL 1234 no valor de R$ 45,90 em PADARIA SOL dia 23/12 às 10:30.', { title: 'Padaria Sol', amount: 45.9, date: '2026-12-23', kind: 'despesa', categoryId: 'sup' });
  is('Compra de R$ 1.299,00 APROVADA em MAGALU para o cartão com final 4321.', { title: 'Magalu', amount: 1299, kind: 'despesa' });
  is('Você recebeu um Pix de R$ 150,00 de Ana Souza.', { title: 'Ana Souza', amount: 150, kind: 'receita' });
  is('Você pagou R$ 60,00 para Farmacia Popular com Pix', { title: 'Farmacia Popular', amount: 60, categoryId: 'far', accountId: 'cc' });
  is('Pix enviado: R$ 80,00 para João da Silva em 22/12/2026 às 14:05', { title: 'João da Silva', amount: 80, date: '2026-12-22', kind: 'despesa' });
});

test('learns from what the person does', () => {
  const h = [past('Mercado', 90, 'laz', { accountId: 'di' }), past('Mercado', 70, 'laz', { accountId: 'di' }), past('Mercado', 50, 'sup')];
  is('mercado 40', { categoryId: 'laz', accountId: 'di' }, h);
  is('Bar do Zé 40', { categoryId: 'ali' }, [past('Bar do Tonho', 10, 'laz'), past('Zeca', 1, 'edu'), past('Almoço no tonho', 5, 'ali')].slice(2).concat(past('Lanche bar', 1, 'ali'), past('Bar do Zé', 1, 'ali')));
  assert.equal(learn('Barbeiro', null, { cats, history: [past('Barbeiro', 40, 'apagada')] }).categoryId, null); // the category is gone
});

test('phrase: the way people really talk', () => {
  const say: [string, number, string, Note['kind']][] = [
    ['mano gastei 50 pila no mercado', 50, 'Mercado', 'despesa'], ['torrei cem conto no bar ontem', 100, 'Bar', 'despesa'], ['foi cinquentão de gasolina', 50, 'Gasolina', 'despesa'], ['botei trinta de gasolina', 30, 'Gasolina', 'despesa'],
    ['caiu meu salário dois mil', 2000, 'Salário', 'receita'], ['fiz um bico e ganhei 150', 150, 'Bico', 'receita'], ['um trampo de 200 mangos', 200, 'Trampo', 'receita'], ['uai paguei a luz 120', 120, 'Luz', 'despesa'],
    ['nois gastou 80 no mercado', 80, 'Mercado', 'despesa'], ['rachei a pizza deu 25 pra mim', 25, 'Rachei a pizza', 'despesa'], ['paguei dois e meio no pão', 2.5, 'Pão', 'despesa'], ['gastei mil e duzentos no aluguel', 1200, 'Aluguel', 'despesa'],
    ['minha mãe me deu 100', 100, 'Mãe', 'receita'], ['cinquentinha de feira', 50, 'Feira', 'despesa'], ['eu fui lá no mercado e gastei cento e vinte reais', 120, 'Mercado', 'despesa'], ['mercado cem reais, tá?', 100, 'Mercado', 'despesa'],
    ['oxe gastei 60 na farmácia visse', 60, 'Farmácia', 'despesa'], ['paguei 3 parcela de 90 no sofá', 270, 'Sofá', 'despesa'], ['bati um rango de 28 no centro', 28, 'Rango no centro', 'despesa'], ['larguei 200 no dentista', 200, 'Dentista', 'despesa'],
    ['a internet veio 99 esse mês', 99, 'Internet', 'despesa'],
  ];
  for (const [s, amount, title, kind] of say) is(s, { amount, title, kind });
});
