import { router } from 'expo-router';
import { BarChart3 } from 'lucide-react-native';
import React, { useState } from 'react';

import { MonthBars, RankBars } from '@/components/app/charts';
import { EmptyState, MonthPill, Section, SegmentedTabs } from '@/components/app/kit';
import { InnerScreen } from '@/components/app/shell';
import { HStack } from '@/components/ui/hstack';
import { Pressable } from '@/components/ui/pressable';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { usePeriod } from '@/lib/period';
import { useCategories, useMonthsTxs, usePeople, useYearTxs } from '@/lib/queries';
import { brl, byCategory, byMonth, byPerson, cap, compareMonths, lastMonths, MONTHS, totals } from '@/lib/stats';

type View = 'mensal' | 'anual';

function Stat({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <VStack className="min-w-[28%] grow gap-0.5">
      <Text size="xs" className="text-muted-foreground">{label}</Text>
      <Text bold className={tone ?? 'text-foreground'} numberOfLines={1}>{brl(value)}</Text>
    </VStack>
  );
}

export default function Reports() {
  const [view, setView] = useState<View>('mensal');
  const p = usePeriod();
  const [year, setYear] = useState(p.year);
  const shownYear = view === 'anual' ? year : p.year;
  const txs = useYearTxs(shownYear);
  const cats = useCategories();
  const who = usePeople();

  const all = txs.data ?? [];
  const month = all.filter(t => t.month === p.month);
  const scope = view === 'anual' ? all : month;
  const t = totals(scope);
  const two = useMonthsTxs(lastMonths(p.year, p.month, 2));
  const change = compareMonths(two.data ?? [], cats.data ?? [], p.year, p.month);
  const diff = change.now - change.before;
  const slices = byCategory(scope, cats.data ?? [], 8);
  const months = Array.from({ length: 12 }, (_, k) => ({ year: shownYear, month: k + 1 }));
  const bars = byMonth(all, months);
  const best = bars.filter(b => b.income || b.expenses).sort((a, b) => (b.income - b.expenses) - (a.income - a.expenses))[0];
  const incomeByCat = byCategory(scope.map(x => ({ ...x, kind: x.kind === 'receita' ? 'despesa' as const : 'receita' as const })), cats.data ?? [], 5);

  return (
    <InnerScreen title="Relatórios" fallback="/mais" loading={txs.isLoading || cats.isLoading} error={txs.error} onRefresh={() => txs.refetch()}>
      <VStack className="gap-6">
        <SegmentedTabs options={[{ key: 'mensal', label: 'Mês' }, { key: 'anual', label: 'Ano' }] as const} value={view} onChange={setView} />
        <HStack>
          {view === 'anual' ? (
            <HStack className="items-center gap-3">
              <Pressable accessibilityLabel="Ano anterior" onPress={() => setYear(y => y - 1)} className="h-11 w-11 items-center justify-center rounded-full bg-secondary hover:bg-border active:bg-border"><Icon as={ChevronLeft} size="md" className="text-foreground" /></Pressable>
              <Text size="xl" bold className="min-w-[80px] text-center text-foreground">{year}</Text>
              <Pressable accessibilityLabel="Próximo ano" onPress={() => setYear(y => y + 1)} className="h-11 w-11 items-center justify-center rounded-full bg-secondary hover:bg-border active:bg-border"><Icon as={ChevronRight} size="md" className="text-foreground" /></Pressable>
            </HStack>
          ) : <MonthPill />}
        </HStack>

        {scope.length === 0 ? <EmptyState icon={BarChart3} title="Sem dados neste período" help="Registre transações para ver os relatórios." /> : (
          <>
            <HStack className="flex-wrap gap-x-4 gap-y-3 rounded-2xl border border-border bg-card p-5">
              <Stat label="Entradas" value={t.income} tone="text-success" />
              <Stat label="Saídas" value={t.expenses} />
              <Stat label="Resultado" value={t.balance} tone={t.balance < 0 ? 'text-destructive' : 'text-primary'} />
            </HStack>

            {view === 'anual' ? (
              <>
                <Section title={`Mês a mês em ${year}`}><MonthBars data={bars} height={190} /></Section>
                <Section title="Resumo por mês">
                  {bars.filter(b => b.income || b.expenses).map((b, k) => (
                    <HStack key={b.month} className={`justify-between py-2 ${k ? 'border-t border-border' : ''}`}>
                      <Text size="sm" className="w-24 text-foreground">{cap(MONTHS[b.month - 1])}</Text>
                      <Text size="sm" className="flex-1 text-right text-success">{brl(b.income)}</Text>
                      <Text size="sm" className="flex-1 text-right text-foreground">{brl(b.expenses)}</Text>
                    </HStack>
                  ))}
                  {best ? <Text size="xs" className="text-muted-foreground">Melhor mês: {MONTHS[best.month - 1]}, sobraram {brl(best.income - best.expenses)}.</Text> : null}
                </Section>
              </>
            ) : null}

            {view === 'mensal' && change.before > 0 ? (
              <Section title={`Comparado com ${MONTHS[(p.month + 10) % 12]}`}>
                <VStack className="gap-1">
                  <Text bold className="text-foreground">{Math.abs(diff) < 0.01 ? 'Você gastou o mesmo.' : `Você gastou ${brl(Math.abs(diff))} a ${diff > 0 ? 'mais' : 'menos'}.`}</Text>
                  {change.day ? <Text size="sm" className="text-muted-foreground">Contando até o dia {change.day} de cada mês.</Text> : null}
                </VStack>
                <VStack>
                  {change.list.slice(0, 5).map((c, k) => {
                    const d = c.now - c.before;
                    return (
                      <HStack key={c.id ?? 'sem'} className={`items-center gap-3 py-2 ${k ? 'border-t border-border' : ''}`}>
                        <VStack className="min-w-0 flex-1">
                          <Text size="sm" className="font-medium text-foreground" numberOfLines={1}>{c.name}</Text>
                          <Text size="xs" className="text-muted-foreground">{brl(c.before)} antes, {brl(c.now)} agora</Text>
                        </VStack>
                        <Text size="sm" bold className={d > 0 ? 'text-destructive' : 'text-success'}>{d > 0 ? '+ ' : '− '}{brl(Math.abs(d))}</Text>
                      </HStack>
                    );
                  })}
                </VStack>
              </Section>
            ) : null}

            <Section title="Para onde foi o dinheiro" action="Definir limites" onAction={() => router.push('/limites')}>{slices.length ? <RankBars slices={slices} /> : <Text size="sm" className="text-muted-foreground">Sem despesas.</Text>}</Section>
            {who.many && t.expenses ? <Section title="Quem anotou os gastos"><RankBars slices={byPerson(scope, who.nameOf)} /></Section> : null}
            <Section title="De onde veio">{incomeByCat.length ? <RankBars slices={incomeByCat} /> : <Text size="sm" className="text-muted-foreground">Sem receitas.</Text>}</Section>
          </>
        )}
      </VStack>
    </InnerScreen>
  );
}
