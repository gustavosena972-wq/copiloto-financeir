import assert from 'node:assert/strict';
import { test } from 'node:test';

import { readNote } from '../lib/quick-note.ts';
import type { Category } from '../lib/types.ts';

// Nothing here is written in the app: the sentences are put together by chance from loose parts.
const cats = ['Moradia', 'Alimentação', 'Transporte', 'Saúde', 'Lazer', 'Educação', 'Compras'].map((nome): Category => ({ id: nome, nome, tipo: 'despesa', cor: null }));
const THINGS = ['mercado', 'padaria', 'gasolina', 'farmácia', 'aluguel', 'cinema', 'material de construção', 'conserto do carro', 'corte de cabelo', 'ração do cachorro', 'presente para minha mãe', 'curso de inglês', 'violão', 'cortina da sala', 'aula de natação', 'bolo de chocolate', 'chuveiro', 'óculos de grau', 'mudança', 'bicicleta'];
const VALUES: [string, number][] = [['200 reais', 200], ['R$ 45,90', 45.9], ['oitenta reais', 80], ['cento e vinte reais', 120], ['1.250 reais', 1250], ['35 reais e 50 centavos', 35.5], ['dois mil reais', 2000], ['trinta e nove reais e noventa centavos', 39.9]];
const DAYS: [string, string | null][] = [['', null], ['foi hoje', '2026-12-24'], ['ontem', '2026-12-23'], ['foi no dia 20', '2026-12-20'], ['foi na segunda', '2026-12-21'], ['anteontem', '2026-12-22']];
const TIMES: [string, number][] = [['', 1], ['parcelei em 2 vezes', 2], ['em três vezes', 3], ['dividi em 10 vezes', 10], ['parcelado em 6 parcelas', 6]];
const ASKS = ['', 'quero salvar esse gasto', 'eu quero anotar esse gasto', 'pode salvar', 'salva para mim'];
const PAID = ['foi', 'custou', 'deu', 'gastei', 'paguei', ''];

let seed = Number(process.env.SEED ?? 7);
const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const pick = <T,>(l: T[]): T => l[Math.floor(next() * l.length)];
const plain = (s: string) => s.toLowerCase();

test('six thousand sentences made by chance, in any order, half of them without a comma, as the phone hears', () => {
  const wrong: string[] = [];
  for (let k = 0; k < 6000; k++) {
    const thing = pick(THINGS); const [value, amount] = pick(VALUES); const [day, date] = pick(DAYS); const [many, times] = pick(TIMES); const cat = next() < 0.6 ? pick(cats).nome : '';
    const parts = [thing, `${pick(PAID)} ${value}`.trim(), day, many, cat && (next() < 0.5 ? `categoria ${plain(cat)}` : plain(cat)), pick(ASKS)].filter(Boolean);
    for (let i = parts.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [parts[i], parts[j]] = [parts[j], parts[i]]; }
    const said = parts.join(k % 2 ? ', ' : ' ');
    const n = readNote(said, { cats, accounts: [], history: [], today: '2026-12-24' });
    if (n.amount !== amount || plain(n.title) !== thing || n.installments !== times || n.date !== date || (cat && n.categoryId !== cat)) wrong.push(`${said} → ${n.amount} | ${n.title} | ${n.categoryId} | ${n.installments}x | ${n.date}`);
  }
  if (process.env.SHOW) console.log(wrong.length, wrong.slice(0, 25).join('\n'));
  assert.deepEqual(wrong.slice(0, 5), []);
});
