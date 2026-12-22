import { BarChart3 } from 'lucide-react-native';
import React, { useState } from 'react';

import { CategoryDonut, MonthBars, RankBars } from '@/components/app/charts';
import { EmptyState, MonthPill, Section, SegmentedTabs } from '@/components/app/kit';
import { InnerScreen } from '@/components/app/shell';
import { HStack } from '@/components/ui/hstack';
import { Pressable } from '@/components/ui/pressable';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { usePeriod } from '@/lib/period';
import { useCategories, useYearTxs } from '@/lib/queries';
import { brl, byCategory, byMonth, cap, MONTHS, totals } from '@/lib/stats';

type View = 'mensal' | 'anual' | 'categorias';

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

  const all = txs.data ?? [];
  const month = all.filter(t => t.month === p.month);
  const scope = view === 'anual' ? all : month;
  const t = totals(scope);
  const slices = byCategory(scope, cats.data ?? [], view === 'categorias' ? 8 : 5);
  const months = Array.from({ length: 12 }, (_, k) => ({ year: shownYear, month: k + 1 }));
  const bars = byMonth(all, months);
  const best = bars.filter(b => b.income || b.expenses).sort((a, b) => (b.income - b.expenses) - (a.income - a.expenses))[0];
  const incomeByCat = byCategory(scope.map(x => ({ ...x, kind: x.kind === 'receita' ? 'despesa' as const : 'receita' as const })), cats.data ?? [], 5);

  return (
    <InnerScreen title="Relatórios" fallback="/mais" loading={txs.isLoading || cats.isLoading} error={txs.error} onRefresh={() => txs.refetch()}>
      <VStack className="gap-5">
        <SegmentedTabs options={[{ key: 'mensal', label: 'Mensal' }, { key: 'anual', label: 'Anual' }, { key: 'categorias', label: 'Categorias' }] as const} value={view} onChange={setView} />
        <HStack>
          {view === 'anual' ? (
            <HStack className="items-center rounded-full border border-border bg-card">
              <Pressable accessibilityLabel="Ano anterior" onPress={() => setYear(y => y - 1)} className="h-9 w-9 items-center justify-center rounded-full hover:bg-secondary active:bg-secondary"><Icon as={ChevronLeft} size="md" className="text-muted-foreground" /></Pressable>
              <Text size="sm" bold className="min-w-[80px] text-center text-foreground">{year}</Text>
              <Pressable accessibilityLabel="Próximo ano" onPress={() => setYear(y => y + 1)} className="h-9 w-9 items-center justify-center rounded-full hover:bg-secondary active:bg-secondary"><Icon as={ChevronRight} size="md" className="text-muted-foreground" /></Pressable>
            </HStack>
          ) : <MonthPill label={p.label} onPrev={p.prev} onNext={p.next} />}
        </HStack>

        {scope.length === 0 ? <EmptyState icon={BarChart3} title="Sem dados neste período" help="Registre transações para ver os relatórios." /> : (
          <>
            <HStack className="flex-wrap gap-x-4 gap-y-3 rounded-2xl border border-border bg-card p-4">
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

            {view === 'mensal' ? (
              <>
                <Section title="Gastos por categoria"><CategoryDonut slices={slices} total={t.expenses} /></Section>
                <Section title="Indicadores">
                  <HStack className="justify-between"><Text size="sm" className="text-muted-foreground">Quanto da renda foi gasto</Text><Text size="sm" bold className="text-foreground">{t.income ? Math.round((t.expenses / t.income) * 100) : 0}%</Text></HStack>
                  <HStack className="justify-between"><Text size="sm" className="text-muted-foreground">Ainda a pagar</Text><Text size="sm" bold className="text-foreground">{brl(t.toPay)}</Text></HStack>
                  <HStack className="justify-between"><Text size="sm" className="text-muted-foreground">Número de transações</Text><Text size="sm" bold className="text-foreground">{scope.length}</Text></HStack>
                </Section>
              </>
            ) : null}

            {view === 'categorias' ? (
              <>
                <Section title={`Despesas de ${p.label.toLowerCase()}`}>{slices.length ? <RankBars slices={slices} /> : <Text size="sm" className="text-muted-foreground">Sem despesas.</Text>}</Section>
                <Section title="Receitas por categoria">{incomeByCat.length ? <RankBars slices={incomeByCat} /> : <Text size="sm" className="text-muted-foreground">Sem receitas.</Text>}</Section>
              </>
            ) : null}
          </>
        )}
      </VStack>
    </InnerScreen>
  );
}
