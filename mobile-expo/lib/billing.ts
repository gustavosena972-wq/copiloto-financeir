// Google Play Billing. Plans are 30-day one-time products; the server checks
// each purchase with Google, grants the access and consumes the purchase.
// Nothing here decides who has access: a purchase only counts after the
// `google-play-purchase` function confirms it.
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';

import { supabase } from './supabase';
import type { Access, PlanKey } from './types';

export type Plan = {
  key: PlanKey;
  product: string;
  name: string;
  price: number;
  people: string;
  perks: string[];
};

export const PLANS: Plan[] = [
  {
    key: 'pro', product: 'copiloto_pro_30d', name: 'Pessoal', price: 23.9, people: 'Até 2 pessoas',
    perks: ['Transações, contas, cartões e metas sem limite', 'Contas fixas, relatórios e importação de extrato', 'Backup dos seus dados'],
  },
  {
    key: 'max', product: 'copiloto_max_30d', name: 'Família', price: 35.9, people: 'Até 6 pessoas',
    perks: ['Tudo do plano Pessoal', 'Convide a família por código', 'Cada pessoa com o próprio login'],
  },
];

export const billingAvailable = Platform.OS === 'android';

type Iap = typeof import('expo-iap');
// Loaded on demand: the module only exists in the Android build.
function iap(): Iap {
  if (!billingAvailable) throw new Error('O pagamento está disponível no app Android, pelo Google Play.');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('expo-iap') as Iap;
}

/** Same id the server expects: ties the purchase to this user and family. */
export function accountToken(access: Pick<Access, 'userId' | 'familyId'>): Promise<string> {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `copiloto-play-v1:${access.userId}:${access.familyId}`);
}

/** Store prices (already formatted for the user's country), by product id. */
export async function storePrices(): Promise<Record<string, string>> {
  const m = iap();
  await m.initConnection();
  const items = await m.fetchProducts({ skus: PLANS.map(p => p.product), type: 'in-app' });
  const out: Record<string, string> = {};
  for (const it of (items ?? []) as { id: string; displayPrice: string }[]) out[it.id] = it.displayPrice;
  return out;
}

async function confirmOnServer(productId: string, purchaseToken: string): Promise<{ status: string; until: string | null }> {
  const { data, error } = await supabase.functions.invoke('google-play-purchase', { body: { productId, purchaseToken } });
  if (error) {
    let msg = '';
    try { msg = ((await (error as { context?: Response }).context?.json?.()) as { error?: string })?.error ?? ''; } catch { /* no body */ }
    throw new Error(msg || 'Não foi possível confirmar a compra. Tente novamente em instantes.');
  }
  const r = data as { ok?: boolean; status?: string; acesso_ate?: string; error?: string };
  if (!r?.ok) throw new Error(r?.error || 'Não foi possível confirmar a compra.');
  return { status: r.status ?? 'aprovado', until: r.acesso_ate ?? null };
}

/** Opens the Google Play payment sheet and returns once the server confirmed. */
export async function buy(plan: Plan, access: Pick<Access, 'userId' | 'familyId'>): Promise<{ status: string; until: string | null }> {
  const m = iap();
  await m.initConnection();
  const accountId = await accountToken(access);
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (fn: () => void) => { if (done) return; done = true; ok.remove(); bad.remove(); fn(); };
    const ok = m.purchaseUpdatedListener(async purchase => {
      if (purchase.productId !== plan.product || !purchase.purchaseToken) return;
      // Slow payment methods: Google confirms later, so there is nothing to grant yet.
      if (purchase.purchaseState === 'pending') { finish(() => resolve({ status: 'pendente', until: null })); return; }
      try {
        const r = await confirmOnServer(purchase.productId, purchase.purchaseToken);
        finish(() => resolve(r));
      } catch (e) { finish(() => reject(e)); }
    });
    const bad = m.purchaseErrorListener(err => {
      const cancelled = /cancel/i.test(`${err.code} ${err.message}`);
      finish(() => reject(new Error(cancelled ? 'Compra cancelada.' : err.message || 'Não foi possível concluir a compra.')));
    });
    m.requestPurchase({ type: 'in-app', request: { google: { skus: [plan.product], obfuscatedAccountId: accountId } } })
      .catch(e => finish(() => reject(e instanceof Error ? e : new Error('Não foi possível abrir o Google Play.'))));
  });
}

/** Finishes purchases that were paid but not confirmed (e.g. the app closed mid-way). */
export async function recoverPurchases(): Promise<number> {
  const m = iap();
  await m.initConnection();
  const known = new Set(PLANS.map(p => p.product));
  const list = ((await m.getAvailablePurchases()) ?? []) as { productId: string; purchaseToken?: string | null; purchaseState?: string }[];
  let n = 0;
  let failure: unknown = null;
  for (const p of list) {
    if (!known.has(p.productId) || !p.purchaseToken || p.purchaseState === 'pending') continue;
    // One purchase that fails must not hold back the others.
    try { if ((await confirmOnServer(p.productId, p.purchaseToken)).status === 'aprovado') n++; } catch (e) { failure = e; }
  }
  if (!n && failure) throw failure;
  return n;
}

let checkedFor: string | null = null;
/** Once per login, quietly: Google refunds purchases that nobody confirms within 3 days. */
export async function recoverOnOpen(userId: string): Promise<boolean> {
  if (!billingAvailable || checkedFor === userId) return false;
  checkedFor = userId;
  try { return (await recoverPurchases()) > 0; } catch { return false; }
}
