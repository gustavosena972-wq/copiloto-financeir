import { router, useLocalSearchParams } from 'expo-router';
import { ArrowDownRight, ArrowLeftRight, ArrowUpRight, Plus, ReceiptText, UserRound } from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BottomNav, MonthSwitcher } from '@/components/app/home-parts';
import { Badge, BadgeText } from '@/components/ui/badge';
import { Box } from '@/components/ui/box';
import { Fab, FabIcon } from '@/components/ui/fab';
import { Heading } from '@/components/ui/heading';
import { HStack } from '@/components/ui/hstack';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Spinner } from '@/components/ui/spinner';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { brl, monthLabel } from '@/lib/finance';
import {
  applyFilter, DEMO_TRANSACTIONS, effectiveStatus, groupByDay, loadMonthTransactions, MonthTransactions, Tx, TxFilter,
} from '@/lib/transactions';

const FILTERS: { key: TxFilter; label: string }[] = [
  { key: 'todos', label: 'Todos' },
  { key: 'entradas', label: 'Entradas' },
  { key: 'saidas', label: 'Saídas' },
  { key: 'apagar', label: 'A pagar' },
];

const STATUS_LABEL = { pago: 'Pago', pendente: 'Pendente', atrasado: 'Atrasado' } as const;

function TxRow({ tx, first }: { tx: Tx; first: boolean }) {
  const status = effectiveStatus(tx);
  const income = tx.kind === 'receita';
  const transfer = tx.kind === 'transferencia';
  const icon = income ? ArrowUpRight : transfer ? ArrowLeftRight : ArrowDownRight;
  const color = income ? 'text-success' : transfer ? 'text-muted-foreground' : 'text-destructive';
  const sign = income ? '+ ' : transfer ? '' : '− ';
  return (
    <HStack className={`items-center gap-3 px-4 py-3 ${first ? '' : 'border-t border-border'}`}>
      <Box className="h-10 w-10 items-center justify-center rounded-full bg-card">
        <Icon as={icon} size="md" className={color} />
      </Box>
      <VStack className="flex-1">
        <Text bold className="text-foreground" numberOfLines={1}>{tx.title}</Text>
        <HStack className="mt-0.5 items-center gap-2">
          <Text size="xs" className="text-muted-foreground" numberOfLines={1}>{tx.category}</Text>
          {!income && status !== 'pago' ? (
            <Badge variant={status === 'atrasado' ? 'destructive' : 'outline'} className="rounded-md">
              <BadgeText className="normal-case">{STATUS_LABEL[status]}</BadgeText>
            </Badge>
          ) : null}
        </HStack>
      </VStack>
      <Text bold className={color}>{sign}{brl(tx.amount)}</Text>
    </HStack>
  );
}

function Summary({ income, expenses, toPay }: { income: number; expenses: number; toPay: number }) {
  const cell = (label: string, value: number, cls: string) => (
    <VStack className="flex-1">
      <Text size="xs" className="text-muted-foreground">{label}</Text>
      <Text size="sm" bold className={cls}>{brl(value)}</Text>
    </VStack>
  );
  return (
    <HStack className="mx-4 rounded-2xl bg-muted px-4 py-3">
      {cell('Entradas', income, 'text-success')}
      {cell('Saídas', expenses, 'text-destructive')}
      {cell('A pagar', toPay, 'text-foreground')}
    </HStack>
  );
}

export default function TransactionsScreen() {
  const { demo } = useLocalSearchParams<{ demo?: string }>();
  const isDemo = demo === '1';
  const now = new Date();
  const [period, setPeriod] = useState(isDemo ? { year: 2026, month: 12 } : { year: now.getFullYear(), month: now.getMonth() + 1 });
  const [data, setData] = useState<MonthTransactions | null>(isDemo ? DEMO_TRANSACTIONS : null);
  const [filter, setFilter] = useState<TxFilter>('todos');
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (isDemo) { setData(DEMO_TRANSACTIONS); return; }
    try {
      setError(null);
      setData(await loadMonthTransactions(period.year, period.month));
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Não foi possível carregar.';
      setError(message);
      if (message.includes('Sessão')) router.replace('/');
    }
  }, [isDemo, period]);

  useEffect(() => { setData(isDemo ? DEMO_TRANSACTIONS : null); load(); }, [load, isDemo]);

  const shift = (delta: number) => setPeriod(p => {
    const d = new Date(p.year, p.month - 1 + delta, 1);
    return { year: d.getFullYear(), month: d.getMonth() + 1 };
  });

  const groups = useMemo(() => (data ? groupByDay(applyFilter(data.items, filter)) : []), [data, filter]);

  return (
    <SafeAreaView style={{ flex: 1 }} edges={['top']} className="bg-background">
      <HStack className="h-16 items-center px-1">
        <Pressable accessibilityLabel="Conta" className="h-12 w-12 items-center justify-center rounded-full">
          <Icon as={UserRound} size="xl" className="text-muted-foreground" />
        </Pressable>
        <Heading size="lg" className="flex-1 pl-1 text-foreground">Lançamentos</Heading>
      </HStack>

      <MonthSwitcher label={data?.monthLabel ?? monthLabel(period.year, period.month)} onPrev={() => shift(-1)} onNext={() => shift(1)} />

      <HStack className="flex-wrap gap-2 px-4 pb-3">
        {FILTERS.map(f => {
          const on = f.key === filter;
          return (
            <Pressable
              key={f.key}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => setFilter(f.key)}
              className={`rounded-full border px-4 py-2 ${on ? 'border-secondary bg-secondary' : 'border-border bg-card'}`}
            >
              <Text size="sm" className={on ? 'font-semibold text-secondary-foreground' : 'text-muted-foreground'}>{f.label}</Text>
            </Pressable>
          );
        })}
      </HStack>

      {data ? <Summary income={data.income} expenses={data.expenses} toPay={data.toPay} /> : null}

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 120 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      >
        {!data && !error ? (
          <Box className="items-center py-16"><Spinner className="text-primary" /></Box>
        ) : error ? (
          <VStack className="items-center gap-2 py-16">
            <Text className="text-foreground">Não foi possível carregar os lançamentos.</Text>
            <Text size="sm" className="text-muted-foreground">{error}</Text>
          </VStack>
        ) : groups.length === 0 ? (
          <VStack className="items-center gap-3 py-16">
            <Box className="h-14 w-14 items-center justify-center rounded-full bg-muted">
              <Icon as={ReceiptText} size="xl" className="text-muted-foreground" />
            </Box>
            <Text bold className="text-foreground">{filter === 'todos' ? 'Nenhum lançamento neste mês' : 'Nada por aqui'}</Text>
            <Text size="sm" className="text-center text-muted-foreground">
              {filter === 'todos' ? 'Toque em + para registrar uma entrada ou uma despesa.' : 'Troque o filtro para ver os outros lançamentos.'}
            </Text>
          </VStack>
        ) : (
          <VStack className="gap-4">
            {groups.map(g => (
              <VStack key={g.date ?? 'sem-data'} className="gap-2">
                <Text size="sm" bold className="text-muted-foreground">{g.label}</Text>
                <Box className="overflow-hidden rounded-2xl bg-muted">
                  {g.items.map((tx, i) => <TxRow key={tx.id} tx={tx} first={i === 0} />)}
                </Box>
              </VStack>
            ))}
          </VStack>
        )}
      </ScrollView>

      <Fab size="lg" placement="bottom right" className="bottom-24 rounded-2xl bg-primary" accessibilityLabel="Adicionar lançamento">
        <FabIcon as={Plus} className="text-primary-foreground" />
      </Fab>
      <SafeAreaView edges={['bottom']} className="bg-muted">
        <BottomNav active="lancamentos" demo={isDemo} />
      </SafeAreaView>
    </SafeAreaView>
  );
}
