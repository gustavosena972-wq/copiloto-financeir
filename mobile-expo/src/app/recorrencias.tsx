import { Repeat } from 'lucide-react-native';
import React, { useState } from 'react';

import { ChipPick, DeleteButton, ErrorBox, Field, FormCard, Notice, PrimaryButton, Switch } from '@/components/app/form';
import { EmptyState, SegmentedTabs } from '@/components/app/kit';
import { InnerScreen } from '@/components/app/shell';
import { LINK } from '@/components/app/touch';
import { HStack } from '@/components/ui/hstack';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { writeFixed } from '@/lib/fixed-bills';
import { fixedStart } from '@/lib/fixed-rules';
import { useAccounts, useCategories, useRecurrences, useWrite } from '@/lib/queries';
import { repo } from '@/lib/repo';
import { check, recurrenceSchema } from '@/lib/schemas';
import { brl, isoToday, inMoney } from '@/lib/stats';
import type { Frequency, Recurrence, RecurrenceInput } from '@/lib/types';

const FREQ: Record<Frequency, string> = { mensal: 'Todo mês', bimestral: 'A cada 2 meses', trimestral: 'A cada 3 meses', semestral: 'A cada 6 meses', anual: 'Todo ano' };

export default function Recurrences() {
  const list = useRecurrences();
  const cats = useCategories();
  const accounts = useAccounts();
  const [editing, setEditing] = useState<Recurrence | 'new' | null>(null);
  const [tipo, setTipo] = useState<'despesa' | 'receita'>('despesa');
  const [descricao, setDescricao] = useState('');
  const [valor, setValor] = useState('');
  const [dia, setDia] = useState('5');
  const [freq, setFreq] = useState<Frequency>('mensal');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const save = useWrite(async (r: RecurrenceInput) => {
    await repo().saveRecurrence(r);
    const [y, m] = isoToday().split('-').map(Number);
    if (r.ativa && !r.id && r.dataInicio <= isoToday()) await writeFixed(y, m);
  });
  const toggle = useWrite(({ id, on }: { id: string; on: boolean }) => repo().toggleRecurrence(id, on));
  const remove = useWrite((id: string) => repo().deleteRecurrence(id));

  const open = (r: Recurrence | 'new') => {
    setError(null); setMsg(null); setEditing(r);
    if (r === 'new') { setTipo('despesa'); setDescricao(''); setValor(''); setDia('5'); setFreq('mensal'); setCategoryId(null); setAccountId(null); return; }
    setTipo(r.tipo); setDescricao(r.descricao); setValor(r.valor.toFixed(2).replace('.', ',')); setDia(String(r.diaMes));
    setFreq(r.frequencia); setCategoryId(r.categoryId); setAccountId(r.accountId);
  };

  async function submit() {
    setError(null);
    const v = check(recurrenceSchema, { descricao, valor, diaMes: dia });
    if (!v.ok) { setError(v.error); return; }
    const cur = editing && editing !== 'new' ? editing : null;
    const start = cur?.dataInicio ?? fixedStart(v.data.diaMes, isoToday());
    try {
      await save.mutateAsync({
        id: cur?.id, tipo, descricao: v.data.descricao, valor: v.data.valor, diaMes: v.data.diaMes, frequencia: freq,
        categoryId, accountId, dataInicio: start, ativa: cur?.ativa ?? true,
      });
      setEditing(null); setMsg(cur ? 'Conta fixa salva. A mudança vale a partir do próximo mês.' : start > isoToday() ? 'Conta fixa salva. Ela começa no próximo mês, porque o dia já passou.' : 'Conta fixa salva e já anotada neste mês.');
    } catch (e) { setError((e as Error).message); }
  }

  if (editing) {
    return (
      <InnerScreen title={editing === 'new' ? 'Nova conta fixa' : 'Editar conta fixa'} fallback="/mais"
        footer={<PrimaryButton label="Salvar" onPress={submit} busy={save.isPending} />}>
        <VStack className="gap-4">
          <SegmentedTabs options={[{ key: 'receita', label: 'Entrada' }, { key: 'despesa', label: 'Gasto' }] as const} value={tipo} onChange={v => { setTipo(v); setCategoryId(null); }} />
          <FormCard>
            <Field label="Descrição" value={descricao} onChangeText={setDescricao} placeholder="Ex.: Aluguel, Netflix, Salário" maxLength={160} />
            <HStack className="gap-3">
              <VStack className="flex-1"><Field label={inMoney('Valor')} value={valor} onChangeText={setValor} placeholder="0,00" keyboardType="decimal-pad" /></VStack>
              <VStack className="w-28"><Field label="Dia do mês" value={dia} onChangeText={setDia} keyboardType="number-pad" maxLength={2} /></VStack>
            </HStack>
            <VStack className="gap-2">
              <Text size="sm" className="font-medium text-foreground">Repetição</Text>
              <ChipPick allowNone={false} value={freq} onChange={v => v && setFreq(v)} options={(Object.keys(FREQ) as Frequency[]).map(k => ({ key: k, label: FREQ[k] }))} />
            </VStack>
          </FormCard>
          <FormCard>
            <Text size="sm" className="font-medium text-foreground">Categoria</Text>
            <ChipPick value={categoryId} onChange={setCategoryId} options={(cats.data ?? []).filter(c => c.tipo === tipo).map(c => ({ key: c.id, label: c.nome }))} />
            {(accounts.data ?? []).length ? (
              <>
                <Text size="sm" className="font-medium text-foreground">Conta ou cartão</Text>
                <ChipPick value={accountId} onChange={setAccountId} options={(accounts.data ?? []).filter(a => a.ativa).map(a => ({ key: a.id, label: a.nome }))} />
              </>
            ) : null}
          </FormCard>
          <ErrorBox message={error} />
          {editing !== 'new' ? (
            <DeleteButton label="Excluir conta fixa" onConfirm={async () => {
              try { await remove.mutateAsync(editing.id); setEditing(null); } catch (e) { setError((e as Error).message); }
            }} busy={remove.isPending} />
          ) : null}
          <Pressable onPress={() => setEditing(null)} className={`${LINK} items-center py-2`}><Text size="sm" className="text-muted-foreground">Cancelar</Text></Pressable>
        </VStack>
      </InnerScreen>
    );
  }

  const items = list.data ?? [];
  const monthly = items.filter(r => r.ativa && r.tipo === 'despesa' && r.frequencia === 'mensal').reduce((a, r) => a + r.valor, 0);

  return (
    <InnerScreen title="Contas fixas" fallback="/mais" loading={list.isLoading} error={list.error}
      footer={<PrimaryButton label="Adicionar conta fixa" onPress={() => open('new')} />}>
      <VStack className="gap-6">
        {items.length ? (
          <VStack className="gap-3 rounded-3xl bg-primary p-5">
            <Text size="sm" className="text-white/80">Seus gastos fixos por mês</Text>
            <Text className="text-3xl font-bold text-white">{brl(monthly)}</Text>
            <Text size="sm" className="text-white/80">O Zelo anota todas sozinho no começo de cada mês.</Text>
          </VStack>
        ) : null}
        <Notice message={msg} />
        <ErrorBox message={error} />
        {items.length ? items.map(r => (
          <HStack key={r.id} className="items-center gap-3 rounded-2xl border border-border bg-card p-5">
            <Pressable className={`${LINK} flex-1`} onPress={() => open(r)}>
              <Text bold className={r.ativa ? 'text-foreground' : 'text-muted-foreground'}>{r.descricao}</Text>
              <Text size="xs" className="text-muted-foreground">{FREQ[r.frequencia]} · dia {r.diaMes}</Text>
              <Text size="sm" bold className={r.tipo === 'receita' ? 'text-success' : 'text-foreground'}>{r.tipo === 'receita' ? '+ ' : ''}{brl(r.valor)}</Text>
            </Pressable>
            <Switch on={r.ativa} onChange={on => toggle.mutate({ id: r.id, on })} label={`${r.descricao} ativa`} />
          </HStack>
        )) : <EmptyState icon={Repeat} buddy="moeda" title="O que se repete todo mês?" help="Aluguel, internet, salário. Você cadastra uma vez e o Zelo anota todo mês." />}
      </VStack>
    </InnerScreen>
  );
}
