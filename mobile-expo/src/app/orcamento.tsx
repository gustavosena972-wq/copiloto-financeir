import { ChevronRight, Plus, Wallet } from 'lucide-react-native';
import React, { useState } from 'react';

import { Bar, ChipPick, DeleteButton, ErrorBox, Field, FormCard, PrimaryButton } from '@/components/app/form';
import { EmptyState, MonthPill } from '@/components/app/kit';
import { InnerScreen } from '@/components/app/shell';
import { HStack } from '@/components/ui/hstack';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { ensureCategory } from '@/lib/categories';
import { parseMoney } from '@/lib/create-rules';
import { usePeriod } from '@/lib/period';
import { useBudgets, useCategories, useMonthTxs, useWrite } from '@/lib/queries';
import { repo } from '@/lib/repo';
import { brl, budgetLines, lastMonths, MONTHS } from '@/lib/stats';

/** The form is closed, adding a new limit, or changing the one of a category. */
type Form = { id: string | null; name: string; value: string };

export default function BudgetScreen() {
  const p = usePeriod();
  const [before] = lastMonths(p.year, p.month, 2);
  const txs = useMonthTxs(p.year, p.month);
  const cats = useCategories();
  const budgets = useBudgets(p.year, p.month);
  const previous = useBudgets(before.year, before.month);
  const [form, setForm] = useState<Form | null>(null);
  const [error, setError] = useState<string | null>(null);

  const all = budgetLines(txs.data ?? [], cats.data ?? [], budgets.data ?? []);
  const lines = all.filter(l => l.planned > 0);
  const free = all.filter(l => l.planned === 0).map(l => ({ key: l.category.nome, label: l.category.nome }));
  const planned = lines.reduce((a, l) => a + l.planned, 0);
  const spent = lines.reduce((a, l) => a + l.spent, 0);
  const canRepeat = !lines.length && !!previous.data?.length;

  const save = useWrite(async (f: { id: string | null; name: string; planned: number }) =>
    repo().setBudget(p.year, p.month, f.id ?? await ensureCategory(f.name, 'despesa'), f.planned));
  const repeat = useWrite(async () => {
    for (const b of previous.data ?? []) await repo().setBudget(p.year, p.month, b.categoryId, b.planned);
  });

  const open = (f: Form | null) => { setError(null); setForm(f); };
  const change = (step: () => void) => () => { open(null); step(); };
  async function run(work: Promise<unknown>) {
    setError(null);
    try { await work; setForm(null); } catch (e) { setError((e as Error).message); }
  }
  function submit() {
    if (!form) return;
    const value = parseMoney(form.value);
    if (!form.name.trim()) { setError('Diga com o que é o gasto.'); return; }
    if (!Number.isFinite(value) || value <= 0) { setError('Digite até quanto quer gastar.'); return; }
    void run(save.mutateAsync({ id: form.id, name: form.name, planned: value }));
  }

  return (
    <InnerScreen title="Orçamento mensal" fallback="/mais" loading={cats.isLoading || budgets.isLoading} error={budgets.error}>
      <VStack className="gap-5">
        <HStack><MonthPill label={p.label} onPrev={change(p.prev)} onNext={change(p.next)} /></HStack>

        {lines.length ? (
          <VStack className="gap-3 rounded-3xl bg-primary p-5">
            <Text size="sm" className="text-white/80">{spent > planned ? 'Passou do limite' : 'Ainda pode gastar'}</Text>
            <Text className="text-3xl font-bold text-white">{brl(Math.abs(planned - spent))}</Text>
            <HStack className="h-2 overflow-hidden rounded-full bg-white/20">
              <VStack className={`h-2 rounded-full ${spent > planned ? 'bg-red-300' : 'bg-white'}`} style={{ width: `${Math.max(2, Math.min(100, (spent / planned) * 100))}%` }} />
            </HStack>
            <Text size="xs" className="text-white/80">Gastou {brl(spent)} de {brl(planned)}</Text>
          </VStack>
        ) : form ? null : (
          <EmptyState icon={Wallet} buddy="moeda" title="Você ainda não definiu limites" help="Diga até quanto quer gastar com algo, como mercado. O app soma os gastos que você anotar e mostra quanto resta." />
        )}

        {lines.length ? (
          <VStack className="rounded-2xl border border-border bg-card px-4">
            {lines.map((l, k) => (
              <Pressable key={l.category.id} accessibilityRole="button" accessibilityLabel={`Mudar limite de ${l.category.nome}`}
                onPress={() => open({ id: l.category.id, name: l.category.nome, value: l.planned.toFixed(2).replace('.', ',') })}
                className={`gap-2 py-4 ${k ? 'border-t border-border' : ''}`}>
                <HStack className="items-center gap-2">
                  <Text bold className="flex-1 text-foreground">{l.category.nome}</Text>
                  <Text size="sm" className={l.left < 0 ? 'font-semibold text-destructive' : 'text-foreground'}>{l.left >= 0 ? `Resta ${brl(l.left)}` : `Passou ${brl(-l.left)}`}</Text>
                  <Icon as={ChevronRight} size="sm" className="text-muted-foreground" />
                </HStack>
                <Bar ratio={l.ratio} tone="auto" />
                <Text size="xs" className="text-muted-foreground">Gastou {brl(l.spent)} de {brl(l.planned)}</Text>
              </Pressable>
            ))}
          </VStack>
        ) : null}

        {form ? (
          <FormCard title={form.id ? form.name : 'Novo limite'}>
            {form.id ? null : (
              <>
                <Field label="Gasto com o quê?" value={form.name} onChangeText={name => setForm({ ...form, name })} placeholder="Ex.: Mercado" maxLength={40} />
                {free.length ? (
                  <VStack className="gap-2">
                    <Text size="xs" className="text-muted-foreground">Ou escolha uma categoria que já existe</Text>
                    <ChipPick options={free} value={form.name} onChange={name => setForm({ ...form, name: name ?? '' })} />
                  </VStack>
                ) : null}
              </>
            )}
            <Field label="Até quanto no mês? (R$)" value={form.value} onChangeText={value => setForm({ ...form, value })} onSubmitEditing={submit} placeholder="0,00" keyboardType="decimal-pad" />
            <ErrorBox message={error} />
            <PrimaryButton label="Salvar limite" onPress={submit} busy={save.isPending} />
            {form.id ? <DeleteButton key={form.id} label="Tirar limite" confirm="Toque de novo para tirar" onConfirm={() => run(save.mutateAsync({ id: form.id, name: form.name, planned: 0 }))} /> : null}
            <Pressable accessibilityRole="button" onPress={() => open(null)} className="items-center py-1"><Text size="sm" bold className="text-foreground">Cancelar</Text></Pressable>
          </FormCard>
        ) : (
          <VStack className="gap-3">
            <ErrorBox message={error} />
            {canRepeat ? <PrimaryButton label={`Repetir os limites de ${MONTHS[before.month - 1]}`} onPress={() => run(repeat.mutateAsync(undefined))} busy={repeat.isPending} /> : null}
            <Pressable accessibilityRole="button" onPress={() => open({ id: null, name: '', value: '' })}
              className="h-12 flex-row items-center justify-center gap-2 rounded-full border border-border bg-card hover:bg-highlight active:bg-highlight">
              <Icon as={Plus} size="sm" className="text-foreground" />
              <Text bold className="text-foreground">Adicionar limite</Text>
            </Pressable>
          </VStack>
        )}
      </VStack>
    </InnerScreen>
  );
}
