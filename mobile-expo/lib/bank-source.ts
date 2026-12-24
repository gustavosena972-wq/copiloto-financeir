// The door to the phone: which bank notices wait to be checked. Android only; the demo has ready examples.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireOptionalNativeModule } from 'expo';

import type { Answer, RawNotice } from './bank-inbox';
import { BANKS } from './banks';
import { isDemo } from './mode';
import { signal } from './signal';

type Native = {
  hasAccess(): boolean; installed(pkgs: string[]): string[]; setup(owner: string, pkgs: string[]): void;
  read(): string; remove(ids: string[]): void; openAccess(): void;
};
const phone = requireOptionalNativeModule<Native>('BankNotices');

/** `known`: what the person said about each name, and whether to write it down without asking. */
export type Known = Record<string, { answer: Answer; direct: boolean }>;
export type NoticeState = { owner: string | null; access: boolean; packages: string[]; installed: string[]; items: RawNotice[]; known: Known };
const EMPTY: NoticeState = { owner: null, access: false, packages: [], installed: [], items: [], known: {} };
const KEY = 'zelo.avisos';

let demo: NoticeState | null = null;
function sample(): NoticeState {
  const ago = (hours: number) => Date.now() - hours * 36e5;
  return {
    owner: 'demo', access: true, packages: ['com.nu.production', 'com.itau'], installed: BANKS.slice(0, 4).concat(BANKS.filter(b => /^(Caixa|C6 Bank|PicPay|Mercado Pago)$/.test(b.name))).map(b => b.pkg), known: {},
    items: [
      { id: 'd1', pkg: 'com.nu.production', text: 'Compra aprovada\nCompra de R$ 45,90 APROVADA em PADARIA SOL', at: ago(1) },
      { id: 'd2', pkg: 'com.itau', text: 'Pix recebido\nVocê recebeu um Pix de R$ 150,00 de Ana Souza', at: ago(3) },
      { id: 'd3', pkg: 'com.nu.production', text: 'Pix enviado\nPix de R$ 80,00 enviado para João Silva', at: ago(5) },
      { id: 'd4', pkg: 'com.itau', text: 'Débito automático\nDébito automático de R$ 212,40 realizado: ENERGIA', at: ago(20) },
    ],
  };
}

export const canReadNotices = () => isDemo() || !!phone;
const state = signal<NoticeState>(EMPTY);
export const useNoticeState = state.use;
export const noticeState = state.get;

let known: { owner: string; list: Known } | null = null;
const ready = AsyncStorage.getItem(KEY).then(raw => { known = raw ? (JSON.parse(raw) as typeof known) : null; }).catch(() => undefined);

export async function refreshNotices() {
  if (isDemo()) { demo ??= sample(); state.set({ ...demo }); return; }
  demo = null; // the next visit to the demo starts from the examples again
  if (!phone) { state.set(EMPTY); return; }
  await ready;
  try {
    const d = JSON.parse(phone.read()) as Partial<{ owner: string; packages: string[]; items: RawNotice[] }>;
    const owner = d.owner ?? null;
    state.set({
      owner, access: phone.hasAccess(), packages: d.packages ?? [], installed: phone.installed(BANKS.map(b => b.pkg)), items: d.items ?? [],
      known: known && known.owner === owner ? known.list : {},
    });
  } catch { state.set(EMPTY); }
}

export function setNoticeBanks(owner: string, packages: string[]) {
  if (demo) demo = { ...demo, packages, items: demo.items.filter(i => packages.includes(i.pkg)) };
  else phone?.setup(owner, packages);
  if (!packages.length) forget();
  void refreshNotices();
}
export function removeNotices(ids: string[]) {
  if (!ids.length) return;
  if (demo) demo = { ...demo, items: demo.items.filter(i => !ids.includes(i.id)) };
  else phone?.remove(ids);
  state.set({ ...state.get(), items: state.get().items.filter(i => !ids.includes(i.id)) });
}
export function rememberAnswer(name: string, answer: Answer, direct: boolean) {
  const now = state.get();
  const list = { ...now.known, [name]: { answer, direct } };
  state.set({ ...now, known: list });
  if (demo) { demo = { ...demo, known: list }; return; }
  if (!now.owner) return;
  known = { owner: now.owner, list };
  void AsyncStorage.setItem(KEY, JSON.stringify(known)).catch(() => undefined);
}
function forget() {
  known = null;
  if (demo) demo = { ...demo, known: {} };
  void AsyncStorage.removeItem(KEY).catch(() => undefined);
}
export const openNoticeAccess = () => phone?.openAccess();
/** Someone left this phone: nothing of the bank stays on it. */
export function stopNotices() {
  if (isDemo()) return;
  try { phone?.setup('', []); } catch { /* nothing was on */ }
  forget();
  state.set(EMPTY);
}
