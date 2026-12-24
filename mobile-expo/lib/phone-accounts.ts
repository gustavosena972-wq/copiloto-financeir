// The accounts used on this phone, to switch between them without typing the user again.
// Only the user name is kept here: never the password, never the session.
import AsyncStorage from '@react-native-async-storage/async-storage';

import { signal } from './signal';

const KEY = 'zelo.contas';
const MAX = 5;
const list = signal<string[]>([]);
const ready = AsyncStorage.getItem(KEY).then(raw => {
  const saved: unknown = JSON.parse(raw ?? '[]');
  if (Array.isArray(saved)) list.set(saved.filter((x): x is string => typeof x === 'string').slice(0, MAX));
}).catch(() => undefined);

export const usePhoneAccounts = list.use;

async function change(next: (now: string[]) => string[]) {
  await ready;
  list.set(next(list.get()));
  await AsyncStorage.setItem(KEY, JSON.stringify(list.get())).catch(() => undefined);
}
/** The last one used comes first. */
export const rememberAccount = (username: string) => change(now => [username, ...now.filter(u => u !== username)].slice(0, MAX));
export const forgetAccount = (username: string) => change(now => now.filter(u => u !== username));
