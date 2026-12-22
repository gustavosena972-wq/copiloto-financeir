// Screen frames: the five main tabs (the bar is in src/app/(tabs)/_layout.tsx)
// and inner screens with a back button.
import { router } from 'expo-router';
import { ChevronLeft, Plus, UserRound } from 'lucide-react-native';
import React from 'react';
import { RefreshControl, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AccessBanner } from '@/components/app/access-banner';
import { DemoBanner } from '@/components/app/demo-banner';
import { useTouch } from '@/components/app/touch';
import { Box } from '@/components/ui/box';
import { Fab, FabIcon } from '@/components/ui/fab';
import { Heading } from '@/components/ui/heading';
import { HStack } from '@/components/ui/hstack';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Spinner } from '@/components/ui/spinner';
import { useProfile } from '@/lib/queries';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';

type Body = { loading?: boolean; error?: unknown; onRefresh?: () => Promise<unknown>; children: React.ReactNode };

function Content({ loading, error, onRefresh, children, bottomPad, top }: Body & { bottomPad: number; top?: React.ReactNode }) {
  const [refreshing, setRefreshing] = React.useState(false);
  return (
    <ScrollView
      contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: bottomPad }}
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? (
        <RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await onRefresh(); setRefreshing(false); }} />
      ) : undefined}
    >
      {top}
      {loading ? (
        <Box className="items-center py-16"><Spinner className="text-primary" /></Box>
      ) : error ? (
        <VStack className="items-center gap-2 rounded-2xl border border-border bg-card px-6 py-10">
          <Text bold className="text-center text-foreground">Não foi possível carregar</Text>
          <Text size="sm" className="text-center text-muted-foreground">{error instanceof Error ? error.message : 'Tente novamente.'}</Text>
        </VStack>
      ) : children}
    </ScrollView>
  );
}

function AddButton({ label, onPress }: { label: string; onPress: () => void }) {
  const { lit, handlers } = useTouch();
  return (
    <Fab size="lg" placement="bottom right" accessibilityLabel={label} onPress={onPress} {...handlers}
      className={`bottom-5 rounded-2xl shadow-lg active:scale-[0.97] web:transition-all web:duration-150 ${lit ? 'bg-primary hover:bg-primary active:bg-primary' : 'bg-highlight'}`}>
      <FabIcon as={Plus} className={lit ? 'text-primary-foreground' : 'text-highlight-foreground'} />
    </Fab>
  );
}

/** One of the five main tabs: title, profile shortcut, optional header extra, optional + button. */
export function TabScreen({ profile = true, title, badge, header, fab, ...body }: Body & {
  profile?: boolean; title: string; badge?: React.ReactNode; header?: React.ReactNode; fab?: { label: string; onPress: () => void };
}) {
  const emoji = useProfile().data?.emoji;
  return (
    <SafeAreaView style={{ flex: 1 }} edges={['top']} className="bg-background">
      <VStack className="shrink-0 gap-3 px-4 pb-3 pt-3">
        <HStack className="items-center gap-2">
          <Heading size="3xl" className="flex-1 text-foreground" numberOfLines={1}>{title}</Heading>
          {badge}
          {profile ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Meu perfil" onPress={() => router.push('/perfil')}
              className="h-11 w-11 items-center justify-center rounded-full border border-border bg-card hover:bg-secondary active:bg-secondary">
              {emoji ? <Text size="xl">{emoji}</Text> : <Icon as={UserRound} size="md" className="text-foreground" />}
            </Pressable>
          ) : null}
        </HStack>
        {header}
      </VStack>
      <AccessBanner />
      <Content {...body} bottomPad={fab ? 120 : 32} top={profile ? <DemoBanner /> : undefined} />
      {fab ? (
        <AddButton {...fab} />
      ) : null}
    </SafeAreaView>
  );
}

export const goBack = (fallback = '/inicio') => (router.canGoBack() ? router.back() : router.dismissTo(fallback as never));

/** An inner screen: back arrow, title, optional right action and optional sticky footer. */
export function InnerScreen({ title, right, footer, fallback, ...body }: Body & {
  title: string; right?: React.ReactNode; footer?: React.ReactNode; fallback?: string;
}) {
  return (
    <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']} className="bg-background">
      <HStack className="shrink-0 items-center gap-1 px-2 pb-2 pt-1">
        <Pressable accessibilityLabel="Voltar" onPress={() => goBack(fallback)} className="h-11 w-11 items-center justify-center rounded-full hover:bg-secondary active:bg-secondary">
          <Icon as={ChevronLeft} size="xl" className="text-foreground" />
        </Pressable>
        <Heading size="lg" className="flex-1 text-foreground" numberOfLines={1}>{title}</Heading>
        {right}
      </HStack>
      <Content {...body} bottomPad={32} />
      {footer ? <Box className="border-t border-border bg-card px-4 py-3">{footer}</Box> : null}
    </SafeAreaView>
  );
}
