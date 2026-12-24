// Joins the family's data with the advisor and with the reminders.
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';

import { advisor } from './advisor';
import { isDemo } from './mode';
import { NEAR } from './limits';
import { setReminders } from './notify';
import { OFFERS_READY } from './config';
import { fetchPromos } from './promo';
import { markPromoSeen, watchPromos } from './promo-watch';
import { useAccess, useAccounts, useCategories, useGoals, useMonthsTxs, useRecurrences } from './queries';
import { usePrefs } from './reminder-prefs';
import { planReminders } from './reminders';
import { lastMonths, shiftMonth } from './stats';
import { useToday } from './today';

function useWindow(today: string) {
  const [y, m] = today.split('-').map(Number);
  // Five months to learn from, this one, and the next for bills that are close.
  const months = useMemo(() => [...lastMonths(y, m, 6), shiftMonth(y, m, 1)], [y, m]);
  return useMonthsTxs(months);
}

/** Null while the data is loading. */
export function useZelo() {
  const today = useToday();
  const txs = useWindow(today);
  const cats = useCategories();
  const goals = useGoals();
  const access = useAccess();
  return useMemo(
    () => (txs.data && cats.data && goals.data && !access.isLoading ? advisor({ txs: txs.data, cats: cats.data, goals: goals.data, access: access.data ?? null, today }) : null),
    [txs.data, cats.data, goals.data, access.data, access.isLoading, today],
  );
}

/** The reminders the phone should have right now. */
export function usePlannedReminders() {
  const prefs = usePrefs();
  const today = useToday();
  const txs = useWindow(today);
  const recurrences = useRecurrences();
  const accounts = useAccounts();
  const access = useAccess();
  const brain = useZelo();
  const over = brain?.savings().find(x => x.over)?.name ?? null;
  const limit = brain?.limits.find(l => l.ratio >= NEAR)?.name ?? null;
  const list = useMemo(
    () => (prefs && txs.data && recurrences.data && !access.isLoading ? planReminders({
      txs: txs.data, recurrences: recurrences.data.map(r => ({ ...r, cartao: accounts.data?.some(a => a.id === r.accountId && a.tipo === 'cartao') })),
      access: access.data ?? null, prefs, over, limit,
    }) : null),
    // `today` rebuilds the list when the day turns.
    [today, prefs, txs.data, recurrences.data, accounts.data, access.data, access.isLoading, over, limit],
  );
  return { prefs, list };
}

/** Mounted with the main tabs: keeps the phone's reminders in step with the data. */
export function useReminderSync() {
  const { prefs, list } = usePlannedReminders();
  useEffect(() => {
    if (!prefs || !list) return;
    const t = setTimeout(() => { setReminders(prefs.on && !isDemo() ? list : []).catch(() => undefined); }, 800);
    return () => clearTimeout(t);
  }, [prefs, list]);
  const offers = OFFERS_READY && !!prefs && prefs.on && prefs.promo && !isDemo();
  useEffect(() => { if (prefs) watchPromos(offers).catch(() => undefined); }, [prefs, offers]);
}

/** The offer that is valid now, if there is one. Seeing it in the app counts: it is not notified again. */
export function usePromo() {
  const promo = useQuery({ queryKey: ['promocoes'], queryFn: fetchPromos, enabled: OFFERS_READY && !isDemo(), staleTime: 30 * 60_000 }).data?.[0] ?? null;
  const id = promo?.id;
  useEffect(() => { if (id !== undefined) markPromoSeen(id).catch(() => undefined); }, [id]);
  return promo;
}
