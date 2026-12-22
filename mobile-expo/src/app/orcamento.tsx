import { Wallet } from 'lucide-react-native';
import React, { useState } from 'react';

import { Bar, ErrorBox } from '@/components/app/form';
import { EmptyState, MonthPill } from '@/components/app/kit';
import { InnerScreen } from '@/components/app/shell';
import { HStack } from '@/components/ui/hstack';
import { Input, InputField } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { parseMoney } from '@/lib/create-rules';
import { usePeriod } from '@/lib/period';
import { useBudgets, useCategories, useMonthTxs, useWrite } from '@/lib/queries';
import { repo } from '@/lib/repo';
import { brl, budgetLines } from '@/lib/stats';

export default function BudgetScreen() {
  const p = usePeriod();
  const txs = useMonthTxs(p.year, p.month);
  const cats = useCategories();
  const budgets = useBudgets(p.year, p.month);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const save = useWrite(({ id, v }: { id: string; v: number }) => repo().setBudget(p.year, p.month, id, v));

  const lines = budgetLines(txs.data ?? [], cats.data ?? [], budgets.data ?? []);
  const planned = lines.reduce((a, l) => a + l.planned, 0);
  const spentPlanned = lines.filter(l => l.planned > 0).reduce((a, l) => a + l.spent, 0);

  async function commit(id: string) {
    const text = drafts[id];
    if (text === undefined) return;
    const v = text.trim() ? parseMoney(text) : 0;
    if (!Number.isFinite(v) || v < 0) { setError('Valor inválido.'); return; }
    setError(null);
    try { await save.mutateAsync({ id, v }); setDrafts(d => { const n = { ...d }; delete n[id]; return n; }); }
    catch (e) { setError((e as Error).message); }
  }

  return (
    <InnerScreen title="Orçamento mensal" fallback="/mais" loading={cats.isLoading || budgets.isLoading} error={budgets.error}>
      <VStack className="gap-5">
        <HStack><MonthPill label={p.label} onPrev={p.prev} onNext={p.next} /></HStack>
        {planned > 0 ? (
          <VStack className="gap-3 rounded-3xl bg-primary p-5">
            <Text size="sm" className="text-white/80">Gasto nas categorias planejadas</Text>
            <Text className="text-3xl font-bold text-white">{brl(spentPlanned)} <Text className="text-base text-white/80">de {brl(planned)}</Text></Text>
            <HStack className="h-2 overflow-hidden rounded-full bg-white/20">
              <VStack className={`h-2 rounded-full ${spentPlanned > planned ? 'bg-red-300' : 'bg-white'}`} style={{ width: `${Math.max(2, Math.min(100, (spentPlanned / planned) * 100))}%` }} />
            </HStack>
            <Text size="xs" className="text-white/80">{spentPlanned > planned ? `Passou ${brl(spentPlanned - planned)} do planejado` : `Ainda pode gastar ${brl(planned - spentPlanned)}`}</Text>
          </VStack>
        ) : (
          <Text className="text-muted-foreground">Digite quanto quer gastar em cada categoria neste mês. Deixe em branco para não acompanhar.</Text>
        )}
        <ErrorBox message={error} />
        {lines.length ? lines.map(l => (
          <VStack key={l.category.id} className="gap-3 rounded-2xl border border-border bg-card p-4">
            <HStack className="items-center gap-3">
              <VStack className="flex-1">
                <Text bold className="text-foreground">{l.category.nome}</Text>
                <Text size="xs" className={l.planned && l.left < 0 ? 'text-destructive' : 'text-muted-foreground'}>
                  Gasto {brl(l.spent)}{l.planned ? (l.left >= 0 ? ` · resta ${brl(l.left)}` : ` · passou ${brl(-l.left)}`) : ''}
                </Text>
              </VStack>
              <Input className="h-10 w-28 rounded-xl">
                <InputField
                  aria-label={`Orçamento de ${l.category.nome}`}
                  value={drafts[l.category.id] ?? (l.planned ? l.planned.toFixed(2).replace('.', ',') : '')}
                  onChangeText={v => setDrafts(d => ({ ...d, [l.category.id]: v }))}
                  onBlur={() => commit(l.category.id)}
                  onSubmitEditing={() => commit(l.category.id)}
                  placeholder="R$ 0,00"
                  keyboardType="decimal-pad"
                  className="w-full min-w-0 flex-1 text-right"
                />
              </Input>
            </HStack>
            {l.planned ? <Bar ratio={l.ratio} tone="auto" /> : null}
          </VStack>
        )) : <EmptyState icon={Wallet} title="Nenhuma categoria de despesa" help="Crie categorias em Mais › Perfil › Categorias e tags." />}
      </VStack>
    </InnerScreen>
  );
}
