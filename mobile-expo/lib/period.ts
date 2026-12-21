// The month the person is looking at, shared by all tabs.
import { useSyncExternalStore } from 'react';

import { monthLabel, shiftMonth } from './stats';

const now = new Date();
let current = { year: now.getFullYear(), month: now.getMonth() + 1 };
const listeners = new Set<() => void>();

function set(next: typeof current) { current = next; listeners.forEach(l => l()); }

export function usePeriod() {
  const p = useSyncExternalStore(l => { listeners.add(l); return () => listeners.delete(l); }, () => current, () => current);
  return {
    ...p,
    label: monthLabel(p.year, p.month),
    prev: () => set(shiftMonth(p.year, p.month, -1)),
    next: () => set(shiftMonth(p.year, p.month, 1)),
  };
}
