import { router } from 'expo-router';
import { ShieldCheck, Target } from 'lucide-react-native';
import React from 'react';
import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { Bar, PrimaryButton } from '@/components/app/form';
import { useNarrow } from '@/components/app/grid';
import { EmptyState, IconTile } from '@/components/app/kit';
import { TabScreen } from '@/components/app/shell';
import { CARD } from '@/components/app/touch';
import { HStack } from '@/components/ui/hstack';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { coverText, reserveTarget } from '@/lib/reserve';
import { useZelo } from '@/lib/zelo';
import { useGoals } from '@/lib/queries';
import { brl, MONTHS } from '@/lib/stats';
import { goalIcon, perMonth } from '@/components/app/goals';

function Ring({ ratio }: { ratio: number }) {
  const r = 32; const around = 2 * Math.PI * r;
  const part = Math.min(1, Math.max(0, ratio));
  return (
    <View className="h-[76px] w-[76px] items-center justify-center">
      <Svg width={76} height={76} style={{ position: 'absolute' }}>
        <Circle cx={38} cy={38} r={r} stroke="#ffffff33" strokeWidth={8} fill="none" />
        {part > 0 ? <Circle cx={38} cy={38} r={r} stroke="#6ea2ff" strokeWidth={8} fill="none" strokeLinecap="round" strokeDasharray={`${around * part} ${around}`} transform="rotate(-90 38 38)" /> : null}
      </Svg>
      <Text bold className="text-white" maxFontSizeMultiplier={1.1}>{Math.floor(part * 100)}%</Text>
    </View>
  );
}

export default function GoalsTab() {
  const goals = useGoals();
  const list = goals.data ?? [];
  const saved = list.reduce((a, g) => a + g.atual, 0);
  const target = list.reduce((a, g) => a + g.alvo, 0);
  const left = list.reduce((a, g) => a + Math.max(0, g.alvo - g.atual), 0);
  const narrow = useNarrow();
  const reserve = useZelo()?.reserve;

  return (
    <TabScreen tab="metas"
      title="Metas"
      loading={goals.isLoading}
      error={goals.error}
      onRefresh={() => goals.refetch()}
      fab={{ label: 'Nova meta', word: 'Meta', icon: Target, onPress: () => router.push('/meta') }}
    >
      <VStack className="gap-6">
        {list.length ? (
          <HStack className="items-center gap-4 rounded-3xl bg-primary p-5">
            <VStack className="min-w-0 flex-1 gap-1">
              <Text size="sm" className="text-white/80">Você já guardou</Text>
              <Text className="text-3xl font-bold text-white" numberOfLines={1} adjustsFontSizeToFit>{brl(saved)}</Text>
              <Text size="sm" className="text-white/80">{left > 0 ? `Faltam ${brl(left)} para todas` : 'Todas alcançadas'}</Text>
            </VStack>
            {narrow ? null : <Ring ratio={saved / Math.max(1, target)} />}
          </HStack>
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
                {reserve && g.tipo === 'reserva_emergencia' && g.id === reserve.goal?.id && g.atual > 0 ? <Text size="sm" className="text-foreground">{coverText(g.atual / reserve.perMonth)}</Text> : null}
                <HStack className="flex-wrap justify-between gap-x-3">
                  <Text size="sm" className="text-foreground">{brl(g.atual)} <Text size="sm" className="text-muted-foreground">de {brl(g.alvo)}</Text></Text>
                  {done ? <Text size="sm" bold className="text-success">Alcançada</Text>
                    : monthly ? <Text size="sm" className="text-muted-foreground">guarde {brl(monthly)}/mês</Text> : null}
                </HStack>
              </VStack>
            </Pressable>
          );
        }) : <EmptyState icon={Target} buddy="moeda" title="O que você quer realizar?" help="Uma viagem, um carro, uma reserva. Toque em +, diga quanto precisa e até quando. O Zelo mostra quanto guardar por mês." />}

        {reserve && !reserve.goal ? (
          <VStack className="gap-4 rounded-2xl border border-border bg-card p-5">
            <HStack className="items-center gap-3">
              <IconTile icon={ShieldCheck} tone="brand" />
              <Text bold className="flex-1 text-foreground">Reserva para imprevistos</Text>
            </HStack>
            <Text className="text-muted-foreground">Você gasta perto de {brl(reserve.perMonth)} por mês. Com {brl(reserveTarget(reserve.perMonth, 3))} guardados, dá para passar 3 meses mesmo se ficar sem renda.</Text>
            <PrimaryButton variant="outline" label="Criar minha reserva" onPress={() => router.push('/meta?tipo=reserva' as never)} />
          </VStack>
        ) : null}
      </VStack>
    </TabScreen>
  );
}
