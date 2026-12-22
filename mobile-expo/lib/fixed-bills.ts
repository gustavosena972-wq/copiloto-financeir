// Writes the month's fixed bills by itself, once: whoever opens the app first in the month does it for the family.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect } from 'react';

import { extraFixed, monthHasFixed } from './fixed-rules';
import { isDemo } from './mode';
import { queryClient, useAccess, useMonthTxs, useRecurrences } from './queries';
import { repo } from './repo';
import { pad } from './stats';
import { useToday } from './today';

const DONE = 'zelo.fixas';

/** Writes the ones that are missing and drops those the person had already written by hand. */
export async function writeFixed(year: number, month: number): Promise<number> {
  const before = await repo().month(year, month);
  const n = await repo().generateRecurrences(year, month);
  if (!n) return 0;
  const known = new Set(before.map(t => t.id));
  const extra = extraFixed(before, (await repo().month(year, month)).filter(t => !known.has(t.id)));
  for (const t of extra) await repo().deleteTx(t.id);
  return n - extra.length;
}

let running = false;
export function useFixedBills() {
  const [y, m] = useToday().split('-').map(Number);
  const access = useAccess().data;
  const list = useRecurrences().data;
  const txs = useMonthTxs(y, m).data;
  const can = !!access && access.state !== 'ended' && access.role !== 'leitor';
  const ready = can && !!txs && !!list?.some(r => r.ativa);
  const familyId = access?.familyId;
  useEffect(() => {
    if (!ready || running || isDemo()) return;
    const mark = `${familyId}:${y}-${pad(m)}`;
    running = true;
    (async () => {
      if ((await AsyncStorage.getItem(DONE)) === mark) return;
      // Someone in the family may have done it: writing again would bring back what they deleted.
      if (!monthHasFixed(txs ?? []) && await writeFixed(y, m)) await queryClient.invalidateQueries();
      await AsyncStorage.setItem(DONE, mark);
    })().catch(() => undefined).finally(() => { running = false; });
    // Only when it becomes possible or the month turns, not at every change in the list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, familyId, y, m]);
}
