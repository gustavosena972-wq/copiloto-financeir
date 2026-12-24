// One notice at a time: what the bank said, the question, and what will be written down.
import { router } from 'expo-router';
import { Landmark } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';

import { Buddy } from '@/components/app/buddy';
import { ErrorBox, FormCard, PrimaryButton, Switch } from '@/components/app/form';
import { EmptyState } from '@/components/app/kit';
import { goBack, InnerScreen } from '@/components/app/shell';
import { toast, toastUndo } from '@/components/app/toast';
import { LINK } from '@/components/app/touch';
import { Box } from '@/components/ui/box';
import { HStack } from '@/components/ui/hstack';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { alreadyThere, type Answer, choices, entryOf, firstAnswer, type Item, nameKey, refunded } from '@/lib/bank-inbox';
import { setDraft, useBankNotices, useNoticeContext } from '@/lib/bank-notices';
import { refreshNotices, rememberAnswer, removeNotices } from '@/lib/bank-source';
import { useWrite } from '@/lib/queries';
import { repo } from '@/lib/repo';
import { brl, dayLabel, isoOf } from '@/lib/stats';
import type { TxInput } from '@/lib/types';

type Act = { label: string; run: () => Promise<unknown> | void };

export default function NoticesScreen() {
  const { items, known } = useBankNotices();
  const ctx = useNoticeContext();
  useEffect(() => { void refreshNotices(); }, []);
  const item = items[0];
  if (!item || !ctx) {
    return (
      <InnerScreen title="Avisos do banco" fallback="/inicio" loading={!ctx && !!item} footer={item ? undefined : <PrimaryButton label="Voltar" onPress={() => goBack('/inicio')} />}>
        <EmptyState icon={Landmark} buddy="moeda" title="Tudo respondido" help="Quando o banco avisar de novo, eu te pergunto." />
      </InnerScreen>
    );
  }
  const name = nameKey(item);
  return <One key={item.id} item={item} left={items.length} before={name ? known[name] : undefined} ctx={ctx} />;
}

function One({ item, left, before, ctx }: { item: Item; left: number; before?: { answer: Answer; direct: boolean }; ctx: NonNullable<ReturnType<typeof useNoticeContext>> }) {
  const [answer, setAnswer] = useState<Answer | null>(() => firstAnswer(item, before?.answer));
  const [direct, setDirect] = useState(!!before?.direct);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = useWrite((i: TxInput) => repo().createTx(i));
  const pay = useWrite((id: string) => repo().setPaid([id], true));
  const erase = useWrite((id: string) => repo().deleteTx(id));

  const options = choices(item);
  const name = nameKey(item);
  const entry = entryOf(item, answer, ctx);
  const there = entry ? alreadyThere(entry, item, ctx.history) : null;
  const back = refunded(item, ctx.history);
  const cards = ctx.accounts.filter(a => a.ativa && a.tipo === 'cartao');
  const day = (iso: string) => dayLabel(iso).toLowerCase().replace(/^(hoje|ontem|amanhã),.*/, '$1');

  const drop = () => { if (name && answer) rememberAnswer(name, answer, direct && !!entry); removeNotices([item.id]); };
  async function act(run: Act['run']) {
    setError(null); setBusy(true);
    try { await run(); } catch (e) { setError((e as Error).message); setBusy(false); }
  }
  const write: Act = {
    label: 'Pode anotar',
    run: async () => { await save.mutateAsync(entry!); toast(`${entry!.kind === 'despesa' ? 'Gasto anotado' : 'Entrada anotada'}: ${brl(entry!.amount)}`); drop(); },
  };

  let ask = ''; let yes: Act | null = null; let no: Act = { label: 'Não anotar', run: () => removeNotices([item.id]) };
  if (item.kind === 'fatura') {
    ask = `Você pagou ${brl(item.amount)} de fatura. As compras já estão anotadas uma por uma. Quer marcar a fatura como paga?`;
    yes = { label: 'Ver a fatura', run: () => { removeNotices([item.id]); router.replace((cards.length === 1 ? { pathname: '/conta', params: { id: cards[0].id } } : '/contas') as never); } };
    no = { ...no, label: 'Agora não' };
  } else if (back) {
    ask = `O banco devolveu esta compra: ${back.title}, ${day(back.date!)}. Posso apagar ela do app?`;
    yes = { label: 'Pode apagar', run: async () => { toastUndo('Compra apagada', await erase.mutateAsync(back.id)); drop(); } };
    no = { ...no, label: 'Deixar como está' };
  } else if (answer === 'meu') {
    ask = 'Dinheiro seu mudando de lugar não é gasto nem ganho. Não vou anotar.';
    yes = { label: 'Certo', run: drop };
  } else if (entry && there && there.status !== 'pago' && !there.card && entry.status === 'pago') {
    ask = `Isto já está no app, em aberto: ${there.title}, ${day(there.date!)}. Posso marcar como ${entry.kind === 'despesa' ? 'pago' : 'recebido'}?`;
    yes = { label: 'Pode marcar', run: async () => { await pay.mutateAsync(there.id); toast('Pronto, marquei'); drop(); } };
    no = { ...write, label: 'É outro, anotar' };
  } else if (entry && there) {
    ask = `Parece que você já anotou: ${there.title}, ${day(there.date!)}. É o mesmo?`;
    yes = { label: 'É o mesmo', run: drop };
    no = { ...write, label: 'É outro, anotar' };
  } else if (entry) {
    ask = item.kind === 'pagar' ? 'Posso anotar como conta a pagar?' : item.kind === 'receber' ? 'Posso anotar como dinheiro a receber?' : 'Posso anotar assim?';
    yes = write;
  }
  const shown = entry && !back && !there;
  const at = new Date(item.at);
  const details = entry ? [
    entry.installments > 1 ? `em ${entry.installments}x` : null,
    entry.status === 'pendente' && item.kind !== 'gasto' && item.kind !== 'duvida' ? `para ${day(entry.date)}` : day(entry.date),
    ctx.cats.find(c => c.id === entry.categoryId)?.nome,
    ctx.accounts.find(a => a.id === entry.accountId)?.nome,
  ].filter(Boolean).join(', ') : '';

  return (
    <InnerScreen
      title="Avisos do banco" fallback="/inicio"
      right={left > 1 ? <Text size="sm" className="text-muted-foreground">Faltam {left}</Text> : undefined}
      footer={(
        <HStack className="gap-3">
          {yes?.run === drop && answer === 'meu' ? null : <Box className="flex-1"><PrimaryButton variant="outline" label={no.label} onPress={() => { if (!busy) void act(no.run); }} /></Box>}
          {yes ? <Box className="flex-1"><PrimaryButton label={yes.label} busy={busy} onPress={() => { void act(yes!.run); }} /></Box> : null}
        </HStack>
      )}
    >
      <VStack className="gap-4">
        <FormCard>
          <VStack className="gap-1">
            <Text size="sm" className="text-muted-foreground">{item.bank}, {day(isoOf(at))} às {String(at.getHours()).padStart(2, '0')}:{String(at.getMinutes()).padStart(2, '0')}</Text>
            <Text className="text-foreground">{item.text.split('\n').pop()}</Text>
          </VStack>
        </FormCard>

        {options.length ? (
          <FormCard title="O que foi?">
            <HStack className="flex-wrap justify-between gap-y-2">
              {options.map((o, k) => {
                const mine = answer === o.key;
                return (
                  <Pressable key={o.key} accessibilityRole="radio" accessibilityState={{ checked: mine }} onPress={() => { setAnswer(o.key); setError(null); }}
                    className={`h-12 ${options.length % 2 && k === options.length - 1 ? 'w-full' : 'w-[48.5%]'} items-center justify-center rounded-full border ${mine ? 'border-highlight bg-highlight/10' : 'border-border bg-card hover:bg-secondary active:bg-secondary'}`}>
                    <Text size="sm" numberOfLines={1} className={mine ? 'font-medium text-highlight' : 'text-foreground'}>{o.label}</Text>
                  </Pressable>
                );
              })}
            </HStack>
          </FormCard>
        ) : null}

        {ask ? (
          <HStack className="items-center gap-3">
            <Buddy size={56} mood="moeda" quiet />
            <Box className="min-w-0 flex-1 rounded-2xl rounded-bl-sm bg-highlight/10 px-4 py-3"><Text className="text-foreground">{ask}</Text></Box>
          </HStack>
        ) : null}

        {shown ? (
          <FormCard>
            <VStack className="gap-1">
              <Text bold className="text-foreground">{entry.title}</Text>
              <Text size="2xl" bold className={entry.kind === 'despesa' ? 'text-destructive' : 'text-success'}>{entry.kind === 'despesa' ? '-' : '+'} {brl(entry.amount)}</Text>
              <Text size="sm" className="text-muted-foreground">{details.replace(/^./, c => c.toUpperCase())}</Text>
            </VStack>
            <Pressable accessibilityRole="button" onPress={() => { setDraft(item.id, entry); router.push({ pathname: '/transacao', params: { tipo: entry.kind, aviso: item.id } } as never); }} className={`${LINK} self-start py-1`}>
              <Text bold className="text-highlight">Corrigir</Text>
            </Pressable>
            {name ? (
              <HStack className="items-center gap-3 border-t border-border pt-4">
                <VStack className="min-w-0 flex-1">
                  <Text className="text-foreground">Da próxima vez, anotar direto</Text>
                  <Text size="sm" className="text-muted-foreground">Só para {item.who}</Text>
                </VStack>
                <Switch on={direct} onChange={setDirect} label={`Anotar direto ${item.who}`} />
              </HStack>
            ) : null}
          </FormCard>
        ) : null}
        <ErrorBox message={error} />
      </VStack>
    </InnerScreen>
  );
}
