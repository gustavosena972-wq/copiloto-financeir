// From a bank notice to an entry: what to ask, what is already written down and what will be saved. Pure rules.
import { COMPANY, type Notice, readNotice } from './bank-notice.ts';
import { BANKS, bankName } from './banks.ts';
import { learn } from './quick-note.ts';
import type { Account, Category, Tx, TxInput } from './types';

export type RawNotice = { id: string; pkg: string; text: string; at: number };
export type Item = RawNotice & Omit<Notice, 'date' | 'amount'> & { bank: string; amount: number; date: string };
export type Answer = 'ganho' | 'emprestado' | 'devolucao' | 'gasto' | 'emprestei' | 'paguei' | 'meu';

const pad = (n: number) => String(n).padStart(2, '0');
const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const cents = (v: number) => Math.round(v * 100);
const daysApart = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;
const later = (i: Pick<Item, 'kind'>) => i.kind === 'pagar' || i.kind === 'receber';

/** The day it happened, or the day it is due. What the notice does not say is the day it arrived. */
function dayOf(n: Notice, raw: RawNotice): string {
  const at = new Date(raw.at);
  const came = isoOf(at);
  const future = n.kind === 'pagar' || n.kind === 'receber';
  if (n.date) {
    // "02/01" read in December is next year; "30/12" read in January was last year.
    const y = Number(n.date.slice(0, 4));
    const gap = (Date.parse(n.date) - Date.parse(came)) / 864e5;
    const d = gap < -180 ? `${y + 1}${n.date.slice(4)}` : gap > 180 ? `${y - 1}${n.date.slice(4)}` : n.date;
    return !future && d > came ? came : d;
  }
  if (!future) return came;
  const t = plain(raw.text);
  if (/\bamanha\b/.test(t)) return isoOf(new Date(at.getFullYear(), at.getMonth(), at.getDate() + 1));
  const inDays = t.match(/\bem (\d{1,2}) dias?\b/);
  if (inDays) return isoOf(new Date(at.getFullYear(), at.getMonth(), at.getDate() + Number(inDays[1])));
  const day = Number(t.match(/\bdia (\d{1,2})\b/)?.[1]);
  if (day >= 1 && day <= 31) {
    const month = at.getMonth() + (day < at.getDate() ? 1 : 0);
    return isoOf(new Date(at.getFullYear(), month, Math.min(day, new Date(at.getFullYear(), month + 1, 0).getDate())));
  }
  return came;
}

/** Null when there is nothing to write down: refused, advertising, own money changing places. */
export function toItem(raw: RawNotice, hasCard: boolean): Item | null {
  const n = readNotice(raw.text, isoOf(new Date(raw.at)));
  if (n.kind === 'ignorar' || n.kind === 'meu' || n.amount === null) return null;
  if (n.kind === 'fatura' && !hasCard) return null; // no card in the app: the purchases were already paid one by one
  return { ...raw, ...n, amount: n.amount, bank: bankName(raw.pkg), date: dayOf(n, raw) };
}

const LABEL: Record<Answer, string> = {
  gasto: 'Gastei', ganho: 'Ganhei', emprestei: 'Emprestei', emprestado: 'Emprestado', paguei: 'Devolvi', devolucao: 'Me devolveram', meu: 'Dinheiro meu',
};
/** The app always asks. Bills, refunds and card bills have a single meaning, so they only need a yes. */
export function choices(i: Item): { key: Answer; label: string }[] {
  const keys: Answer[] = i.kind === 'entrada' ? ['ganho', 'emprestado', 'devolucao', 'meu'] : i.kind === 'gasto' ? ['gasto', 'emprestei', 'paguei', 'meu']
    : i.kind === 'duvida' ? ['gasto', 'ganho', 'emprestei', 'emprestado', 'meu'] : [];
  return keys.map(key => ({ key, label: LABEL[key] }));
}
// ---- who is on the other side
export type Author = 'voce' | 'pessoa' | 'empresa' | 'banco';
const names = (s: string) => plain(s).replace(/[^a-z ]+/g, ' ').split(/\s+/).filter(w => w && !/^(de|da|do|das|dos|e)$/.test(w));
/** "GUSTAVO S LIMA" is Gustavo Souza Lima. One equal first name is not enough: it may be someone else. */
export function samePerson(me: string, who: string): boolean {
  const a = names(me); const b = names(who);
  if (a.length < 2 || b.length < 2 || a[0] !== b[0]) return false;
  const [few, many] = a.length <= b.length ? [a, b] : [b, a];
  const rest = many.slice(1);
  return few.slice(1).every(w => { const k = rest.findIndex(x => x === w || (x[0] === w[0] && (x.length === 1 || w.length === 1))); if (k < 0) return false; rest.splice(k, 1); return true; });
}
const BANK_NAME = new RegExp(`\\bbanco\\b|^(?:${BANKS.map(b => plain(b.name)).join('|')})(?: s\\.?a\\.?| pagamentos.*)?$|^nu pagamentos|instituicao de pagamento`);
export function authorOf(i: Pick<Item, 'who' | 'text'>, me: string): Author | null {
  if (!i.who) return null;
  const w = plain(i.who);
  return samePerson(me, i.who) ? 'voce' : BANK_NAME.test(w) ? 'banco' : COMPANY.test(w) || !/\bpix\b|transf|\bted\b|\bdoc\b|deposit|recebeu|enviou/.test(plain(i.text)) ? 'empresa' : 'pessoa';
}
/** The other half of moving one's own money: it left one bank and came into another at about the same time. */
export function pairOf(i: Item, all: Item[], me: string): Item | null {
  const other = i.kind === 'gasto' ? 'entrada' : i.kind === 'entrada' ? 'gasto' : null;
  const moved = (x: Item) => /\bpix\b|transfer|\bted\b|deposit|recebeu|enviou/.test(plain(x.text));
  if (!other || !moved(i)) return null;
  const mine = (x: Item) => !x.who || authorOf(x, me) === 'voce';
  return all.find(x => x.id !== i.id && x.kind === other && x.pkg !== i.pkg && cents(x.amount) === cents(i.amount) && Math.abs(x.at - i.at) <= 15 * 60_000
    && moved(x) && ((mine(i) && mine(x)) || (!!x.who && plain(x.who) === plain(i.who)))) ?? null;
}

/** Already marked when the notice is clear, or when the person answered it before about the same name. */
export function firstAnswer(i: Item, before: Answer | undefined, own = false): Answer | null {
  if (own && choices(i).some(c => c.key === 'meu')) return 'meu';
  if (before && choices(i).some(c => c.key === before)) return before;
  return i.ask ? null : i.kind === 'gasto' ? 'gasto' : i.kind === 'entrada' ? 'ganho' : null;
}
/** What the answers are remembered by. Null when the notice has no name. */
export const nameKey = (i: Item) => (i.who && (i.kind === 'gasto' || i.kind === 'entrada') ? `${i.kind}:${plain(i.who)}` : null);

/** The account in the app that belongs to this bank. A credit purchase only goes to a card. */
export function accountOf(i: Item, accounts: Account[], kind: 'receita' | 'despesa', chosen: Record<string, string> = {}): Account | null {
  const said = accounts.find(a => a.ativa && a.id === chosen[i.pkg]);
  if (said && !(kind === 'receita' && said.tipo === 'cartao')) return said;
  const word = plain(i.bank).replace(/^(banco do|banco) /, '').split(' ')[0].replace(/^brasil$/, '(brasil|bb)');
  const mine = accounts.filter(a => a.ativa && new RegExp(`(^|[^a-z0-9])${word}([^a-z0-9]|$)`).test(plain(a.nome)));
  const cards = mine.filter(a => a.tipo === 'cartao');
  const banks = mine.filter(a => a.tipo !== 'cartao');
  const only = (l: Account[]) => (l.length === 1 ? l[0] : null); // two cards of the same bank: the person says which
  if (kind === 'receita') return only(banks);
  const t = plain(i.text);
  if (/debito|\bpix\b|boleto|transfer|\bted\b/.test(t)) return only(banks);
  if (/credito|parcelad|\d ?x\b/.test(t)) return only(cards);
  if (/compra|cartao|transacao/.test(t)) return cards.length ? only(cards) : only(banks);
  return only(banks);
}

/** What will be saved. Null when nothing should be. `said` is what the person called it. */
export function entryOf(i: Item, answer: Answer | null, ctx: { cats: Category[]; accounts: Account[]; history: Tx[]; chosen?: Record<string, string> }, said = ''): TxInput | null {
  if (answer === 'meu' || i.kind === 'fatura' || (choices(i).length && !answer)) return null;
  const kind = answer ? (answer === 'gasto' || answer === 'emprestei' || answer === 'paguei' ? 'despesa' : 'receita')
    : i.kind === 'entrada' || i.kind === 'receber' || i.kind === 'estorno' ? 'receita' : 'despesa';
  const who = i.who;
  const loan: Partial<Record<Answer, [string, string]>> = {
    emprestado: ['Emprestado de', 'Dinheiro emprestado'], devolucao: ['Devolução de', 'Devolução'],
    emprestei: ['Emprestei para', 'Emprestei dinheiro'], paguei: ['Devolvi para', 'Paguei o que devia'],
  };
  const words = i.kind === 'estorno' ? ['Estorno de', 'Estorno'] as [string, string] : answer ? loan[answer] : undefined;
  const title = words ? (who ? `${words[0]} ${who}` : words[1]) : said || who || (kind === 'receita' ? 'Dinheiro recebido' : 'Gasto');
  const account = accountOf(i, ctx.accounts, kind, ctx.chosen);
  return {
    kind, title: title.slice(0, 160), amount: i.amount, date: i.date,
    status: later(i) || (kind === 'despesa' && account?.tipo === 'cartao') ? 'pendente' : 'pago',
    categoryId: words ? null : learn(title, kind, { cats: ctx.cats, history: ctx.history }).categoryId,
    accountId: account?.id ?? null, tagIds: [], installments: kind === 'despesa' ? i.installments : 1, note: `Aviso: ${i.bank}${said && who ? `, ${who}` : ''}`,
  };
}

/** An entry that looks like this one: an open bill now paid, or something the person already wrote down. */
export function alreadyThere(e: TxInput, i: Item, history: Tx[]): Tx | null {
  const same = history.filter(t => t.kind === e.kind && t.date
    && (t.installment ? Math.abs(cents(t.amount) * t.installment.total - cents(e.amount)) <= t.installment.total && t.installment.n === 1 : cents(t.amount) === cents(e.amount)));
  const near = (days: number) => same.filter(t => daysApart(t.date!, e.date) <= days).sort((a, b) => daysApart(a.date!, e.date) - daysApart(b.date!, e.date));
  if (later(i)) return near(5)[0] ?? null;
  return near(10).find(t => t.status !== 'pago' && !t.card) ?? near(1)[0] ?? null;
}

/** The purchase the bank gave back, to be taken out of the app. */
export function refunded(i: Item, history: Tx[]): Tx | null {
  if (i.kind !== 'estorno') return null;
  const name = plain(i.who);
  const same = history.filter(t => t.kind === 'despesa' && !t.installment && t.date && t.date <= i.date && daysApart(t.date, i.date) <= 60 && cents(t.amount) === cents(i.amount));
  return same.find(t => name.length > 2 && (plain(t.title).includes(name) || name.includes(plain(t.title)))) ?? null;
}
