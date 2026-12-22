// The app's character: a shield that looks after a coin, which is what "zelo" means.
// Tap: a different trick each time. Hold: hearts. Drag: it follows the finger and springs back.
// Many quick taps make it dizzy. With reduced motion only the face and the words change.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, PanResponder, Platform, Vibration, View } from 'react-native';
import Svg, { Circle, Ellipse, Path } from 'react-native-svg';

import { Text } from '@/components/ui/text';

const INK = '#101114';
const GOLD = '#ffc33d';
const OUTER = 'M60 9 C70 17 84 21 99 22 Q106 22.5 106 30 V60 C106 86 86 101 60 110 C34 101 14 86 14 60 V30 Q14 22.5 21 22 C36 21 50 17 60 9 Z';
const INNER = 'M60 18 C71 25.5 84 29 98 30 V60 C98 81 82 93 60 101.5 C38 93 22 81 22 60 V30 C36 29 49 25.5 60 18 Z';
const HALF = 'M60 18 C49 25.5 36 29 22 30 V60 C22 81 38 93 60 101.5 Z';
const ARMS = {
  oi: 'M16 64 Q2 72 4 88 M104 58 Q120 50 116 30',
  feliz: 'M16 58 Q0 50 4 30 M104 58 Q120 50 116 30',
  moeda: 'M15 62 Q14 86 43 90 M105 62 Q106 86 77 90',
};
const COIN = 'M64.5 83 q-4.5 -4 -8 -1 q-2.5 3.5 3.5 5 q6 1.5 3.5 5 q-3.5 3 -8 -1 M60 78 v2.5 M60 93.5 v2.5';
const HEART = 'M12 21 C4 15 1 11 1 7 C1 3.5 3.5 1.5 6.5 1.5 C9 1.5 11 3 12 5 C13 3 15 1.5 17.5 1.5 C20.5 1.5 23 3.5 23 7 C23 11 20 15 12 21 Z';

/** oi: waves. feliz: celebrates. moeda: holds the coin. */
export type Mood = keyof typeof ARMS;
type Face = 'normal' | 'feliz' | 'tonto' | 'amor' | 'pisca' | 'surpresa';
type Bits = 'confete' | 'amor' | null;

function Line({ d, w, color = INK }: { d: string; w: number; color?: string }) {
  return <Path d={d} stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" fill="none" />;
}

function Eye({ x, down, wide }: { x: number; down: boolean; wide?: boolean }) {
  const px = wide ? x : down ? 60 + (x - 60) * 0.93 : x + 2;
  const py = down && !wide ? 54 : 50;
  return (
    <>
      <Ellipse cx={x} cy={50} rx={wide ? 9.5 : 8} ry={wide ? 11 : 9} fill="#fff" />
      <Circle cx={px} cy={py} r={wide ? 3.6 : 4.6} fill={INK} />
      <Circle cx={px + 1.5} cy={py - 1.7} r={1.5} fill="#fff" />
    </>
  );
}

function Eyes({ face, down }: { face: Face; down: boolean }) {
  if (face === 'feliz') return <Line d="M39 54 q7 -9 14 0 M67 54 q7 -9 14 0" w={5} color="#fff" />;
  if (face === 'tonto') return <Line d="M40 44 l12 12 M52 44 l-12 12 M68 44 l12 12 M80 44 l-12 12" w={4.5} color="#fff" />;
  if (face === 'amor') return <>{[36, 64].map(x => <Path key={x} d={HEART} fill="#fff" transform={`translate(${x} 41) scale(0.84)`} />)}</>;
  if (face === 'pisca') return <><Eye x={46} down={false} /><Line d="M67 52 q7 -7 14 0" w={4.5} color="#fff" /></>;
  return <><Eye x={46} down={down} wide={face === 'surpresa'} /><Eye x={74} down={down} wide={face === 'surpresa'} /></>;
}

function Mouth({ face, small }: { face: Face; small: boolean }) {
  if (face === 'surpresa') return <Ellipse cx={60} cy={70} rx={4.5} ry={5.5} fill="#fff" />;
  if (face === 'tonto') return <Line d="M49 69 q5.5 -6 11 0 q5.5 6 11 0" w={4} color="#fff" />;
  if (face === 'feliz' || face === 'amor') return <Path d="M50 65 q10 15 20 0 Z" fill="#fff" stroke="#fff" strokeWidth={4} strokeLinejoin="round" />;
  return <Line d={small ? 'M55 65.5 q5 4 10 0' : 'M50 67 q10 9 20 0'} w={4.5} color="#fff" />;
}

function CoinShape() {
  return (
    <>
      <Circle cx={60} cy={87} r={15} fill={GOLD} stroke={INK} strokeWidth={4} />
      <Line d={COIN} w={2.6} color="#b87a06" />
    </>
  );
}

function Drawing({ size, mood, face, blink }: { size: number; mood: Mood; face: Face; blink: boolean }) {
  const coin = mood === 'moeda';
  return (
    <Svg width={size} height={size * (128 / 136)} viewBox="-8 0 136 128">
      <Line d="M46 104 v17 h-5 M74 104 v17 h5" w={8} />
      {coin ? null : <Line d={ARMS[mood]} w={8} />}
      <Path d={OUTER} fill={INK} />
      <Path d={INNER} fill="#1d63d8" />
      <Path d={HALF} fill="#3d82f0" />
      {blink && face === 'normal' ? <Line d="M39 51 h14 M67 51 h14" w={4.5} color="#fff" /> : <Eyes face={face} down={coin} />}
      <Mouth face={face} small={coin} />
      {coin ? <><CoinShape /><Line d={ARMS.moeda} w={8} /></> : null}
    </Svg>
  );
}

type Trick = 'pula' | 'gira' | 'moeda' | 'pisca';
const TRICKS: { trick: Trick; say: string }[] = [
  { trick: 'pula', say: 'Oi! Eu sou o Zelo.' },
  { trick: 'moeda', say: 'Cara ou coroa?' },
  { trick: 'gira', say: 'Olha o que eu sei fazer!' },
  { trick: 'pisca', say: 'Cada real conta.' },
  { trick: 'pula', say: 'Anotou, tá guardado!' },
];
const BITS = Array.from({ length: 10 }, (_, k) => ({ a: (k / 10) * Math.PI * 2 + 0.3, far: k % 2 ? 0.72 : 0.95, color: ['#1d63d8', GOLD, INK][k % 3] }));

/**
 * `onPoke` runs on each tap (e.g. to change the tip beside it); with `quiet` it shows no speech
 * bubble of its own. `still` makes it a plain drawing.
 */
export function Buddy({ size = 104, mood = 'oi', quiet, still, onPoke }: {
  size?: number; mood?: Mood; quiet?: boolean; still?: boolean; onPoke?: () => void;
}) {
  const v = useRef({
    y: new Animated.Value(0), spin: new Animated.Value(0), squash: new Animated.Value(1),
    bits: new Animated.Value(0), coin: new Animated.Value(0), pan: new Animated.ValueXY({ x: 0, y: 0 }),
  }).current;
  const [face, setFace] = useState<Face>('normal');
  const [pose, setPose] = useState<Mood | null>(null);
  const [bits, setBits] = useState<Bits>(null);
  const [tossing, setTossing] = useState(false);
  const [say, setSay] = useState<string | null>(null);
  const [blink, setBlink] = useState(false);
  const [calm, setCalm] = useState(true); // reduced motion

  useEffect(() => { AccessibilityInfo.isReduceMotionEnabled().then(setCalm).catch(() => {}); }, []);
  useEffect(() => {
    if (calm || still) return;
    let open: ReturnType<typeof setTimeout>;
    const t = setInterval(() => { setBlink(true); open = setTimeout(() => setBlink(false), 140); }, 3800);
    return () => { clearInterval(t); clearTimeout(open); };
  }, [calm, still]);

  // The gesture handler is made once, so it reads what it needs from here.
  const live = useRef({ calm, quiet, onPoke });
  live.current = { calm, quiet, onPoke };

  const play = useMemo(() => {
    let turn = 0;
    let quick = 0;
    let lastTap = 0;
    let rest: ReturnType<typeof setTimeout> | undefined;
    let hold: ReturnType<typeof setTimeout> | undefined;
    let dragging = false;
    let held = false;
    const to = (x: Animated.Value, toValue: number, duration: number, easing = Easing.out(Easing.quad)) => Animated.timing(x, { toValue, duration, easing, useNativeDriver: false });
    const buzz = (ms: number) => { if (Platform.OS === 'android') Vibration.vibrate(ms); };
    const settle = (after: number) => {
      clearTimeout(rest);
      rest = setTimeout(() => { setFace('normal'); setPose(null); setBits(null); setTossing(false); setSay(null); }, after);
    };
    const talk = (text: string) => { if (!live.current.quiet) setSay(text); };
    const burst = (kind: Bits) => {
      if (live.current.calm) return;
      setBits(kind); v.bits.setValue(0); to(v.bits, 1, 900).start();
    };
    const jump = (h: number) => Animated.sequence([
      to(v.squash, 0.86, 80), Animated.parallel([to(v.squash, 1.06, 120), to(v.y, -size * h, 210)]),
      Animated.parallel([to(v.y, 0, 230, Easing.in(Easing.quad)), to(v.squash, 1, 230)]), to(v.squash, 0.9, 70), to(v.squash, 1, 130),
    ]);
    const twirl = (turns: number, ms: number) => { v.spin.setValue(0); return to(v.spin, turns, ms, Easing.out(Easing.cubic)); };

    const tap = () => {
      const now = Date.now();
      quick = now - lastTap < 420 ? quick + 1 : 1;
      lastTap = now;
      live.current.onPoke?.();
      buzz(12);
      if (quick >= 5) {
        quick = 0;
        setFace('tonto'); setPose('oi'); setTossing(false); talk('Calma, fiquei tonto!');
        if (!live.current.calm) twirl(3, 1100).start(() => v.spin.setValue(0));
        settle(2400);
        return;
      }
      const { trick, say: text } = TRICKS[turn++ % TRICKS.length];
      talk(text);
      setTossing(false);
      setFace(trick === 'pisca' ? 'pisca' : 'feliz');
      setPose(trick === 'pisca' ? 'oi' : 'feliz');
      settle(2100);
      if (live.current.calm) return;
      v.y.stopAnimation(); v.squash.stopAnimation();
      if (trick === 'pula') { burst('confete'); jump(0.3).start(); }
      if (trick === 'gira') { burst('confete'); Animated.parallel([jump(0.22), twirl(1, 560)]).start(() => v.spin.setValue(0)); }
      if (trick === 'pisca') jump(0.1).start();
      if (trick === 'moeda') { setTossing(true); v.coin.setValue(0); to(v.coin, 1, 1150, Easing.linear).start(() => setTossing(false)); }
    };
    const hug = () => {
      held = true;
      buzz(25);
      setFace('amor'); setPose('feliz'); talk('Pode deixar, eu cuido.'); burst('amor'); settle(2300);
    };
    const release = () => {
      clearTimeout(hold);
      if (live.current.calm) v.squash.setValue(1); else to(v.squash, 1, 120).start();
      if (dragging) {
        dragging = false;
        setFace('feliz'); talk('Voltei pro meu posto!'); settle(1700);
        Animated.spring(v.pan, { toValue: { x: 0, y: 0 }, friction: 4, tension: 90, useNativeDriver: false }).start();
      }
    };
    const responder = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        held = false; dragging = false;
        clearTimeout(hold);
        hold = setTimeout(hug, 480);
        if (!live.current.calm) to(v.squash, 0.9, 90).start();
      },
      onPanResponderMove: (_, g) => {
        if (live.current.calm) return;
        const d = Math.hypot(g.dx, g.dy);
        if (!dragging && d < 8) return;
        if (!dragging) { dragging = true; clearTimeout(hold); clearTimeout(rest); setBits(null); setFace('surpresa'); setPose('feliz'); talk('Opa, aonde vamos?'); v.squash.setValue(1); }
        // The further it goes, the harder it pulls back.
        const k = Math.min(1, (size * 1.1) / (size * 0.6 + d));
        v.pan.setValue({ x: g.dx * k, y: g.dy * k });
      },
      onPanResponderRelease: () => { const was = dragging; release(); if (!was && !held) tap(); },
      onPanResponderTerminate: release,
    });
    return { handlers: responder.panHandlers, stop: () => { clearTimeout(rest); clearTimeout(hold); } };
  }, [size, v]);
  useEffect(() => play.stop, [play]);

  const h = size * (128 / 136);
  if (still) return <Drawing size={size} mood={mood} face={mood === 'feliz' ? 'feliz' : 'normal'} blink={false} />;
  const shown = pose ?? mood;
  const web = Platform.OS === 'web' ? ({ touchAction: 'none', userSelect: 'none', cursor: 'pointer' } as object) : null;
  return (
    <View aria-hidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: h, zIndex: 20 }}>
      {bits ? BITS.map((b, k) => (
        <Animated.View key={k} style={{
          position: 'absolute', left: size / 2 - 6, top: h / 2 - 6, pointerEvents: 'none',
          opacity: v.bits.interpolate({ inputRange: [0, 0.1, 0.65, 1], outputRange: [0, 1, 1, 0] }),
          transform: [
            { translateX: v.bits.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(b.a) * size * b.far] }) },
            { translateY: v.bits.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, Math.sin(b.a) * size * b.far * 0.8, Math.sin(b.a) * size * b.far * 0.8 + 14] }) },
            { rotate: `${k * 40}deg` },
          ],
        }}>
          {bits === 'amor' ? <View style={{ transform: [{ rotate: `${-k * 40}deg` }] }}><Svg width={16} height={16} viewBox="0 0 24 22"><Path d={HEART} fill="#1d63d8" /></Svg></View>
            : <View style={{ width: 10, height: k % 2 ? 10 : 5, borderRadius: k % 2 ? 5 : 2, backgroundColor: b.color }} />}
        </Animated.View>
      )) : null}
      <Animated.View {...play.handlers} style={[web, {
        width: size, height: h,
        transform: [
          { translateX: v.pan.x }, { translateY: Animated.add(v.y, v.pan.y) },
          { rotate: Animated.add(v.spin, Animated.divide(v.pan.x, size * 14)).interpolate({ inputRange: [-1, 0, 1], outputRange: ['-360deg', '0deg', '360deg'], extrapolate: 'extend' }) },
          { scaleY: v.squash },
        ],
      }]}>
        <Drawing size={size} mood={shown} face={face === 'normal' && mood === 'feliz' ? 'feliz' : face} blink={blink} />
      </Animated.View>
      {tossing ? (
        <Animated.View style={{
          position: 'absolute', left: size / 2 - size * 0.14, top: -size * 0.06, pointerEvents: 'none',
          transform: [
            { translateY: v.coin.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, -size * 0.34, -size * 0.46, -size * 0.34, 0] }) },
            { scaleX: v.coin.interpolate({ inputRange: [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1], outputRange: [1, 0.1, 1, 0.1, 1, 0.1, 1, 0.1, 1] }) },
          ],
        }}>
          <Svg width={size * 0.28} height={size * 0.28} viewBox="42 69 36 36"><CoinShape /></Svg>
        </Animated.View>
      ) : null}
      {say ? (
        <Animated.View style={{ position: 'absolute', bottom: h + size * 0.04, left: size / 2 - 120, width: 240, alignItems: 'center', pointerEvents: 'none', transform: [{ translateX: v.pan.x }, { translateY: Animated.add(v.y, v.pan.y) }] }}>
          <View className="rounded-2xl bg-highlight px-4 py-2 shadow-lg"><Text size="sm" bold className="text-center text-white">{say}</Text></View>
        </Animated.View>
      ) : null}
    </View>
  );
}
