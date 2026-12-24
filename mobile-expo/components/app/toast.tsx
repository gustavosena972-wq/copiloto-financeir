// A short confirmation, given only after the data was really saved.
import React, { useEffect, useRef } from 'react';
import { Animated } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Buddy } from '@/components/app/buddy';
import { HStack } from '@/components/ui/hstack';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { queryClient } from '@/lib/queries';
import { signal } from '@/lib/signal';

const current = signal<{ text: string; n: number; undo?: () => void; sorry?: boolean } | null>(null);
/** `sorry` takes the big smile away, for news that are not good. */
export const toast = (text: string, undo?: () => void, sorry?: boolean) => current.set({ text, undo, sorry, n: (current.get()?.n ?? 0) + 1 });
/** Runs the undo, refreshes the screens and says whether it worked. */
export const toastUndo = (text: string, undo: () => Promise<unknown>) => toast(text, () => {
  undo().then(() => queryClient.invalidateQueries()).then(() => toast('Pronto, voltou como estava'), () => toast('Não consegui desfazer. Veja a internet e anote de novo.'));
});

export function ToastHost() {
  const t = current.use();
  // A new notice is a new element: reusing the one that is fading out left its button dead.
  return t ? <Toast key={t.n} {...t} /> : null;
}

function Toast({ text, undo, sorry }: { text: string; undo?: () => void; sorry?: boolean }) {
  const { bottom } = useSafeAreaInsets();
  const show = useRef(new Animated.Value(0)).current;
  const wait = undo ? 7000 : text.length > 34 ? 4500 : 2400;
  useEffect(() => {
    const run = Animated.sequence([
      Animated.timing(show, { toValue: 1, duration: 200, useNativeDriver: false }),
      Animated.delay(wait),
      Animated.timing(show, { toValue: 0, duration: 220, useNativeDriver: false }),
    ]);
    run.start(({ finished }) => { if (finished) current.set(null); });
    return () => run.stop();
  }, [show, wait]);
  return (
    <Animated.View accessibilityLiveRegion="polite" accessibilityRole="alert"
      style={{ position: 'absolute', bottom: bottom + 96, left: 16, right: 16, alignItems: 'center', pointerEvents: undo ? 'box-none' : 'none', opacity: show, transform: [{ translateY: show.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }] }}>
      <HStack className="items-center gap-3 rounded-full border border-border bg-card py-2 pl-3 pr-5 shadow-lg">
        <Buddy size={44} mood={sorry ? 'moeda' : 'feliz'} still />
        <Text bold className="shrink text-foreground">{text}</Text>
        {undo ? (
          <Pressable accessibilityRole="button" onPress={() => { current.set(null); undo(); }} hitSlop={6} className="h-11 justify-center rounded-full bg-secondary px-4 hover:bg-border active:bg-border">
            <Text bold className="text-foreground">Desfazer</Text>
          </Pressable>
        ) : null}
      </HStack>
    </Animated.View>
  );
}
