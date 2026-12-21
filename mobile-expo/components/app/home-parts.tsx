import { router } from 'expo-router';
import { ArrowDownRight, ArrowUpRight, CalendarClock, Home, List, MoreHorizontal, Sparkles, Target } from 'lucide-react-native';
import React from 'react';

import { EmptyState, IconTile, ListItem, Section } from '@/components/app/kit';
import { Box } from '@/components/ui/box';
import { Button, ButtonText } from '@/components/ui/button';
import { HStack } from '@/components/ui/hstack';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Progress, ProgressFilledTrack } from '@/components/ui/progress';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { Bill, brl, CategoryShare } from '@/lib/finance';

/** Hero card: the one number people open the app for, with income and expenses below. */
export function BalanceCard({ month, balance, income, expenses }: { month: string; balance: number; income: number; expenses: number }) {
  const monthName = month.split(' ')[0].toLowerCase();
  return (
    <Box className="overflow-hidden rounded-3xl bg-primary p-5">
      <Box className="absolute -right-10 -top-12 h-40 w-40 rounded-full bg-white/10" />
      <Box className="absolute -bottom-16 right-16 h-32 w-32 rounded-full bg-white/5" />
      <Text size="sm" className="text-primary-foreground/80">Saldo de {monthName}</Text>
      <Text className="mt-1 text-4xl font-bold tracking-tight text-primary-foreground">{brl(balance)}</Text>
      <HStack className="mt-5 gap-3">
        {([['Entradas', income, ArrowUpRight], ['Saídas', expenses, ArrowDownRight]] as const).map(([label, value, icon]) => (
          <HStack key={label} className="flex-1 items-center gap-2 rounded-2xl bg-white/10 px-3 py-2.5">
            <Box className="h-8 w-8 items-center justify-center rounded-full bg-white/15">
              <Icon as={icon} size="md" className="text-primary-foreground" />
            </Box>
            <VStack>
              <Text size="xs" className="text-primary-foreground/75">{label}</Text>
              <Text size="sm" bold className="text-primary-foreground">{brl(value)}</Text>
            </VStack>
          </HStack>
        ))}
      </HStack>
    </Box>
  );
}

export function TrialNotice({ daysLeft, onPlans }: { daysLeft: number; onPlans?: () => void }) {
  const ended = daysLeft <= 0;
  return (
    <HStack className="items-center gap-3 rounded-2xl border border-border bg-card p-3">
      <IconTile icon={Sparkles} tone="brand" />
      <VStack className="flex-1">
        <Text size="sm" bold className="text-foreground">{ended ? 'Seu teste grátis terminou' : `Teste grátis: ${daysLeft} ${daysLeft === 1 ? 'dia' : 'dias'}`}</Text>
        <Text size="xs" className="text-muted-foreground">{ended ? 'Seus dados estão salvos.' : 'Aproveite todos os recursos.'}</Text>
      </VStack>
      <Button size="sm" variant="outline" className="rounded-full" onPress={onPlans}>
        <ButtonText className="text-primary">{ended ? 'Assinar' : 'Planos'}</ButtonText>
      </Button>
    </HStack>
  );
}

export function UpcomingBills({ bills, onSeeAll }: { bills: Bill[]; onSeeAll?: () => void }) {
  return (
    <Section title="Próximas contas" action={bills.length ? 'Ver tudo' : undefined} onAction={onSeeAll}>
      {bills.length === 0 ? (
        <EmptyState icon={CalendarClock} title="Nada vencendo" help="Nenhuma conta para os próximos 7 dias." />
      ) : (
        <VStack>
          {bills.slice(0, 3).map((b, i) => (
            <ListItem
              key={b.id}
              divider={i > 0}
              media={<IconTile icon={CalendarClock} tone="out" />}
              title={b.title}
              description={b.detail}
              trailing={<Text bold className="text-foreground">{brl(b.amount)}</Text>}
            />
          ))}
        </VStack>
      )}
    </Section>
  );
}

export function CategoryBreakdown({ items }: { items: CategoryShare[] }) {
  if (!items.length) return null;
  return (
    <Section title="Para onde foi o dinheiro">
      <VStack className="gap-4">
        {items.map(c => (
          <VStack key={c.name} className="gap-2">
            <HStack className="items-baseline justify-between">
              <Text size="sm" className="font-medium text-foreground">{c.name}</Text>
              <Text size="sm" className="text-muted-foreground">
                <Text size="sm" bold className="text-foreground">{brl(c.amount)}</Text>  ·  {Math.round(c.share * 100)}%
              </Text>
            </HStack>
            <Progress value={Math.round(c.share * 100)} className="h-2 bg-muted">
              <ProgressFilledTrack className="bg-primary" />
            </Progress>
          </VStack>
        ))}
      </VStack>
    </Section>
  );
}

const TABS = [
  { key: 'inicio', label: 'Início', icon: Home },
  { key: 'lancamentos', label: 'Lançamentos', icon: List },
  { key: 'metas', label: 'Metas', icon: Target },
  { key: 'mais', label: 'Mais', icon: MoreHorizontal },
] as const;

const ROUTES: Record<string, string> = { inicio: '/inicio', lancamentos: '/lancamentos' };

export function BottomNav({ active, demo = false, onSelect }: { active: string; demo?: boolean; onSelect?: (key: string) => void }) {
  const go = (key: string) => {
    if (onSelect) return onSelect(key);
    const route = ROUTES[key];
    if (!route || key === active) return;
    router.replace((demo ? `${route}?demo=1` : route) as never);
  };
  return (
    <HStack className="border-t border-border bg-card px-2 pb-3 pt-2">
      {TABS.map(t => {
        const on = t.key === active;
        return (
          <Pressable key={t.key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => go(t.key)} className="flex-1 items-center gap-1 py-1">
            <Box className={`h-8 w-12 items-center justify-center rounded-full ${on ? 'bg-secondary' : ''}`}>
              <Icon as={t.icon} size="lg" className={on ? 'text-primary' : 'text-muted-foreground'} />
            </Box>
            <Text size="2xs" className={on ? 'font-semibold text-primary' : 'text-muted-foreground'}>{t.label}</Text>
          </Pressable>
        );
      })}
    </HStack>
  );
}
