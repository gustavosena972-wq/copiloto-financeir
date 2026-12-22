// The web demo has no notifications; the settings screen only shows what the phone would send.
import type { Reminder } from './reminders';

export const canNotify = false;
export type PermissionState = 'granted' | 'denied' | 'ask';
export const notifyPermission = async (): Promise<PermissionState> => 'granted';
export const askPermission = async (): Promise<PermissionState> => 'granted';
export const setReminders = async (_: Reminder[]): Promise<void> => {};
export const useNotificationTap = (_: (href: string) => void) => {};
