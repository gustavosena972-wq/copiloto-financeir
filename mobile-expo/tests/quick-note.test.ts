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

test('a whole sentence, with the parts in any order', () => {
  const cats = ['Moradia', 'Alimentação', 'Transporte', 'Assinaturas', 'Saúde', 'Lazer', 'Educação', 'Compras'].map(n => cat(n, n)).concat([cat('Salário', 'Salário', 'receita'), cat('Renda extra', 'Renda extra', 'receita')]);
  // sentence, amount, name, category, installments, day
  const all: [string, number, string, string | null, number, string | null][] = [
    ['mercado, foi hoje, mercado, alimentação, eu quero salvar esse gasto. Parcelei em 2 vezes. Foi R$200',200,'Mercado','Alimentação',2,'24'],
    ['mercado foi hoje mercado alimentação eu quero salvar esse gasto parcelei em 2 vezes foi 200 reais',200,'Mercado','Alimentação',2,'24'],
    ['Mercado, foi hoje, categoria alimentação, parcelei em duas vezes, foi duzentos reais',200,'Mercado','Alimentação',2,'24'],
    ['Hoje eu fui ao mercado e gastei 200 reais, parcelei em 2 vezes no cartão',200,'Mercado','Alimentação',2,'24'],
    ['Eu quero salvar um gasto de 200 reais no mercado, parcelado em 2 vezes',200,'Mercado','Alimentação',2,null],
    ['Comprei uma geladeira de 3000 reais em 10 vezes no Nubank',3000,'Geladeira','Compras',10,null],
    ['Foi uma farmácia, 45 reais, ontem, saúde',45,'Farmácia','Saúde',1,'23'],
    ['Gasolina, coloquei 150 reais hoje, transporte',150,'Gasolina','Transporte',1,'24'],
    ['Quero anotar um gasto, almoço no restaurante, custou 38 reais e 50 centavos, paguei no Pix',38.5,'Almoço no restaurante','Alimentação',1,null],
    ['Paguei a conta de luz de 180 reais ontem, categoria moradia',180,'Conta de luz','Moradia',1,'23'],
    ['Pode salvar uma despesa de 60 reais com cinema, lazer, foi no sábado',60,'Cinema','Lazer',1,'19'],
    ['Tênis novo, 400 reais, dividi em 4 vezes, compras',400,'Tênis novo','Compras',4,null],
    ['O valor foi 89 e 90, foi internet, moradia, vence dia 10',89.9,'Internet','Moradia',1,'10'],
    ['Salva aí para mim, mensalidade da escola, 750 reais, educação, foi dia 5',750,'Mensalidade da escola','Educação',1,'05'],
    ['Eu comprei um presente para minha mãe, custou 120 reais, foi ontem, no cartão, em 3 vezes',120,'Presente para minha mãe','Compras',3,'23'],
    ['Foi R$ 200, mercado, em duas parcelas, hoje',200,'Mercado','Alimentação',2,'24'],
    ['Recebi meu salário hoje, foram 3500 reais',3500,'Salário','Salário',1,'24'],
    ['Entrou 500 reais de um serviço que eu fiz ontem, renda extra',500,'Serviço','Renda extra',1,'23'],
    ['Gastei 35 reais de Uber, quero salvar na categoria transporte',35,'Uber','Transporte',1,null],
    ['Remédio, 62 reais, na farmácia, saúde, hoje, à vista',62,'Remédio','Saúde',1,'24'],
    ['Material de construção, 850 reais, moradia, parcelei em 5 vezes, foi ontem',850,'Material de construção','Moradia',5,'23'],
    ['Hoje gastei 27 reais e 90 centavos no lanche da tarde, alimentação',27.9,'Lanche da tarde','Alimentação',1,'24'],
    ['Quero registrar a compra de um celular, 1800 reais, em 12 vezes no Nubank',1800,'Celular','Compras',12,null],
    ['Dentista, foi na segunda, 300 reais, saúde, paguei em dinheiro',300,'Dentista','Saúde',1,'21'],
    ['A compra do mês no mercado deu 640 reais, foi no dia 20',640,'Compra do mês no mercado','Alimentação',1,'20'],
    ['Netflix, 55 reais e 90, assinaturas, todo mês',55.9,'Netflix','Assinaturas',1,null],
    ['Coloca um gasto de 90 reais, foi pizza com a família, sábado',90,'Pizza com a família','Alimentação',1,'19'],
    ['Eu paguei 1200 reais de aluguel hoje, é moradia',1200,'Aluguel','Moradia',1,'24'],
    ['Foi um conserto do carro, ficou em 480 reais, dividi em 3 vezes no cartão, transporte',480,'Conserto do carro','Transporte',3,null],
    ['Curso de inglês, 199 reais por mês, educação',199,'Curso de inglês','Educação',1,null],
    ['Vendi uma bicicleta por 700 reais ontem, quero salvar essa entrada',700,'Vendi uma bicicleta','Renda extra',1,'23'],
    ['Recebi 250 reais do João, foi hoje',250,'João',null,1,'24'],
    ['Alimentação, mercado, duzentos reais, parcelado em duas vezes, hoje',200,'Mercado','Alimentação',2,'24'],
    ['Duzentos reais no mercado hoje em duas vezes',200,'Mercado','Alimentação',2,'24'],
    ['Abasteci o carro com 100 reais de gasolina hoje',100,'Abasteci o carro com gasolina','Transporte',1,'24'],
    ['Consulta médica, custou 350, amanhã, ainda não paguei',350,'Consulta médica','Saúde',1,'25'],
    ['Comprei dois livros, 80 reais, educação, no débito',80,'Dois livros','Educação',1,null],
    ['Eu gastei com roupa 150 reais em 3 parcelas de 50',150,'Roupa','Compras',3,null],
    ['Anota para mim: padaria, 18 reais e 50 centavos, hoje de manhã',18.5,'Padaria','Alimentação',1,'24'],
    ['Quero salvar mercado, 200 reais',200,'Mercado','Alimentação',1,null],
  ];
  assert.equal(all.length, 40);
  for (const [said, amount, title, category, installments, day] of all) {
    const n = readNote(said, { cats, accounts, history: [], today });
    assert.deepEqual([n.amount, n.title, n.categoryId, n.installments, n.date?.slice(8) ?? null], [amount, title, category, installments, day], said);
  }
});
