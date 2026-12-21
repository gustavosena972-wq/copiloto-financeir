// Small charts drawn with react-native-svg: month bars and a category donut.
import React, { useState } from 'react';
import { LayoutChangeEvent, View } from 'react-native';
import Svg, { Circle, G, Line, Rect, Text as SvgText } from 'react-native-svg';

import { HStack } from '@/components/ui/hstack';
import { Box } from '@/components/ui/box';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { brl, MonthBar, Slice } from '@/lib/stats';

const IN = '#0f6fb8';
const OUT = '#c43a2f';

const compact = (v: number) => (v >= 1000 ? `${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : String(Math.round(v)));

/** Income and expenses side by side for each month; the last month is highlighted. */
export function MonthBars({ data, height = 168 }: { data: MonthBar[]; height?: number }) {
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);
  const max = Math.max(1, ...data.flatMap(d => [d.income, d.expenses]));
  const top = 14, bottom = 22, chartH = height - top - bottom;
  const slot = width / Math.max(1, data.length);
  const bar = Math.min(14, slot / 4);
  const y = (v: number) => top + chartH - (v / max) * chartH;
  return (
    <VStack className="gap-3">
      <View onLayout={onLayout} style={{ height }} accessibilityLabel="Gráfico de entradas e saídas por mês">
        {width > 0 ? (
          <Svg width={width} height={height}>
            <Line x1={0} x2={width} y1={top + chartH} y2={top + chartH} stroke="#e4e4e7" strokeWidth={1} />
            <SvgText x={0} y={10} fontSize={10} fill="#71717a">{compact(max)}</SvgText>
            {data.map((d, k) => {
              const cx = slot * k + slot / 2;
              const last = k === data.length - 1;
              return (
                <G key={`${d.year}-${d.month}`} opacity={last ? 1 : 0.55}>
                  <Rect x={cx - bar - 1.5} y={y(d.income)} width={bar} height={Math.max(0, top + chartH - y(d.income))} rx={3} fill={IN} />
                  <Rect x={cx + 1.5} y={y(d.expenses)} width={bar} height={Math.max(0, top + chartH - y(d.expenses))} rx={3} fill={OUT} />
                  <SvgText x={cx} y={height - 6} fontSize={11} fill={last ? '#101114' : '#71717a'} fontWeight={last ? 'bold' : 'normal'} textAnchor="middle">{d.label}</SvgText>
                </G>
              );
            })}
          </Svg>
        ) : null}
      </View>
      <HStack className="gap-4">
        <Legend color={IN} label="Entradas" />
        <Legend color={OUT} label="Saídas" />
      </HStack>
    </VStack>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <HStack className="items-center gap-2">
      <Box className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: color }} />
      <Text size="xs" className="text-muted-foreground">{label}</Text>
    </HStack>
  );
}

/** Donut of expense categories with the total in the middle and a labelled list beside it. */
export function CategoryDonut({ slices, total, size = 132 }: { slices: Slice[]; total: number; size?: number }) {
  const stroke = 18;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <HStack className="items-center gap-4">
      <View style={{ width: size, height: size }} accessibilityLabel="Gráfico de gastos por categoria">
        <Svg width={size} height={size}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke="#f4f4f5" strokeWidth={stroke} fill="none" />
          <G rotation={-90} origin={`${size / 2}, ${size / 2}`}>
            {slices.map((s, k) => {
              const len = s.share * c;
              const el = (
                <Circle key={`${s.id}-${k}`} cx={size / 2} cy={size / 2} r={r} stroke={s.color} strokeWidth={stroke} fill="none"
                  strokeDasharray={`${Math.max(0, len - 2)} ${c}`} strokeDashoffset={-offset} />
              );
              offset += len;
              return el;
            })}
          </G>
        </Svg>
        <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}>
          <Text size="2xs" className="text-muted-foreground">Gastos</Text>
          <Text size="sm" bold className="text-foreground">{compact(total)}</Text>
        </View>
      </View>
      <VStack className="flex-1 gap-2">
        {slices.map((s, k) => (
          <HStack key={`${s.id}-${k}`} className="items-center gap-2">
            <Box className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.color }} />
            <Text size="sm" className="flex-1 text-foreground" numberOfLines={1}>{s.name}</Text>
            <Text size="xs" className="text-muted-foreground">{Math.round(s.share * 100)}%</Text>
          </HStack>
        ))}
      </VStack>
    </HStack>
  );
}

/** Horizontal bars ranking categories by amount. */
export function RankBars({ slices }: { slices: Slice[] }) {
  const max = Math.max(1, ...slices.map(s => s.amount));
  return (
    <VStack className="gap-3">
      {slices.map((s, k) => (
        <VStack key={`${s.id}-${k}`} className="gap-1.5">
          <HStack className="justify-between">
            <Text size="sm" className="text-foreground">{s.name}</Text>
            <Text size="sm" bold className="text-foreground">{brl(s.amount)}</Text>
          </HStack>
          <Box className="h-2 overflow-hidden rounded-full bg-muted">
            <Box className="h-2 rounded-full" style={{ width: `${Math.max(2, (s.amount / max) * 100)}%`, backgroundColor: s.color }} />
          </Box>
        </VStack>
      ))}
    </VStack>
  );
}
