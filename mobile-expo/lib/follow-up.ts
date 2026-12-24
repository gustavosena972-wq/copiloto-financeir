// The answer to the question the character asked about an entry: "Qual foi o valor?", "Está certo?".
// Only what was said changes; the rest stays as it was.
import { type NoteContext, readNote } from './quick-note.ts';
import { readReply } from './reply.ts';

export type Filled = {
  kind: 'receita' | 'despesa'; amount: number | null; title: string; date: string | null;
  categoryId: string | null; accountId: string | null; status: 'pago' | 'pendente'; installments: number;
};
/** 'nova' is a whole new sentence, to be read from the start. */
export type FollowUp = { is: 'sim' | 'nao' | 'nova' } | { is: 'mudou'; now: Filled };

export function followUp(text: string, had: Filled, ctx: NoteContext): FollowUp {
  const ready = !!had.amount && !!had.title;
  const { say } = readReply(text, { kind: 'duvida' });
  const n = readNote(text.replace(/^\s*(?:n[ãa]o|errado|na verdade|sim|isso)[\s,.]+/i, ''), ctx);
  // "foi ontem" agrees and corrects at once: the day counts.
  if (say === 'sim' && !n.date) return { is: 'sim' };
  if (say && say !== 'sim') return { is: 'nao' };
  if (n.amount && n.title && (ready || (!had.title && !had.amount))) return { is: 'nova' };
  const empty = !n.amount && !n.title && !n.date && !n.categoryId && !n.accountId && !n.status && n.installments === 1;
  if (empty) return { is: /salv|anot|registr|guard/i.test(text) ? 'sim' : 'nao' };
  const title = n.title && (ready || !had.title) ? n.title : had.title;
  return {
    is: 'mudou',
    now: {
      kind: had.kind, title, amount: n.amount ?? had.amount, date: n.date ?? had.date, installments: n.installments > 1 ? n.installments : had.installments,
      categoryId: (title === had.title && n.title ? null : n.categoryId) ?? had.categoryId, accountId: n.accountId ?? had.accountId, status: n.status ?? had.status,
    },
  };
}
