import { useLocalSearchParams } from 'expo-router';
import { CalendarDays, ChevronDown, ChevronUp, Landmark, Minus, Plus, Tag as TagIcon, Tags } from 'lucide-react-native';
import React, { useEffect, useMemo, useState } from 'react';

import { Chip, ChipMulti, ChipPick, DeleteButton, ErrorBox, Field, FormCard, PrimaryButton, Switch } from '@/components/app/form';
import { IconTile, SegmentedTabs } from '@/components/app/kit';
import { goBack, InnerScreen } from '@/components/app/shell';
import { toast, toastUndo } from '@/components/app/toast';
import { HStack } from '@/components/ui/hstack';
import { Icon } from '@/components/ui/icon';
import { Input, InputField } from '@/components/ui/input';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { ensureCategory } from '@/lib/categories';
import { formatDate, parseMoney } from '@/lib/create-rules';
import { useAccounts, useCategories, useMembers, useMonthTxs, useSplit, useTags, useWrite } from '@/lib/queries';
import { repo } from '@/lib/repo';
import { check, txSchema } from '@/lib/schemas';
import { equalParts } from '@/lib/split';
import { brl, getCurrency } from '@/lib/stats';
import type { Split, TxInput } from '@/lib/types';

const isoToBr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const moneyText = (v: number) => v.toFixed(2).replace('.', ',');

function Label({ icon, children }: { icon: typeof CalendarDays; children: string }) {
  return (
    <HStack className="items-center gap-2">
      <Icon as={icon} size="sm" className="text-muted-foreground" />
      <Text size="sm" className="font-medium text-foreground">{children}</Text>
    </HStack>
  );
}

export default function TransactionForm() {
  const params = useLocalSearchParams<{ tipo?: string; id?: string; y?: string; m?: string }>();
  const editing = !!params.id;
  const now = new Date();
  const monthQ = useMonthTxs(Number(params.y) || now.getFullYear(), Number(params.m) || now.getMonth() + 1);
  const existing = editing ? monthQ.data?.find(t => t.id === params.id) : undefined;
  const cats = useCategories();
  const tags = useTags();
  const accounts = useAccounts();
  const members = useMembers();
  const savedSplit = useSplit(params.id);

  const [kind, setKind] = useState<'despesa' | 'receita'>(params.tipo === 'receita' ? 'receita' : 'despesa');
  const [amountText, setAmountText] = useState('');
  const [title, setTitle] = useState('');
  const [dateText, setDateText] = useState(formatDate(now));
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [newCat, setNewCat] = useState<string | null>(null); // name being typed, null when closed
  const [accountId, setAccountId] = useState<string | null>(null);
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [status, setStatus] = useState<'pago' | 'pendente'>('pago');
  const [installments, setInstallments] = useState(1);
  const [split, setSplit] = useState<Split | null>(null);
  const [note, setNote] = useState('');
  const [more, setMore] = useState(false); // installments, tags and note stay folded until needed
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(!editing);

  useEffect(() => {
    if (!existing || loaded || savedSplit.isLoading) return;
    setSplit(savedSplit.data ?? null);
    setKind(existing.kind === 'receita' ? 'receita' : 'despesa');
    setAmountText(moneyText(existing.amount));
    setTitle(existing.title);
    if (existing.date) setDateText(isoToBr(existing.date));
    setCategoryId(existing.categoryId);
    setAccountId(existing.accountId);
    setTagIds(existing.tagIds);
    setStatus(existing.status === 'pago' ? 'pago' : 'pendente');
    setNote(existing.note ?? '');
    setMore(!!existing.note || existing.tagIds.length > 0);
    setLoaded(true);
  }, [existing, loaded, savedSplit.isLoading, savedSplit.data]);

  const save = useWrite(async (input: TxInput) => (editing ? repo().updateTx(params.id!, input) : repo().createTx(input)));
  const remove = useWrite(async () => repo().deleteTx(params.id!));

  const visibleCats = useMemo(() => (cats.data ?? []).filter(c => (kind === 'receita' ? c.tipo === 'receita' : c.tipo === 'despesa')), [cats.data, kind]);
  const amount = parseMoney(amountText);
  const yesterday = formatDate(new Date(now.getTime() - 864e5));
  const noun = kind === 'despesa' ? 'gasto' : 'entrada';
  const changeKind = (k: 'despesa' | 'receita') => { setKind(k); setCategoryId(null); setNewCat(null); if (k === 'receita') setInstallments(1); };

  // A card purchase is owed until the bill is paid.
  const isCard = accounts.data?.find(a => a.id === accountId)?.tipo === 'cartao';
  // Only what the family sees can be split. Someone who left still shows on the entries they were part of.
  const people = members.data ?? [];
  const canSplit = kind === 'despesa' && (people.length > 1 || !!split) && !accounts.data?.find(a => a.id === accountId)?.particular;
  const sharing = canSplit ? split : null;
  const toggle = (id: string) => setSplit(s => s && ({ ...s, among: s.among.includes(id) ? s.among.filter(x => x !== id) : [...s.among, id] }));
  function pickAccount(v: string | null) {
    setAccountId(v);
    const next = accounts.data?.find(a => a.id === v)?.tipo === 'cartao';
    if (!editing && next !== isCard) setStatus(next ? 'pendente' : 'pago');
  }

  async function submit() {
    setError(null);
    const v = check(txSchema, { title, amount: amountText, date: dateText, installments, note });
    if (!v.ok) { setError(v.error); return; }
    if (sharing && !sharing.among.some(x => x !== sharing.paidBy)) { setError('Escolha com quem dividir este gasto.'); return; }
    try {
      const category = newCat?.trim() ? await ensureCategory(newCat, kind) : categoryId;
      await save.mutateAsync({
        kind, title: v.data.title, amount: v.data.amount, date: v.data.date, status, categoryId: category, accountId, tagIds,
        installments: editing ? 1 : installments, note: v.data.note || null, split: sharing,
      });
      toast(editing ? 'Alteração salva' : `${kind === 'despesa' ? 'Gasto anotado' : 'Entrada anotada'}: ${brl(v.data.amount)}`);
      goBack('/lancamentos');
    } catch (e) { setError((e as Error).message); }
  }
  async function del() {
    try { toastUndo(`${kind === 'despesa' ? 'Gasto apagado' : 'Entrada apagada'}`, await remove.mutateAsync(undefined)); goBack('/lancamentos'); } catch (e) { setError((e as Error).message); }
  }

  const statusTabs = [{ key: 'pago', label: 'Sim' }, { key: 'pendente', label: 'Ainda não' }] as const;

  return (
    <InnerScreen
      title={`${editing ? 'Editar' : 'Anotar'} ${noun}`}
      fallback="/lancamentos"
      loading={editing && !loaded && monthQ.isLoading}
      error={editing && !monthQ.isLoading && !existing ? new Error('Transação não encontrada.') : undefined}
      footer={<PrimaryButton label={editing ? 'Salvar alterações' : `Salvar ${noun}`} onPress={submit} busy={save.isPending} />}
    >
      <VStack className="gap-4">
        <SegmentedTabs options={[{ key: 'receita', label: 'Entrada' }, { key: 'despesa', label: 'Gasto' }] as const} value={kind} onChange={changeKind}
          tone={k => (k === 'despesa' ? 'text-destructive' : 'text-success')} />

        <FormCard>
          <VStack className="gap-1">
            <Text size="sm" className="font-medium text-foreground">Valor</Text>
            <HStack className="items-center gap-2 border-b border-border">
              <Text size="2xl" bold className="text-foreground">{getCurrency().symbol}</Text>
              <Input className="h-16 flex-1 border-0 bg-transparent px-0 shadow-none">
                <InputField value={amountText} onChangeText={setAmountText} placeholder="0,00" keyboardType="decimal-pad" autoFocus={!editing} aria-label="Valor" className={`min-w-0 px-0 ${amountText.length > 9 ? 'text-3xl' : 'text-4xl'} font-bold text-foreground`} />
              </Input>
            </HStack>
          </VStack>
          <Field label={kind === 'despesa' ? 'Com o que foi?' : 'De onde veio?'} value={title} onChangeText={setTitle} placeholder={kind === 'despesa' ? 'Ex.: Mercado' : 'Ex.: Salário'} maxLength={160} />
        </FormCard>

        <FormCard>
          <VStack className="gap-2">
            <Label icon={CalendarDays}>{status === 'pago' ? 'Quando?' : kind === 'despesa' ? 'Vence quando?' : 'Vai receber quando?'}</Label>
            <HStack className="flex-wrap items-center gap-2">
              <ChipPick options={[{ key: formatDate(now), label: 'Hoje' }, { key: yesterday, label: 'Ontem' }]} value={dateText} onChange={v => v && setDateText(v)} allowNone={false} />
              <Input className="h-10 w-36 rounded-full">
                <InputField value={dateText} onChangeText={setDateText} placeholder="dd/mm/aaaa" keyboardType="numbers-and-punctuation" aria-label="Data" />
              </Input>
            </HStack>
          </VStack>
          <VStack className="gap-2">
            <Text size="sm" className="font-medium text-foreground">{kind === 'despesa' ? 'Já pagou?' : 'Já recebeu?'}</Text>
            <ChipPick allowNone={false} options={[...statusTabs]} value={status} onChange={v => v && setStatus(v)} />
          </VStack>
        </FormCard>

        <FormCard>
          <Label icon={TagIcon}>Categoria</Label>
          <HStack className="flex-wrap gap-2">
            {visibleCats.map(c => <Chip key={c.id} label={c.nome} on={categoryId === c.id} onPress={() => { setNewCat(null); setCategoryId(categoryId === c.id ? null : c.id); }} />)}
            <Chip label={newCat === null ? '+ Nova' : 'Nova'} on={newCat !== null} onPress={() => { setNewCat(n => (n === null ? '' : null)); setCategoryId(null); }} />
          </HStack>
          {newCat !== null ? <Field label="Nome da nova categoria" value={newCat} onChangeText={setNewCat} placeholder={kind === 'despesa' ? 'Ex.: Mercado' : 'Ex.: Vendas'} maxLength={40} /> : null}
          {(accounts.data ?? []).length ? (
            <>
              <Label icon={Landmark}>{kind === 'despesa' ? 'Pagou com' : 'Entrou em'}</Label>
              <ChipPick options={(accounts.data ?? []).filter(a => a.ativa && (kind === 'despesa' || a.tipo !== 'cartao')).map(a => ({ key: a.id, label: a.nome }))} value={accountId} onChange={pickAccount} />
            </>
          ) : null}
          {isCard ? <Text size="xs" className="text-muted-foreground">Compra no cartão fica “A pagar” e entra na fatura.</Text> : null}
        </FormCard>

        {canSplit ? (
          <FormCard>
            <HStack className="items-center justify-between gap-3">
              <VStack className="flex-1">
                <Text bold className="text-foreground">Dividir com a família</Text>
                {!sharing ? <Text size="sm" className="text-muted-foreground">O Zelo soma quem deve para quem.</Text> : null}
              </VStack>
              <Switch on={!!sharing} label="Dividir com a família"
                onChange={on => setSplit(on ? { paidBy: (people.find(m => m.eu) ?? people[0]).id, among: people.map(m => m.id) } : null)} />
            </HStack>
            {sharing ? (
              <>
                <VStack className="gap-2">
                  <Text size="sm" className="font-medium text-foreground">Quem pagou?</Text>
                  <ChipPick allowNone={false} options={people.map(m => ({ key: m.id, label: m.nome }))} value={sharing.paidBy} onChange={v => v && setSplit({ ...sharing, paidBy: v })} />
                </VStack>
                <VStack className="gap-2">
                  <Text size="sm" className="font-medium text-foreground">Dividir entre</Text>
                  <HStack className="flex-wrap gap-2">
                    {people.map(m => <Chip key={m.id} label={m.nome} on={sharing.among.includes(m.id)} onPress={() => toggle(m.id)} />)}
                  </HStack>
                </VStack>
                {sharing.among.length && Number.isFinite(amount) && amount > 0 ? <Text size="sm" className="text-muted-foreground">{brl(equalParts(amount / installments, sharing.among)[0]?.amount ?? 0)} para cada{installments > 1 ? ' por parcela' : ''}.</Text> : null}
              </>
            ) : null}
          </FormCard>
        ) : null}

        {existing?.installment ? (
          <Text size="sm" className="px-1 text-muted-foreground">Parcela {existing.installment.n} de {existing.installment.total}. A alteração vale só para esta parcela.</Text>
        ) : null}

        <Pressable accessibilityRole="button" accessibilityState={{ expanded: more }} onPress={() => setMore(m => !m)}
          className="flex-row items-center justify-center gap-2 rounded-full py-3 hover:bg-secondary active:bg-secondary">
          <Text size="sm" bold className="text-foreground">{more ? 'Menos opções' : kind === 'despesa' && !editing ? 'Parcelar, tags e observação' : 'Tags e observação'}</Text>
          <Icon as={more ? ChevronUp : ChevronDown} size="sm" className="text-foreground" />
        </Pressable>
        {more ? (
          <VStack className="gap-4">
        {kind === 'despesa' && !editing ? (
          <HStack className="items-center gap-3 rounded-2xl border border-border bg-card p-5">
            <IconTile icon={CalendarDays} tone="brand" />
            <VStack className="flex-1">
              <Text size="sm" bold className="text-foreground">Parcelas</Text>
              <Text size="xs" className="text-muted-foreground">
                {installments > 1 && Number.isFinite(amount) && amount > 0 ? `${installments}x de ${brl(amount / installments)}` : 'À vista'}
              </Text>
            </VStack>
            <HStack className="items-center gap-2 rounded-full bg-muted p-1">
              <Pressable accessibilityLabel="Menos parcelas" onPress={() => setInstallments(n => Math.max(1, n - 1))} className="hover:bg-border h-9 w-9 items-center justify-center rounded-full bg-card">
                <Icon as={Minus} size="sm" className="text-foreground" />
              </Pressable>
              <Text bold className="w-6 text-center text-foreground">{installments}</Text>
              <Pressable accessibilityLabel="Mais parcelas" onPress={() => setInstallments(n => Math.min(30, n + 1))} className="hover:bg-border h-9 w-9 items-center justify-center rounded-full bg-card">
                <Icon as={Plus} size="sm" className="text-foreground" />
              </Pressable>
            </HStack>
          </HStack>
        ) : null}
            <FormCard>
          {(tags.data ?? []).length ? (
            <>
              <Label icon={Tags}>Tags</Label>
              <ChipMulti options={(tags.data ?? []).map(t => ({ key: t.id, label: `#${t.nome}` }))} value={tagIds} onChange={setTagIds} />
            </>
          ) : null}
              <Field label="Observação (opcional)" value={note} onChangeText={setNote} placeholder="Algo para lembrar depois" maxLength={500} />
            </FormCard>
          </VStack>
        ) : null}

        <ErrorBox message={error} />
        {editing ? <DeleteButton label={`Excluir ${noun}`} onConfirm={del} busy={remove.isPending} /> : null}
      </VStack>
    </InnerScreen>
  );
}
