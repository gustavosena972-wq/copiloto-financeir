import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { type NoticeKind, readNotice } from '../lib/bank-notice.ts';

type Case = [text: string, kind: NoticeKind, amount?: number, who?: string, ask?: boolean];
function run(cases: Case[]) {
  const wrong: string[] = [];
  for (const [text, kind, amount, who, ask] of cases) {
    const n = readNotice(text, '2026-12-24');
    const bad = n.kind !== kind || (kind !== 'ignorar' && ((amount !== undefined && n.amount !== amount) || (who !== undefined && n.who !== who) || (ask !== undefined && n.ask !== ask)));
    if (bad) wrong.push(`${text}\n   → ${n.kind} ${n.amount} "${n.who}" ${n.ask ? 'pergunta' : ''}`);
  }
  assert.equal(wrong.length, 0, `${cases.length - wrong.length} de ${cases.length}\n${wrong.join('\n')}`);
}

test('the ten kinds of notice', () => run([
  ['Compra aprovada: R$ 45,90 em PADARIA SOL', 'gasto', 45.9, 'Padaria Sol', false],
  ['Você recebeu um Pix de R$ 150,00 de Ana Souza', 'entrada', 150, 'Ana Souza', true],
  ['Pix enviado: R$ 80,00 para João Silva', 'gasto', 80, 'João Silva', true],
  ['Você recebeu uma transferência de R$ 2.500,00 de EMPRESA LTDA', 'entrada', 2500, 'Empresa Ltda', false],
  ['Compra recusada: R$ 45,90 em PADARIA SOL', 'ignorar'],
  ['Estorno de R$ 45,90 de PADARIA SOL', 'estorno', 45.9, 'Padaria Sol', false],
  ['Pagamento da fatura de R$ 900,00 realizado', 'fatura', 900],
  ['Sua fatura fechou em R$ 900,00', 'ignorar'],
  ['Você tem R$ 5.000,00 de empréstimo pré-aprovado', 'ignorar'],
  ['Pix agendado de R$ 80,00 para João Silva', 'pagar', 80, 'João Silva'],
]));

test('purchases', () => run([
  ['Compra aprovada no seu CARTAO FINAL 1234 no valor de R$ 45,90 em PADARIA SOL dia 23/12 às 10:30.', 'gasto', 45.9, 'Padaria Sol', false],
  ['Compra de R$ 1.299,00 APROVADA em MAGALU para o cartão com final 4321.', 'gasto', 1299, 'Magalu', false],
  ['Compra no débito aprovada\nR$ 22,50 em POSTO IPIRANGA', 'gasto', 22.5, 'Posto Ipiranga', false],
  ['Compra aprovada de R$ 60,00 em MERCADO BOM. Limite disponível: R$ 1.200,00', 'gasto', 60, 'Mercado Bom', false],
  ['Limite disponível R$ 1.200,00. Compra aprovada de R$ 60,00 em MERCADO BOM', 'gasto', 60, 'Mercado Bom', false],
  ['Compra aprovada de R$ 300,00 em 3x em LOJA AZUL', 'gasto', 300, 'Loja Azul', false],
  ['Você pagou R$ 60,00 para Farmacia Popular com Pix', 'gasto', 60, 'Farmacia Popular', false],
  ['Pagamento de boleto de R$ 180,00 realizado para ENEL', 'gasto', 180, 'Enel', false],
  ['Débito automático de R$ 99,90 realizado: VIVO', 'gasto', 99.9],
]));

test('money between people, and the traps in the words', () => run([
  ['João Silva recebeu seu Pix de R$ 50,00', 'gasto', 50, 'João Silva', true],
  ['Seu Pix de R$ 50,00 foi recebido por João Silva', 'gasto', 50, 'João Silva', true],
  ['Ana Souza te enviou um Pix de R$ 30,00', 'entrada', 30, 'Ana Souza', true],
  ['Transferência recebida\nVocê recebeu R$ 500,00 de Carlos Lima', 'entrada', 500, 'Carlos Lima', true],
  ['Caiu na sua conta: salário de R$ 3.200,00', 'entrada', 3200, undefined, false],
  ['Transferência de R$ 200,00 entre suas contas realizada', 'meu', 200],
  ['Você guardou R$ 100,00 na caixinha Viagem', 'meu', 100],
  ['Saque de R$ 150,00 realizado', 'meu', 150],
  ['Recebemos seu pagamento de R$ 900,00', 'fatura', 900],
  ['Ana Souza cobrou R$ 40,00 de você', 'pagar', 40, 'Ana Souza'],
  ['Boleto de R$ 120,00 de CEMIG vence amanhã', 'pagar', 120, 'Cemig'],
]));

test('nothing to write down', () => run([
  ['Pix não realizado. R$ 80,00 para João Silva. Saldo insuficiente.', 'ignorar'],
  ['Compra não autorizada de R$ 45,90 em PADARIA SOL', 'ignorar'],
  ['Ganhe R$ 20,00 de cashback na sua primeira compra aprovada', 'ignorar'],
  ['Seu limite aumentou para R$ 3.000,00', 'ignorar'],
  ['Você gastou R$ 1.200,00 este mês', 'ignorar'],
  ['Simule seu empréstimo de até R$ 10.000,00', 'ignorar'],
  ['Sua fatura vence amanhã. Valor: R$ 900,00', 'ignorar'],
  ['Seu código é 123456', 'ignorar'],
  ['Seu saldo é de R$ 350,00', 'ignorar'],
]));

// Other ways of writing the same things. The rule that matters: it may ask, it may never be wrong.
test('many wordings: a doubt becomes a question, never a mistake', () => {
  const cases = JSON.parse(readFileSync(new URL('./bank-notices.json', import.meta.url), 'utf8')) as [string, NoticeKind, number?][];
  const wrong: string[] = []; let asked = 0;
  for (const [text, kind, amount] of cases) {
    const n = readNotice(text, '2026-12-24');
    if (n.kind === 'duvida') { asked++; continue; }
    if (n.kind !== kind || (kind !== 'ignorar' && amount != null && n.amount !== amount)) wrong.push(`${text} → ${n.kind} ${n.amount}`);
  }
  assert.equal(wrong.length, 0, wrong.join('\n'));
  assert.ok(asked <= cases.length * 0.08, `${asked} perguntas em ${cases.length}`);
});
