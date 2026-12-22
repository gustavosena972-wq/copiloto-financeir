// The app's little character: the two bars of the logo, with eyes and feet.
// It moves only when touched.
import React, { useRef } from 'react';
import { Animated, Easing } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { Pressable } from '@/components/ui/pressable';

const INK = '#101114';
const ICE = '#b9dcf7';

export type Mood = 'oi' | 'feliz' | 'moeda';

function Drawing({ size, mood }: { size: number; mood: Mood }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Rect x="42" y="74" width="8" height="15" rx="4" fill={INK} />
      <Rect x="62" y="74" width="8" height="15" rx="4" fill={INK} />
      <Rect x="28" y="54" width="56" height="26" rx="13" fill={ICE} />
      <Rect x="14" y="24" width="60" height="34" rx="17" fill={INK} />
      {mood === 'feliz' ? (
        <>
          <Path d="M31 42 q5 -7 10 0" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" fill="none" />
          <Path d="M50 42 q5 -7 10 0" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" fill="none" />
        </>
      ) : (
        <>
          <Circle cx="37" cy="40" r="5" fill="#fff" />
          <Circle cx="56" cy="40" r="5" fill="#fff" />
          <Circle cx="38.5" cy="40.5" r="2.2" fill={INK} />
          <Circle cx="57.5" cy="40.5" r="2.2" fill={INK} />
        </>
      )}
      {mood === 'moeda' ? (
        <>
          <Circle cx="79" cy="70" r="12" fill="#fff" stroke={INK} strokeWidth="3.5" />
          <Path d="M79 64.5 v11" stroke={INK} strokeWidth="3.5" strokeLinecap="round" />
        </>
      ) : null}
    </Svg>
  );
}

export function Buddy({ size = 88, mood = 'oi' }: { size?: number; mood?: Mood }) {
  const y = useRef(new Animated.Value(0)).current;
  const [touched, setTouched] = React.useState(false);
  const hop = () => {
    setTouched(true);
    const to = (toValue: number, duration: number) => Animated.timing(y, { toValue, duration, easing: Easing.out(Easing.quad), useNativeDriver: false });
    Animated.sequence([to(-size * 0.16, 140), to(0, 160), to(-size * 0.07, 100), to(0, 120)]).start(() => setTouched(false));
  };
  return (
    <Pressable accessible={false} aria-hidden onPress={hop}>
      <Animated.View style={{ transform: [{ translateY: y }] }}><Drawing size={size} mood={touched ? 'feliz' : mood} /></Animated.View>
    </Pressable>
  );
}
