// What was understood, written by the character as a proper sentence, and a question for what is missing.
import { brl, isoOf, MONTHS } from './stats.ts';

export type Understood = {
  kind: 'receita' | 'despesa'; amount: number | null; title: string; /** ISO */ date: string | null; today: string;
  installments: number; status: 'pago' | 'pendente'; category: string | null; account: { name: string; card: boolean } | null;
};

function when(date: string, today: string): string {
  const near = (n: number) => { const [y, m, d] = today.split('-').map(Number); return isoOf(new Date(y, m - 1, d + n)); };
  if (date === today) return 'hoje';
  if (date === near(-1)) return 'ontem';
  if (date === near(1)) return 'amanhã';
  const [y, m, d] = date.split('-').map(Number);
  return `${d === 1 ? '1º' : d} de ${MONTHS[m - 1]}${y === Number(today.slice(0, 4)) ? '' : ` de ${y}`}`;
}

export function spellOut(u: Understood): string {
  const out = u.kind === 'despesa';
  const open = u.status === 'pendente' && !u.account?.card;
  const what = out ? (open ? 'Conta a pagar' : 'Gasto') : open ? 'Dinheiro a receber' : 'Entrada';
  const title = u.title.trim().replace(/[.,;:!?\s]+$/, '');
  const how = [title, u.date ? when(u.date, u.today) : '', u.installments > 1 ? `em ${u.installments} vezes` : ''].filter(Boolean).join(', ');
  const where = [u.category ? `Categoria: ${u.category}` : '', u.account ? `${u.account.card ? 'cartão' : 'conta'}: ${u.account.name}` : ''].filter(Boolean).join('; ');
  const said = `${what}${u.amount ? ` de ${brl(u.amount)}` : ''}${how ? `${title ? ':' : ','} ${how}` : ''}.${where ? ` ${where.charAt(0).toUpperCase()}${where.slice(1)}.` : ''}`;
  const ask = !title && !u.amount ? 'Não entendi. O que foi e qual foi o valor?' : !u.amount ? 'Qual foi o valor?' : !title ? (out ? 'Com o que foi?' : 'De onde veio?') : 'Está certo?';
  return !title && !u.amount ? ask : `${said} ${ask}`;
}
