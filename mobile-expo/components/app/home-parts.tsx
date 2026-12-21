import { ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight, Home, List, MoreHorizontal, Target } from 'lucide-react-native';
import { router } from 'expo-router';
import React from 'react';

import { Box } from '@/components/ui/box';
import { Button, ButtonText } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Heading } from '@/components/ui/heading';
import { HStack } from '@/components/ui/hstack';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Progress, ProgressFilledTrack } from '@/components/ui/progress';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { Bill, brl, CategoryShare } from '@/lib/finance';

export function MonthSwitcher({ label, onPrev, onNext }: { label: string; onPrev?: () => void; onNext?: () => void }) {
  return (
    <HStack className="items-center justify-between px-2 py-1">
      <Pressable accessibilityLabel="Mês anterior" onPress={onPrev} className="h-12 w-12 items-center justify-center rounded-full">
        <Icon as={ChevronLeft} className="text-muted-foreground" size="xl" />
      </Pressable>
      <Heading size="md" className="text-foreground">{label}</Heading>
      <Pressable accessibilityLabel="Próximo mês" onPress={onNext} className="h-12 w-12 items-center justify-center rounded-full">
        <Icon as={ChevronRight} className="text-muted-foreground" size="xl" />
      </Pressable>
    </HStack>
  );
}

function Stat({ label, value, kind }: { label: string; value: number; kind: 'in' | 'out' }) {
  return (
    <HStack className="flex-1 items-center gap-2 rounded-2xl bg-card px-3 py-2.5">
      <Box className={`h-8 w-8 items-center justify-center rounded-full ${kind === 'in' ? 'bg-success/10' : 'bg-destructive/10'}`}>
        <Icon as={kind === 'in' ? ArrowUpRight : ArrowDownRight} size="md" className={kind === 'in' ? 'text-success' : 'text-destructive'} />
      </Box>
      <VStack>
        <Text size="xs" className="text-muted-foreground">{label}</Text>
        <Text size="sm" bold className="text-foreground">{brl(value)}</Text>
      </VStack>
    </HStack>
  );
}

export function BalanceCard({ month, balance, income, expenses }: { month: string; balance: number; income: number; expenses: number }) {
  return (
    <Box className="rounded-3xl bg-secondary p-5">
      <Text size="sm" className="font-medium text-secondary-foreground">Saldo de {month.split(' ')[0].toLowerCase()}</Text>
      <Heading size="3xl" className="mt-1 text-secondary-foreground">{brl(balance)}</Heading>
      <HStack className="mt-4 gap-3">
        <Stat label="Entradas" value={income} kind="in" />
        <Stat label="Saídas" value={expenses} kind="out" />
      </HStack>
    </Box>
  );
}

export function TrialNotice({ daysLeft, onPlans }: { daysLeft: number; onPlans?: () => void }) {
  const ended = daysLeft <= 0;
  return (
    <HStack className="items-center gap-3 rounded-2xl border border-border bg-muted py-2 pl-4 pr-2">
      <VStack className="flex-1">
        <Text size="sm" bold className="text-foreground">{ended ? 'Seu teste grátis terminou' : 'Teste grátis'}</Text>
        <Text size="xs" className="text-muted-foreground">
          {ended ? 'Seus dados estão salvos. Assine para voltar a editar.' : `${daysLeft} ${daysLeft === 1 ? 'dia restante' : 'dias restantes'}`}
        </Text>
      </VStack>
      <Button size="sm" className="rounded-full" onPress={onPlans}>
        <ButtonText>{ended ? 'Assinar' : 'Ver planos'}</ButtonText>
      </Button>
    </HStack>
  );
}

export function UpcomingBills({ bills }: { bills: Bill[] }) {
  return (
    <VStack className="gap-2">
      <Heading size="sm" className="text-foreground">Vence nos próximos 7 dias</Heading>
      {bills.length === 0 ? (
        <Card size="sm" className="bg-muted border-0">
          <Text size="sm" className="text-muted-foreground">Nenhuma conta para os próximos dias.</Text>
        </Card>
      ) : (
        <Card size="sm" className="gap-0 overflow-hidden border-0 bg-muted p-0">
          {bills.map((b, i) => (
            <HStack key={b.id} className={`items-center gap-3 px-4 py-3 ${i > 0 ? 'border-t border-border' : ''}`}>
              <Box className="h-10 w-10 items-center justify-center rounded-full bg-card">
                <Icon as={ArrowDownRight} size="md" className="text-destructive" />
              </Box>
              <VStack className="flex-1">
                <Text bold className="text-foreground">{b.title}</Text>
                <Text size="xs" className="text-muted-foreground">{b.detail}</Text>
              </VStack>
              <Text bold className="text-destructive">− {brl(b.amount)}</Text>
            </HStack>
          ))}
        </Card>
      )}
    </VStack>
  );
}

export function CategoryBreakdown({ items }: { items: CategoryShare[] }) {
  if (!items.length) return null;
  return (
    <VStack className="gap-3">
      <Heading size="sm" className="text-foreground">Para onde foi o dinheiro</Heading>
      {items.map(c => (
        <VStack key={c.name} className="gap-1.5">
          <HStack className="justify-between">
            <Text size="sm" className="text-foreground">{c.name}</Text>
            <Text size="sm" className="text-muted-foreground">{brl(c.amount)} · {Math.round(c.share * 100)}%</Text>
          </HStack>
          <Progress value={Math.round(c.share * 100)} className="h-2 bg-accent">
            <ProgressFilledTrack className="bg-primary" />
          </Progress>
        </VStack>
      ))}
    </VStack>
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
    <HStack className="border-t border-border bg-muted px-2 pb-4 pt-2">
      {TABS.map(t => {
        const on = t.key === active;
        return (
          <Pressable key={t.key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => go(t.key)} className="flex-1 items-center gap-1">
            <Box className={`h-8 w-14 items-center justify-center rounded-full ${on ? 'bg-secondary' : ''}`}>
              <Icon as={t.icon} size="xl" className={on ? 'text-secondary-foreground' : 'text-muted-foreground'} />
            </Box>
            <Text size="xs" className={on ? 'font-semibold text-foreground' : 'text-muted-foreground'}>{t.label}</Text>
          </Pressable>
        );
      })}
    </HStack>
  );
}
