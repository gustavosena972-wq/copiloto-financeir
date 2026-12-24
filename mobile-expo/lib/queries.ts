// TanStack Query hooks: cached reads, and writes that refresh every screen.
import { QueryClient, useMutation, useQuery as useTanstackQuery, type UseQueryOptions } from '@tanstack/react-query';
import { useMemo, useSyncExternalStore } from 'react';

import { isDemo } from './mode';
import { people } from './people';
import { repo } from './repo';
import { demoIsSample } from './repo-demo';
import { getCurrency, onCurrency, withCards } from './stats';
import type { Tx } from './types';

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 }, mutations: { retry: 0 } },
});

// The mode is part of every key, so demo data and real data never mix in the cache.
const k = (...parts: unknown[]) => [isDemo() ? 'demo' : 'live', ...parts];

// Every screen with data also redraws when the person changes the currency.
function useQuery<T>(options: UseQueryOptions<T>) {
  useSyncExternalStore(onCurrency, getCurrency, getCurrency);
  return useTanstackQuery(options);
}

/** Entries, with the due date of the bill on the card purchases. */
async function readTxs(load: () => Promise<Tx[]>) {
  const [items, accounts] = await Promise.all([load(), queryClient.fetchQuery({ queryKey: k('accounts'), queryFn: () => repo().accounts(), staleTime: 30_000 })]);
  return withCards(items, accounts);
}

export const useProfile = () => useQuery({ queryKey: k('profile'), queryFn: () => repo().profile() });
export const useAccess = () => useQuery({ queryKey: k('access'), queryFn: () => repo().access() });
export const useMembers = () => useQuery({ queryKey: k('members'), queryFn: () => repo().members() });
/** Who is who in the family. `many` is false for someone alone, and then no name is shown anywhere. */
export function usePeople() {
  const list = useMembers().data;
  return useMemo(() => people(list ?? []), [list]);
}
export const useMonthTxs = (y: number, m: number) => useQuery({ queryKey: k('month', y, m), queryFn: () => readTxs(() => repo().month(y, m)) });
export const useYearTxs = (y: number) => useQuery({ queryKey: k('year', y), queryFn: () => readTxs(() => repo().year(y)) });
export const useCategories = () => useQuery({ queryKey: k('categories'), queryFn: () => repo().categories() });
export const useTags = () => useQuery({ queryKey: k('tags'), queryFn: () => repo().tags() });
export const useAccounts = () => useQuery({ queryKey: k('accounts'), queryFn: () => repo().accounts() });
export const useBalances = () => useQuery({ queryKey: k('balances'), queryFn: () => repo().balances() });
export const useGoals = () => useQuery({ queryKey: k('goals'), queryFn: () => repo().goals() });
export const useRecurrences = () => useQuery({ queryKey: k('recurrences'), queryFn: () => repo().recurrences() });

/** True while the demo still shows the sample data. */
export const useDemoSample = () => useQuery({ queryKey: k('sample'), queryFn: async () => isDemo() && demoIsSample() });

/** Several months at once (dashboard chart, reports across a year boundary). */
export const useMonthsTxs = (months: { year: number; month: number }[]) =>
  useQuery({
    queryKey: k('months', months.map(x => `${x.year}-${x.month}`).join(',')),
    queryFn: async () => {
      const years = [...new Set(months.map(x => x.year))];
      const all = await readTxs(async () => (await Promise.all(years.map(y => repo().year(y)))).flat());
      const wanted = new Set(months.map(x => `${x.year}-${x.month}`));
      return all.filter(t => wanted.has(`${t.year}-${t.month}`));
    },
  });

/** Wraps a write so that, once it succeeds, every cached read is refreshed. */
export function useWrite<A, R = unknown>(fn: (args: A) => Promise<R>) {
  return useMutation({
    mutationFn: fn,
    onSuccess: () => queryClient.invalidateQueries(),
  });
}
