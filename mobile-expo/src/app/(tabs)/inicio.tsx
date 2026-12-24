import { router } from 'expo-router';
import { ArrowDownRight, ArrowUpRight, CalendarClock, CreditCard, Landmark, PieChart, ChevronRight } from 'lucide-react-native';
import { useWindowDimensions } from 'react-native';
import React, { useEffect, useMemo, useRef, useState } from 'react';

import { CategoryDonut, MonthBars } from '@/components/app/charts';
import { useNarrow } from '@/components/app/grid';
import { Buddy } from '@/components/app/buddy';
import { Bar, PrimaryButton } from '@/components/app/form';
import { EmptyState, IconTile, ListItem, MonthPill, Today, Section } from '@/components/app/kit';
import { ProfileButton, TabScreen } from '@/components/app/shell';
import { ROW, CARD, LINK } from '@/components/app/touch';
import { Box } from '@/components/ui/box';
import { Heading } from '@/components/ui/heading';
import { HStack } from '@/components/ui/hstack';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { useBankNotices } from '@/lib/bank-notices';
import { syncOnOpen } from '@/lib/billing';
import { isDemo } from '@/lib/mode';
import { usePeriod } from '@/lib/period';
import { askPermission } from '@/lib/notify';
import { savePrefs, usePrefs } from '@/lib/reminder-prefs';
import { limitsOf, limitText } from '@/lib/limits';
import { focus, type Tip } from '@/lib/advisor';
import { readReply } from '@/lib/reply';
import { repo } from '@/lib/repo';
import { signal } from '@/lib/signal';
import { useSpeech } from '@/lib/speech';
import { toast, toastUndo } from '@/components/app/toast';
import { MicButton } from '@/components/app/voice-button';
import { usePromo, useZelo } from '@/lib/zelo';
import { queryClient, useAccess, useCategories, useGoals, useMonthsTxs, useProfile, useWrite } from '@/lib/queries';
import { brl, byCategory, byMonth, isoOf, lastMonths, MONTHS, monthTips, shiftMonth, shortDate, type ToPay, toPayList, totals } from '@/lib/stats';

type CanSpend = { total: number; perDay: number; daysLeft: number; lastDay: number };
function Hero({ month, balance, income, expenses, spend }: { month: string; balance: number; income: number; expenses: number; spend: CanSpend | null }) {
  const narrow = useNarrow();
  const tight = useWindowDimensions().width < 376; // no room for the arrows beside the values
  return (
    <VStack className="gap-5 overflow-hidden rounded-3xl bg-primary p-5">
      <Box className="absolute -right-10 -top-12 h-44 w-44 rounded-full bg-white/10" />
      <VStack className="gap-1">
        <Text size="sm" className="text-white/80">Saldo de {month}</Text>
        <Text className="text-4xl font-bold text-white">{brl(balance)}</Text>
      </VStack>
      <HStack className="gap-3">
        {[{ l: 'Entradas', v: income, i: ArrowUpRight }, { l: 'Saídas', v: expenses, i: ArrowDownRight }].map(x => (
          <HStack key={x.l} className="flex-1 items-center gap-2 rounded-2xl bg-white/15 px-3 py-3">
            {tight ? null : <Box className="h-8 w-8 items-center justify-center rounded-full bg-white/20"><Icon as={x.i} size="sm" className="text-white" /></Box>}
            <VStack className="shrink">
              <Text size="xs" className="text-white/80">{x.l}</Text>
              <Text size="sm" bold className="text-white" numberOfLines={1}>{brl(x.v)}</Text>
            </VStack>
          </HStack>
        ))}
      </HStack>
      {spend ? (
        <HStack className={`justify-between gap-3 border-t border-white/20 pt-4 ${narrow ? 'flex-col' : 'items-end'}`}>
          <VStack className="min-w-0 shrink">
            <Text size="sm" className="text-white/80">Ainda dá para gastar</Text>
            <Text size="xl" bold className="text-white">{brl(spend.total)}</Text>
          </VStack>
          {spend.total > 0 && spend.daysLeft > 1 ? (
            <VStack className={narrow ? '' : 'items-end'}>
              <Text size="sm" className="text-white/80">Por dia, até dia {spend.lastDay}</Text>
              <Text size="xl" bold className="text-white">{brl(spend.perDay)}</Text>
            </VStack>
          ) : null}
        </HStack>
      ) : null}
    </VStack>
  );
}

/** The character says one thing at a time. When it asks, the answer is given right there; otherwise a tap brings the next line. */
const later = signal<string[]>([]); // answered "not yet": not asked again until the app is opened anew
function ZeloSays({ tips: all }: { tips: Tip[] }) {
  const narrow = useNarrow();
  const waiting = later.use();
  const [n, setN] = useState(0);
  const tips = all.filter(t => !t.bill || !waiting.includes(t.bill));
  const pay = useWrite((id: string) => repo().setPaid([id], true));
  const tip = tips[n % (tips.length || 1)];
  const answer = (paid: boolean) => {
    const id = tip?.bill;
    if (!id || pay.isPending) return;
    setN(0);
    if (!paid) { later.set([...later.get(), id]); return; }
    pay.mutateAsync(id).then(() => toastUndo('Conta marcada como paga', () => repo().setPaid([id], false)), (e: Error) => toast(e.message, undefined, true));
  };
  const heard = useRef('');
  const voice = useSpeech(t => { heard.current = t; }, ['já paguei', 'ainda não', 'sim', 'não'], 'já|já paguei');
  const was = useRef(false);
  useEffect(() => {
    const ended = was.current && !voice.listening;
    was.current = voice.listening;
    if (!ended || !heard.current) return;
    const { say } = readReply(heard.current, null);
    heard.current = '';
    if (say === 'sim' || say === 'nao') answer(say === 'sim'); else toast('Não entendi. Diga “já paguei” ou “ainda não”.', undefined, true);
  });
  useEffect(() => { if (voice.problem) toast(voice.problem, undefined, true); }, [voice.problem]);
  if (!tip) return null;
  const next = () => setN(k => k + 1);
  const go = tip.go && tip.key !== 'vence' ? tip.go : null; // the next bills are in the card below
  const choice = 'h-11 min-w-0 flex-1 items-center justify-center rounded-full border border-highlight/40 bg-card hover:opacity-80 active:opacity-70';
  return (
    <HStack className="items-center gap-3">
      <Buddy size={narrow ? 56 : 88} mood="moeda" quiet onPoke={tip.bill ? undefined : next} />
      <VStack className="min-w-0 flex-1 rounded-2xl rounded-bl-sm bg-highlight/10">
        {tip.bill ? (
          <VStack className="gap-3 px-4 py-3">
            <Text className="text-foreground">{voice.listening ? 'Ouvindo...' : tip.text}</Text>
            <HStack className="items-center gap-2">
              <Pressable accessibilityRole="button" onPress={() => answer(true)} className={choice}><Text size="sm" bold className="text-highlight" numberOfLines={1}>Já paguei</Text></Pressable>
              <Pressable accessibilityRole="button" onPress={() => answer(false)} className={choice}><Text size="sm" className="text-foreground" numberOfLines={1}>Ainda não</Text></Pressable>
              {narrow ? null : <Box className="-mr-[5px]"><MicButton label="Falar a resposta" listening={voice.listening} level={voice.level} onPress={() => { heard.current = ''; void voice.toggle(); }} /></Box>}
            </HStack>
          </VStack>
        ) : (
          <Pressable accessibilityRole="button" accessibilityHint="Mostra a próxima fala" onPress={next} className={`min-h-[72px] justify-center rounded-2xl px-4 pt-3 hover:opacity-80 active:opacity-70 ${go ? 'pb-1' : 'pb-3'}`}>
            <Text className="text-foreground">{tip.text}</Text>
            {tips.length > 1 && !narrow ? <HStack className="mt-3 gap-1.5">{tips.map((t, k) => <Box key={t.key} className={`h-1.5 rounded-full ${k === n % tips.length ? 'w-4 bg-highlight' : 'w-1.5 bg-highlight/25'}`} />)}</HStack> : null}
          </Pressable>
        )}
        {go ? <Pressable accessibilityRole="button" onPress={() => router.push(go.href as never)} className="min-h-[44px] justify-center px-4 hover:opacity-70 active:opacity-70"><Text bold className="text-highlight">{go.label}</Text></Pressable> : null}
      </VStack>
    </HStack>
  );
}

/** What is still open this month: the two sums, the next bills and, last, the way to all of them. */
function OpenCard({ toPay, toReceive, upcoming }: { toPay: number; toReceive: number; upcoming: ToPay[] }) {
  const narrow = useNarrow();
  if (!toPay && !toReceive && !upcoming.length) return null;
  return (
    <Section title="Falta neste mês">
      <HStack className="gap-3">
        {[{ l: 'A receber', v: toReceive }, { l: 'A pagar', v: toPay }].map(x => (
          <VStack key={x.l} className={`min-w-0 flex-1 rounded-2xl bg-secondary py-3 ${narrow ? 'px-3' : 'px-4'}`}>
            <Text size="sm" className="text-muted-foreground">{x.l}</Text>
            <Text bold size={narrow ? 'sm' : 'lg'} className="text-foreground" numberOfLines={1} adjustsFontSizeToFit>{brl(x.v)}</Text>
          </VStack>
        ))}
      </HStack>
      {upcoming.length ? (
        <VStack>
          {upcoming.map((b, k) => {
            const { late, card, tx } = b;
            return (
              <Pressable key={b.key} accessibilityRole="button" className={ROW}
                onPress={() => router.push((card ? { pathname: '/conta', params: { id: card.id, y: String(card.year), m: String(card.month) } } : { pathname: '/transacao', params: { id: tx.id, y: String(tx.year), m: String(tx.month) } }) as never)}>
                <ListItem
                  divider={k > 0}
                  media={<IconTile icon={card ? CreditCard : CalendarClock} tone="out" />}
                  title={b.title}
                  description={`${late ? 'Venceu' : 'Vence'} em ${shortDate(b.date)}`}
                  trailing={<Text bold className={late ? 'text-destructive' : 'text-foreground'}>{brl(b.amount)}</Text>}
                />
              </Pressable>
            );
          })}
        </VStack>
      ) : null}
      {toPay > 0 ? <PrimaryButton label="Ver contas a pagar" onPress={() => router.navigate({ pathname: '/lancamentos', params: { ver: 'apagar' } })} /> : null}
    </Section>
  );
}

/** Only there while a notice from the bank waits for an answer. */
function BankNotices() {
  const n = useBankNotices().items.length;
  if (!n) return null;
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push('/avisos' as never)} className={CARD}>
      <HStack className="items-center gap-3 rounded-2xl border border-border bg-card p-5">
        <IconTile icon={Landmark} tone="brand" />
        <VStack className="min-w-0 flex-1">
          <Text bold className="text-foreground">{n === 1 ? 'Chegou 1 aviso do banco' : `Chegaram ${n} avisos do banco`}</Text>
          <Text size="sm" className="text-muted-foreground">Me conta o que foi?</Text>
        </VStack>
        <Icon as={ChevronRight} size="md" className="text-muted-foreground" />
      </HStack>
    </Pressable>
  );
}

/** Offered once, after the first expense: turning reminders on is the person's choice. */
function ReminderOffer() {
  const prefs = usePrefs();
  if (!prefs || prefs.asked) return null;
  const yes = async () => { const p = await askPermission(); savePrefs({ asked: true, on: p === 'granted' }); if (p === 'granted') toast('Lembretes ligados'); };
  return (
    <VStack className="gap-3 rounded-2xl border border-border bg-card p-5">
      <Text bold className="text-foreground">Quer que eu te lembre das contas?</Text>
      <Text className="text-muted-foreground">Aviso no celular um dia antes e no dia. Você muda isso quando quiser.</Text>
      <HStack className="gap-3">
        <Box className="flex-1"><PrimaryButton variant="outline" label="Agora não" onPress={() => savePrefs({ asked: true })} /></Box>
        <Box className="flex-1"><PrimaryButton label="Quero" onPress={yes} /></Box>
      </HStack>
    </VStack>
  );
}

/** First use: what comes in, then what goes out. Nothing else to decide. */
function FirstStep({ step }: { step: 'receita' | 'despesa' }) {
  const income = step === 'receita';
  return (
    <VStack className="items-center gap-4 rounded-2xl border border-border bg-card px-5 py-6">
      <Buddy size={104} mood={income ? 'oi' : 'moeda'} />
      <VStack className="items-center gap-1">
        <Heading size="lg" className="text-center text-foreground">{income ? 'Comece pelo que entra' : 'Agora, o que sai'}</Heading>
        <Text className="text-center text-muted-foreground">{income ? 'Anote seu salário ou outro dinheiro que recebeu.' : 'Anote um gasto. O app desconta e mostra quanto sobra.'}</Text>
      </VStack>
      <Box className="w-full"><PrimaryButton label={income ? 'Anotar entrada' : 'Anotar gasto'} onPress={() => note(step)} /></Box>
      {income ? <Pressable accessibilityRole="button" onPress={() => note('despesa')} className={`${LINK} py-1`}><Text size="sm" className="text-muted-foreground underline">Prefiro anotar um gasto</Text></Pressable> : null}
    </VStack>
  );
}
const note = (tipo: 'receita' | 'despesa') => router.push({ pathname: '/transacao', params: { tipo } } as never);

export default function Dashboard() {
  const p = usePeriod();
  const months = useMemo(() => lastMonths(p.year, p.month, 6), [p.year, p.month]);
  const txs = useMonthsTxs(months);
  const cats = useCategories();
  const goals = useGoals();
  const profile = useProfile();
  const access = useAccess().data;

  useEffect(() => {
    if (!access || isDemo()) return;
    syncOnOpen(access).then(changed => { if (changed) void queryClient.invalidateQueries(); });
  }, [access]);

  const month = useMemo(() => (txs.data ?? []).filter(t => t.year === p.year && t.month === p.month), [txs.data, p.year, p.month]);
  const t = totals(month);
  const slices = byCategory(month, cats.data ?? [], 4);
  const limits = limitsOf(month, cats.data ?? []).slice(0, 3);
  const bars = byMonth(txs.data ?? [], months);
  const limit = isoOf(new Date(Date.now() + 7 * 864e5));
  const thisOne = `${p.year}-${String(p.month).padStart(2, '0')}`;
  const upcoming = toPayList(txs.data ?? []).filter(x => x.date.startsWith(thisOne) && x.date <= limit).slice(0, 3);
  // This month the character uses everything it learned; in another month it only sums that month up.
  const brain = useZelo();
  const before = shiftMonth(p.year, p.month, -1);
  const isNow = isoOf(new Date()).slice(0, 7) === thisOne;
  const promo = usePromo();
  const said: Tip[] = isNow && brain ? focus(brain.tips(), isoOf(new Date()))
    : monthTips(month, (txs.data ?? []).filter(x => x.year === before.year && x.month === before.month), cats.data ?? [], p);
  const tips = promo && isNow ? [{ key: 'promo', text: `${promo.titulo}. ${promo.texto}`, go: { label: 'Ver planos', href: '/planos' } }, ...said] : said;
  const goal = (goals.data ?? []).slice().sort((a, b) => b.atual / b.alvo - a.atual / a.alvo)[0];
  // Until there is one entry and one expense, the first steps take the place of the charts.
  const has = (kind: string) => !!txs.data?.some(x => x.kind === kind);
  const step = has('despesa') ? null : has('receita') ? 'despesa' as const : 'receita' as const;
  const trial = profile.data?.trialDaysLeft;
  const narrow = useNarrow();
  const firstName = profile.data?.nome?.trim().split(/\s+/)[0];

  return (
    <TabScreen tab="inicio"
      top={
        <VStack className="gap-4">
          <VStack className="items-center">
            <Text size="lg" bold className="text-center text-foreground" numberOfLines={1}>{firstName ? `Oi, ${firstName}` : 'Oi!'}</Text>
            <Today />
          </VStack>
          <HStack className="items-center flex-wrap justify-between gap-x-1.5 gap-y-2">
            {/* Android draws a square border when it is added to a box already on screen, so the box is made anew. */}
            <HStack key={trial ? 'trial' : 'plain'} className={trial ? 'items-center rounded-full border border-border bg-card' : 'items-center'}>
              <ProfileButton />
              {trial ? (
                <Pressable accessibilityRole="button" accessibilityLabel={`Teste grátis, ${trial} ${trial === 1 ? 'dia restante' : 'dias restantes'}. Ver planos`}
                  onPress={() => router.push('/planos')} className="h-11 justify-center rounded-full pl-1.5 pr-3 hover:opacity-70 active:opacity-70">
                  <Text size="sm" bold className="text-foreground" maxFontSizeMultiplier={1.2} numberOfLines={1}>{trial} {trial === 1 ? 'dia' : 'dias'}{narrow ? '' : ' grátis'}</Text>
                </Pressable>
              ) : null}
            </HStack>
            <MonthPill compact />
          </HStack>
        </VStack>
      }
      loading={txs.isLoading || cats.isLoading}
      error={txs.error}
      onRefresh={() => txs.refetch()}
      fab={{ label: 'Anotar gasto ou entrada', word: 'Anotar', onPress: () => note(step ?? 'despesa') }}
    >
      <VStack className="gap-6">
        <Hero month={MONTHS[p.month - 1]} balance={t.balance} income={t.income} expenses={t.expenses} spend={isNow && !step ? brain?.canSpend ?? null : null} />

        <BankNotices />
        {step ? <FirstStep step={step} /> : (
          <>
            <ZeloSays tips={tips} />
            <OpenCard toPay={t.toPay} toReceive={t.toReceive} upcoming={upcoming} />
            <ReminderOffer />

            {limits.length ? (
              <Section title="Limites do mês" action="Ver todos" onAction={() => router.push('/limites')}>
                {limits.map(l => (
                  <VStack key={l.categoryId} className="gap-2">
                    <HStack className="flex-wrap items-center justify-between gap-x-3">
                      <Text className="text-foreground">{l.name}</Text>
                      <Text size="sm" bold className={l.left < 0 ? 'text-destructive' : 'text-foreground'}>{limitText(l)}</Text>
                    </HStack>
                    <Bar ratio={l.ratio} tone="auto" />
                  </VStack>
                ))}
              </Section>
            ) : null}

            <Section title="Últimos 6 meses">
              <MonthBars data={bars} />
            </Section>

            <Section title="Para onde foi o dinheiro" action="Relatórios" onAction={() => router.push('/relatorios')}>
              {slices.length ? <CategoryDonut slices={slices} total={t.expenses} /> : <EmptyState icon={PieChart} title="Sem gastos neste mês" help="Os gastos aparecem aqui por categoria." />}
            </Section>
          </>
        )}

        {goal ? (
          <Pressable onPress={() => router.navigate('/metas')} className={CARD}>
            <Section title="Meta mais perto">
              <HStack className="justify-between">
                <Text className="text-foreground">{goal.nome}</Text>
                <Text bold className="text-primary">{Math.round((goal.atual / goal.alvo) * 100)}%</Text>
              </HStack>
              <Bar ratio={goal.atual / goal.alvo} />
              <Text size="xs" className="text-muted-foreground">{brl(goal.atual)} de {brl(goal.alvo)}</Text>
            </Section>
          </Pressable>
        ) : null}
      </VStack>
    </TabScreen>
  );
}
