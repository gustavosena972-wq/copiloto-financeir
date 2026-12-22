import { router } from 'expo-router';
import { Target } from 'lucide-react-native';
import React from 'react';

import { Bar } from '@/components/app/form';
import { EmptyState, IconTile } from '@/components/app/kit';
import { TabScreen } from '@/components/app/shell';
import { CARD } from '@/components/app/touch';
import { HStack } from '@/components/ui/hstack';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { useGoals } from '@/lib/queries';
import { brl, MONTHS } from '@/lib/stats';
import { goalIcon, perMonth } from '@/components/app/goals';

export default function GoalsTab() {
  const goals = useGoals();
  const list = goals.data ?? [];
  const saved = list.reduce((a, g) => a + g.atual, 0);
  const target = list.reduce((a, g) => a + g.alvo, 0);

  return (
    <TabScreen tab="metas"
      title="Metas"
      loading={goals.isLoading}
      error={goals.error}
      onRefresh={() => goals.refetch()}
      fab={{ label: 'Nova meta', onPress: () => router.push('/meta') }}
    >
      <VStack className="gap-6">
        {list.length ? (
          <VStack className="gap-3 rounded-3xl bg-primary p-5">
            <Text size="sm" className="text-white/80">Guardado nas metas</Text>
            <Text className="text-3xl font-bold text-white">{brl(saved)}</Text>
            <VStack className="gap-1.5">
              <HStack className="h-2 overflow-hidden rounded-full bg-white/20">
                <VStack className="h-2 rounded-full bg-white" style={{ width: `${Math.max(2, Math.min(100, (saved / Math.max(1, target)) * 100))}%` }} />
              </HStack>
              <Text size="xs" className="text-white/80">{Math.round((saved / Math.max(1, target)) * 100)}% de {brl(target)} somando todas</Text>
            </VStack>
          </VStack>
        ) : null}

        {list.length ? list.map(g => {
          const ratio = g.alvo ? g.atual / g.alvo : 0;
          const monthly = perMonth(g.alvo, g.atual, g.prazo);
          const done = g.atual >= g.alvo;
          return (
            <Pressable key={g.id} onPress={() => router.push({ pathname: '/meta', params: { id: g.id } } as never)} className={CARD}>
              <VStack className="gap-3 rounded-2xl border border-border bg-card p-5">
                <HStack className="items-center gap-3">
                  <IconTile icon={goalIcon(g.nome, g.tipo)} tone={done ? 'in' : 'brand'} />
                  <VStack className="flex-1">
                    <Text bold className="text-foreground">{g.nome}</Text>
                    <Text size="xs" className="text-muted-foreground">
                      {g.prazo ? `Até ${MONTHS[Number(g.prazo.slice(5, 7)) - 1]} de ${g.prazo.slice(0, 4)}` : 'Sem prazo'}
                    </Text>
                  </VStack>
                  <Text bold className={done ? 'text-success' : 'text-primary'}>{Math.round(ratio * 100)}%</Text>
                </HStack>
                <Bar ratio={ratio} />
                <HStack className="flex-wrap justify-between gap-x-3">
                  <Text size="sm" className="text-foreground">{brl(g.atual)} <Text size="sm" className="text-muted-foreground">de {brl(g.alvo)}</Text></Text>
                  {done ? <Text size="sm" bold className="text-success">Alcançada</Text>
                    : monthly ? <Text size="sm" className="text-muted-foreground">guarde {brl(monthly)}/mês</Text> : null}
                </HStack>
              </VStack>
            </Pressable>
          );
        }) : <EmptyState icon={Target} buddy="moeda" title="O que você quer realizar?" help="Uma viagem, um carro, uma reserva. Toque em +, diga quanto precisa e até quando. O Zelo mostra quanto guardar por mês." />}
      </VStack>
    </TabScreen>
  );
}
