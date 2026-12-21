import '@/global.css';

import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';

import { GluestackUIProvider } from '@/components/ui/gluestack-ui-provider';

export default function RootLayout() {
  return (
    <GluestackUIProvider mode="light">
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: 'rgb(248,250,247)' } }}>
        <Stack.Screen name="novo" options={{ presentation: 'modal' }} />
      </Stack>
    </GluestackUIProvider>
  );
}
