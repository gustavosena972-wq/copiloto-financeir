// Bottom of the main tabs: a floating black bar and, beside it, the + button of the open tab.
// The white pill follows the page while it is dragged, and sliding a finger along the bar
// opens each tab it passes over.
import type { MaterialTopTabBarProps } from 'expo-router/js-top-tabs';
import { Ellipsis, Home, List, LucideIcon, Plus, Target, WalletCards } from 'lucide-react-native';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, LayoutChangeEvent, PanResponder, PanResponderGestureState, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { signal } from '@/lib/signal';

export type TabKey = 'inicio' | 'lancamentos' | 'contas' | 'metas' | 'mais';
export const TABS: { key: TabKey; label: string; icon: LucideIcon }[] = [
  { key: 'inicio', label: 'Início', icon: Home },
  { key: 'lancamentos', label: 'Transações', icon: List },
  { key: 'contas', label: 'Carteira', icon: WalletCards },
  { key: 'metas', label: 'Metas', icon: Target },
  { key: 'mais', label: 'Mais', icon: Ellipsis },
];
const LAST = TABS.length - 1;
const EDGE = 10; // space between the screen edge and the bar
const INSET = 4; // space inside the bar, before the first tab
const PILL = 46;
const MAX = 520; // on wide screens the bar stops growing and stays centred

/** `icon` and `word` show what the + adds in this tab. */
export type AddAction = { label: string; word: string; icon?: LucideIcon; onPress: () => void };
/** What + does in each tab; every tab fills in its own (see TabScreen). */
export const addActions = signal<Partial<Record<TabKey, AddAction>>>({});

type Shift = Animated.Value | Animated.AnimatedInterpolation<number> | Animated.AnimatedMultiplication;
function Pill({ left, x, scale = 1, hidden }: { left: number; x: Shift; scale?: number; hidden: boolean }) {
  return (
    <Animated.View style={{ position: 'absolute', top: 8, left, width: PILL, height: 30, pointerEvents: 'none', transform: [{ translateX: x }, { scale }] }}>
      <View className={`h-full w-full rounded-full bg-white ${hidden ? 'opacity-0' : ''}`} />
    </Animated.View>
  );
}

/** Draws what it adds in the open tab. When that changes the button gives a small jump, so the change is seen. */
function AddButton({ add }: { add: AddAction }) {
  const jump = useRef(new Animated.Value(1)).current;
  const shown = useRef(add.word);
  useEffect(() => {
    if (shown.current === add.word) return;
    shown.current = add.word;
    jump.setValue(0.7);
    Animated.spring(jump, { toValue: 1, friction: 4, tension: 140, useNativeDriver: true }).start();
  }, [add.word, jump]);
  return (
    <Animated.View style={{ transform: [{ scale: jump }] }}>
      <Pressable accessibilityRole="button" accessibilityLabel={add.label} onPress={add.onPress}
        className="h-16 w-16 items-center justify-center gap-0.5 rounded-full bg-highlight shadow-lg hover:bg-primary active:scale-95 active:bg-primary">
        {add.icon ? (
          <View>
            <Icon as={add.icon} size="lg" className="text-highlight-foreground" />
            <View className="absolute -right-2.5 -top-1.5 h-4 w-4 items-center justify-center rounded-full bg-white">
              <Icon as={Plus} size="2xs" className="text-highlight" />
            </View>
          </View>
        ) : <Icon as={Plus} size="xl" className="text-highlight-foreground" />}
        <Text numberOfLines={1} maxFontSizeMultiplier={1.1} className="text-[10px] font-semibold leading-[13px] tracking-normal text-highlight-foreground">{add.word}</Text>
      </Pressable>
    </Animated.View>
  );
}

export function BottomNav({ state, position, navigateToTab }: MaterialTopTabBarProps) {
  const me = state.index;
  const [width, setWidth] = useState(0);
  const [over, setOver] = useState<number | null>(null); // tab under the finger while it slides on the bar
  const finger = useRef(new Animated.Value(0)).current;
  const slot = width ? (width - INSET * 2) / TABS.length : 0;
  const bar = useRef<React.ComponentRef<typeof View>>(null);
  const add = addActions.use()[TABS[me].key];

  // The responder is created once per layout, so it reads the current values from here.
  const live = useRef({ me, go: (_: number) => {} });
  live.current = { me, go: k => navigateToTab(state.routes[k].key) };

  const pan = useMemo(() => {
    let last = 0;
    let start = 0; // left edge of the bar on the screen
    const at = (g: PanResponderGestureState) => Math.max(0, Math.min(LAST, (g.x0 + g.dx - start - INSET) / slot - 0.5));
    const settle = () => Animated.timing(finger, { toValue: last * slot, duration: 160, useNativeDriver: false }).start(() => setOver(null));
    const move = (g: PanResponderGestureState) => {
      const p = at(g);
      finger.setValue(p * slot);
      const k = Math.round(p);
      if (k !== last) { last = k; setOver(k); live.current.go(k); }
    };
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: () => { bar.current?.measureInWindow(x => { start = x; }); return false; },
      onMoveShouldSetPanResponderCapture: (_, g) => slot > 0 && Math.abs(g.dx) > 8,
      onPanResponderGrant: (_, g) => { last = live.current.me; finger.stopAnimation(); finger.setValue(at(g) * slot); setOver(last); },
      onPanResponderMove: (_, g) => move(g),
      onPanResponderRelease: settle,
      onPanResponderTerminate: settle,
    });
  }, [slot, finger]);

  const left = INSET + (slot - PILL) / 2;
  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} className="bg-background">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, width: '100%', maxWidth: MAX, alignSelf: 'center', paddingHorizontal: EDGE, paddingTop: 6, paddingBottom: 10 }}>
        <View
          ref={bar}
          accessibilityRole="tablist"
          onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
          className="flex-1 flex-row rounded-[32px] bg-primary shadow-lg"
          style={{ height: 64, paddingHorizontal: INSET }}
          {...pan.panHandlers}
        >
          {slot > 0 ? (
            <>
              <Pill left={left} hidden={over !== null} x={Animated.multiply(position, slot)} />
              <Pill left={left} hidden={over === null} x={finger} scale={1.12} />
            </>
          ) : null}
          {TABS.map((t, k) => {
            const on = k === (over ?? me);
            return (
              <Pressable
                key={t.key}
                accessibilityRole="tab"
                accessibilityLabel={t.label}
                accessibilityState={{ selected: k === me }}
                onPress={() => { if (k !== me) navigateToTab(state.routes[k].key); }}
                className={`flex-1 items-center rounded-[28px] ${on ? '' : 'hover:bg-white/10'}`}
                style={{ paddingTop: 8 }}
              >
                <View style={{ height: 30, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon as={t.icon} size="md" className={on ? 'text-primary' : 'text-white/70'} />
                </View>
                <Text numberOfLines={1} maxFontSizeMultiplier={1.1} className={`leading-[15px] ${slot < 42 ? 'text-[7px]' : slot < 50 ? 'text-[8px]' : slot < 56 ? 'text-[9px]' : 'text-[10px]'} ${on ? 'font-semibold text-white' : 'text-white/70'}`}>{t.label}</Text>
              </Pressable>
            );
          })}
        </View>
        {add ? (
          <AddButton add={add} />
        ) : null}
      </View>
    </SafeAreaView>
  );
}
