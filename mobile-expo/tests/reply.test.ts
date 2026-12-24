import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { readReply } from '../lib/reply.ts';

const run = (kind: 'gasto' | 'entrada' | 'duvida', cases: [string, string][]) => {
  for (const [said, want] of cases) { const r = readReply(said, { kind }); assert.equal([r.say ?? r.answer ?? '?', r.title].filter(Boolean).join(': '), want, said); }
};
test('money that went out', () => run('gasto', [
  ['Emprestei pra ele', 'emprestei'], ['foi um empréstimo', 'emprestei'], ['devolvi o dinheiro', 'paguei'], ['paguei o que eu devia', 'paguei'], ['paguei o empréstimo dele', 'paguei'],
  ['é meu mesmo', 'meu'], ['passei para minha outra conta', 'meu'], ['guardei na poupança', 'meu'], ['foi pra mim mesmo', 'meu'],
  ['Foi o almoço com a família', 'gasto: Almoço com a família'], ['comprei um presente', 'gasto: Presente'], ['mercado', 'gasto: Mercado'], ['foi o aluguel.', 'gasto: Aluguel'], ['paguei a faxina', 'gasto: Faxina'],
  ['gastei', 'gasto'], ['sim', 'sim'], ['pode anotar', 'sim'], ['não', 'nao'], ['não anota não', 'pular'], ['esquece', 'pular'],
]));
test('money that came in', () => run('entrada', [
  ['ela me emprestou', 'emprestado'], ['peguei emprestado', 'emprestado'], ['me devolveu', 'devolucao'], ['ela me pagou o que devia', 'devolucao'], ['pagou o empréstimo', 'devolucao'], ['o que eu emprestei pra ela', 'devolucao'],
  ['foi meu salário', 'ganho: Salário'], ['vendi um celular', 'ganho: Vendi um celular'], ['é da minha outra conta', 'meu'], ['ganhei', 'ganho'], ['foi um freela', 'ganho: Freela'],
]));
test('when the notice does not say the side', () => run('duvida', [
  ['comprei pão', 'gasto: Pão'], ['recebi do cliente', 'ganho: Cliente'], ['emprestei', 'emprestei'], ['me emprestaram', 'emprestado'], ['me devolveram', 'devolucao'], ['', '?'],
]));
test('yes and no to a question', () => {
  for (const s of ['já paguei', 'Paguei', 'sim', 'já', 'paguei ontem', 'sim, já paguei', 'ta pago']) assert.equal(readReply(s, null).say, 'sim', s);
  for (const s of ['não', 'ainda não', 'não paguei ainda', 'ainda não paguei']) assert.equal(readReply(s, null).say, 'nao', s);
  assert.equal(readReply('abacaxi', null).say, null);
});

test('the way people really talk', () => {
  const all: Record<'gasto' | 'entrada' | 'pergunta', [string, string][]> = JSON.parse(readFileSync(new URL('./how-people-answer.json', import.meta.url), 'utf8'));
  const wrong = Object.entries(all).flatMap(([k, list]) => list.filter(([said, want]) => { const r = readReply(said, k === 'pergunta' ? null : { kind: k as 'gasto' }); return (r.say ?? r.answer ?? '?') !== want; }).map(([said]) => `${k}: ${said}`));
  assert.deepEqual(wrong, []);
});
