// The month the person is looking at, shared by all tabs.
import { useSyncExternalStore } from 'react';

import { isoToday, monthLabel, shiftMonth } from './stats';
import { onNewDay } from './today';

const thisMonth = () => { const [year, month] = isoToday().split('-').map(Number); return { year, month }; };
const same = (a: Month, b: Month) => a.year === b.year && a.month === b.month;
type Month = { year: number; month: number };

let real = thisMonth();
let current = real;
const listeners = new Set<() => void>();

function set(next: Month) { current = next; listeners.forEach(l => l()); }

// When the month turns with the app open, whoever was on the current month goes along.
onNewDay(() => {
  const was = real;
  real = thisMonth();
  if (!same(was, real)) set(same(current, was) ? real : { ...current });
});

/** Shows another month and returns how to go back to the one the person was on. */
export function visitMonth(year: number, month: number) {
  const from = current;
  set({ year, month });
  return () => set(from);
}

export function usePeriod() {
  const p = useSyncExternalStore(l => { listeners.add(l); return () => listeners.delete(l); }, () => current, () => current);
  return {
    ...p,
    label: monthLabel(p.year, p.month),
    isNow: same(p, real),
    prev: () => set(shiftMonth(p.year, p.month, -1)),
    next: () => set(shiftMonth(p.year, p.month, 1)),
    toNow: () => set(real),
    goTo: (year: number, month: number) => set({ year, month }),
  };
}
