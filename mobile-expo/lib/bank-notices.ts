// The bank notices on the screens: what waits for an answer, and what the person asked to be written down alone.
import { useEffect, useMemo, useRef } from 'react';
import { AppState } from 'react-native';

import { toast } from '@/components/app/toast';

import { alreadyThere, authorOf, entryOf, type Item, nameKey, pairOf, toItem } from './bank-inbox';
import { canReadNotices, noticeState, refreshNotices, removeNotices, useNoticeState } from './bank-source';
import { useAccess, useAccounts, useCategories, useMonthsTxs, useProfile, useWrite } from './queries';
import { repo } from './repo';
import { brl, lastMonths, shiftMonth } from './stats';
import { useToday } from './today';
import type { TxInput } from './types';

export { canReadNotices } from './bank-source';

/** The notices of who is signed in. Someone else on the same phone never sees them. */
export function useBankNotices() {
  const s = useNoticeState();
  const me = useAccess().data?.userId ?? null;
  const accounts = useAccounts();
  const mine = !!me && s.owner === me;
  const hasCard = !!accounts.data?.some(a => a.ativa && a.tipo === 'cartao');
  const items = useMemo(
    () => (mine && accounts.data ? s.items.map(r => toItem(r, hasCard)).filter((x): x is Item => !!x).sort((a, b) => b.at - a.at) : []),
    [mine, accounts.data, hasCard, s.items],
  );
  return { me, mine, on: mine && s.packages.length > 0, access: s.access, packages: mine ? s.packages : [], installed: s.installed, known: mine ? s.known : {}, items };
}

/** What the rules need to know about the person's own entries. */
export function useNoticeContext() {
  const [y, m] = useToday().split('-').map(Number);
  const months = useMemo(() => [...lastMonths(y, m, 6), shiftMonth(y, m, 1)], [y, m]);
  const txs = useMonthsTxs(months);
  const cats = useCategories();
  const accounts = useAccounts();
  const me = useProfile().data?.nome;
  const { chosen } = useNoticeState();
  return useMemo(() => (txs.data && cats.data && accounts.data && me !== undefined ? { history: txs.data, cats: cats.data, accounts: accounts.data, me, chosen } : null), [txs.data, cats.data, accounts.data, me, chosen]);
}

/** Mounted with the main tabs: looks for new notices when the app opens or comes back. */
export function useBankNoticeSync() {
  useEffect(() => {
    if (!canReadNotices()) return;
    const look = () => { void refreshNotices(); };
    look();
    const s = AppState.addEventListener('change', a => { if (a === 'active') look(); });
    return () => s.remove();
  }, []);

  const { mine, items, known } = useBankNotices();
  const ctx = useNoticeContext();
  const save = useWrite((i: TxInput) => repo().createTx(i));
  const busy = useRef(false);
  const write = save.mutateAsync;
  // Nothing to say about these: refused purchases, advertising, own money changing places.
  const raw = useNoticeState().items;
  const accounts = useAccounts().data;
  useEffect(() => {
    if (!mine || !accounts) return;
    const hasCard = accounts.some(a => a.ativa && a.tipo === 'cartao');
    removeNotices(raw.filter(r => !toItem(r, hasCard)).map(r => r.id));
  }, [mine, raw, accounts]);

  // The names the person said to write down without asking. A likely repeat still becomes a question.
  useEffect(() => {
    if (!ctx || busy.current) return;
    const rule = (i: Item) => { const k = nameKey(i); return k ? known[k] : undefined; };
    removeNotices(items.filter(i => rule(i)?.direct && rule(i)?.answer === 'meu').map(i => i.id)); // own money: nothing to write
    const item = items.find(i => { const k = nameKey(i); const r = k ? known[k] : undefined; if (!r?.direct || r.answer === 'meu' || authorOf(i, ctx.me) === 'voce' || pairOf(i, items, ctx.me)) return false; const e = entryOf(i, r.answer, ctx, r.title); return !!e && !alreadyThere(e, i, ctx.history); });
    if (!item) return;
    const said = known[nameKey(item)!];
    const entry = entryOf(item, said.answer, ctx, said.title)!;
    busy.current = true;
    write(entry)
      .then(() => { removeNotices([item.id]); toast(`Anotei: ${entry.title}, ${brl(entry.amount)}`); busy.current = false; })
      .catch(() => { busy.current = false; }); // no internet or no access: it stays in the list for the next opening
  }, [items, known, ctx, write]);
}

// ---- correcting a notice in the full form
let draft: { id: string; entry: TxInput } | null = null;
export const setDraft = (id: string, entry: TxInput) => { draft = { id, entry }; };
export const draftOf = (id: string) => (draft?.id === id ? draft.entry : null);
export function doneNotice(id: string) { if (noticeState().items.some(i => i.id === id)) removeNotices([id]); }
