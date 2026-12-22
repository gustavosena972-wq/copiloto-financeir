// Screen frames: the five main tabs (the bar is in src/app/(tabs)/_layout.tsx)
// and inner screens with a back button.
import { router } from 'expo-router';
import { ChevronLeft, UserRound } from 'lucide-react-native';
import React from 'react';
import { RefreshControl, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Face, isFace } from '@/components/app/face';
import { AccessBanner } from '@/components/app/access-banner';
import { COLUMN, useGutter } from '@/components/app/grid';
import { DemoBanner } from '@/components/app/demo-banner';
import { type AddAction, addActions, type TabKey } from '@/components/app/tab-bar';
import { Box } from '@/components/ui/box';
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
  const gutter = useGutter();
  const [refreshing, setRefreshing] = React.useState(false);
  return (
    <ScrollView
      contentContainerStyle={{ ...COLUMN, paddingHorizontal: gutter, paddingTop: 4, paddingBottom: bottomPad }}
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

/** One of the five main tabs: title, profile shortcut, optional header extra, and what + does here. */
export function ProfileButton() {
  const face = useProfile().data?.emoji;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Meu perfil" onPress={() => router.push('/perfil')}
      className="h-11 w-11 items-center justify-center rounded-full border border-border bg-card hover:bg-secondary active:bg-secondary">
      {isFace(face) ? <Face id={face} size={42} /> : <Icon as={UserRound} size="md" className="text-foreground" />}
    </Pressable>
  );
}

export function TabScreen({ tab, profile = true, title, top, header, fab, ...body }: Body & {
  tab: TabKey; profile?: boolean; title?: string; /** Takes the place of the title row. */ top?: React.ReactNode; header?: React.ReactNode; fab?: AddAction;
}) {
  // The bar is outside the screen, so each tab tells it what + does here.
  const gutter = useGutter();
  const latest = React.useRef(fab);
  latest.current = fab;
  const label = fab?.label;
  const word = fab?.word;
  const icon = fab?.icon;
  React.useEffect(() => {
    addActions.set({ ...addActions.get(), [tab]: label && word ? { label, word, icon, onPress: () => latest.current?.onPress() } : undefined });
  }, [tab, label, word, icon]);
  return (
    <SafeAreaView style={{ flex: 1 }} edges={['top']} className="bg-background">
      <VStack className="shrink-0 gap-4 pb-4 pt-3" style={{ ...COLUMN, paddingLeft: gutter, paddingRight: gutter }}>
        {top ?? (
          <HStack className="min-h-[44px] items-center gap-3">
            {profile ? <ProfileButton /> : null}
            <Heading size={gutter < 20 ? 'lg' : 'xl'} className="min-w-0 flex-1 text-foreground" numberOfLines={1}>{title}</Heading>
          </HStack>
        )}
        {header}
      </VStack>
      {tab === 'inicio' ? null : <VStack className="shrink-0" style={{ ...COLUMN, paddingLeft: gutter, paddingRight: gutter }}><AccessBanner /></VStack>}
      <Content {...body} bottomPad={24} top={<>{tab === 'inicio' ? <AccessBanner big /> : null}{profile ? <DemoBanner /> : null}</>} />
    </SafeAreaView>
  );
}

export const goBack = (fallback = '/inicio') => (router.canGoBack() ? router.back() : router.dismissTo(fallback as never));

/** An inner screen: back arrow, title, optional right action and optional sticky footer. */
export function InnerScreen({ title, right, footer, fallback, back = true, ...body }: Body & {
  title: string; right?: React.ReactNode; footer?: React.ReactNode; fallback?: string; back?: boolean;
}) {
  const gutter = useGutter();
  return (
    <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']} className="bg-background">
      <HStack className="shrink-0 items-center gap-1 pb-3 pt-1" style={{ ...COLUMN, paddingLeft: gutter - 16, paddingRight: gutter }}>
        {back ? (
          <Pressable accessibilityLabel="Voltar" onPress={() => goBack(fallback)} className="h-11 w-11 items-center justify-center rounded-full hover:bg-secondary active:bg-secondary">
            <Icon as={ChevronLeft} size="xl" className="text-foreground" />
          </Pressable>
        ) : <Box className="h-11 w-3" />}
        <Heading size="lg" className="flex-1 text-foreground" numberOfLines={1}>{title}</Heading>
        {right}
      </HStack>
      <Content {...body} bottomPad={32} />
      {footer ? <Box className="shrink-0 border-t border-border bg-card"><Box className="py-3" style={{ ...COLUMN, paddingLeft: gutter, paddingRight: gutter }}>{footer}</Box></Box> : null}
    </SafeAreaView>
  );
}
