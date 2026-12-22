import { router } from 'expo-router';
import { ArrowLeftRight, CreditCard, Landmark } from 'lucide-react-native';
import React, { useState } from 'react';

import { ACCOUNT_ICON, ACCOUNT_LABEL } from '@/components/app/account-icon';

import { EmptyState, IconTile, ListItem, MonthPill, SegmentedTabs } from '@/components/app/kit';
import { TabScreen } from '@/components/app/shell';
import { ROW, CARD } from '@/components/app/touch';
import { Box } from '@/components/ui/box';
import { HStack } from '@/components/ui/hstack';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { usePeriod } from '@/lib/period';
import { useAccounts, useBalances, useMonthsTxs } from '@/lib/queries';
import { brl, cardBill, lastMonths, shortDate } from '@/lib/stats';

type View = 'contas' | 'cartoes';

export default function AccountsTab() {
  const [view, setView] = useState<View>('contas');
  const p = usePeriod();
  const accounts = useAccounts();
  const balances = useBalances();
  const month = useMonthsTxs(lastMonths(p.year, p.month, 2));

  const all = accounts.data ?? [];
  const banks = all.filter(a => a.tipo !== 'cartao');
  const cards = all.filter(a => a.tipo === 'cartao');
  const total = banks.filter(a => a.ativa).reduce((s, a) => s + (balances.data?.[a.id] ?? a.saldoInicial), 0);

  return (
    <TabScreen tab="contas"
      title="Carteira"
      header={
        <VStack className="gap-3">
          <SegmentedTabs options={[{ key: 'contas', label: 'Meu dinheiro' }, { key: 'cartoes', label: 'Cartões' }] as const} value={view} onChange={setView} />
          {(view === 'contas' ? banks : cards).length ? <Text size="sm" className="px-1 text-muted-foreground">{view === 'contas' ? 'Quanto você tem em cada lugar: banco, poupança ou na mão.' : 'Quanto vai vir na fatura de cada cartão de crédito.'}</Text> : null}
          {view === 'cartoes' ? <MonthPill /> : null}
        </VStack>
      }
      loading={accounts.isLoading}
      error={accounts.error}
      onRefresh={() => Promise.all([accounts.refetch(), balances.refetch(), month.refetch()])}
      fab={{ label: view === 'contas' ? 'Adicionar conta' : 'Adicionar cartão', word: view === 'contas' ? 'Conta' : 'Cartão', icon: view === 'contas' ? Landmark : CreditCard, onPress: () => router.push({ pathname: '/conta-form', params: { tipo: view === 'contas' ? 'conta' : 'cartao' } } as never) }}
    >
      {view === 'contas' ? (
        <VStack className="gap-6">
          {banks.length ? (
            <VStack className="gap-1 rounded-3xl bg-primary p-5">
              <Text size="sm" className="text-white/80">Você tem ao todo</Text>
              <Text className="text-3xl font-bold text-white">{brl(total)}</Text>
              <Text size="xs" className="text-white/70">Conta só o que já foi pago ou recebido.</Text>
            </VStack>
          ) : null}
          {banks.length ? (
            <Box className="rounded-2xl border border-border bg-card px-5">
              {banks.map((a, k) => (
                <Pressable key={a.id} onPress={() => router.push({ pathname: '/conta', params: { id: a.id } } as never)} className={ROW}>
                  <ListItem
                    divider={k > 0}
                    media={<IconTile icon={ACCOUNT_ICON[a.tipo]} tone={a.ativa ? 'brand' : 'neutral'} />}
                    title={a.nome}
                    description={`${ACCOUNT_LABEL[a.tipo]}${a.particular ? ' · só você vê' : ''}${a.ativa ? '' : ' · arquivada'}`}
                    trailing={<Text bold className={(balances.data?.[a.id] ?? 0) < 0 ? 'text-destructive' : 'text-foreground'}>{brl(balances.data?.[a.id] ?? a.saldoInicial)}</Text>}
                  />
                </Pressable>
              ))}
            </Box>
          ) : <EmptyState icon={Landmark} buddy="moeda" title="Onde está seu dinheiro?" help="Anote quanto você tem no banco, na poupança ou na mão. Quando anotar um gasto ou uma entrada, o valor se atualiza. É opcional, e o Zelo não acessa seu banco." />}
          {banks.length > 1 ? (
            <Pressable accessibilityRole="button" onPress={() => router.push('/transferencia')} className="flex-row items-center justify-center gap-2 rounded-2xl border border-border bg-card px-5 py-3 hover:bg-muted active:bg-muted">
              <Icon as={ArrowLeftRight} size="md" className="text-primary" />
              <Text bold className="text-primary">Mover dinheiro de lugar</Text>
            </Pressable>
          ) : null}
        </VStack>
      ) : (
        <VStack className="gap-4">
          {cards.length ? cards.map(c => {
            const bill = cardBill(month.data ?? [], c, p.year, p.month);
            const used = c.limite ? bill.open / c.limite : 0;
            return (
              <Pressable key={c.id} onPress={() => router.push({ pathname: '/conta', params: { id: c.id } } as never)} className={CARD}>
                <VStack className="gap-4 overflow-hidden rounded-3xl bg-primary p-5">
                  <Box className="absolute -right-8 -top-10 h-36 w-36 rounded-full bg-white/5" />
                  <HStack className="items-center justify-between">
                    <Text bold className="text-white">{c.nome}</Text>
                    <IconTile icon={CreditCard} tone="neutral" />
                  </HStack>
                  <VStack className="gap-1">
                    <Text size="xs" className="text-white/60">Fatura do mês</Text>
                    <Text className="text-3xl font-bold text-white">{brl(bill.total)}</Text>
                    <Text size="xs" className={bill.paid ? 'font-semibold text-white' : 'text-white/70'}>
                      {bill.total === 0 ? 'Sem compras neste mês' : bill.paid ? 'Fatura paga' : `Em aberto: ${brl(bill.open)}`}
                    </Text>
                  </VStack>
                  {c.limite ? (
                    <VStack className="gap-1.5">
                      <Box className="h-2 overflow-hidden rounded-full bg-white/15">
                        <Box className="h-2 rounded-full bg-white" style={{ width: `${Math.max(2, Math.min(100, used * 100))}%` }} />
                      </Box>
                      <Text size="xs" className="text-white/60">Limite disponível {brl(Math.max(0, c.limite - bill.open))} de {brl(c.limite)}</Text>
                    </VStack>
                  ) : null}
                  <Text size="xs" className="text-white/60">
                    {[bill.cycle ? `Fecha em ${shortDate(bill.cycle.closes)}` : null, bill.cycle?.due ? `vence em ${shortDate(bill.cycle.due)}` : c.diaVencimento ? `Vence dia ${c.diaVencimento}` : null, c.particular ? 'só você vê' : null].filter(Boolean).join(' · ') || 'Toque para ver as compras'}
                  </Text>
                </VStack>
              </Pressable>
            );
          }) : <EmptyState icon={CreditCard} buddy="moeda" title="Nenhum cartão ainda" help="Usa cartão de crédito? Toque em + e dê um nome a ele. Cada compra que você anotar nele soma na fatura, e você sabe quanto vai pagar. É opcional." />}
        </VStack>
      )}
    </TabScreen>
  );
}
