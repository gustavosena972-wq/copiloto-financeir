import { useLocalSearchParams } from 'expo-router';
import { ArrowDown } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';

import { ChipPick, DeleteButton, ErrorBox, Field, FormCard, PrimaryButton } from '@/components/app/form';
import { goBack, InnerScreen } from '@/components/app/shell';
import { Box } from '@/components/ui/box';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { toastUndo } from '@/components/app/toast';
import { VStack } from '@/components/ui/vstack';
import { formatDate } from '@/lib/create-rules';
import { useAccounts, useMonthTxs, useWrite } from '@/lib/queries';
import { repo } from '@/lib/repo';
import { inMoney } from '@/lib/stats';
import { check, transferSchema } from '@/lib/schemas';
import type { TransferInput } from '@/lib/types';

const isoToBr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

export default function TransferForm() {
  const params = useLocalSearchParams<{ id?: string; y?: string; m?: string }>();
  const now = new Date();
  const month = useMonthTxs(Number(params.y) || now.getFullYear(), Number(params.m) || now.getMonth() + 1);
  const existing = params.id ? month.data?.find(t => t.id === params.id) : undefined;
  const accounts = useAccounts();
  const [fromId, setFrom] = useState<string | null>(null);
  const [toId, setTo] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(formatDate(now));
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(!params.id);
  const save = useWrite((i: TransferInput) => repo().saveTransfer(i, params.id));
  const remove = useWrite((id: string) => repo().deleteTx(id));

  useEffect(() => {
    if (!existing || loaded) return;
    setFrom(existing.accountId); setTo(existing.toAccountId ?? null);
    setAmount(existing.amount.toFixed(2).replace('.', ','));
    if (existing.date) setDate(isoToBr(existing.date));
    setNote(existing.note ?? '');
    setLoaded(true);
  }, [existing, loaded]);

  const list = accounts.data ?? [];
  const from = list.filter(a => (a.ativa && a.tipo !== 'cartao') || a.id === fromId);
  const to = list.filter(a => (a.ativa && a.tipo !== 'cartao' && a.id !== fromId) || a.id === toId);

  async function submit() {
    setError(null);
    const v = check(transferSchema, { fromId: fromId as string, toId: toId as string, amount, date, note });
    if (!v.ok) { setError(v.error); return; }
    const name = list.find(a => a.id === v.data.toId)?.nome ?? 'outra conta';
    try {
      await save.mutateAsync({ ...v.data, title: existing?.title ?? `Transferência para ${name}`, note: v.data.note || null });
      goBack('/contas');
    } catch (e) { setError((e as Error).message); }
  }
  async function del() {
    try { toastUndo('Transferência apagada', await remove.mutateAsync(params.id!)); goBack('/contas'); } catch (e) { setError((e as Error).message); }
  }

  return (
    <InnerScreen title={params.id ? 'Editar transferência' : 'Transferir entre contas'} fallback="/contas"
      loading={accounts.isLoading || (!!params.id && month.isLoading)}
      error={params.id && !month.isLoading && !existing ? new Error('Transferência não encontrada.') : undefined}
      footer={<PrimaryButton label={params.id ? 'Salvar alterações' : 'Transferir'} onPress={submit} busy={save.isPending} />}>
      <VStack className="gap-3">
        <FormCard title="Sai de">
          <ChipPick options={from.map(a => ({ key: a.id, label: a.nome }))} value={fromId} onChange={v => { setFrom(v); if (v === toId) setTo(null); }} allowNone={false} />
        </FormCard>
        <Box className="items-center"><Icon as={ArrowDown} size="lg" className="text-primary" /></Box>
        <FormCard title="Vai para">
          <ChipPick options={to.map(a => ({ key: a.id, label: a.nome }))} value={toId} onChange={setTo} allowNone={false} />
        </FormCard>
        <FormCard>
          <Field label={inMoney('Valor')} value={amount} onChangeText={setAmount} placeholder="0,00" keyboardType="decimal-pad" />
          <Field label="Data" value={date} onChangeText={setDate} placeholder="dd/mm/aaaa" keyboardType="numbers-and-punctuation" />
          <Field label="Observação (opcional)" value={note} onChangeText={setNote} maxLength={500} />
        </FormCard>
        <Text size="xs" className="px-1 text-muted-foreground">A transferência muda o saldo das duas contas. Ela não conta como receita nem como despesa.</Text>
        <ErrorBox message={error} />
        {params.id ? <DeleteButton label="Excluir transferência" onConfirm={del} busy={remove.isPending} /> : null}
      </VStack>
    </InnerScreen>
  );
}
