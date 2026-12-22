// A short confirmation, given only after the data was really saved.
import React, { useEffect, useRef } from 'react';
import { Animated } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Buddy } from '@/components/app/buddy';
import { HStack } from '@/components/ui/hstack';
import { Text } from '@/components/ui/text';
import { signal } from '@/lib/signal';

const current = signal<{ text: string; n: number } | null>(null);
export const toast = (text: string) => current.set({ text, n: (current.get()?.n ?? 0) + 1 });

export function ToastHost() {
  const t = current.use();
  const { bottom } = useSafeAreaInsets();
  const show = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!t) return;
    show.setValue(0);
    const run = Animated.sequence([
      Animated.timing(show, { toValue: 1, duration: 200, useNativeDriver: false }),
      Animated.delay(2400),
      Animated.timing(show, { toValue: 0, duration: 220, useNativeDriver: false }),
    ]);
    run.start(({ finished }) => { if (finished) current.set(null); });
    return () => run.stop();
  }, [t, show]);
  if (!t) return null;
  return (
    <Animated.View accessibilityLiveRegion="polite" accessibilityRole="alert"
      style={{ position: 'absolute', bottom: bottom + 96, left: 16, right: 16, alignItems: 'center', pointerEvents: 'none', opacity: show, transform: [{ translateY: show.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }] }}>
      <HStack className="items-center gap-3 rounded-full border border-border bg-card py-2 pl-3 pr-5 shadow-lg">
        <Buddy size={44} mood="feliz" still />
        <Text bold className="shrink text-foreground">{t.text}</Text>
      </HStack>
    </Animated.View>
  );
}
