// Looks for a new offer a few times a day, even with the app closed, and shows one notification for it.
// Android decides the exact moment, so it can take some hours. Imported by index.js: the task has to exist
// when Android starts the app in the background, before any screen.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';

import { fetchPromos, promoToNotify } from './promo';
import { readPrefs } from './reminder-prefs';

const TASK = 'zelo-promocoes';
const SEEN = 'zelo.promocoes.vistas';
const CHANNEL = 'promocoes';

const readSeen = async (): Promise<number[]> => { try { return JSON.parse((await AsyncStorage.getItem(SEEN)) ?? '[]') as number[]; } catch { return []; } };
/** Shown once per offer, either in the app or as a notification. */
export async function markPromoSeen(id: number) {
  const seen = await readSeen();
  if (!seen.includes(id)) await AsyncStorage.setItem(SEEN, JSON.stringify([...seen, id].slice(-50)));
}

TaskManager.defineTask(TASK, async () => {
  try {
    const prefs = await readPrefs();
    if (!prefs.on || !prefs.promo) return BackgroundTask.BackgroundTaskResult.Success;
    const promo = promoToNotify(await fetchPromos(), await readSeen());
    if (promo && (await Notifications.getPermissionsAsync()).granted) {
      await Notifications.setNotificationChannelAsync(CHANNEL, { name: 'Promoções', importance: Notifications.AndroidImportance.LOW });
      await markPromoSeen(promo.id);
      await Notifications.scheduleNotificationAsync({
        identifier: `promo-${promo.id}`,
        content: { title: promo.titulo, body: promo.texto, data: { href: '/planos' } },
        trigger: { channelId: CHANNEL },
      });
    }
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch { return BackgroundTask.BackgroundTaskResult.Failed; }
});

export async function watchPromos(on: boolean) {
  const running = await TaskManager.isTaskRegisteredAsync(TASK);
  if (on && !running) await BackgroundTask.registerTaskAsync(TASK, { minimumInterval: 180 }); // minutes
  if (!on && running) await BackgroundTask.unregisterTaskAsync(TASK);
}
