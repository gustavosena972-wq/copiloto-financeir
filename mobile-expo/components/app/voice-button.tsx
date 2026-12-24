import { Mic } from 'lucide-react-native';
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';

const SHAPE = [0.5, 0.8, 1, 0.7, 0.45];

/** Five bars that follow the voice. */
function Wave({ level }: { level: number }) {
  const h = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(h, { toValue: level, duration: 120, easing: Easing.out(Easing.quad), useNativeDriver: false }).start(); }, [h, level]);
  return (
    <View className="h-5 w-6 flex-row items-center justify-between">
      {SHAPE.map((s, k) => <Animated.View key={k} style={{ width: 3, borderRadius: 2, backgroundColor: '#fff', height: h.interpolate({ inputRange: [0, 1], outputRange: [4, 4 + 16 * s] }) }} />)}
    </View>
  );
}

/** Same height and shape as the other main buttons; blue, because it is the quick way. */
export function VoiceButton({ label, listening, level, onPress, heard, detail, problem }: {
  label: string; listening: boolean; level: number; onPress: () => void; heard: string; detail: string; problem: string | null;
}) {
  return (
    <VStack className="gap-2">
      <Pressable accessibilityRole="button" accessibilityLabel={listening ? 'Parar de ouvir' : label} onPress={onPress}
        className="h-12 flex-row items-center justify-center gap-2 rounded-full bg-highlight hover:opacity-90 active:scale-[0.97] web:transition-all web:duration-150">
        {listening ? <Wave level={level} /> : <Icon as={Mic} size="md" className="text-white" />}
        <Text size="sm" className="font-semibold text-white" maxFontSizeMultiplier={1.2}>{listening ? 'Ouvindo...' : label}</Text>
      </Pressable>
      {heard || problem || listening ? (
        <VStack accessibilityLiveRegion="polite" className="items-center px-1">
          {heard ? <Text size="sm" className="text-center text-foreground">“{heard}”</Text> : listening ? <Text size="sm" className="text-center text-muted-foreground">Diga, por exemplo: “mercado 50 reais”</Text> : null}
          {problem ? <Text size="sm" className="text-center text-muted-foreground">{problem}</Text> : heard ? <Text size="sm" className="text-center text-muted-foreground">{detail}</Text> : null}
        </VStack>
      ) : null}
    </VStack>
  );
}
