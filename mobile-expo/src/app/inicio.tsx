import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Bell, Plus } from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BalanceCard, BottomNav, CategoryBreakdown, TrialNotice, UpcomingBills } from '@/components/app/home-parts';
import { MonthPill } from '@/components/app/kit';
import { Box } from '@/components/ui/box';
import { Fab, FabIcon } from '@/components/ui/fab';
import { Heading } from '@/components/ui/heading';
import { HStack } from '@/components/ui/hstack';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Spinner } from '@/components/ui/spinner';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { DEMO_SUMMARY, loadMonthSummary, monthLabel, MonthSummary } from '@/lib/finance';

export default function HomeScreen() {
  const { demo } = useLocalSearchParams<{ demo?: string }>();
  const isDemo = demo === '1';
  const now = new Date();
  const [period, setPeriod] = useState({ year: now.getFullYear(), month: now.getMonth() + 1 });
  const [summary, setSummary] = useState<MonthSummary | null>(isDemo ? DEMO_SUMMARY : null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const withDemo = (route: string) => (isDemo ? `${route}?demo=1` : route) as never;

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

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const shift = (delta: number) => setPeriod(p => {
    const d = new Date(p.year, p.month - 1 + delta, 1);
    return { year: d.getFullYear(), month: d.getMonth() + 1 };
  });

  return (
    <SafeAreaView style={{ flex: 1 }} edges={['top']} className="bg-background">
      <VStack className="gap-3 px-4 pb-3 pt-2">
        <HStack className="items-center justify-between">
          <VStack>
            <Text size="sm" className="text-muted-foreground">Copiloto Financeiro</Text>
            <Heading size="2xl" className="pb-1 leading-tight text-foreground">Início</Heading>
          </VStack>
          <Pressable accessibilityLabel="Notificações" className="h-11 w-11 items-center justify-center rounded-full border border-border bg-card">
            <Icon as={Bell} size="lg" className="text-foreground" />
          </Pressable>
        </HStack>
        <HStack>
          <MonthPill label={summary?.monthLabel ?? monthLabel(period.year, period.month)} onPrev={() => shift(-1)} onNext={() => shift(1)} />
        </HStack>
      </VStack>

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 120 }}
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
          <VStack className="gap-5">
            <BalanceCard month={summary.monthLabel} balance={summary.balance} income={summary.income} expenses={summary.expenses} />
            {summary.trialDaysLeft !== null ? <TrialNotice daysLeft={summary.trialDaysLeft} /> : null}
            <UpcomingBills bills={summary.upcoming} onSeeAll={() => router.replace(withDemo('/lancamentos'))} />
            <CategoryBreakdown items={summary.categories} />
          </VStack>
        ) : null}
      </ScrollView>

      <Fab size="lg" placement="bottom right" className="bottom-24 rounded-2xl bg-primary shadow-lg" accessibilityLabel="Adicionar lançamento" onPress={() => router.push(withDemo('/novo'))}>
        <FabIcon as={Plus} className="text-primary-foreground" />
      </Fab>
      <SafeAreaView edges={['bottom']} className="bg-card">
        <BottomNav active="inicio" demo={isDemo} />
      </SafeAreaView>
    </SafeAreaView>
  );
}
