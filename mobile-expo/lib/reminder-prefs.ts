// Reminder choices stay on this phone: each device decides what it shows.
import AsyncStorage from '@react-native-async-storage/async-storage';

import { DEFAULT_PREFS, type ReminderPrefs } from './reminders';
import { signal } from './signal';

const KEY = 'zelo.lembretes';
const prefs = signal<ReminderPrefs | null>(null); // null until read from the phone
AsyncStorage.getItem(KEY).then(t => prefs.set({ ...DEFAULT_PREFS, ...(t ? JSON.parse(t) as Partial<ReminderPrefs> : {}) })).catch(() => prefs.set(DEFAULT_PREFS));

export const usePrefs = prefs.use;
export function savePrefs(change: Partial<ReminderPrefs>) {
  const next = { ...(prefs.get() ?? DEFAULT_PREFS), ...change };
  prefs.set(next);
  void AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => undefined);
}
