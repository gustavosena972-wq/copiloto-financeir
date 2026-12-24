import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';

import { Buddy } from '@/components/app/buddy';
import { Chip, ChipPick, DeleteButton, ErrorBox, Field, FormCard, PrimaryButton } from '@/components/app/form';
import { GOAL_IDEAS, perMonth } from '@/components/app/goals';
import { goBack, InnerScreen } from '@/components/app/shell';
import { toast } from '@/components/app/toast';
import { Box } from '@/components/ui/box';
import { HStack } from '@/components/ui/hstack';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { parseDate, parseMoney } from '@/lib/create-rules';
import { coverText, reserveTarget } from '@/lib/reserve';
import { useZelo } from '@/lib/zelo';
import { useGoals, useWrite } from '@/lib/queries';
import { repo } from '@/lib/repo';
import { check, depositSchema, goalSchema } from '@/lib/schemas';
import { brl, inMoney, isoOf, MONTHS } from '@/lib/stats';
import type { GoalInput, GoalType } from '@/lib/types';

const TERMS = [{ key: '0', label: 'Sem pressa' }, { key: '6', label: '6 meses' }, { key: '12', label: '1 ano' }, { key: '24', label: '2 anos' }, { key: 'data', label: 'Escolher data' }] as const;
type Term = (typeof TERMS)[number]['key'];

const brDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const inMonths = (n: number) => { const d = new Date(); return brDate(isoOf(new Date(d.getFullYear(), d.getMonth() + n, 1))); };
const monthYear = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} de ${iso.slice(0, 4)}`;

export default function GoalScreen() {
  const { id, tipo: asked } = useLocalSearchParams<{ id?: string; tipo?: string }>();
  const toReserve = !id && asked === 'reserva';
  const monthCost = useZelo()?.monthCost ?? 0;
  const goals = useGoals();
  const g = id ? goals.data?.find(x => x.id === id) : undefined;
  const [nome, setNome] = useState(toReserve ? 'Reserva de emergência' : '');
  const [tipo, setTipo] = useState<GoalType>(toReserve ? 'reserva_emergencia' : 'economia');
  const [alvo, setAlvo] = useState('');
  const [guardado, setGuardado] = useState('');
  const [term, setTerm] = useState<Term>('0');
  const [prazo, setPrazo] = useState('');
  const [aporte, setAporte] = useState('');
  const [open, setOpen] = useState(!id); // the goal's data, folded when it already exists
  const [loaded, setLoaded] = useState(!id);
  const [error, setError] = useState<string | null>(null);
  const save = useWrite((x: GoalInput) => repo().saveGoal(x));
  const deposit = useWrite((v: number) => repo().deposit(id!, v));
  const remove = useWrite(() => repo().deleteGoal(id!));

  useEffect(() => {
    if (!g || loaded) return;
    setNome(g.nome); setTipo(g.tipo); setAlvo(g.alvo.toFixed(2).replace('.', ','));
    setPrazo(g.prazo ? brDate(g.prazo) : ''); setTerm(g.prazo ? 'data' : '0'); setLoaded(true);
  }, [g, loaded]);

  function chooseTerm(t: Term | null) {
    if (!t) return;
    setTerm(t);
    if (t !== 'data') setPrazo(t === '0' ? '' : inMonths(Number(t)));
  }
  async function submit() {
    setError(null);
    const v = check(goalSchema, { nome, alvo, prazo });
    if (!v.ok) { setError(v.error); return; }
    const already = guardado.trim() ? parseMoney(guardado) : 0;
    if (!Number.isFinite(already)) { setError('Confira quanto você já tem guardado.'); return; }
    try {
      await save.mutateAsync({ id, nome: v.data.nome, tipo, alvo: v.data.alvo, prazo: v.data.prazo, guardado: id ? undefined : already });
      toast(id ? 'Meta salva' : `Meta criada: ${v.data.nome}`);
      if (id) setOpen(false); else goBack('/metas');
    } catch (e) { setError((e as Error).message); }
  }
  async function move(sign: 1 | -1) {
    setError(null);
    const v = check(depositSchema, { valor: aporte });
    if (!v.ok) { setError(v.error); return; }
    if (sign < 0 && v.data.valor > g!.atual) { setError(`Você só tem ${brl(g!.atual)} guardados nesta meta.`); return; }
    const reached = sign > 0 && g!.atual < g!.alvo && g!.atual + v.data.valor >= g!.alvo;
    try {
      await deposit.mutateAsync(sign * v.data.valor);
      setAporte('');
      toast(reached ? 'Meta alcançada! Parabéns!' : `${sign > 0 ? 'Guardado' : 'Retirado'}: ${brl(v.data.valor)}`);
    } catch (e) { setError((e as Error).message); }
  }
  async function del() {
    try { await remove.mutateAsync(undefined); router.dismissTo('/metas'); } catch (e) { setError((e as Error).message); }
  }

  const monthly = g ? perMonth(g.alvo, g.atual, g.prazo) : null;
  const done = !!g && g.atual >= g.alvo;
  // While the goal is being written, show what it takes to get there.
  const planAlvo = parseMoney(alvo);
  const planPrazo = parseDate(prazo);
  const already = id ? g?.atual ?? 0 : parseMoney(guardado) || 0;
  const plan = Number.isFinite(planAlvo) && planPrazo ? perMonth(planAlvo, already, planPrazo) : null;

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
              <Text size="sm" className="text-white/80">Você já guardou</Text>
              <Text className="text-3xl font-bold text-white">{brl(g.atual)}</Text>
              <HStack className="h-3 overflow-hidden rounded-full bg-white/20">
                <VStack className="h-3 rounded-full bg-white" style={{ width: `${Math.max(2, Math.min(100, (g.atual / g.alvo) * 100))}%` }} />
              </HStack>
              <Text size="sm" className="text-white/80">{done ? `Você juntou os ${brl(g.alvo)}.` : `Faltam ${brl(g.alvo - g.atual)} para ${brl(g.alvo)}.`}</Text>
              {g.tipo === 'reserva_emergencia' && monthCost > 0 && g.atual > 0 ? <Text size="sm" bold className="text-white">{coverText(g.atual / monthCost)}</Text> : null}
            </VStack>
            <HStack className="items-center gap-3 rounded-2xl border border-border bg-card p-5">
              <Buddy size={72} mood={done ? 'feliz' : 'moeda'} quiet />
              <Text className="min-w-0 flex-1 text-foreground">
                {done ? 'Meta alcançada! Parabéns!' : monthly ? `Guarde ${brl(monthly)} por mês para chegar lá até ${monthYear(g.prazo!)}.` : 'Sem prazo: guarde quanto e quando puder.'}
              </Text>
            </HStack>
            <FormCard title="Guardar ou tirar dinheiro">
              <Field label={inMoney('Valor')} value={aporte} onChangeText={setAporte} placeholder="0,00" keyboardType="decimal-pad" help="Muda só esta meta. O dinheiro da Carteira continua igual." />
              <HStack className="flex-wrap gap-2">
                {[...new Set([50, 100, 200, ...(monthly ? [Math.ceil(monthly)] : [])])].map(n => <Chip key={n} label={brl(n).replace(/[,.]00$/, '')} on={parseMoney(aporte) === n} onPress={() => setAporte(String(n))} />)}
              </HStack>
              <HStack className="gap-3">
                <Box className="flex-1"><PrimaryButton label="Guardar" onPress={() => move(1)} busy={deposit.isPending} /></Box>
                {g.atual > 0 ? <Box className="flex-1"><PrimaryButton variant="outline" label="Tirar" onPress={() => move(-1)} busy={deposit.isPending} /></Box> : null}
              </HStack>
            </FormCard>
          </>
        ) : null}

        <ErrorBox message={error} />

        {open ? (
          <>
            <FormCard>
              <Field label="Para que você quer juntar?" value={nome} onChangeText={setNome} placeholder="Ex.: Viagem de férias" maxLength={60} />
              {!id ? (
                <HStack className="flex-wrap gap-2">
                  {GOAL_IDEAS.map(i => <Chip key={i.nome} label={i.nome} on={nome === i.nome} onPress={() => { setNome(i.nome); setTipo(i.tipo); }} />)}
                </HStack>
              ) : null}
            </FormCard>
            <FormCard>
              <Field label={inMoney('Quanto você precisa?')} value={alvo} onChangeText={setAlvo} placeholder="0,00" keyboardType="decimal-pad" />
              {tipo === 'reserva_emergencia' && monthCost > 0 ? (
                <VStack className="gap-2">
                  <Text size="sm" className="text-muted-foreground">Você gasta perto de {brl(monthCost)} por mês. Para quantos meses quer guardar?</Text>
                  <HStack className="flex-wrap gap-2">
                    {[1, 3, 6].map(n => { const v = reserveTarget(monthCost, n); return <Chip key={n} label={`${n} ${n === 1 ? 'mês' : 'meses'}: ${brl(v).replace(/[,.]00$/, '')}`} on={parseMoney(alvo) === v} onPress={() => setAlvo(String(v))} />; })}
                  </HStack>
                </VStack>
              ) : null}
              {!id ? <Field label={inMoney('Já tem algum guardado?')} value={guardado} onChangeText={setGuardado} placeholder="0,00" keyboardType="decimal-pad" help="Se ainda não tem, deixe em branco." /> : null}
            </FormCard>
            <FormCard>
              <VStack className="gap-2">
                <Text size="sm" className="font-medium text-foreground">Até quando?</Text>
                <ChipPick allowNone={false} value={term} onChange={chooseTerm} options={[...TERMS]} />
              </VStack>
              {term === 'data' ? <Field label="Data" value={prazo} onChangeText={setPrazo} placeholder="dd/mm/aaaa" keyboardType="numbers-and-punctuation" /> : null}
              {plan && planPrazo ? (
                <Box className="rounded-xl bg-secondary px-4 py-3"><Text className="text-foreground">Guardando <Text bold className="text-foreground">{brl(plan)} por mês</Text>, você chega lá em {monthYear(planPrazo)}.</Text></Box>
              ) : null}
            </FormCard>
            {id ? <PrimaryButton label="Salvar alterações" onPress={submit} busy={save.isPending} /> : null}
            {id ? <DeleteButton label="Excluir meta" onConfirm={del} busy={remove.isPending} /> : null}
          </>
        ) : <PrimaryButton variant="outline" label="Editar meta" onPress={() => setOpen(true)} />}
      </VStack>
    </InnerScreen>
  );
}
