import { router } from 'expo-router';
import { ArrowDownRight, ArrowUpRight, CalendarClock, PieChart } from 'lucide-react-native';
import React, { useEffect, useMemo, useState } from 'react';

import { CategoryDonut, MonthBars } from '@/components/app/charts';
import { Buddy } from '@/components/app/buddy';
import { Bar, PrimaryButton } from '@/components/app/form';
import { EmptyState, IconTile, ListItem, MonthPill, Section } from '@/components/app/kit';
import { TabScreen } from '@/components/app/shell';
import { Box } from '@/components/ui/box';
import { Heading } from '@/components/ui/heading';
import { HStack } from '@/components/ui/hstack';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { recoverOnOpen } from '@/lib/billing';
import { isDemo } from '@/lib/mode';
import { usePeriod } from '@/lib/period';
import { queryClient, useAccess, useCategories, useGoals, useMonthsTxs, useProfile } from '@/lib/queries';
import { brl, byCategory, byMonth, effectiveStatus, isoOf, lastMonths, MONTHS, monthTips, shiftMonth, shortDate, totals, type MonthTip } from '@/lib/stats';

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

/** How the month is going, told by the character. Each tap on it brings the next tip. */
function MonthCard({ tips, toPay, toReceive }: { tips: MonthTip[]; toPay: number; toReceive: number }) {
  const [n, setN] = useState(0);
  const next = () => setN(k => k + 1);
  return (
    <VStack className="gap-4 rounded-2xl border border-border bg-card p-4">
      <Heading size="sm" className="text-foreground">Como vai o mês</Heading>
      <HStack className="items-center gap-3">
        <Buddy size={84} mood="moeda" quiet onPoke={next} />
        <Pressable accessibilityRole="button" accessibilityHint="Mostra a próxima dica" onPress={next} className="min-h-[72px] min-w-0 flex-1 justify-center rounded-2xl bg-secondary px-4 py-3 active:bg-border">
          <Text className="text-foreground">{tips[n % tips.length].text}</Text>
          {tips.length > 1 ? <HStack className="mt-2 gap-1.5">{tips.map((t, k) => <Box key={t.key} className={`h-1.5 rounded-full ${k === n % tips.length ? 'w-4 bg-highlight' : 'w-1.5 bg-primary/20'}`} />)}</HStack> : null}
        </Pressable>
      </HStack>
      <HStack className="gap-3 border-t border-border pt-3">
        {[{ l: 'Falta receber', v: toReceive }, { l: 'Falta pagar', v: toPay }].map(x => (
          <VStack key={x.l} className="min-w-0 flex-1">
            <Text size="sm" className="text-muted-foreground">{x.l}</Text>
            <Text bold size="lg" className="text-foreground" numberOfLines={1}>{brl(x.v)}</Text>
          </VStack>
        ))}
      </HStack>
    </VStack>
  );
}

/** First use: what comes in, then what goes out. Nothing else to decide. */
function FirstStep({ step }: { step: 'receita' | 'despesa' }) {
  const income = step === 'receita';
  return (
    <VStack className="items-center gap-4 rounded-2xl border border-border bg-card px-5 py-6">
      <Buddy size={104} mood={income ? 'oi' : 'moeda'} />
      <VStack className="items-center gap-1">
        <Heading size="lg" className="text-center text-foreground">{income ? 'Comece pelo que entra' : 'Agora, o que sai'}</Heading>
        <Text className="text-center text-muted-foreground">{income ? 'Anote seu salário ou outro dinheiro que recebeu.' : 'Anote um gasto. O app desconta e mostra quanto sobra.'}</Text>
      </VStack>
      <Box className="w-full"><PrimaryButton label={income ? 'Anotar entrada' : 'Anotar gasto'} onPress={() => note(step)} /></Box>
      {income ? <Pressable accessibilityRole="button" onPress={() => note('despesa')} className="py-1"><Text size="sm" className="text-muted-foreground underline">Prefiro anotar um gasto</Text></Pressable> : null}
    </VStack>
  );
}
const note = (tipo: 'receita' | 'despesa') => router.push({ pathname: '/transacao', params: { tipo } } as never);

export default function Dashboard() {
  const p = usePeriod();
  const months = useMemo(() => lastMonths(p.year, p.month, 6), [p.year, p.month]);
  const txs = useMonthsTxs(months);
  const cats = useCategories();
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
  const limit = isoOf(new Date(Date.now() + 7 * 864e5));
  const upcoming = month
    .filter(x => x.kind === 'despesa' && x.status !== 'pago' && x.date && x.date <= limit)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .slice(0, 4);
  const before = shiftMonth(p.year, p.month, -1);
  const tips = monthTips(month, (txs.data ?? []).filter(x => x.year === before.year && x.month === before.month), cats.data ?? [], p);
  const goal = (goals.data ?? []).slice().sort((a, b) => b.atual / b.alvo - a.atual / a.alvo)[0];
  // Until there is one entry and one expense, the first steps take the place of the charts.
  const has = (kind: string) => !!txs.data?.some(x => x.kind === kind);
  const step = has('despesa') ? null : has('receita') ? 'despesa' as const : 'receita' as const;
  const trial = profile.data?.trialDaysLeft;

  return (
    <TabScreen tab="inicio"
      title="Resumo"
      badge={trial ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Teste grátis, ${trial} ${trial === 1 ? 'dia restante' : 'dias restantes'}. Ver planos`}
          onPress={() => router.push('/planos')} hitSlop={8} className="rounded-full bg-secondary px-3 py-1.5 hover:bg-border active:bg-border">
          <Text size="xs" className="text-secondary-foreground">{trial} {trial === 1 ? 'dia grátis' : 'dias grátis'}</Text>
        </Pressable>
      ) : undefined}
      header={<HStack><MonthPill label={p.label} onPrev={p.prev} onNext={p.next} /></HStack>}
      loading={txs.isLoading || cats.isLoading}
      error={txs.error}
      onRefresh={() => txs.refetch()}
      fab={{ label: 'Anotar gasto ou entrada', onPress: () => note(step ?? 'despesa') }}
    >
      <VStack className="gap-5">
        <Hero month={MONTHS[p.month - 1]} balance={t.balance} income={t.income} expenses={t.expenses} />

        {step ? <FirstStep step={step} /> : (
          <>
            <MonthCard tips={tips} toPay={t.toPay} toReceive={t.toReceive} />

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

            <Section title="Últimos 6 meses">
              <MonthBars data={bars} />
            </Section>

            <Section title="Para onde foi o dinheiro" action="Relatórios" onAction={() => router.push('/relatorios')}>
              {slices.length ? <CategoryDonut slices={slices} total={t.expenses} /> : <EmptyState icon={PieChart} title="Sem gastos neste mês" help="Os gastos aparecem aqui por categoria." />}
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
