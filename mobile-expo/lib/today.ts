// The day it is now, on the phone's own calendar. The app can stay open for days, so screens
// follow this instead of the day it was opened.
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { isoToday } from './stats';

let day = isoToday();
const listeners = new Set<() => void>();
function check() {
  const now = isoToday();
  if (now === day) return;
  day = now;
  listeners.forEach(l => l());
}
AppState.addEventListener('change', s => { if (s === 'active') check(); });
setInterval(check, 30_000);

export const onNewDay = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useToday = () => useSyncExternalStore(onNewDay, () => day, () => day);
