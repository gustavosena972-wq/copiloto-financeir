// The five main tabs live side by side: dragging the page brings the next one with the finger.
import { router } from 'expo-router';
import { TopTabs } from 'expo-router/js-top-tabs';
import React from 'react';

import { BottomNav, TABS } from '@/components/app/tab-bar';
import { useNotificationTap } from '@/lib/notify';
import { useFixedBills } from '@/lib/fixed-bills';
import { useBankNoticeSync } from '@/lib/bank-notices';
import { useReminderSync } from '@/lib/zelo';

const open = (href: string) => router.push(href as never);

export default function TabsLayout() {
  // Only mounted after login, so a touched notification never opens a screen without a session.
  useReminderSync();
  useBankNoticeSync();
  useFixedBills();
  useNotificationTap(open);
  return (
    <TopTabs
      tabBarPosition="bottom"
      backBehavior="firstRoute"
      tabBar={props => <BottomNav {...props} />}
      screenOptions={{ swipeEnabled: true, sceneStyle: { backgroundColor: 'rgb(250,250,250)' } }}
    >
      {TABS.map(t => <TopTabs.Screen key={t.key} name={t.key} options={{ title: t.label }} />)}
    </TopTabs>
  );
}
