// Small building blocks shared by the app screens, built on gluestack-ui components.
import { ChevronLeft, ChevronRight, LucideIcon } from 'lucide-react-native';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, View } from 'react-native';

import { Buddy, type Mood } from '@/components/app/buddy';
import { useNarrow } from '@/components/app/grid';
import { LINK } from '@/components/app/touch';
import { Box } from '@/components/ui/box';
import { Heading } from '@/components/ui/heading';
import { HStack } from '@/components/ui/hstack';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';

/** Same look as the bottom bar: black, with a white pill that slides to the chosen option (tap or slide the finger). */
export function SegmentedTabs<T extends string>({
  options, value, onChange, tone,
}: {
  options: readonly { key: T; label: string }[];
  value: T;
  onChange: (key: T) => void;
  tone?: (key: T) => string; // text color class for the active option
}) {
  const [width, setWidth] = useState(0);
  const box = useRef<React.ComponentRef<typeof View>>(null);
  const index = Math.max(0, options.findIndex(o => o.key === value));
  const slot = width ? (width - 8) / options.length : 0;
  const x = useRef(new Animated.Value(0)).current;
  const placed = useRef(false);
  useEffect(() => {
    if (!slot) return;
    if (!placed.current) { placed.current = true; x.setValue(index * slot); return; }
    Animated.timing(x, { toValue: index * slot, duration: 180, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [index, slot, x]);

  const live = useRef({ index, pick: (_: number) => {} });
  live.current = { index, pick: k => onChange(options[k].key) };
  const count = options.length;
  const pan = useMemo(() => {
    let left = 0;
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: () => { box.current?.measureInWindow(v => { left = v; }); return false; },
      onMoveShouldSetPanResponderCapture: (_, g) => slot > 0 && Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => {
        const k = Math.max(0, Math.min(count - 1, Math.floor((g.x0 + g.dx - left - 4) / slot)));
        if (k !== live.current.index) live.current.pick(k);
      },
    });
  }, [slot, count]);

  return (
    <View ref={box} accessibilityRole="tablist" onLayout={e => setWidth(e.nativeEvent.layout.width)} className="h-12 flex-row rounded-full bg-primary p-1" {...pan.panHandlers}>
      {slot ? <Animated.View style={{ position: 'absolute', top: 4, bottom: 4, left: 4, width: slot, borderRadius: 999, backgroundColor: '#fff', pointerEvents: 'none', transform: [{ translateX: x }] }} /> : null}
      {options.map(o => {
        const on = o.key === value;
        return (
          <Pressable key={o.key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(o.key)}
            className={`min-w-0 flex-1 items-center justify-center rounded-full ${on ? '' : 'hover:bg-white/10'}`}>
            <Text size="sm" numberOfLines={1} maxFontSizeMultiplier={1.2} className={on ? `font-semibold ${tone ? tone(o.key) : 'text-primary'}` : 'text-white/75'}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Compact month selector used in screen headers: "‹ Dezembro 2026 ›". */
export function MonthPill({ label, onPrev, onNext }: { label: string; onPrev?: () => void; onNext?: () => void }) {
  return (
    <HStack className="items-center rounded-full border border-border bg-card">
      <Pressable accessibilityLabel="Mês anterior" onPress={onPrev} className="h-9 w-9 items-center justify-center rounded-full hover:bg-secondary active:bg-secondary">
        <Icon as={ChevronLeft} size="md" className="text-muted-foreground" />
      </Pressable>
      <Text size="sm" bold className="min-w-[116px] text-center text-foreground" numberOfLines={1}>{label}</Text>
      <Pressable accessibilityLabel="Próximo mês" onPress={onNext} className="h-9 w-9 items-center justify-center rounded-full hover:bg-secondary active:bg-secondary">
        <Icon as={ChevronRight} size="md" className="text-muted-foreground" />
      </Pressable>
    </HStack>
  );
}

/** Rounded-square icon with a tinted background, like shadcn's item media. */
export function IconTile({ icon, tone = 'neutral', size = 'md' }: { icon: LucideIcon; tone?: 'in' | 'out' | 'brand' | 'neutral'; size?: 'md' | 'lg' }) {
  if (useNarrow() && size === 'md') return null; // the name needs this room more
  const bg = { in: 'bg-success/10', out: 'bg-destructive/10', brand: 'bg-secondary', neutral: 'bg-muted' }[tone];
  const fg = { in: 'text-success', out: 'text-destructive', brand: 'text-secondary-foreground', neutral: 'text-muted-foreground' }[tone];
  const box = size === 'lg' ? 'h-12 w-12 rounded-2xl' : 'h-10 w-10 rounded-xl';
  return (
    <Box className={`items-center justify-center ${box} ${bg}`}>
      <Icon as={icon} size={size === 'lg' ? 'xl' : 'lg'} className={fg} />
    </Box>
  );
}

/** Card with a title row and optional action, used to group one topic per card. */
export function Section({ title, action, onAction, children }: { title: string; action?: string; onAction?: () => void; children: React.ReactNode }) {
  return (
    <VStack className="gap-4 rounded-2xl border border-border bg-card p-5">
      <HStack className="items-center justify-between">
        <Heading size="sm" className="text-foreground">{title}</Heading>
        {action ? (
          <Pressable accessibilityRole="button" onPress={onAction} hitSlop={8} className={LINK}>
            <Text size="sm" bold className="text-primary">{action}</Text>
          </Pressable>
        ) : null}
      </HStack>
      {children}
    </VStack>
  );
}

/** One list row: media, title + description, trailing value. */
export function ListItem({ media, title, description, trailing, divider }: {
  media?: React.ReactNode; title: string; description?: React.ReactNode; trailing?: React.ReactNode; divider?: boolean;
}) {
  return (
    <HStack className={`items-center gap-3 py-3 ${divider ? 'border-t border-border' : ''}`}>
      {media}
      <VStack className="min-w-0 flex-1">
        <Text bold className="text-foreground web:truncate" numberOfLines={1}>{title}</Text>
        {typeof description === 'string' ? <Text size="xs" className="mt-0.5 text-muted-foreground web:truncate" numberOfLines={1}>{description}</Text> : description}
      </VStack>
      {trailing}
    </HStack>
  );
}

/** Empty state: icon (or the character, on the main screens), title, short help. */
export function EmptyState({ icon, buddy, title, help }: { icon: LucideIcon; buddy?: Mood; title: string; help: string }) {
  return (
    <VStack className="items-center gap-3 rounded-2xl border border-dashed border-border px-6 py-10">
      {buddy ? <Buddy mood={buddy} /> : <IconTile icon={icon} tone="neutral" size="lg" />}
      <Text bold className="text-center text-foreground">{title}</Text>
      <Text size="sm" className="text-center text-muted-foreground">{help}</Text>
    </VStack>
  );
}
