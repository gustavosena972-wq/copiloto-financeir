import { useLocalSearchParams } from 'expo-router';
import { CalendarDays, ChevronDown, ChevronUp, Landmark, Minus, Plus, Tag as TagIcon, Tags } from 'lucide-react-native';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard } from 'react-native';

import { Buddy } from '@/components/app/buddy';
import { Chip, ChipMulti, ChipPick, DeleteButton, ErrorBox, Field, FormCard, PrimaryButton } from '@/components/app/form';
import { IconTile, SegmentedTabs } from '@/components/app/kit';
import { goBack, InnerScreen } from '@/components/app/shell';
import { toast, toastUndo } from '@/components/app/toast';
import { MicButton } from '@/components/app/voice-button';
import { Box } from '@/components/ui/box';
import { HStack } from '@/components/ui/hstack';
import { Icon } from '@/components/ui/icon';
import { Input, InputField } from '@/components/ui/input';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { doneNotice, draftOf } from '@/lib/bank-notices';
import { ensureCategory } from '@/lib/categories';
import { afterExpense, limitsOf, NEAR } from '@/lib/limits';
import { formatDate, parseMoney } from '@/lib/create-rules';
import { type Filled, followUp } from '@/lib/follow-up';
import { learn, readNote } from '@/lib/quick-note';
import { useAccounts, useCategories, useMonthTxs, usePeople, useTags, useWrite, useYearTxs } from '@/lib/queries';
import { repo } from '@/lib/repo';
import { check, txSchema } from '@/lib/schemas';
import { spellOut } from '@/lib/spell-out';
import { brl, getCurrency } from '@/lib/stats';
import { useSpeech } from '@/lib/speech';
import { useToday } from '@/lib/today';
import type { TxInput } from '@/lib/types';

const isoToBr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const moneyText = (v: number) => v.toFixed(2).replace('.', ',');

// For who has nothing written yet: what people spend on almost every day comes first.
const EVERYDAY = [/^(super)?mercado/i, /^aliment/i, /^restaur/i, /^transporte$/i, /^combust/i, /^farm/i, /^lazer/i, /^compras/i];
const everyday = (name: string) => (EVERYDAY.findIndex(re => re.test(name)) + EVERYDAY.length + 1) % (EVERYDAY.length + 1);

function Label({ icon, children }: { icon: typeof CalendarDays; children: string }) {
  return (
    <HStack className="items-center gap-2">
      <Icon as={icon} size="sm" className="text-muted-foreground" />
      <Text size="sm" className="font-medium text-foreground">{children}</Text>
    </HStack>
  );
}

export default function TransactionForm() {
  const params = useLocalSearchParams<{ tipo?: string; id?: string; y?: string; m?: string; aviso?: string }>();
  const editing = !!params.id;
  const now = new Date();
  const monthQ = useMonthTxs(Number(params.y) || now.getFullYear(), Number(params.m) || now.getMonth() + 1);
  const existing = editing ? monthQ.data?.find(t => t.id === params.id) : undefined;
  const cats = useCategories();
  const tags = useTags();
  const accounts = useAccounts();
  const who = usePeople();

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
  const [note, setNote] = useState('');
  const [more, setMore] = useState(false); // installments, tags and note stay folded until needed
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(!editing);
  const [heard, setHeard] = useState('');
  const [denied, setDenied] = useState(false);
  const asked = useRef<Filled | null>(null); // how the form was when the character asked something
  const confirmed = useRef(false); // the person said it is right: saved when they stop speaking
  const [allCats, setAllCats] = useState(false);
  const before = useRef(kind); // the side chosen when the person started to speak
  const byHand = useRef(new Set<string>()); // what the person chose with a tap is only changed when the voice says it
  const today = useToday();
  const fromBank = useRef(false);
  const thisYear = useYearTxs(now.getFullYear());
  const lastYear = useYearTxs(now.getFullYear() - 1);
  const history = useMemo(() => [...(lastYear.data ?? []), ...(thisYear.data ?? [])], [lastYear.data, thisYear.data]);

  useEffect(() => {
    if (!existing || loaded) return;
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
  }, [existing, loaded]);

  // Opened to correct what a bank notice brought: starts filled, and the notice leaves the list once saved.
  useEffect(() => {
    const d = params.aviso && !fromBank.current ? draftOf(params.aviso) : null;
    if (!d) return;
    fromBank.current = true;
    ['kind', 'amount', 'title', 'date', 'category', 'account', 'status', 'installments'].forEach(f => byHand.current.add(f));
    setKind(d.kind); setAmountText(moneyText(d.amount)); setTitle(d.title); setDateText(isoToBr(d.date)); setCategoryId(d.categoryId);
    setAccountId(d.accountId); setStatus(d.status); setInstallments(d.installments); setMore(d.installments > 1);
  }, [params.aviso]);

  const save = useWrite(async (input: TxInput) => (editing ? repo().updateTx(params.id!, input) : repo().createTx(input)));
  const remove = useWrite(async () => repo().deleteTx(params.id!));

  // The ones in use come first; the rest wait behind "Ver todas".
  const kindCats = useMemo(() => {
    const uses = new Map<string, number>();
    for (const t of history) if (t.categoryId) uses.set(t.categoryId, (uses.get(t.categoryId) ?? 0) + 1);
    return (cats.data ?? []).filter(c => c.tipo === kind).sort((a, b) => (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0) || everyday(a.nome) - everyday(b.nome));
  }, [cats.data, kind, history]);
  const FEW = 8;
  const visibleCats = allCats || kindCats.length <= FEW + 2 ? kindCats : kindCats.filter((c, k) => k < FEW || c.id === categoryId);
  const amount = parseMoney(amountText);
  const yesterday = formatDate(new Date(now.getTime() - 864e5));
  const isoDate = /^\d\d\/(0\d|1[0-2])\/\d{4}$/.test(dateText) ? dateText.split('/').reverse().join('-') : null;
  const noun = kind === 'despesa' ? 'gasto' : 'entrada';
  const changeKind = (k: 'despesa' | 'receita') => {
    byHand.current.add('kind');
    byHand.current.delete('category');
    setKind(k); setNewCat(null);
    setCategoryId(editing ? null : learn(title, k, { cats: cats.data ?? [], history }).categoryId);
    if (k === 'receita') setInstallments(1);
  };

  /** "mercado 50 ontem" fills the form below. What the voice did not say stays as the person left it. */
  function hear(text: string) {
    setHeard(text); setError(null); setDenied(false);
    const list = accounts.data ?? [];
    confirmed.current = false;
    if (asked.current) { // an answer to what the character asked
      const a = followUp(text, asked.current, { cats: cats.data ?? [], accounts: list, history, today });
      if (a.is !== 'nova') {
        const f = a.is === 'mudou' ? a.now : asked.current;
        setKind(f.kind); setAmountText(f.amount ? moneyText(f.amount) : ''); setTitle(f.title); setDateText(f.date ? isoToBr(f.date) : formatDate(now)); setNewCat(null); setCategoryId(f.categoryId);
        setAccountId(f.accountId); setStatus(f.status); setInstallments(f.installments); if (f.installments > 1) setMore(true);
        confirmed.current = a.is === 'sim'; setDenied(a.is === 'nao');
        return;
      }
    }
    const n = readNote(text, { cats: cats.data ?? [], accounts: list, history, today });
    const side = n.kind ?? before.current;
    const free = (field: string, said: unknown) => !!said || !byHand.current.has(field);
    const category = side === n.kind ? n.categoryId : learn(n.title, side, { cats: cats.data ?? [], history }).categoryId;
    const account = side === 'receita' && list.find(a => a.id === n.accountId)?.tipo === 'cartao' ? null : n.accountId;
    setKind(side);
    if (free('amount', n.amount)) setAmountText(n.amount ? moneyText(n.amount) : '');
    if (free('title', n.title)) setTitle(n.title);
    if (free('date', n.date)) setDateText(n.date ? isoToBr(n.date) : formatDate(now));
    if (free('category', category) || side !== kind) { setNewCat(null); setCategoryId(category); }
    if (free('account', account)) setAccountId(account);
    if (free('status', n.status)) setStatus(n.status ?? 'pago');
    if (free('installments', n.installments > 1)) { setInstallments(side === 'despesa' ? n.installments : 1); if (n.installments > 1) setMore(true); }
  }
  const words = useMemo(() => [...(cats.data ?? []).map(c => c.nome), ...(accounts.data ?? []).map(a => a.nome)], [cats.data, accounts.data]);
  const voice = useSpeech(hear, words);
  function speak() {
    if (!voice.listening) { before.current = kind; confirmed.current = false; asked.current = heard ? { kind, amount: parseMoney(amountText) || null, title: title.trim(), date: isoDate, categoryId, accountId, status, installments } : null; setHeard(''); }
    Keyboard.dismiss();
    void voice.toggle();
  }

  // Written by the character after listening, because these fields are further down.
  const inAccount = accounts.data?.find(a => a.id === accountId);
  const understood = spellOut({
    kind, amount: parseMoney(amountText) || null, title, date: isoDate, today, installments, status,
    category: cats.data?.find(c => c.id === categoryId)?.nome ?? null, account: inAccount ? { name: inAccount.nome, card: inAccount.tipo === 'cartao' } : null,
  });

  /** Typing only the name also brings the category and the account used last time. */
  function typeTitle(text: string) {
    byHand.current.add('title'); setTitle(text); setHeard('');
    if (editing) return;
    const known = learn(text, kind, { cats: cats.data ?? [], history });
    if (!byHand.current.has('category') && newCat === null) setCategoryId(known.categoryId);
    if (!byHand.current.has('account')) pickAccount((accounts.data ?? []).some(a => a.id === known.accountId && a.ativa) ? known.accountId : null);
  }

  // A card purchase is owed until the bill is paid.
  const isCard = accounts.data?.find(a => a.id === accountId)?.tipo === 'cartao';
  function pickAccount(v: string | null) {
    setAccountId(v);
    const next = accounts.data?.find(a => a.id === v)?.tipo === 'cartao';
    if (!editing && next !== isCard && !byHand.current.has('status')) setStatus(next ? 'pendente' : 'pago');
  }

  /** When the category has a limit, saving says how the month stands against it. */
  async function limitText(category: string | null, date: string): Promise<{ text: string; near: boolean } | null> {
    const cat = kind === 'despesa' && cats.data?.find(c => c.id === category && c.limite);
    if (!cat) return null;
    const month = await repo().month(Number(date.slice(0, 4)), Number(date.slice(5, 7)));
    const l = limitsOf(month, [cat])[0];
    return { text: afterExpense(l), near: l.ratio >= NEAR };
  }

  async function submit() {
    setError(null);
    const catName = newCat?.trim() || cats.data?.find(c => c.id === categoryId)?.nome;
    const v = check(txSchema, { title: title.trim() || catName || '', amount: amountText, date: dateText, installments, note });
    if (!v.ok) { setError(v.error); return; }
    try {
      const category = newCat?.trim() ? await ensureCategory(newCat, kind) : categoryId;
      await save.mutateAsync({
        kind, title: v.data.title, amount: v.data.amount, date: v.data.date, status, categoryId: category, accountId, tagIds,
        installments: editing ? 1 : installments, note: v.data.note || null,
      });
      if (params.aviso) doneNotice(params.aviso);
      const said = editing ? 'Alteração salva' : `${kind === 'despesa' ? 'Gasto anotado' : 'Entrada anotada'}: ${brl(v.data.amount)}`;
      goBack('/lancamentos');
      const limit = await limitText(category, v.data.date).catch(() => null);
      toast(limit?.text ?? said, undefined, limit?.near);
    } catch (e) { setError((e as Error).message); }
  }
  async function del() {
    try { toastUndo(`${kind === 'despesa' ? 'Gasto apagado' : 'Entrada apagada'}`, await remove.mutateAsync(undefined)); goBack('/lancamentos'); } catch (e) { setError((e as Error).message); }
  }

  useEffect(() => {
    if (voice.listening || !confirmed.current) return;
    confirmed.current = false;
    void submit();
  });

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
                <InputField value={amountText} onChangeText={t => { byHand.current.add('amount'); setAmountText(t); }} placeholder="0,00" keyboardType="decimal-pad" aria-label="Valor" className={`min-w-0 px-0 ${amountText.length > 9 ? 'text-3xl' : 'text-4xl'} font-bold text-foreground`} />
              </Input>
            </HStack>
          </VStack>
          <Field label={kind === 'despesa' ? 'Com o que foi?' : 'De onde veio?'} value={title} onChangeText={typeTitle} placeholder={kind === 'despesa' ? 'Ex.: Mercado' : 'Ex.: Salário'} maxLength={160}
            help={editing ? undefined : voice.problem ?? (voice.listening ? 'Ouvindo... Diga, por exemplo: ' + (kind === 'despesa' ? '“mercado, 200 reais, hoje, em 2 vezes”' : '“salário, 2 mil reais, hoje”') : undefined)}
            end={editing ? null : <MicButton label={kind === 'despesa' ? 'Falar o gasto' : 'Falar a entrada'} listening={voice.listening} level={voice.level} onPress={speak} />} />
        </FormCard>

        {heard && !voice.listening && !editing ? (
          <HStack className="items-center gap-3">
            <Buddy size={56} mood="moeda" quiet />
            <Box className="min-w-0 flex-1 rounded-2xl rounded-bl-sm bg-highlight/10 px-4 py-3"><Text className="text-foreground">{denied ? 'O que eu corrijo? Diga só o que mudou.' : understood}</Text></Box>
          </HStack>
        ) : null}

        <FormCard>
          <VStack className="gap-2">
            <Label icon={CalendarDays}>{status === 'pago' ? 'Quando?' : kind === 'despesa' ? 'Vence quando?' : 'Vai receber quando?'}</Label>
            <HStack className="flex-wrap items-center gap-2">
              <ChipPick options={[{ key: formatDate(now), label: 'Hoje' }, { key: yesterday, label: 'Ontem' }]} value={dateText} onChange={v => { if (v) { byHand.current.add('date'); setDateText(v); } }} allowNone={false} />
              <Input className="h-10 min-w-[120px] flex-1 rounded-full">
                <InputField value={dateText} onChangeText={t => { byHand.current.add('date'); setDateText(t); }} placeholder="dd/mm/aaaa" keyboardType="numbers-and-punctuation" aria-label="Data" />
              </Input>
            </HStack>
          </VStack>
          <VStack className="gap-2">
            <Text size="sm" className="font-medium text-foreground">{kind === 'despesa' ? 'Já pagou?' : 'Já recebeu?'}</Text>
            <ChipPick allowNone={false} options={[...statusTabs]} value={status} onChange={v => { if (v) { byHand.current.add('status'); setStatus(v); } }} />
          </VStack>
        </FormCard>

        <FormCard>
          <Label icon={TagIcon}>Categoria</Label>
          <HStack className="flex-wrap gap-2">
            {visibleCats.map(c => <Chip key={c.id} label={c.nome} on={categoryId === c.id} onPress={() => { byHand.current.add('category'); setNewCat(null); setCategoryId(categoryId === c.id ? null : c.id); }} />)}
            {visibleCats.length < kindCats.length ? <Chip label="Ver todas" on={false} onPress={() => setAllCats(true)} /> : null}
            <Chip label={newCat === null ? '+ Nova' : 'Nova'} on={newCat !== null} onPress={() => { byHand.current.add('category'); setNewCat(n => (n === null ? '' : null)); setCategoryId(null); }} />
          </HStack>
          {newCat !== null ? <Field label="Nome da nova categoria" value={newCat} onChangeText={setNewCat} placeholder={kind === 'despesa' ? 'Ex.: Mercado' : 'Ex.: Vendas'} maxLength={40} /> : null}
          {(accounts.data ?? []).length ? (
            <>
              <Label icon={Landmark}>{kind === 'despesa' ? 'Pagou com' : 'Entrou em'}</Label>
              <ChipPick options={(accounts.data ?? []).filter(a => a.ativa && (kind === 'despesa' || a.tipo !== 'cartao')).map(a => ({ key: a.id, label: a.nome }))} value={accountId} onChange={v => { byHand.current.add('account'); pickAccount(v); }} />
            </>
          ) : null}
          {isCard ? <Text size="xs" className="text-muted-foreground">Compra no cartão fica “A pagar” e entra na fatura.</Text> : null}
        </FormCard>

        {existing && who.many ? <Text size="sm" className="px-1 text-muted-foreground">Quem anotou: {who.nameOf(existing.byId)}</Text> : null}
        {existing?.installment ? (
          <Text size="sm" className="px-1 text-muted-foreground">Parcela {existing.installment.n} de {existing.installment.total}. A alteração vale só para esta parcela.</Text>
        ) : null}

        <Pressable accessibilityRole="button" accessibilityState={{ expanded: more }} onPress={() => setMore(m => !m)}
          className="flex-row items-center justify-center gap-2 rounded-full h-12 hover:bg-secondary active:bg-secondary">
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
              <Pressable accessibilityLabel="Menos parcelas" onPress={() => { byHand.current.add('installments'); setInstallments(n => Math.max(1, n - 1)); }} className="hover:bg-border h-9 w-9 items-center justify-center rounded-full bg-card">
                <Icon as={Minus} size="sm" className="text-foreground" />
              </Pressable>
              <Text bold className="w-6 text-center text-foreground">{installments}</Text>
              <Pressable accessibilityLabel="Mais parcelas" onPress={() => { byHand.current.add('installments'); setInstallments(n => Math.min(30, n + 1)); }} className="hover:bg-border h-9 w-9 items-center justify-center rounded-full bg-card">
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
