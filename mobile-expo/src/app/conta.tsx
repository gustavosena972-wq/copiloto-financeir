import { router, useLocalSearchParams } from 'expo-router';
import { Pencil, ReceiptText } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';

import { ACCOUNT_LABEL } from '@/components/app/account-icon';
import { Bar, ChipPick, ErrorBox, Notice, PrimaryButton } from '@/components/app/form';
import { EmptyState, MonthPill } from '@/components/app/kit';
import { InnerScreen } from '@/components/app/shell';
import { TxRow } from '@/components/app/tx-row';
import { Box } from '@/components/ui/box';
import { HStack } from '@/components/ui/hstack';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { toastUndo } from '@/components/app/toast';
import { VStack } from '@/components/ui/vstack';
import { usePeriod, visitMonth } from '@/lib/period';
import { useAccounts, useBalances, useCategories, useMonthsTxs, usePeople, useWrite } from '@/lib/queries';
import { repo } from '@/lib/repo';
import { brl, cardBill, isoToday, lastMonths, shortDate, totals } from '@/lib/stats';

export default function AccountDetail() {
  const { id, y, m } = useLocalSearchParams<{ id: string; y?: string; m?: string }>();
  // Opened from a bill: shows that bill's month, and leaves the other screens where they were.
  useEffect(() => (y && m ? visitMonth(Number(y), Number(m)) : undefined), [y, m]);
  const p = usePeriod();
  const accounts = useAccounts();
  const balances = useBalances();
  const month = useMonthsTxs(lastMonths(p.year, p.month, 2));
  const cats = useCategories();
  const who = usePeople();
  const pay = useWrite((ids: string[]) => repo().setPaid(ids, true));
  const move = useWrite((from: string) => repo().saveTransfer({ fromId: from, toId: id, amount: bill!.open, date: isoToday(), title: `Fatura ${a!.nome}`, note: null }));
  const [payFrom, setPayFrom] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const a = accounts.data?.find(x => x.id === id);
  const catName = new Map((cats.data ?? []).map(c => [c.id, c.nome]));
  const card = a?.tipo === 'cartao';
  const bill = a && card ? cardBill(month.data ?? [], a, p.year, p.month) : null;
  const items = (bill ? bill.items : (month.data ?? []).filter(t => t.year === p.year && t.month === p.month && (t.accountId === id || t.toAccountId === id)))
    .slice().sort((x, y) => String(y.date).localeCompare(String(x.date)));
  const banks = (accounts.data ?? []).filter(x => x.tipo !== 'cartao' && x.ativa);
  const t = totals(items);

  async function payBill() {
    setError(null); setMsg(null);
    const ids = bill!.items.filter(x => x.status !== 'pago').map(x => x.id);
    try {
      // The purchases already count as expenses; the transfer only moves the money from the bank to the card.
      if (payFrom) await move.mutateAsync(payFrom);
    } catch (e) { setError((e as Error).message); return; }
    try {
      await pay.mutateAsync(ids);
      if (payFrom) setMsg('Fatura marcada como paga.');
      else toastUndo('Fatura marcada como paga', () => repo().setPaid(ids, false));
    } catch (e) { setError(`${payFrom ? 'O valor saiu da conta, mas as compras não foram marcadas como pagas. Marque cada compra como paga. ' : ''}${(e as Error).message}`); }
  }

  return (
    <InnerScreen
      title={a?.nome ?? 'Conta'}
      fallback="/contas"
      loading={accounts.isLoading}
      error={!accounts.isLoading && !a ? new Error('Conta não encontrada.') : undefined}
      right={a ? (
        <Pressable accessibilityLabel="Editar" onPress={() => router.push({ pathname: '/conta-form', params: { id: a.id } } as never)} className="h-11 w-11 items-center justify-center rounded-full hover:bg-secondary active:bg-secondary">
          <Icon as={Pencil} size="md" className="text-foreground" />
        </Pressable>
      ) : undefined}
      footer={bill && bill.open > 0 ? <PrimaryButton label={`Pagar fatura de ${brl(bill.open)}`} onPress={payBill} busy={pay.isPending || move.isPending} /> : undefined}
    >
      {a ? (
        <VStack className="gap-6">
          <VStack className={`gap-2 rounded-3xl p-5 bg-primary`}>
            <Text size="sm" className="text-white/80">{card ? `Fatura de ${p.label.toLowerCase()}` : 'Saldo atual'} · {ACCOUNT_LABEL[a.tipo]}{a.particular ? ' · só você vê' : ''}</Text>
            <Text className="text-3xl font-bold text-white">{brl(card ? bill!.total : balances.data?.[a.id] ?? a.saldoInicial)}</Text>
            {card && a.limite ? (
              <VStack className="gap-1.5 pt-1">
                <Box className="h-2 overflow-hidden rounded-full bg-white/15">
                  <Box className="h-2 rounded-full bg-white" style={{ width: `${Math.max(2, Math.min(100, (bill!.open / a.limite) * 100))}%` }} />
                </Box>
                <Text size="xs" className="text-white/70">Limite disponível {brl(Math.max(0, a.limite - bill!.open))} de {brl(a.limite)}</Text>
              </VStack>
            ) : null}
            {!card ? <Text size="xs" className="text-white/70">Saldo inicial {brl(a.saldoInicial)}</Text> : null}
          </VStack>

          <MonthPill />

          {!card && items.length ? (
            <HStack className="gap-3 rounded-2xl border border-border bg-card p-5">
              <VStack className="flex-1"><Text size="xs" className="text-muted-foreground">Entrou</Text><Text bold className="text-success">{brl(t.income)}</Text></VStack>
              <VStack className="flex-1"><Text size="xs" className="text-muted-foreground">Saiu</Text><Text bold className="text-foreground">{brl(t.expenses)}</Text></VStack>
            </HStack>
          ) : null}
          {card && bill && bill.total > 0 ? (
            <VStack className="gap-2 rounded-2xl border border-border bg-card p-5">
              <HStack className="justify-between"><Text size="sm" className="text-muted-foreground">Pago</Text><Text size="sm" bold className="text-foreground">{brl(bill.total - bill.open)}</Text></HStack>
              <Bar ratio={bill.total ? (bill.total - bill.open) / bill.total : 0} />
            </VStack>
          ) : null}

          {bill && bill.open > 0 && banks.length ? (
            <VStack className="gap-2 rounded-2xl border border-border bg-card p-5">
              <Text size="sm" bold className="text-foreground">Pagar com qual conta?</Text>
              <ChipPick options={banks.map(b => ({ key: b.id, label: b.nome }))} value={payFrom} onChange={setPayFrom} />
              <Text size="xs" className="text-muted-foreground">{payFrom ? 'O valor sai do saldo dessa conta.' : 'Sem escolher, a fatura só é marcada como paga e nenhum saldo muda.'}</Text>
            </VStack>
          ) : null}
          <Notice message={msg} />
          <ErrorBox message={error} />

          <VStack className="gap-2">
            <Text size="xs" bold className="px-1 uppercase tracking-wider text-muted-foreground">{card ? 'Compras na fatura' : 'Movimentações'}</Text>
            {items.length ? (
              <Box className="rounded-2xl border border-border bg-card px-5">
                {items.map((tx, k) => <TxRow key={tx.id} tx={tx} seenFrom={id} category={catName.get(tx.categoryId ?? '')} divider={k > 0} showDate by={who.other(tx.byId)} />)}
              </Box>
            ) : <EmptyState icon={ReceiptText} title="Nada neste mês" help={card ? 'Ao lançar uma despesa, escolha este cartão em "Pago com".' : 'Ao lançar, escolha esta conta para ver aqui.'} />}
          </VStack>
          {card ? <Text size="xs" className="px-1 text-muted-foreground">{bill?.cycle ? `Compras de ${shortDate(bill.cycle.from)} até o dia antes de ${shortDate(bill.cycle.closes)}, quando a fatura fecha.${bill.cycle.due ? ` Vence em ${shortDate(bill.cycle.due)}.` : ''}` : 'Informe o dia de fechamento do cartão para a fatura seguir a data certa.'}</Text> : null}
        </VStack>
      ) : null}
    </InnerScreen>
  );
}
