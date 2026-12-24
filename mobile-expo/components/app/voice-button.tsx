import { Mic } from 'lucide-react-native';
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';

const SHAPE = [0.5, 0.8, 1, 0.7, 0.45];

/** Five bars that follow the voice. */
function Wave({ level }: { level: number }) {
  const h = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(h, { toValue: level, duration: 120, easing: Easing.out(Easing.quad), useNativeDriver: false }).start(); }, [h, level]);
  return (
    <View className="h-5 w-[23px] flex-row items-center justify-between">
      {SHAPE.map((s, k) => <Animated.View key={k} style={{ width: 3, borderRadius: 2, backgroundColor: '#fff', height: h.interpolate({ inputRange: [0, 1], outputRange: [4, 4 + 16 * s] }) }} />)}
    </View>
  );
}

/** A microphone that sits inside a text field, at its right end. */
export function MicButton({ label, listening, level, onPress }: { label: string; listening: boolean; level: number; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={listening ? 'Parar de ouvir' : label} onPress={onPress} hitSlop={6}
      className="mr-[5px] h-9 w-9 shrink-0 items-center justify-center rounded-full bg-highlight hover:opacity-80 active:opacity-80">
      {listening ? <Wave level={level} /> : <Icon as={Mic} size="md" className="text-white" />}
    </Pressable>
  );
}
