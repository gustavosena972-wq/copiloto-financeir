import { router, useLocalSearchParams } from 'expo-router';
import { ReceiptText, Search, SlidersHorizontal, X } from 'lucide-react-native';
import React, { useEffect, useMemo, useState } from 'react';
import { useWindowDimensions } from 'react-native';

import { ChipPick } from '@/components/app/form';
import { EmptyState, MonthPill, SegmentedTabs } from '@/components/app/kit';
import { TabScreen } from '@/components/app/shell';
import { toastUndo } from '@/components/app/toast';
import { TxRow } from '@/components/app/tx-row';
import { LINK } from '@/components/app/touch';
import { Box } from '@/components/ui/box';
import { HStack } from '@/components/ui/hstack';
import { Icon } from '@/components/ui/icon';
import { Input, InputField, InputSlot } from '@/components/ui/input';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { usePeriod } from '@/lib/period';
import { useAccounts, useCategories, useMonthTxs, usePeople, useTags, useWrite } from '@/lib/queries';
import { repo } from '@/lib/repo';
import { brl, cap, filterTxs, groupByDay, MONTHS, totals, TxFilter } from '@/lib/stats';

const KINDS = [
  { key: 'todos', label: 'Todos' },
  { key: 'entradas', label: 'Entradas' },
  { key: 'saidas', label: 'Saídas' },
  { key: 'apagar', label: 'A pagar' },
] as const;

const TOTAL_LABEL = { entradas: 'Total que entrou', saidas: 'Total que saiu', apagar: 'Falta pagar' };

export default function Transactions() {
  const p = usePeriod();
  const txs = useMonthTxs(p.year, p.month);
  const cats = useCategories();
  const tags = useTags();
  const accounts = useAccounts();
  const who = usePeople();
  const [kind, setKind] = useState<TxFilter>('todos');
  const [search, setSearch] = useState('');
  const narrow = useWindowDimensions().width < 340;
  const pay = useWrite((id: string) => repo().setPaid([id], true));

  // "Ver todas" on the first tab opens this one already filtered.
  const { ver } = useLocalSearchParams<{ ver?: string }>();
  useEffect(() => {
    if (ver !== 'apagar') return;
    setKind('apagar');
    router.setParams({ ver: undefined });
  }, [ver]);
  const [open, setOpen] = useState(false);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [tagId, setTagId] = useState<string | null>(null);
  const [accountId, setAccountId] = useState<string | null>(null);

  const [byId, setById] = useState<string | null>(null);

  const catName = useMemo(() => new Map((cats.data ?? []).map(c => [c.id, c.nome])), [cats.data]);
  const accountName = useMemo(() => new Map((accounts.data ?? []).map(a => [a.id, a.nome])), [accounts.data]);
  const list = filterTxs(txs.data ?? [], { kind, search, categoryId, tagId, accountId, byId });
  const groups = groupByDay(list);
  const t = totals(list);
  const extra = [categoryId, tagId, accountId, byId].filter(Boolean).length;
  const clear = () => { setCategoryId(null); setTagId(null); setAccountId(null); setById(null); setSearch(''); };

  return (
    <TabScreen tab="lancamentos"
      title="Transações"
      header={
        <VStack className="gap-3">
          <MonthPill />
          <SegmentedTabs options={KINDS} value={kind} onChange={setKind} />
        </VStack>
      }
      loading={txs.isLoading}
      error={txs.error}
      onRefresh={() => txs.refetch()}
    >
      <VStack className="gap-6">
        <HStack className="items-center gap-2">
          <Input className="h-12 min-w-0 flex-1 rounded-full bg-card">
            <InputSlot className="shrink-0 pl-1"><Icon as={Search} size="md" className="text-foreground" /></InputSlot>
            <InputField className="w-auto min-w-0 flex-1 px-0" value={search} onChangeText={setSearch} placeholder={narrow ? 'Buscar' : `Buscar em ${MONTHS[p.month - 1]}`} returnKeyType="search" autoCorrect={false} aria-label="Buscar" />
            {search ? <InputSlot className="shrink-0 p-1" onPress={() => setSearch('')} accessibilityLabel="Limpar busca"><Icon as={X} size="md" className="text-foreground" /></InputSlot> : null}
          </Input>
          <Pressable accessibilityRole="button" accessibilityLabel="Filtrar" accessibilityState={{ expanded: open }} onPress={() => setOpen(o => !o)}
            className={`h-12 flex-row items-center gap-2 rounded-full border px-4 ${open || extra ? 'border-primary bg-primary' : 'border-border bg-card hover:bg-secondary active:bg-secondary'}`}>
            <Icon as={SlidersHorizontal} size="sm" className={open || extra ? 'text-white' : 'text-foreground'} />
            <Text size="sm" bold className={open || extra ? 'text-white' : 'text-foreground'}>{extra ? `Filtros: ${extra}` : 'Filtrar'}</Text>
          </Pressable>
        </HStack>
        {open ? (
          <VStack className="gap-4 rounded-2xl border border-border bg-card p-5">
            <VStack className="gap-2">
              <Text size="xs" bold className="uppercase tracking-wider text-muted-foreground">Categoria</Text>
              <ChipPick options={(cats.data ?? []).map(c => ({ key: c.id, label: c.nome }))} value={categoryId} onChange={setCategoryId} />
            </VStack>
            {(tags.data ?? []).length ? (
              <VStack className="gap-2">
                <Text size="xs" bold className="uppercase tracking-wider text-muted-foreground">Tag</Text>
                <ChipPick options={(tags.data ?? []).map(c => ({ key: c.id, label: `#${c.nome}` }))} value={tagId} onChange={setTagId} />
              </VStack>
            ) : null}
            {(accounts.data ?? []).length ? (
              <VStack className="gap-2">
                <Text size="xs" bold className="uppercase tracking-wider text-muted-foreground">Conta ou cartão</Text>
                <ChipPick options={(accounts.data ?? []).map(c => ({ key: c.id, label: c.nome }))} value={accountId} onChange={setAccountId} />
              </VStack>
            ) : null}
            {who.many ? (
              <VStack className="gap-2">
                <Text size="xs" bold className="uppercase tracking-wider text-muted-foreground">Quem anotou</Text>
                <ChipPick options={who.list} value={byId} onChange={setById} />
              </VStack>
            ) : null}
            {extra || search ? (
              <Pressable onPress={clear} className={`${LINK} items-center py-1`}><Text size="sm" bold className="text-primary">Limpar filtros</Text></Pressable>
            ) : null}
          </VStack>
        ) : null}

        {list.length && (extra || search) ? (
          <HStack className="flex-wrap gap-x-4 gap-y-3 rounded-2xl border border-border bg-card p-5">
            <VStack className="min-w-[28%] grow">
              <Text size="xs" className="text-muted-foreground">Entradas</Text>
              <Text bold className="text-success">{brl(t.income)}</Text>
            </VStack>
            <VStack className="min-w-[28%] grow">
              <Text size="xs" className="text-muted-foreground">Saídas</Text>
              <Text bold className="text-foreground">{brl(t.expenses)}</Text>
            </VStack>
            <VStack className="min-w-[28%] grow">
              <Text size="xs" className="text-muted-foreground">A pagar</Text>
              <Text bold className={t.toPay ? 'text-destructive' : 'text-foreground'}>{brl(t.toPay)}</Text>
            </VStack>
          </HStack>
        ) : null}

        {list.length && kind !== 'todos' && !(extra || search) ? (
          <HStack className="items-center justify-between px-1">
            <Text className="text-muted-foreground">{TOTAL_LABEL[kind]}</Text>
            <Text size="xl" bold className={kind === 'entradas' ? 'text-success' : 'text-foreground'}>{brl(kind === 'entradas' ? t.income : kind === 'saidas' ? t.expenses : t.toPay)}</Text>
          </HStack>
        ) : null}

        {groups.length === 0 ? (
          <EmptyState
            icon={ReceiptText}
            buddy="oi"
            title={kind === 'apagar' && !(extra || search) ? 'Nada a pagar neste mês' : (txs.data ?? []).length ? (search ? `Nada com “${search.trim()}”` : 'Nada com esses filtros') : 'Nenhuma transação neste mês'}
            help={kind === 'apagar' && !(extra || search) ? 'Gastos anotados como “A pagar” aparecem aqui.' : (txs.data ?? []).length ? (search ? `A busca olha só ${MONTHS[p.month - 1]}. Troque o mês lá em cima para procurar em outro.` : 'Troque ou limpe os filtros para ver as outras.') : 'Para anotar um gasto ou uma entrada, vá em Início e toque em Anotar.'}
          />
        ) : groups.map(g => (
          <VStack key={g.date ?? 'sem-data'} className="gap-2">
            <HStack className="items-center justify-between px-1">
              <Text size="sm" bold className="text-foreground">{cap(g.label)}</Text>
              {g.items.length > 1 && g.net ? <Text size="xs" className="text-muted-foreground">{g.net > 0 ? '+ ' : '− '}{brl(Math.abs(g.net))}</Text> : null}
            </HStack>
            <Box className="rounded-2xl border border-border bg-card px-5">
              {g.items.map((tx, i) => <TxRow key={tx.id} tx={tx} category={catName.get(tx.categoryId ?? '')} account={accountName.get(tx.accountId ?? '')} divider={i > 0} by={who.other(tx.byId)} onPay={kind === 'apagar' ? () => pay.mutate(tx.id, { onSuccess: () => toastUndo('Marcado como pago', () => repo().setPaid([tx.id], false)) }) : undefined} />)}
            </Box>
          </VStack>
        ))}
      </VStack>
    </TabScreen>
  );
}
