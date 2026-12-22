// Shows the reminders on the phone. Everything is scheduled on the device: no server and no push token.
// Times are approximate (Android's normal delivery), so the app does not need the exact-alarm permission.
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';

import type { Reminder } from './reminders';

const CHANNEL = 'lembretes';
export const canNotify = true;
export type PermissionState = 'granted' | 'denied' | 'ask';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

const read = (p: { granted: boolean; canAskAgain: boolean }): PermissionState => (p.granted ? 'granted' : p.canAskAgain ? 'ask' : 'denied');
const channel = () => Notifications.setNotificationChannelAsync(CHANNEL, {
  name: 'Lembretes', importance: Notifications.AndroidImportance.DEFAULT, lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
});

export const notifyPermission = async () => read(await Notifications.getPermissionsAsync());
export async function askPermission(): Promise<PermissionState> {
  await channel(); // Android 13+ only shows the question once a channel exists
  return read(await Notifications.requestPermissionsAsync());
}

// One at a time: two overlapping updates could leave repeated reminders behind.
let queue: Promise<void> = Promise.resolve();
export function setReminders(list: Reminder[]): Promise<void> {
  queue = queue.catch(() => undefined).then(async () => {
    await Notifications.cancelAllScheduledNotificationsAsync();
    if (!list.length || (await notifyPermission()) !== 'granted') return;
    await channel();
    for (const r of list) {
      await Notifications.scheduleNotificationAsync({
        identifier: r.id,
        content: { title: r.title, body: r.body, data: { href: r.href } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.at, channelId: CHANNEL },
      });
    }
  });
  return queue;
}

/** Calls `open` with the screen of the notification the person touched. */
export function useNotificationTap(open: (href: string) => void) {
  const last = Notifications.useLastNotificationResponse();
  useEffect(() => {
    const href = last?.notification.request.content.data?.href;
    if (typeof href !== 'string' || !href.startsWith('/')) return;
    Notifications.clearLastNotificationResponse();
    open(href);
  }, [last, open]);
}
