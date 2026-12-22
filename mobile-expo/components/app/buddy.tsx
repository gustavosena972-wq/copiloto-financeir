// The app's character: a shield that looks after a coin, which is what "zelo" means.
// It blinks now and then and hops when touched; with reduced motion it stays still.
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing } from 'react-native';
import Svg, { Circle, Ellipse, Path } from 'react-native-svg';

import { Pressable } from '@/components/ui/pressable';

const INK = '#101114';
const OUTER = 'M60 9 C70 17 84 21 99 22 Q106 22.5 106 30 V60 C106 86 86 101 60 110 C34 101 14 86 14 60 V30 Q14 22.5 21 22 C36 21 50 17 60 9 Z';
const INNER = 'M60 18 C71 25.5 84 29 98 30 V60 C98 81 82 93 60 101.5 C38 93 22 81 22 60 V30 C36 29 49 25.5 60 18 Z';
const HALF = 'M60 18 C49 25.5 36 29 22 30 V60 C22 81 38 93 60 101.5 Z';
const ARMS = {
  oi: 'M16 64 Q2 72 4 88 M104 58 Q120 50 116 30',
  feliz: 'M16 58 Q0 50 4 30 M104 58 Q120 50 116 30',
  moeda: 'M15 62 Q14 86 43 90 M105 62 Q106 86 77 90',
};
const COIN = 'M64.5 83 q-4.5 -4 -8 -1 q-2.5 3.5 3.5 5 q6 1.5 3.5 5 q-3.5 3 -8 -1 M60 78 v2.5 M60 93.5 v2.5';

/** oi: waves. feliz: celebrates. moeda: holds the coin. */
export type Mood = keyof typeof ARMS;

function Line({ d, w, color = INK }: { d: string; w: number; color?: string }) {
  return <Path d={d} stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" fill="none" />;
}

function Eye({ x, down }: { x: number; down: boolean }) {
  const px = down ? 60 + (x - 60) * 0.93 : x + 2;
  const py = down ? 54 : 50;
  return (
    <>
      <Ellipse cx={x} cy={50} rx={8} ry={9} fill="#fff" />
      <Circle cx={px} cy={py} r={4.6} fill={INK} />
      <Circle cx={px + 1.5} cy={py - 1.7} r={1.5} fill="#fff" />
    </>
  );
}

function Drawing({ size, mood, blink }: { size: number; mood: Mood; blink: boolean }) {
  const coin = mood === 'moeda';
  return (
    <Svg width={size} height={size * (128 / 136)} viewBox="-8 0 136 128">
      <Line d="M46 104 v17 h-5 M74 104 v17 h5" w={8} />
      {coin ? null : <Line d={ARMS[mood]} w={8} />}
      <Path d={OUTER} fill={INK} />
      <Path d={INNER} fill="#1d63d8" />
      <Path d={HALF} fill="#3d82f0" />
      {mood === 'feliz' ? <Line d="M39 54 q7 -9 14 0 M67 54 q7 -9 14 0" w={5} color="#fff" />
        : blink ? <Line d="M39 51 h14 M67 51 h14" w={4.5} color="#fff" />
        : <><Eye x={46} down={coin} /><Eye x={74} down={coin} /></>}
      {mood === 'feliz' ? <Path d="M50 65 q10 15 20 0 Z" fill="#fff" stroke="#fff" strokeWidth={4} strokeLinejoin="round" />
        : <Line d={coin ? 'M55 65.5 q5 4 10 0' : 'M50 67 q10 9 20 0'} w={4.5} color="#fff" />}
      {coin ? (
        <>
          <Circle cx={60} cy={87} r={15} fill="#ffc33d" stroke={INK} strokeWidth={4} />
          <Line d={COIN} w={2.6} color="#b87a06" />
          <Line d={ARMS.moeda} w={8} />
        </>
      ) : null}
    </Svg>
  );
}

export function Buddy({ size = 104, mood = 'oi' }: { size?: number; mood?: Mood }) {
  const y = useRef(new Animated.Value(0)).current;
  const [touched, setTouched] = useState(false);
  const [blink, setBlink] = useState(false);
  const [still, setStill] = useState(true);

  useEffect(() => { AccessibilityInfo.isReduceMotionEnabled().then(setStill).catch(() => {}); }, []);
  useEffect(() => {
    if (still) return;
    let open: ReturnType<typeof setTimeout>;
    const t = setInterval(() => { setBlink(true); open = setTimeout(() => setBlink(false), 140); }, 3800);
    return () => { clearInterval(t); clearTimeout(open); };
  }, [still]);

  const hop = () => {
    setTouched(true);
    if (still) { setTimeout(() => setTouched(false), 700); return; }
    const to = (toValue: number, duration: number) => Animated.timing(y, { toValue, duration, easing: Easing.out(Easing.quad), useNativeDriver: false });
    Animated.sequence([to(-size * 0.16, 150), to(0, 170), to(-size * 0.07, 110), to(0, 130), Animated.delay(300)]).start(() => setTouched(false));
  };
  return (
    <Pressable accessible={false} aria-hidden onPress={hop}>
      <Animated.View style={{ transform: [{ translateY: y }] }}><Drawing size={size} mood={touched ? 'feliz' : mood} blink={blink} /></Animated.View>
    </Pressable>
  );
}
