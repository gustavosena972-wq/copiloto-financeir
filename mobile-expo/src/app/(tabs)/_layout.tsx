// The five main tabs live side by side: dragging the page brings the next one with the finger.
import { TopTabs } from 'expo-router/js-top-tabs';
import React from 'react';

import { BottomNav, TABS } from '@/components/app/tab-bar';

export default function TabsLayout() {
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
