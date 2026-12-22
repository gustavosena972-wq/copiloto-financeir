// Profile faces, drawn in the same simple style as the shield. Saved by key in the profile.
import React from 'react';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

const INK = '#101114';
type Hair = 'curto' | 'longo' | 'cachos' | 'coque' | 'careca' | 'bone' | 'lenco' | 'chanel' | 'topete' | 'rabo' | 'tranca' | 'ondas';
type Look = { label: string; bg: string; skin: string; hair: Hair; color: string; shirt: string; beard?: boolean; mustache?: boolean; glasses?: boolean; earrings?: boolean; wink?: boolean; grin?: boolean };

export const FACES: Record<string, Look> = {
  'rosto-1': { label: 'cabelo curto', bg: '#cfe0fb', skin: '#f0c09a', hair: 'curto', color: '#3b2417', shirt: '#1d63d8' },
  'rosto-2': { label: 'cabelo longo', bg: '#ffe3a3', skin: '#c98a5e', hair: 'longo', color: '#2a1810', shirt: '#101114', grin: true, earrings: true },
  'rosto-3': { label: 'cabelo crespo', bg: '#d8ecd9', skin: '#7a4a2e', hair: 'cachos', color: '#1c1210', shirt: '#ffc33d', grin: true },
  'rosto-4': { label: 'barba', bg: '#e3e5ea', skin: '#e2a97d', hair: 'topete', color: '#5a3018', shirt: '#2f7d5b', beard: true, grin: true },
  'rosto-5': { label: 'coque e óculos', bg: '#f7d2cf', skin: '#f3cbab', hair: 'coque', color: '#8d3f1f', shirt: '#ffffff', glasses: true },
  'rosto-6': { label: 'careca com barba', bg: '#ffe3a3', skin: '#8a5636', hair: 'careca', color: '#1c1210', shirt: '#1d63d8', beard: true, grin: true },
  'rosto-7': { label: 'boné', bg: '#d8ecd9', skin: '#d9a074', hair: 'bone', color: '#1d63d8', shirt: '#101114', wink: true },
  'rosto-8': { label: 'lenço', bg: '#cfe0fb', skin: '#e8b68d', hair: 'lenco', color: '#5b4bb0', shirt: '#5b4bb0' },
  'rosto-9': { label: 'cabelo grisalho e óculos', bg: '#e3e5ea', skin: '#eebf9b', hair: 'chanel', color: '#a9adb6', shirt: '#c43a2f', glasses: true, earrings: true },
  'rosto-10': { label: 'cabelo branco e bigode', bg: '#cfe0fb', skin: '#e9b48c', hair: 'curto', color: '#c9ccd3', shirt: '#101114', mustache: true },
  'rosto-11': { label: 'tranças', bg: '#f7d2cf', skin: '#6b3f27', hair: 'tranca', color: '#1c1210', shirt: '#1d63d8', grin: true, earrings: true },
  'rosto-12': { label: 'rabo de cavalo loiro', bg: '#d8ecd9', skin: '#f6d2b4', hair: 'rabo', color: '#d89a35', shirt: '#101114', wink: true },
};
export const isFace = (key: string | null | undefined): key is string => !!key && key in FACES;

function Back({ hair, color }: { hair: Hair; color: string }) {
  if (hair === 'longo') return <Path d="M15 56 C10 34 13 9 32 9 C51 9 54 34 49 56 Z" fill={color} />;
  if (hair === 'chanel') return <Path d="M15 43 C11 24 16 9 32 9 C48 9 53 24 49 43 Q46 46 42 44 H22 Q18 46 15 43 Z" fill={color} />;
  if (hair === 'cachos') return <G fill={color}>{[[17, 30], [14, 22], [19, 14], [27, 9], [37, 9], [45, 14], [50, 22], [47, 30], [32, 17]].map(([x, y]) => <Circle key={`${x}-${y}`} cx={x} cy={y} r={8.5} />)}</G>;
  if (hair === 'coque') return <Circle cx={32} cy={8} r={7} fill={color} />;
  if (hair === 'rabo') return <Path d="M42 13 C58 9 61 26 54 43 C51 38 50 28 44 24 Z" fill={color} />;
  if (hair === 'tranca') return <G fill={color}>{[14, 50].map(x => [30, 37, 44, 51].map(y => <Circle key={`${x}-${y}`} cx={x} cy={y} r={4.6} />))}</G>;
  if (hair === 'lenco') return <Path d="M13 60 C9 34 13 8 32 8 C51 8 55 34 51 60 Z" fill={color} />;
  return null;
}

function Front({ hair, color }: { hair: Hair; color: string }) {
  if (hair === 'careca') return null;
  if (hair === 'bone') return <><Path d="M17 25 C16 7 48 7 47 25 Z" fill={color} /><Path d="M28 21.5 H50 Q56 22 56 26 Q42 23.5 28 26.5 Z" fill={INK} /></>;
  if (hair === 'lenco') return <Path d="M17 31 C17 16 24 13 32 13 C40 13 47 16 47 31 C45 22 40 18.5 32 18.5 C24 18.5 19 22 17 31 Z M19 40 C22 50 42 50 45 40 L49 58 H15 Z" fill={color} />;
  if (hair === 'topete') return <Path d="M17.5 28 C15 14 22 6 36 7 C46 7 49 16 46.5 28 C45 22 43 20 40 19 C32 21 24 19 21 20 C19 22 18 25 17.5 28 Z" fill={color} />;
  if (hair === 'curto') return <Path d="M17.5 28 C16 15 23 10 32 10 C41 10 48 15 46.5 28 C45 23 43 20.5 40 19 C35 20 29 19.5 25 17.5 C22 20 18.5 23 17.5 28 Z" fill={color} />;
  if (hair === 'cachos') return <G fill={color}><Rect x={21} y={11} width={23} height={9} />{[21, 27, 33, 39, 44].map((x, k) => <Circle key={x} cx={x} cy={k % 2 ? 17 : 18.5} r={4.4} />)}</G>;
  // A side parting that suits long hair, bob, bun, pony tail and braids.
  return <Path d="M17.5 30 C16 14 24 11 32 11 C40 11 48 14 46.5 30 C45 24 40 21.5 36 16.5 C31 22 22 23 17.5 30 Z" fill={color} />;
}

/** Decorative: whoever uses it gives the accessible name. */
export function Face({ id, size }: { id: string; size: number }) {
  const f = FACES[id];
  if (!f) return null;
  const line = { stroke: INK, strokeWidth: 2, strokeLinecap: 'round', fill: 'none' } as const;
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Circle cx={32} cy={32} r={32} fill={f.bg} />
      <Back hair={f.hair} color={f.color} />
      <Path d="M14 58.5 Q17 50 32 50 Q47 50 50 58.5 A32 32 0 0 1 14 58.5 Z" fill={f.shirt} />
      <Rect x={27} y={42} width={10} height={11} rx={5} fill={f.skin} />
      {f.hair === 'lenco' ? null : <><Circle cx={17.8} cy={31.5} r={3.2} fill={f.skin} /><Circle cx={46.2} cy={31.5} r={3.2} fill={f.skin} /></>}
      <Ellipse cx={32} cy={30} rx={14.5} ry={16.5} fill={f.skin} />
      {f.beard ? <Path d="M17.5 30 C17.5 44 24 49 32 49 C40 49 46.5 44 46.5 30 C44.5 36 41 35.5 37 35 Q32 33.5 27 35 C23 35.5 19.5 36 17.5 30 Z" fill={f.color} /> : null}
      <Front hair={f.hair} color={f.color} />
      <Circle cx={26.3} cy={30} r={2.1} fill={INK} />
      {f.wink ? <Path d="M35 30.5 q2.7 -3 5.4 0" {...line} /> : <Circle cx={37.7} cy={30} r={2.1} fill={INK} />}
      {f.glasses ? <><Circle cx={26} cy={30} r={5} {...line} strokeWidth={1.7} /><Circle cx={38} cy={30} r={5} {...line} strokeWidth={1.7} /><Path d="M31 29.5 h2" {...line} strokeWidth={1.7} /></> : null}
      {f.mustache ? <Path d="M24.5 38.5 Q28 34.5 32 36.5 Q36 34.5 39.5 38.5 Q35.5 39.8 32 38.3 Q28.5 39.8 24.5 38.5 Z" fill="#aeb2bb" /> : null}
      {f.grin ? <Path d="M27 38 H37 Q36 43.5 32 43.5 Q28 43.5 27 38 Z" fill="#fff" stroke={INK} strokeWidth={1.4} strokeLinejoin="round" />
        : <Path d={f.mustache ? 'M29 41.5 q3 2 6 0' : 'M27.5 38.5 q4.5 4 9 0'} {...line} />}
      {f.earrings ? <><Circle cx={17.5} cy={36.5} r={1.8} fill="#ffc33d" /><Circle cx={46.5} cy={36.5} r={1.8} fill="#ffc33d" /></> : null}
    </Svg>
  );
}
