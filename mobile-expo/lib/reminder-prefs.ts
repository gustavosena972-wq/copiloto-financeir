// Reminder choices stay on this phone: each device decides what it shows.
import AsyncStorage from '@react-native-async-storage/async-storage';

import { DEFAULT_PREFS, type ReminderPrefs } from './reminders';
import { signal } from './signal';

const KEY = 'zelo.lembretes';
const prefs = signal<ReminderPrefs | null>(null); // null until read from the phone
export async function readPrefs(): Promise<ReminderPrefs> {
  try { return { ...DEFAULT_PREFS, ...(JSON.parse((await AsyncStorage.getItem(KEY)) ?? '{}') as Partial<ReminderPrefs>) }; } catch { return DEFAULT_PREFS; }
}
void readPrefs().then(prefs.set);

export const usePrefs = prefs.use;
export function savePrefs(change: Partial<ReminderPrefs>) {
  const next = { ...(prefs.get() ?? DEFAULT_PREFS), ...change };
  prefs.set(next);
  void AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => undefined);
}
