import '@/global.css';

import { QueryClientProvider } from '@tanstack/react-query';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';

import { GluestackUIProvider } from '@/components/ui/gluestack-ui-provider';
import { PrimaryButton } from '@/components/app/form';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { queryClient } from '@/lib/queries';

const TABS = ['inicio', 'lancamentos', 'contas', 'metas', 'mais'];

/** Shown instead of a blank screen when something breaks while drawing a page. */
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <GluestackUIProvider mode="light">
      <VStack className="flex-1 justify-center gap-4 bg-background p-6">
        <Text bold size="xl" className="text-foreground">Esta tela não abriu</Text>
        <Text className="text-muted-foreground">Seus dados estão guardados. Toque no botão para carregar de novo. Se continuar, feche e abra o app.</Text>
        <PrimaryButton label="Tentar de novo" onPress={() => { queryClient.clear(); void retry(); }} />
      </VStack>
    </GluestackUIProvider>
  );
}

export default function RootLayout() {
  return (
    <QueryClientProvider client={queryClient}>
      <GluestackUIProvider mode="light">
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: 'rgb(250,250,250)' } }}>
          {TABS.map(name => <Stack.Screen key={name} name={name} options={{ animation: 'none' }} />)}
          <Stack.Screen name="transacao" options={{ presentation: 'modal' }} />
        </Stack>
      </GluestackUIProvider>
    </QueryClientProvider>
  );
}
