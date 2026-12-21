// Screen frames: the five main tabs with the bottom bar, and inner screens
// with a back button. Navigation between tabs replaces the screen, so the
// back gesture never walks through old tabs.
import { router } from 'expo-router';
import { ChevronLeft, Plus, UserRound } from 'lucide-react-native';
import React from 'react';
import { RefreshControl, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AccessBanner } from '@/components/app/access-banner';
import { BottomNav, SwipePage, type TabKey, useCameFrom } from '@/components/app/tab-bar';
import { useTouch } from '@/components/app/touch';
import { Box } from '@/components/ui/box';
import { Fab, FabIcon } from '@/components/ui/fab';
import { Heading } from '@/components/ui/heading';
import { HStack } from '@/components/ui/hstack';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Spinner } from '@/components/ui/spinner';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';

type Body = { loading?: boolean; error?: unknown; onRefresh?: () => Promise<unknown>; children: React.ReactNode };

function Content({ loading, error, onRefresh, children, bottomPad }: Body & { bottomPad: number }) {
  const [refreshing, setRefreshing] = React.useState(false);
  return (
    <ScrollView
      contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: bottomPad }}
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? (
        <RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await onRefresh(); setRefreshing(false); }} />
      ) : undefined}
    >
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
      className={`bottom-24 rounded-2xl shadow-lg active:scale-[0.97] web:transition-all web:duration-150 ${lit ? 'bg-primary hover:bg-primary active:bg-primary' : 'bg-highlight'}`}>
      <FabIcon as={Plus} className={lit ? 'text-primary-foreground' : 'text-highlight-foreground'} />
    </Fab>
  );
}

/** One of the five main tabs: title, profile shortcut, optional header extra, bottom bar, optional + button. */
export function TabScreen({ tab, title, badge, header, fab, ...body }: Body & {
  tab: TabKey; title: string; badge?: React.ReactNode; header?: React.ReactNode; fab?: { label: string; onPress: () => void };
}) {
  const from = useCameFrom(tab);
  return (
    <SafeAreaView style={{ flex: 1 }} edges={['top']} className="bg-background">
      <VStack className="shrink-0 gap-3 px-4 pb-3 pt-3">
        <HStack className="items-center gap-2">
          <Heading size="3xl" className="flex-1 text-foreground" numberOfLines={1}>{title}</Heading>
          {badge}
          {tab !== 'mais' ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Meu perfil" onPress={() => router.push('/perfil')}
              className="h-11 w-11 items-center justify-center rounded-full border border-border bg-card hover:bg-secondary active:bg-secondary">
              <Icon as={UserRound} size="md" className="text-foreground" />
            </Pressable>
          ) : null}
        </HStack>
        {header}
      </VStack>
      <AccessBanner />
      <SwipePage tab={tab} from={from}><Content {...body} bottomPad={fab ? 120 : 32} /></SwipePage>
      {fab ? (
        <AddButton {...fab} />
      ) : null}
      <BottomNav active={tab} from={from} />
    </SafeAreaView>
  );
}

export const goBack = (fallback = '/inicio') => (router.canGoBack() ? router.back() : router.replace(fallback as never));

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
