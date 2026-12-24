// Speech to text with the phone's own recognizer. The app gets only the text: no audio is kept or sent by us.
import { ExpoSpeechRecognitionModule as Speech, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { useEffect, useRef, useState } from 'react';
import { Linking, Platform } from 'react-native';

import { isDemo } from './mode';

const SAID: Record<string, string> = {
  'no-speech': 'Não ouvi nada. Toque e fale de novo.',
  'speech-timeout': 'Não ouvi nada. Toque e fale de novo.',
  network: 'Sem internet para entender a fala. Tente de novo.',
  'audio-capture': 'Outro aplicativo está usando o microfone.',
  'language-not-supported': 'Baixe o português na digitação por voz do Google.',
  busy: 'O microfone ainda está ocupado. Espere um pouco.',
};
const NO_VOICE = 'Este celular está sem reconhecimento de voz. Instale ou ative o app Google.';
const DENIED = 'Para falar, permita o microfone. Toque de novo para abrir as configurações.';

/** `onText` gets the sentence while the person speaks, and once more when it is complete. */
export function useSpeech(onText: (text: string) => void, words: string[], example = 'mercado|mercado 50|mercado 50 reais|mercado 50 reais ontem') {
  const [listening, setListening] = useState(false);
  const [level, setLevel] = useState(0); // 0 to 1, how loud the voice is
  const [problem, setProblem] = useState<string | null>(null);
  const blocked = useRef(false);
  const mine = useRef(false); // the events are global: ignore what this screen did not start
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const limit = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const finish = () => { clearTimeout(limit.current); mine.current = false; setListening(false); setLevel(0); };
  /** Some phones never say that they stopped hearing: the microphone is not left open waiting. */
  const wait = (ms: number, heard: boolean) => {
    clearTimeout(limit.current);
    limit.current = setTimeout(() => { if (!mine.current) return; finish(); Speech.abort(); if (!heard) setProblem(SAID['no-speech']); }, ms);
  };
  useSpeechRecognitionEvent('result', e => { const t = e.results[0]?.transcript?.trim(); if (mine.current && t) { wait(8000, true); onText(t); } });
  useSpeechRecognitionEvent('volumechange', e => { if (mine.current) setLevel(Math.max(0, Math.min(1, (e.value + 2) / 12))); });
  useSpeechRecognitionEvent('end', () => { if (mine.current) finish(); });
  useSpeechRecognitionEvent('error', e => {
    if (!mine.current) return;
    finish();
    if (e.error === 'aborted') return;
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { if (sample()) return; setProblem(Platform.OS === 'web' ? 'Permita o microfone no navegador.' : e.error === 'not-allowed' ? DENIED : NO_VOICE); return; }
    setProblem(SAID[e.error] ?? 'Não deu para ouvir. Tente de novo.');
  });
  useEffect(() => () => { timers.current.forEach(clearTimeout); clearTimeout(limit.current); if (mine.current) { mine.current = false; Speech.abort(); } }, []);

  /** The demo page has no microphone, so there it shows how it works with a ready sentence. */
  function sample() {
    if (Platform.OS !== 'web' || !isDemo()) return false;
    mine.current = true; setListening(true);
    example.split('|').forEach((t, k) => timers.current.push(setTimeout(() => { setLevel(k % 2 ? 0.9 : 0.4); onText(t); }, 700 + k * 500)));
    timers.current.push(setTimeout(() => { finish(); setProblem('Frase de exemplo: a demonstração não usa o microfone.'); }, 3000));
    return true;
  }

  async function toggle() {
    if (listening) { wait(3000, true); Speech.stop(); return; }
    setProblem(null);
    try {
      if (!Speech.isRecognitionAvailable()) { if (!sample()) setProblem(Platform.OS === 'web' ? 'Este navegador não entende a fala.' : NO_VOICE); return; }
      if (blocked.current) { blocked.current = false; void Linking.openSettings(); return; }
      const p = await Speech.requestPermissionsAsync();
      if (!p.granted) { blocked.current = !p.canAskAgain && Platform.OS !== 'web'; if (Platform.OS === 'web' && sample()) return; setProblem(blocked.current ? DENIED : 'Para falar, permita o uso do microfone.'); return; }
      mine.current = true; setListening(true); wait(12000, false);
      Speech.start({ lang: 'pt-BR', interimResults: true, continuous: false, maxAlternatives: 1, contextualStrings: words.slice(0, 50), volumeChangeEventOptions: { enabled: true, intervalMillis: 120 } });
    } catch { finish(); setProblem('Não deu para abrir o microfone. Tente de novo.'); }
  }
  return { listening, level, problem, toggle };
}
