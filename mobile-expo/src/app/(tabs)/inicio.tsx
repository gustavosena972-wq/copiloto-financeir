import { router } from 'expo-router';
import { ArrowDownRight, ArrowUpRight, CalendarClock, ChevronRight, Landmark, PenLine, PieChart, Wallet } from 'lucide-react-native';
import React, { useEffect, useMemo } from 'react';

import { CategoryDonut, MonthBars } from '@/components/app/charts';
import { Bar } from '@/components/app/form';
import { EmptyState, IconTile, ListItem, MonthPill, Section } from '@/components/app/kit';
import { TabScreen } from '@/components/app/shell';
import { Box } from '@/components/ui/box';
import { HStack } from '@/components/ui/hstack';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { recoverOnOpen } from '@/lib/billing';
import { isDemo } from '@/lib/mode';
import { usePeriod } from '@/lib/period';
import { queryClient, useAccess, useBudgets, useCategories, useGoals, useMonthsTxs, useProfile } from '@/lib/queries';
import { brl, budgetLines, byCategory, byMonth, effectiveStatus, isoOf, lastMonths, MONTHS, shortDate, totals } from '@/lib/stats';

function Hero({ month, balance, income, expenses }: { month: string; balance: number; income: number; expenses: number }) {
  return (
    <VStack className="gap-5 overflow-hidden rounded-3xl bg-primary p-5">
      <Box className="absolute -right-10 -top-12 h-44 w-44 rounded-full bg-white/10" />
      <VStack className="gap-1">
        <Text size="sm" className="text-white/80">Saldo de {month}</Text>
        <Text className="text-4xl font-bold text-white">{brl(balance)}</Text>
      </VStack>
      <HStack className="gap-3">
        {[{ l: 'Entradas', v: income, i: ArrowUpRight }, { l: 'Saídas', v: expenses, i: ArrowDownRight }].map(x => (
          <HStack key={x.l} className="flex-1 items-center gap-2 rounded-2xl bg-white/15 px-3 py-3">
            <Box className="h-8 w-8 items-center justify-center rounded-full bg-white/20"><Icon as={x.i} size="sm" className="text-white" /></Box>
            <VStack className="shrink">
              <Text size="xs" className="text-white/80">{x.l}</Text>
              <Text size="sm" bold className="text-white" numberOfLines={1}>{brl(x.v)}</Text>
            </VStack>
          </HStack>
        ))}
      </HStack>
    </VStack>
  );
}

const STEPS = [
  { icon: Landmark, title: 'Cadastre sua conta', help: 'Banco, carteira ou poupança', route: '/conta-form' },
  { icon: PenLine, title: 'Anote um gasto ou uma entrada', help: 'O app soma tudo para você', route: '/transacao' },
  { icon: Wallet, title: 'Defina um limite de gasto', help: 'Se quiser, por exemplo, com mercado', route: '/orcamento' },
];

export default function Dashboard() {
  const p = usePeriod();
  const months = useMemo(() => lastMonths(p.year, p.month, 6), [p.year, p.month]);
  const txs = useMonthsTxs(months);
  const cats = useCategories();
  const budgets = useBudgets(p.year, p.month);
  const goals = useGoals();
  const profile = useProfile();
  const userId = useAccess().data?.userId;

  useEffect(() => {
    if (!userId || isDemo()) return;
    recoverOnOpen(userId).then(found => { if (found) void queryClient.invalidateQueries(); });
  }, [userId]);

  const month = useMemo(() => (txs.data ?? []).filter(t => t.year === p.year && t.month === p.month), [txs.data, p.year, p.month]);
  const t = totals(month);
  const slices = byCategory(month, cats.data ?? [], 4);
  const bars = byMonth(txs.data ?? [], months);
  const lines = budgetLines(month, cats.data ?? [], budgets.data ?? []).filter(l => l.planned > 0).slice(0, 3);
  const limit = isoOf(new Date(Date.now() + 7 * 864e5));
  const upcoming = month
    .filter(x => x.kind === 'despesa' && x.status !== 'pago' && x.date && x.date <= limit)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .slice(0, 4);
  const goal = (goals.data ?? []).slice().sort((a, b) => b.atual / b.alvo - a.atual / a.alvo)[0];
  const empty = !txs.data?.length; // nothing noted in the last six months: show the first steps, not blank charts
  const trial = profile.data?.trialDaysLeft;

  return (
    <TabScreen
      title="Resumo"
      badge={trial ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Teste grátis, ${trial} ${trial === 1 ? 'dia restante' : 'dias restantes'}. Ver planos`}
          onPress={() => router.push('/planos')} hitSlop={8} className="rounded-full bg-secondary px-3 py-1.5 hover:bg-highlight active:bg-highlight">
          <Text size="xs" className="text-secondary-foreground">{trial} {trial === 1 ? 'dia grátis' : 'dias grátis'}</Text>
        </Pressable>
      ) : undefined}
      header={<HStack><MonthPill label={p.label} onPrev={p.prev} onNext={p.next} /></HStack>}
      loading={txs.isLoading || cats.isLoading}
      error={txs.error}
      onRefresh={() => txs.refetch()}
      fab={{ label: 'Anotar gasto ou entrada', onPress: () => router.push('/transacao') }}
    >
      <VStack className="gap-5">
        <Hero month={MONTHS[p.month - 1]} balance={t.balance} income={t.income} expenses={t.expenses} />

        {empty ? (
          <Section title="Por onde começar">
            <Box>
              {STEPS.map((x, k) => (
                <Pressable key={x.title} accessibilityRole="button" onPress={() => router.push(x.route as never)}>
                  <ListItem divider={k > 0} media={<IconTile icon={x.icon} tone="brand" />} title={x.title} description={x.help}
                    trailing={<Icon as={ChevronRight} size="md" className="text-muted-foreground" />} />
                </Pressable>
              ))}
            </Box>
          </Section>
        ) : (
          <>
            <Section title="Últimos 6 meses">
              <MonthBars data={bars} />
            </Section>

            <Section title="Para onde foi o dinheiro" action="Relatórios" onAction={() => router.push('/relatorios')}>
              {slices.length ? <CategoryDonut slices={slices} total={t.expenses} /> : <EmptyState icon={PieChart} title="Sem gastos neste mês" help="Os gastos aparecem aqui por categoria." />}
            </Section>

            {upcoming.length ? (
              <Section title="Contas a pagar" action="Ver todas" onAction={() => router.navigate({ pathname: '/lancamentos', params: { ver: 'apagar' } })}>
                {upcoming.map((b, k) => {
                  const late = effectiveStatus(b) === 'atrasado';
                  return (
                    <Pressable key={b.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/transacao', params: { id: b.id, y: String(b.year), m: String(b.month) } } as never)}>
                      <ListItem
                        divider={k > 0}
                        media={<IconTile icon={CalendarClock} tone="out" />}
                        title={b.title}
                        description={`${late ? 'Venceu' : 'Vence'} em ${shortDate(b.date)}`}
                        trailing={<Text bold className={late ? 'text-destructive' : 'text-foreground'}>{brl(b.amount)}</Text>}
                      />
                    </Pressable>
                  );
                })}
              </Section>
            ) : null}

            <Section title="Orçamento do mês" action={lines.length ? 'Ver tudo' : 'Adicionar'} onAction={() => router.push('/orcamento')}>
              {lines.length ? lines.map(l => (
                <VStack key={l.category.id} className="gap-1.5">
                  <HStack className="justify-between">
                    <Text size="sm" className="text-foreground">{l.category.nome}</Text>
                    <Text size="sm" className={l.left < 0 ? 'font-semibold text-destructive' : 'text-muted-foreground'}>
                      {l.left >= 0 ? `Resta ${brl(l.left)}` : `Passou ${brl(-l.left)}`}
                    </Text>
                  </HStack>
                  <Bar ratio={l.ratio} tone="auto" />
                </VStack>
              )) : <Text size="sm" className="text-muted-foreground">Diga até quanto quer gastar, por exemplo, com mercado. O app soma os gastos e mostra quanto resta.</Text>}
            </Section>
          </>
        )}

        {goal ? (
          <Pressable onPress={() => router.navigate('/metas')}>
            <Section title="Meta mais perto">
              <HStack className="justify-between">
                <Text className="text-foreground">{goal.nome}</Text>
                <Text bold className="text-primary">{Math.round((goal.atual / goal.alvo) * 100)}%</Text>
              </HStack>
              <Bar ratio={goal.atual / goal.alvo} />
              <Text size="xs" className="text-muted-foreground">{brl(goal.atual)} de {brl(goal.alvo)}</Text>
            </Section>
          </Pressable>
        ) : null}
      </VStack>
    </TabScreen>
  );
}
