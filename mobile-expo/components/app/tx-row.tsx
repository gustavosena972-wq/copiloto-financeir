import { router } from 'expo-router';
import { ArrowDownRight, ArrowLeftRight, ArrowUpRight, Check, Repeat } from 'lucide-react-native';
import React from 'react';

import { IconTile, ListItem } from '@/components/app/kit';
import { Badge, BadgeText } from '@/components/ui/badge';
import { HStack } from '@/components/ui/hstack';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { brl, effectiveStatus } from '@/lib/stats';
import type { Tx } from '@/lib/types';

const STATUS = { pago: 'Pago', pendente: 'Pendente', atrasado: 'Atrasado' } as const;

/** `onPay` adds a button that marks the entry as paid without opening it. */
export function TxRow({ tx, category, divider, showDate, seenFrom, onPay }: { onPay?: () => void; seenFrom?: string; tx: Tx; category?: string; divider?: boolean; showDate?: boolean }) {
  const status = effectiveStatus(tx);
  const income = tx.kind === 'receita';
  const transfer = tx.kind === 'transferencia';
  const arrived = transfer && !!seenFrom && tx.toAccountId === seenFrom;
  const color = income || arrived ? 'text-success' : 'text-foreground';
  const sign = income || arrived ? '+ ' : transfer && !seenFrom ? '' : '− ';
  const detail = [transfer ? 'Transferência' : category ?? (income ? 'Receita' : 'Sem categoria'), tx.installment ? `${tx.installment.n}/${tx.installment.total}` : null, showDate && tx.date ? `${tx.date.slice(8, 10)}/${tx.date.slice(5, 7)}` : null]
    .filter(Boolean).join(' · ');
  const row = (
    <Pressable accessibilityRole="button" accessibilityLabel={`${tx.title}, ${brl(tx.amount)}`} onPress={() => router.push({ pathname: transfer ? '/transferencia' : '/transacao', params: { id: tx.id, y: String(tx.year), m: String(tx.month) } } as never)}>
      <ListItem
        divider={divider}
        media={<IconTile icon={income ? ArrowUpRight : transfer ? ArrowLeftRight : ArrowDownRight} tone={income ? 'in' : transfer ? 'neutral' : 'out'} />}
        title={tx.title}
        description={
          <HStack className="mt-0.5 items-center gap-2">
            {tx.recurrent ? <Icon as={Repeat} size="2xs" className="text-muted-foreground" /> : null}
            <Text size="xs" className="shrink text-muted-foreground" numberOfLines={1}>{detail}</Text>
            {status !== 'pago' ? (
              <Badge variant={status === 'atrasado' ? 'destructive' : 'outline'} className="rounded-md">
                <BadgeText className="normal-case">{income ? 'A receber' : STATUS[status]}</BadgeText>
              </Badge>
            ) : null}
          </HStack>
        }
        trailing={<Text bold className={color}>{sign}{brl(tx.amount)}</Text>}
      />
    </Pressable>
  );
  if (!onPay) return row;
  return (
    <VStack>
      {row}
      <Pressable accessibilityRole="button" accessibilityLabel={`Marcar ${tx.title} como pago`} onPress={onPay}
        className="mb-3 ml-14 h-10 flex-row items-center justify-center gap-2 self-start rounded-full px-4 bg-secondary hover:bg-highlight active:bg-highlight">
        <Icon as={Check} size="sm" className="text-foreground" />
        <Text size="sm" bold className="text-foreground">Já paguei</Text>
      </Pressable>
    </VStack>
  );
}
