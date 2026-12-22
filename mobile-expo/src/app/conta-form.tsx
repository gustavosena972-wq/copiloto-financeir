import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';

import { ACCOUNT_LABEL } from '@/components/app/account-icon';
import { ChipPick, DeleteButton, ErrorBox, Field, FormCard, PrimaryButton, Switch } from '@/components/app/form';
import { goBack, InnerScreen } from '@/components/app/shell';
import { toast } from '@/components/app/toast';
import { HStack } from '@/components/ui/hstack';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { useAccounts, useMembers, useWrite } from '@/lib/queries';
import { repo } from '@/lib/repo';
import { inMoney } from '@/lib/stats';
import { accountSchema, check } from '@/lib/schemas';
import type { AccountInput, AccountType } from '@/lib/types';

const money = (v: number | null) => (v == null || v === 0 ? '' : v.toFixed(2).replace('.', ','));

export default function AccountForm() {
  const params = useLocalSearchParams<{ id?: string; tipo?: AccountType }>();
  const accounts = useAccounts();
  const existing = params.id ? accounts.data?.find(a => a.id === params.id) : undefined;
  const [tipo, setTipo] = useState<AccountType>(params.tipo ?? 'conta');
  const [nome, setNome] = useState('');
  const [saldo, setSaldo] = useState('');
  const [limite, setLimite] = useState('');
  const [fecha, setFecha] = useState('');
  const [vence, setVence] = useState('');
  const [ativa, setAtiva] = useState(true);
  const [particular, setParticular] = useState(false);
  const shared = (useMembers().data?.length ?? 1) > 1;
  const [loaded, setLoaded] = useState(!params.id);
  const [error, setError] = useState<string | null>(null);
  const save = useWrite((a: AccountInput) => repo().saveAccount(a));
  const remove = useWrite((aid: string) => repo().deleteAccount(aid));

  useEffect(() => {
    if (!existing || loaded) return;
    setTipo(existing.tipo); setNome(existing.nome); setSaldo(money(existing.saldoInicial)); setLimite(money(existing.limite));
    setFecha(existing.diaFechamento ? String(existing.diaFechamento) : ''); setVence(existing.diaVencimento ? String(existing.diaVencimento) : '');
    setAtiva(existing.ativa); setParticular(existing.particular); setLoaded(true);
  }, [existing, loaded]);

  const card = tipo === 'cartao';

  async function submit() {
    setError(null);
    const v = check(accountSchema, { nome, saldoInicial: card ? '' : saldo, limite: card ? limite : '', diaFechamento: card ? fecha : '', diaVencimento: card ? vence : '' });
    if (!v.ok) { setError(v.error); return; }
    try {
      await save.mutateAsync({
        id: params.id, nome: v.data.nome, tipo, saldoInicial: v.data.saldoInicial, limite: card ? v.data.limite || null : null,
        diaFechamento: v.data.diaFechamento, diaVencimento: v.data.diaVencimento, ativa, particular,
      });
      toast(`${card ? 'Cartão salvo' : 'Conta salva'}: ${v.data.nome}`);
      goBack('/contas');
    } catch (e) { setError((e as Error).message); }
  }
  async function del() {
    try { await remove.mutateAsync(params.id!); router.dismissTo('/contas'); } catch (e) { setError((e as Error).message); }
  }

  return (
    <InnerScreen
      title={params.id ? `Editar ${card ? 'cartão' : 'conta'}` : card ? 'Novo cartão' : 'Nova conta'}
      fallback="/contas"
      loading={!!params.id && !loaded && accounts.isLoading}
      footer={<PrimaryButton label="Salvar" onPress={submit} busy={save.isPending} />}
    >
      <VStack className="gap-4">
        {!params.id ? (
          <FormCard title="Tipo">
            <ChipPick allowNone={false} value={tipo} onChange={v => v && setTipo(v)}
              options={(['conta', 'cartao', 'dinheiro', 'investimento'] as const).map(k => ({ key: k, label: ACCOUNT_LABEL[k] }))} />
          </FormCard>
        ) : null}
        <Text size="sm" className="px-1 text-muted-foreground">{card ? 'É só para você se organizar. Não pedimos o número do cartão.' : 'É só para você se organizar. O Zelo não acessa seu banco e nunca pede senha.'}</Text>
        <FormCard>
          <Field label="Nome" value={nome} onChangeText={setNome} placeholder={card ? 'Ex.: Cartão do banco' : 'Ex.: Conta do banco'} maxLength={60} />
          {card ? (
            <>
              <Field label={inMoney('Limite')} value={limite} onChangeText={setLimite} placeholder="0,00" keyboardType="decimal-pad" />
              <HStack className="gap-3">
                <VStack className="flex-1"><Field label="Dia que fecha" value={fecha} onChangeText={setFecha} placeholder="Ex.: 3" keyboardType="number-pad" maxLength={2} /></VStack>
                <VStack className="flex-1"><Field label="Dia que vence" value={vence} onChangeText={setVence} placeholder="Ex.: 10" keyboardType="number-pad" maxLength={2} /></VStack>
              </HStack>
            </>
          ) : (
            <Field label={inMoney('Saldo inicial')} value={saldo} onChangeText={setSaldo} placeholder="0,00" keyboardType="numbers-and-punctuation"
              help="Quanto tinha quando você começou a usar o app. Use - para saldo negativo." />
          )}
        </FormCard>
        {shared || particular ? (
          <HStack className="items-center justify-between gap-3 rounded-2xl border border-border bg-card p-5">
            <VStack className="flex-1">
              <Text bold className="text-foreground">Só eu vejo</Text>
              <Text size="sm" className="text-muted-foreground">{particular ? `Ninguém da família vê ${card ? 'este cartão' : 'esta conta'} nem o que você anotar ${card ? 'nele' : 'nela'}.` : `Sua família vê ${card ? 'este cartão' : 'esta conta'} e o que for anotado ${card ? 'nele' : 'nela'}.`}</Text>
            </VStack>
            <Switch on={particular} onChange={setParticular} label="Só eu vejo" />
          </HStack>
        ) : null}
        {params.id ? (
          <HStack className="items-center justify-between rounded-2xl border border-border bg-card p-5">
            <VStack className="flex-1">
              <Text bold className="text-foreground">Em uso</Text>
              <Text size="sm" className="text-muted-foreground">Desative para esconder dos formulários sem apagar o histórico.</Text>
            </VStack>
            <Switch on={ativa} onChange={setAtiva} label="Em uso" />
          </HStack>
        ) : null}
        <ErrorBox message={error} />
        {params.id ? <DeleteButton label={`Excluir ${card ? 'cartão' : 'conta'}${existing?.particular ? (card ? ' e as compras dele' : ' e os lançamentos dela') : ''}`} onConfirm={del} busy={remove.isPending} /> : null}
      </VStack>
    </InnerScreen>
  );
}
