// One line of the transaction list. Every line has the same shape:
// picture, name over category, and the amount over its situation on the right.
import { router } from 'expo-router';
import { ArrowLeftRight, Check } from 'lucide-react-native';
import React from 'react';

import { categoryIcon } from '@/components/app/category-icon';
import { IconTile } from '@/components/app/kit';
import { HStack } from '@/components/ui/hstack';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { brl, effectiveStatus } from '@/lib/stats';
import type { Tx } from '@/lib/types';

/** `onPay` puts a button in place of the situation, to settle the entry without opening it. */
export function TxRow({ tx, category, account, divider, showDate, seenFrom, by, onPay }: {
  tx: Tx; category?: string; account?: string; divider?: boolean; showDate?: boolean; seenFrom?: string; /** Who else in the family wrote it. */ by?: string; onPay?: () => void;
}) {
  const status = effectiveStatus(tx);
  const income = tx.kind === 'receita';
  const transfer = tx.kind === 'transferencia';
  const plus = income || (transfer && !!seenFrom && tx.toAccountId === seenFrom);
  const sign = plus ? '+ ' : transfer && !seenFrom ? '' : '− ';
  const detail = [
    by,
    showDate && tx.date ? `${tx.date.slice(8, 10)}/${tx.date.slice(5, 7)}` : null,
    transfer ? 'Transferência' : category ?? 'Sem categoria',
    tx.installment ? `parcela ${tx.installment.n} de ${tx.installment.total}` : account,
  ].filter(Boolean).join(' · ');
  const situation = status === 'atrasado' ? (income ? 'Não recebido' : 'Atrasado') : status === 'pendente' ? (income ? 'A receber' : 'A pagar') : null;
  return (
    <HStack className={`min-h-[68px] items-center gap-3 py-3 ${divider ? 'border-t border-border' : ''}`}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${tx.title}, ${brl(tx.amount)}`} className="-mx-2 min-w-0 flex-1 flex-row items-center gap-3 rounded-xl px-2 py-1 hover:bg-muted active:bg-muted"
        onPress={() => router.push({ pathname: transfer ? '/transferencia' : '/transacao', params: { id: tx.id, y: String(tx.year), m: String(tx.month) } } as never)}>
        <IconTile icon={transfer ? ArrowLeftRight : categoryIcon(category, income)} tone={plus ? 'in' : 'brand'} />
        <VStack className="min-w-0 flex-1">
          <Text bold className="text-foreground web:truncate" numberOfLines={1}>{tx.title}</Text>
          <Text size="xs" className="text-muted-foreground web:truncate" numberOfLines={1}>{detail}</Text>
        </VStack>
        {onPay ? null : (
          <VStack className="items-end">
            <Text bold className={plus ? 'text-success' : 'text-foreground'}>{sign}{brl(tx.amount)}</Text>
            {situation ? <Text size="xs" className={status === 'atrasado' ? 'font-semibold text-destructive' : 'text-muted-foreground'}>{situation}</Text> : null}
          </VStack>
        )}
      </Pressable>
      {onPay ? (
        <VStack className="items-end gap-1.5">
          <Text bold className={status === 'atrasado' ? 'text-destructive' : 'text-foreground'}>{brl(tx.amount)}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={`Marcar ${tx.title} como pago`} onPress={onPay} hitSlop={8}
            className="h-9 flex-row items-center gap-1.5 rounded-full bg-secondary px-3 hover:bg-border active:bg-border">
            <Icon as={Check} size="xs" className="text-foreground" />
            <Text size="xs" bold className="text-foreground">Já paguei</Text>
          </Pressable>
        </VStack>
      ) : null}
    </HStack>
  );
}
