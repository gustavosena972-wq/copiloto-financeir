import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ArrowDownRight, ArrowLeftRight, ArrowUpRight, Plus, ReceiptText } from 'lucide-react-native';
import React, { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BottomNav } from '@/components/app/home-parts';
import { EmptyState, IconTile, ListItem, MonthPill, SegmentedTabs } from '@/components/app/kit';
import { Badge, BadgeText } from '@/components/ui/badge';
import { Box } from '@/components/ui/box';
import { Fab, FabIcon } from '@/components/ui/fab';
import { Heading } from '@/components/ui/heading';
import { HStack } from '@/components/ui/hstack';
import { Spinner } from '@/components/ui/spinner';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { brl, monthLabel } from '@/lib/finance';
import {
  applyFilter, DEMO_TRANSACTIONS, effectiveStatus, groupByDay, loadMonthTransactions, MonthTransactions, Tx, TxFilter,
} from '@/lib/transactions';

const FILTERS = [
  { key: 'todos', label: 'Todos' },
  { key: 'entradas', label: 'Entradas' },
  { key: 'saidas', label: 'Saídas' },
  { key: 'apagar', label: 'A pagar' },
] as const satisfies readonly { key: TxFilter; label: string }[];

const STATUS_LABEL = { pago: 'Pago', pendente: 'Pendente', atrasado: 'Atrasado' } as const;

function TxRow({ tx, divider }: { tx: Tx; divider: boolean }) {
  const status = effectiveStatus(tx);
  const income = tx.kind === 'receita';
  const transfer = tx.kind === 'transferencia';
  const icon = income ? ArrowUpRight : transfer ? ArrowLeftRight : ArrowDownRight;
  const color = income ? 'text-success' : transfer ? 'text-muted-foreground' : 'text-foreground';
  const sign = income ? '+ ' : transfer ? '' : '− ';
  return (
    <ListItem
      divider={divider}
      media={<IconTile icon={icon} tone={income ? 'in' : transfer ? 'neutral' : 'out'} />}
      title={tx.title}
      description={
        <HStack className="mt-0.5 items-center gap-2">
          <Text size="xs" className="text-muted-foreground" numberOfLines={1}>{tx.category}</Text>
          {!income && status !== 'pago' ? (
            <Badge variant={status === 'atrasado' ? 'destructive' : 'outline'} className="rounded-md">
              <BadgeText className="normal-case">{STATUS_LABEL[status]}</BadgeText>
            </Badge>
          ) : null}
        </HStack>
      }
      trailing={<Text bold className={color}>{sign}{brl(tx.amount)}</Text>}
    />
  );
}

/** Two big numbers plus a quiet line for what's still open: less to read at once. */
function Summary({ income, expenses, toPay }: { income: number; expenses: number; toPay: number }) {
  return (
    <VStack className="gap-3 rounded-2xl border border-border bg-card p-4">
      <HStack className="gap-3">
        <HStack className="flex-1 items-center gap-3">
          <IconTile icon={ArrowUpRight} tone="in" />
          <VStack>
            <Text size="xs" className="text-muted-foreground">Entradas</Text>
            <Text bold className="text-success">{brl(income)}</Text>
          </VStack>
        </HStack>
        <HStack className="flex-1 items-center gap-3">
          <IconTile icon={ArrowDownRight} tone="out" />
          <VStack>
            <Text size="xs" className="text-muted-foreground">Saídas</Text>
            <Text bold className="text-foreground">{brl(expenses)}</Text>
          </VStack>
        </HStack>
      </HStack>
      {toPay > 0 ? (
        <Box className="rounded-xl bg-muted px-3 py-2">
          <Text size="sm" className="text-muted-foreground">
            Ainda falta pagar <Text size="sm" bold className="text-foreground">{brl(toPay)}</Text> este mês
          </Text>
        </Box>
      ) : null}
    </VStack>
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

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const shift = (delta: number) => setPeriod(p => {
    const d = new Date(p.year, p.month - 1 + delta, 1);
    return { year: d.getFullYear(), month: d.getMonth() + 1 };
  });

  const groups = useMemo(() => (data ? groupByDay(applyFilter(data.items, filter)) : []), [data, filter]);

  return (
    <SafeAreaView style={{ flex: 1 }} edges={['top']} className="bg-background">
      <VStack className="gap-3 px-4 pb-3 pt-2">
        <VStack>
          <Text size="sm" className="text-muted-foreground">Seu dinheiro, dia a dia</Text>
          <Heading size="2xl" className="pb-1 leading-tight text-foreground">Lançamentos</Heading>
        </VStack>
        <HStack>
          <MonthPill label={data?.monthLabel ?? monthLabel(period.year, period.month)} onPrev={() => shift(-1)} onNext={() => shift(1)} />
        </HStack>
        <SegmentedTabs options={FILTERS} value={filter} onChange={setFilter} />
      </VStack>

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 120 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      >
        {!data && !error ? (
          <Box className="items-center py-16"><Spinner className="text-primary" /></Box>
        ) : error ? (
          <VStack className="items-center gap-2 py-16">
            <Text className="text-foreground">Não foi possível carregar os lançamentos.</Text>
            <Text size="sm" className="text-muted-foreground">{error}</Text>
          </VStack>
        ) : (
          <VStack className="gap-5">
            {data && filter === 'todos' ? <Summary income={data.income} expenses={data.expenses} toPay={data.toPay} /> : null}
            {groups.length === 0 ? (
              <EmptyState
                icon={ReceiptText}
                title={filter === 'todos' ? 'Nenhum lançamento neste mês' : 'Nada por aqui'}
                help={filter === 'todos' ? 'Toque em + para registrar uma entrada ou uma despesa.' : 'Troque o filtro para ver os outros lançamentos.'}
              />
            ) : groups.map(g => (
              <VStack key={g.date ?? 'sem-data'} className="gap-2">
                <Text size="xs" bold className="px-1 uppercase tracking-wider text-muted-foreground">{g.label}</Text>
                <Box className="rounded-2xl border border-border bg-card px-4">
                  {g.items.map((tx, i) => <TxRow key={tx.id} tx={tx} divider={i > 0} />)}
                </Box>
              </VStack>
            ))}
          </VStack>
        )}
      </ScrollView>

      <Fab size="lg" placement="bottom right" className="bottom-24 rounded-2xl bg-primary shadow-lg" accessibilityLabel="Adicionar lançamento" onPress={() => router.push((isDemo ? '/novo?demo=1' : '/novo') as never)}>
        <FabIcon as={Plus} className="text-primary-foreground" />
      </Fab>
      <SafeAreaView edges={['bottom']} className="bg-card">
        <BottomNav active="lancamentos" demo={isDemo} />
      </SafeAreaView>
    </SafeAreaView>
  );
}
