import { router, useLocalSearchParams } from 'expo-router';
import { Bell, Plus, UserRound } from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  BalanceCard, BottomNav, CategoryBreakdown, MonthSwitcher, TrialNotice, UpcomingBills,
} from '@/components/app/home-parts';
import { Box } from '@/components/ui/box';
import { Fab, FabIcon } from '@/components/ui/fab';
import { Heading } from '@/components/ui/heading';
import { HStack } from '@/components/ui/hstack';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Spinner } from '@/components/ui/spinner';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { DEMO_SUMMARY, loadMonthSummary, MonthSummary } from '@/lib/finance';

export default function HomeScreen() {
  const { demo } = useLocalSearchParams<{ demo?: string }>();
  const isDemo = demo === '1';
  const now = new Date();
  const [period, setPeriod] = useState({ year: now.getFullYear(), month: now.getMonth() + 1 });
  const [summary, setSummary] = useState<MonthSummary | null>(isDemo ? DEMO_SUMMARY : null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (isDemo) { setSummary(DEMO_SUMMARY); return; }
    try {
      setError(null);
      setSummary(await loadMonthSummary(period.year, period.month));
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Não foi possível carregar.';
      setError(message);
      if (message.includes('Sessão')) router.replace('/');
    }
  }, [isDemo, period]);

  useEffect(() => { load(); }, [load]);

  const shift = (delta: number) => setPeriod(p => {
    const d = new Date(p.year, p.month - 1 + delta, 1);
    return { year: d.getFullYear(), month: d.getMonth() + 1 };
  });

  return (
    <SafeAreaView style={{ flex: 1 }} edges={['top']} className="bg-background">
      <HStack className="h-16 items-center justify-between px-1">
        <Pressable accessibilityLabel="Conta" className="h-12 w-12 items-center justify-center rounded-full">
          <Icon as={UserRound} size="xl" className="text-muted-foreground" />
        </Pressable>
        <Heading size="lg" className="flex-1 pl-1 text-foreground">Início</Heading>
        <Pressable accessibilityLabel="Notificações" className="h-12 w-12 items-center justify-center rounded-full">
          <Icon as={Bell} size="xl" className="text-muted-foreground" />
        </Pressable>
      </HStack>

      <MonthSwitcher label={summary?.monthLabel ?? ''} onPrev={() => shift(-1)} onNext={() => shift(1)} />

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 120 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      >
        {!summary && !error ? (
          <Box className="items-center py-16"><Spinner className="text-primary" /></Box>
        ) : error ? (
          <VStack className="items-center gap-2 py-16">
            <Text className="text-foreground">Não foi possível carregar seus dados.</Text>
            <Text size="sm" className="text-muted-foreground">{error}</Text>
          </VStack>
        ) : summary ? (
          <VStack className="gap-4">
            <BalanceCard month={summary.monthLabel} balance={summary.balance} income={summary.income} expenses={summary.expenses} />
            {summary.trialDaysLeft !== null ? <TrialNotice daysLeft={summary.trialDaysLeft} /> : null}
            <UpcomingBills bills={summary.upcoming} />
            <CategoryBreakdown items={summary.categories} />
          </VStack>
        ) : null}
      </ScrollView>

      <Fab size="lg" placement="bottom right" className="bottom-24 rounded-2xl bg-primary" accessibilityLabel="Adicionar lançamento">
        <FabIcon as={Plus} className="text-primary-foreground" />
      </Fab>
      <SafeAreaView edges={['bottom']} className="bg-muted">
        <BottomNav active="inicio" demo={isDemo} />
      </SafeAreaView>
    </SafeAreaView>
  );
}
