// Bottom bar and the sideways swipe between the five main tabs.
// Tap a tab, slide a finger along the bar, or swipe the page itself.
import { router } from 'expo-router';
import { Ellipsis, Home, Landmark, List, LucideIcon, Target } from 'lucide-react-native';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, LayoutChangeEvent, PanResponder, PanResponderGestureState, Platform, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';

import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';

export type TabKey = 'inicio' | 'lancamentos' | 'contas' | 'metas' | 'mais';
const TABS: { key: TabKey; label: string; icon: LucideIcon }[] = [
  { key: 'inicio', label: 'Início', icon: Home },
  { key: 'lancamentos', label: 'Transações', icon: List },
  { key: 'contas', label: 'Contas', icon: Landmark },
  { key: 'metas', label: 'Metas', icon: Target },
  { key: 'mais', label: 'Mais', icon: Ellipsis },
];
const PILL = 56;
const native = Platform.OS !== 'web';
const indexOf = (key: TabKey) => TABS.findIndex(t => t.key === key);

// Each tab is its own screen, so the one that opens needs to know where the person came from.
let previous: number | null = null;

function openTab(from: number, to: number) {
  if (to === from || !TABS[to]) return;
  previous = from;
  router.replace(`/${TABS[to].key}` as never);
}

/** Where the previous tab was (once), so the new one can slide in from the right side. */
export function useCameFrom(tab: TabKey) {
  const [from] = useState(() => previous ?? indexOf(tab));
  useEffect(() => { previous = null; }, []);
  return from;
}

/** Wraps a tab's content: follows the finger sideways and opens the neighbour tab. */
export function SwipePage({ tab, from, children }: { tab: TabKey; from: number; children: React.ReactNode }) {
  const me = indexOf(tab);
  const still = useReducedMotion();
  const x = useRef(new Animated.Value(still ? 0 : Math.sign(me - from) * 56)).current;
  useEffect(() => {
    Animated.timing(x, { toValue: 0, duration: 220, useNativeDriver: native }).start();
  }, [x]);
  const pan = useMemo(() => PanResponder.create({
    // Only clearly sideways moves: the page still scrolls up and down.
    onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
    onPanResponderMove: (_, g) => {
      const edge = (g.dx > 0 && me === 0) || (g.dx < 0 && me === TABS.length - 1);
      x.setValue(edge ? g.dx * 0.15 : g.dx * 0.6);
    },
    onPanResponderRelease: (_, g) => {
      const next = me - Math.sign(g.dx);
      if (TABS[next] && (Math.abs(g.dx) > 70 || Math.abs(g.vx) > 0.5)) openTab(me, next);
      else Animated.spring(x, { toValue: 0, bounciness: 4, useNativeDriver: native }).start();
    },
    onPanResponderTerminate: () => Animated.spring(x, { toValue: 0, useNativeDriver: native }).start(),
  }), [me, x]);
  return (
    <View style={{ flex: 1, overflow: 'hidden' }} {...pan.panHandlers}>
      <Animated.View style={{ flex: 1, transform: [{ translateX: x }] }}>{children}</Animated.View>
    </View>
  );
}

export function BottomNav({ active, from }: { active: TabKey; from: number }) {
  const me = indexOf(active);
  const still = useReducedMotion();
  const [width, setWidth] = useState(0);
  const [over, setOver] = useState(me);
  const [dragging, setDragging] = useState(false);
  const spot = useRef(new Animated.Value(still ? me : from)).current;
  const slot = width / TABS.length;

  useEffect(() => {
    if (!dragging) Animated.spring(spot, { toValue: me, bounciness: 6, speed: 16, useNativeDriver: native }).start();
  }, [spot, me, dragging]);

  const pan = useMemo(() => {
    // The bar is as wide as the screen, so the finger's position on screen gives the tab under it.
    const at = (g: PanResponderGestureState) => Math.max(0, Math.min(TABS.length - 1, (g.x0 + g.dx) / slot - 0.5));
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => slot > 0 && Math.abs(g.dx) > 8,
      onPanResponderGrant: () => setDragging(true),
      onPanResponderMove: (_, g) => { const p = at(g); spot.setValue(p); setOver(Math.round(p)); },
      onPanResponderRelease: (_, g) => { const to = Math.round(at(g)); setDragging(false); setOver(me); openTab(me, to); },
      onPanResponderTerminate: () => { setDragging(false); setOver(me); },
    });
  }, [me, slot, spot]);

  return (
    <SafeAreaView edges={['bottom']} className="border-t border-border bg-card">
      <View
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        style={{ flexDirection: 'row', paddingTop: 8, paddingBottom: 8 }}
        {...pan.panHandlers}
      >
        {slot > 0 ? (
          <Animated.View
            style={{
              position: 'absolute', top: 12, left: (slot - PILL) / 2, width: PILL, height: 32, borderRadius: 16, pointerEvents: 'none',
              transform: [{ translateX: spot.interpolate({ inputRange: [0, 1], outputRange: [0, slot] }) }, { scale: dragging ? 1.15 : 1 }],
            }}
          >
            <View className="h-full w-full rounded-full bg-highlight" />
          </Animated.View>
        ) : null}
        {TABS.map((t, k) => {
          const on = k === (dragging ? over : me);
          return (
            <Pressable
              key={t.key}
              accessibilityRole="tab"
              accessibilityLabel={t.label}
              accessibilityState={{ selected: k === me }}
              onPress={() => openTab(me, k)}
              className="flex-1 items-center gap-1 py-1"
            >
              <View className="h-8 w-14 items-center justify-center">
                <Icon as={t.icon} size="lg" className={on ? 'text-highlight-foreground' : 'text-muted-foreground'} />
              </View>
              <Text size="2xs" numberOfLines={1} className={on ? 'font-semibold text-foreground' : 'text-muted-foreground'}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}
