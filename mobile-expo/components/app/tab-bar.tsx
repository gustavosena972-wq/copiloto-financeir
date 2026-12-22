// Bottom bar of the main tabs. The blue pill follows the page while it is dragged,
// and sliding a finger along the bar opens each tab it passes over.
import type { MaterialTopTabBarProps } from 'expo-router/js-top-tabs';
import { Ellipsis, Home, Landmark, List, LucideIcon, Target } from 'lucide-react-native';
import React, { useMemo, useRef, useState } from 'react';
import { Animated, LayoutChangeEvent, PanResponder, PanResponderGestureState, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';

export const TABS: { key: string; label: string; icon: LucideIcon }[] = [
  { key: 'inicio', label: 'Início', icon: Home },
  { key: 'lancamentos', label: 'Transações', icon: List },
  { key: 'contas', label: 'Contas', icon: Landmark },
  { key: 'metas', label: 'Metas', icon: Target },
  { key: 'mais', label: 'Mais', icon: Ellipsis },
];
const PILL = 56;
const LAST = TABS.length - 1;

function Pill({ left, x, scale = 1, hidden }: { left: number; x: Animated.Value | Animated.AnimatedInterpolation<number> | Animated.AnimatedMultiplication; scale?: number; hidden: boolean }) {
  return (
    <Animated.View style={{ position: 'absolute', top: 12, left, width: PILL, height: 32, pointerEvents: 'none', transform: [{ translateX: x }, { scale }] }}>
      <View className={`h-full w-full rounded-full bg-highlight ${hidden ? 'opacity-0' : ''}`} />
    </Animated.View>
  );
}

export function BottomNav({ state, position, navigateToTab }: MaterialTopTabBarProps) {
  const me = state.index;
  const [width, setWidth] = useState(0);
  const [over, setOver] = useState<number | null>(null); // tab under the finger while it slides on the bar
  const finger = useRef(new Animated.Value(0)).current;
  const slot = width / TABS.length;

  // The responder is created once per layout, so it reads the current values from here.
  const live = useRef({ me, go: (_: number) => {} });
  live.current = { me, go: k => navigateToTab(state.routes[k].key) };

  const pan = useMemo(() => {
    let last = 0;
    // The bar is as wide as the screen, so the finger's position on screen gives the tab under it.
    const at = (g: PanResponderGestureState) => Math.max(0, Math.min(LAST, (g.x0 + g.dx) / slot - 0.5));
    const settle = () => Animated.timing(finger, { toValue: last * slot, duration: 160, useNativeDriver: false }).start(() => setOver(null));
    const move = (g: PanResponderGestureState) => {
      const p = at(g);
      finger.setValue(p * slot);
      const k = Math.round(p);
      if (k !== last) { last = k; setOver(k); live.current.go(k); }
    };
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => slot > 0 && Math.abs(g.dx) > 8,
      onPanResponderGrant: (_, g) => { last = live.current.me; finger.stopAnimation(); finger.setValue(at(g) * slot); setOver(last); },
      onPanResponderMove: (_, g) => move(g),
      onPanResponderRelease: settle,
      onPanResponderTerminate: settle,
    });
  }, [slot, finger]);

  const left = (slot - PILL) / 2;
  return (
    <SafeAreaView edges={['bottom']} className="border-t border-border bg-card">
      <View
        accessibilityRole="tablist"
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        style={{ flexDirection: 'row', paddingTop: 8, paddingBottom: 8 }}
        {...pan.panHandlers}
      >
        {slot > 0 ? (
          <>
            <Pill left={left} hidden={over !== null} x={Animated.multiply(position, slot)} />
            <Pill left={left} hidden={over === null} x={finger} scale={1.15} />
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
              className="flex-1 items-center gap-1 py-1"
            >
              <Animated.View style={{ height: 32, width: 56, alignItems: 'center', justifyContent: 'center', transform: [{ scale: position.interpolate({ inputRange: [k - 1, k, k + 1], outputRange: [1, 1.12, 1], extrapolate: 'clamp' }) }] }}>
                <Icon as={t.icon} size="lg" className={on ? 'text-highlight-foreground' : 'text-muted-foreground'} />
              </Animated.View>
              <Text size="2xs" numberOfLines={1} className={on ? 'font-semibold text-foreground' : 'text-muted-foreground'}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}
