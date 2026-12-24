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
/** Put away for now. To bring it back: true here, and take "bank-notices" out of expo.autolinking.exclude in package.json. */
const READY = false;
const phone = requireOptionalNativeModule<Native>('BankNotices');

/** `known`: what the person said about each name, and whether to write it down without asking. */
export type Known = Record<string, { answer: Answer; direct: boolean; /** What the person calls it: "João" is "Faxina". */ title?: string }>;
export type NoticeState = { owner: string | null; access: boolean; packages: string[]; installed: string[]; items: RawNotice[]; known: Known; /** The app's account of each bank, when the person had to say it. */ chosen: Record<string, string> };
const EMPTY: NoticeState = { owner: null, access: false, packages: [], installed: [], items: [], known: {}, chosen: {} };
const KEY = 'zelo.avisos';

let demo: NoticeState | null = null;
function sample(): NoticeState {
  const ago = (hours: number) => Date.now() - hours * 36e5;
  return {
    owner: 'demo', access: true, packages: ['com.nu.production', 'com.itau', 'br.com.intermedium'], installed: BANKS.slice(0, 4).concat(BANKS.filter(b => /^(Caixa|C6 Bank|PicPay|Mercado Pago)$/.test(b.name))).map(b => b.pkg), known: {}, chosen: {},
    items: [
      { id: 'd1', pkg: 'com.nu.production', text: 'Compra aprovada\nCompra de R$ 45,90 APROVADA em PADARIA SOL', at: ago(1) },
      { id: 'd2', pkg: 'com.itau', text: 'Pix recebido\nVocê recebeu um Pix de R$ 150,00 de Ana Souza', at: ago(3) },
      { id: 'd3', pkg: 'com.nu.production', text: 'Pix enviado\nPix de R$ 80,00 enviado para João Silva', at: ago(5) },
      { id: 'd5', pkg: 'br.com.intermedium', text: 'Pix enviado\nVocê enviou um Pix de R$ 300,00', at: ago(26) },
      { id: 'd6', pkg: 'com.nu.production', text: 'Pix recebido\nVocê recebeu um Pix de R$ 300,00', at: ago(26) + 60_000 },
      { id: 'd4', pkg: 'com.itau', text: 'Débito automático\nDébito automático de R$ 212,40 realizado: ENERGIA', at: ago(20) },
    ],
  };
}

export const canReadNotices = () => READY && (isDemo() || !!phone);
const state = signal<NoticeState>(EMPTY);
export const useNoticeState = state.use;
export const noticeState = state.get;

let known: { owner: string; list: Known; chosen?: Record<string, string> } | null = null;
const ready = AsyncStorage.getItem(KEY).then(raw => { known = raw ? (JSON.parse(raw) as typeof known) : null; }).catch(() => undefined);

export async function refreshNotices() {
  if (!READY) return;
  if (isDemo()) { demo ??= sample(); state.set({ ...demo }); return; }
  demo = null; // the next visit to the demo starts from the examples again
  if (!phone) { state.set(EMPTY); return; }
  await ready;
  try {
    const d = JSON.parse(phone.read()) as Partial<{ owner: string; packages: string[]; items: RawNotice[] }>;
    const owner = d.owner ?? null;
    state.set({
      owner, access: phone.hasAccess(), packages: d.packages ?? [], installed: phone.installed(BANKS.map(b => b.pkg)), items: d.items ?? [],
      known: known && known.owner === owner ? known.list : {}, chosen: known && known.owner === owner ? known.chosen ?? {} : {},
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
export function rememberAnswer(name: string, answer: Answer, direct: boolean, title = '') {
  keep({ known: { ...state.get().known, [name]: { answer, direct, title } } });
}
/** An empty id means "none of them": it is not asked again. */
export const rememberAccountOf = (pkg: string, accountId: string) => keep({ chosen: { ...state.get().chosen, [pkg]: accountId } });
function keep(change: Partial<Pick<NoticeState, 'known' | 'chosen'>>) {
  const now = { ...state.get(), ...change };
  state.set(now);
  if (demo) { demo = { ...demo, ...change }; return; }
  if (!now.owner) return;
  known = { owner: now.owner, list: now.known, chosen: now.chosen };
  void AsyncStorage.setItem(KEY, JSON.stringify(known)).catch(() => undefined);
}
function forget() {
  known = null;
  if (demo) demo = { ...demo, known: {}, chosen: {} };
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
