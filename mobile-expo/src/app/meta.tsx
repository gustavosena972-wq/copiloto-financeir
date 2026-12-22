import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';

import { Bar, ChipPick, DeleteButton, ErrorBox, Field, FormCard, Notice, PrimaryButton } from '@/components/app/form';
import { GOAL_LABEL, perMonth } from '@/components/app/goals';
import { goBack, InnerScreen } from '@/components/app/shell';
import { toast } from '@/components/app/toast';
import { HStack } from '@/components/ui/hstack';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { useGoals, useWrite } from '@/lib/queries';
import { repo } from '@/lib/repo';
import { check, depositSchema, goalSchema } from '@/lib/schemas';
import { brl } from '@/lib/stats';
import type { GoalInput, GoalType } from '@/lib/types';

export default function GoalScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const goals = useGoals();
  const g = id ? goals.data?.find(x => x.id === id) : undefined;
  const [nome, setNome] = useState('');
  const [tipo, setTipo] = useState<GoalType>('economia');
  const [alvo, setAlvo] = useState('');
  const [prazo, setPrazo] = useState('');
  const [aporte, setAporte] = useState('');
  const [loaded, setLoaded] = useState(!id);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const save = useWrite((x: GoalInput) => repo().saveGoal(x));
  const deposit = useWrite((v: number) => repo().deposit(id!, v));
  const remove = useWrite(() => repo().deleteGoal(id!));

  useEffect(() => {
    if (!g || loaded) return;
    setNome(g.nome); setTipo(g.tipo); setAlvo(g.alvo.toFixed(2).replace('.', ','));
    setPrazo(g.prazo ? `${g.prazo.slice(8, 10)}/${g.prazo.slice(5, 7)}/${g.prazo.slice(0, 4)}` : ''); setLoaded(true);
  }, [g, loaded]);

  async function submit() {
    setError(null); setMsg(null);
    const v = check(goalSchema, { nome, alvo, prazo });
    if (!v.ok) { setError(v.error); return; }
    try {
      await save.mutateAsync({ id, nome: v.data.nome, tipo, alvo: v.data.alvo, prazo: v.data.prazo });
      if (id) setMsg('Meta atualizada.'); else { toast(`Meta criada: ${v.data.nome}`); goBack('/metas'); }
    } catch (e) { setError((e as Error).message); }
  }
  async function addDeposit() {
    setError(null); setMsg(null);
    const v = check(depositSchema, { valor: aporte });
    if (!v.ok) { setError(v.error); return; }
    try { await deposit.mutateAsync(v.data.valor); setAporte(''); setMsg(`Aporte de ${brl(v.data.valor)} registrado.`); }
    catch (e) { setError((e as Error).message); }
  }
  async function del() {
    try { await remove.mutateAsync(undefined); router.dismissTo('/metas'); } catch (e) { setError((e as Error).message); }
  }

  const monthly = g ? perMonth(g.alvo, g.atual, g.prazo) : null;

  return (
    <InnerScreen
      title={id ? g?.nome ?? 'Meta' : 'Nova meta'}
      fallback="/metas"
      loading={!!id && goals.isLoading}
      error={id && !goals.isLoading && !g ? new Error('Meta não encontrada.') : undefined}
      footer={!id ? <PrimaryButton label="Criar meta" onPress={submit} busy={save.isPending} /> : undefined}
    >
      <VStack className="gap-4">
        {g ? (
          <>
            <VStack className="gap-3 rounded-3xl bg-primary p-5">
              <Text size="sm" className="text-white/80">Guardado até agora</Text>
              <Text className="text-3xl font-bold text-white">{brl(g.atual)}</Text>
              <HStack className="h-2 overflow-hidden rounded-full bg-white/20">
                <VStack className="h-2 rounded-full bg-white" style={{ width: `${Math.max(2, Math.min(100, (g.atual / g.alvo) * 100))}%` }} />
              </HStack>
              <Text size="xs" className="text-white/80">
                {g.atual >= g.alvo ? 'Meta alcançada!' : `Faltam ${brl(g.alvo - g.atual)}${monthly ? ` · guarde ${brl(monthly)} por mês para chegar no prazo` : ''}`}
              </Text>
            </VStack>
            <FormCard title="Registrar aporte">
              <Field label="Valor guardado (R$)" value={aporte} onChangeText={setAporte} placeholder="0,00" keyboardType="decimal-pad" />
              <PrimaryButton label="Adicionar à meta" onPress={addDeposit} busy={deposit.isPending} />
            </FormCard>
          </>
        ) : null}

        <Notice message={msg} />
        <ErrorBox message={error} />

        <FormCard title={id ? 'Dados da meta' : undefined}>
          <Field label="Nome" value={nome} onChangeText={setNome} placeholder="Ex.: Viagem de férias" maxLength={60} />
          <VStack className="gap-2">
            <Text size="sm" className="font-medium text-foreground">Tipo</Text>
            <ChipPick allowNone={false} value={tipo} onChange={v => v && setTipo(v)}
              options={(['economia', 'reserva_emergencia', 'sonho'] as const).map(k => ({ key: k, label: GOAL_LABEL[k] }))} />
          </VStack>
          <Field label="Quanto quer juntar (R$)" value={alvo} onChangeText={setAlvo} placeholder="0,00" keyboardType="decimal-pad" />
          <Field label="Prazo (opcional)" value={prazo} onChangeText={setPrazo} placeholder="dd/mm/aaaa" keyboardType="numbers-and-punctuation" />
          {id ? <PrimaryButton variant="outline" label="Salvar alterações" onPress={submit} busy={save.isPending} /> : null}
        </FormCard>
        {id ? <DeleteButton label="Excluir meta" onConfirm={del} busy={remove.isPending} /> : null}
      </VStack>
    </InnerScreen>
  );
}
