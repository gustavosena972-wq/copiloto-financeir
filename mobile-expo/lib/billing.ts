// Google Play subscriptions. Google charges, renews and cancels; the server checks each one with
// Google and only then gives access. Nothing here decides who has access.
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';

import type { Cycle } from './plans';
import { PLANS, type Plan } from './plans';
import { supabase } from './supabase';
import type { Access } from './types';

export { PLANS, type Cycle, type Plan } from './plans';

const PACKAGE = 'br.com.copiloto.financeiro';
export const billingAvailable = Platform.OS === 'android';
/** Where the person cancels or changes the card: Google's own screen. */
export const MANAGE_URL = `https://play.google.com/store/account/subscriptions?package=${PACKAGE}`;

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

export type Offer = { token: string; label: string; price: number };
export type Offers = Record<string, Offer>;
export const offerKey = (plan: Plan, cycle: Cycle) => `${plan.product}:${cycle}`;

/** What is on sale, with the price in the person's own country. */
export async function storeOffers(): Promise<Offers> {
  const m = iap();
  await m.initConnection();
  const items = (await m.fetchProducts({ skus: PLANS.map(p => p.product), type: 'subs' })) ?? [];
  const out: Offers = {};
  for (const it of items) {
    if (!('subscriptionOffers' in it)) continue;
    for (const o of it.subscriptionOffers ?? []) {
      const phases = o.pricingPhasesAndroid?.pricingPhaseList ?? [];
      // Only the plain price of each period: one phase, no introductory offer.
      if (!o.basePlanIdAndroid || !o.offerTokenAndroid || phases.length !== 1) continue;
      out[`${it.id}:${o.basePlanIdAndroid}`] = { token: o.offerTokenAndroid, label: phases[0].formattedPrice, price: Number(phases[0].priceAmountMicros) / 1e6 };
    }
  }
  return out;
}

type Answer = { status: string; until: string | null };
async function server(body: Record<string, string>): Promise<Answer> {
  const { data, error } = await supabase.functions.invoke('google-play-purchase', { body });
  if (error) {
    let msg = '';
    try { msg = ((await (error as { context?: Response }).context?.json?.()) as { error?: string })?.error ?? ''; } catch { /* no body */ }
    throw new Error(msg || 'Não foi possível confirmar a assinatura. Tente novamente em instantes.');
  }
  const r = data as { ok?: boolean; status?: string; acesso_ate?: string; error?: string };
  if (!r?.ok) throw new Error(r?.error || 'Não foi possível confirmar a assinatura.');
  return { status: r.status ?? 'aprovado', until: r.acesso_ate ?? null };
}

type Owned = { productId: string; purchaseToken?: string | null; purchaseState?: string };
async function owned(): Promise<Owned[]> {
  const m = iap();
  await m.initConnection();
  const known = new Set(PLANS.map(p => p.product));
  return (((await m.getAvailablePurchases()) ?? []) as Owned[]).filter(p => known.has(p.productId) && !!p.purchaseToken);
}

/** Opens the Google Play payment sheet and returns once the server confirmed. */
export async function subscribe(plan: Plan, offer: Offer, access: Pick<Access, 'userId' | 'familyId'>): Promise<Answer> {
  const m = iap();
  await m.initConnection();
  const accountId = await accountToken(access);
  // Changing plan replaces the current one, so nobody ends up paying for two. What was left becomes time in the new one.
  const current = (await owned()).find(p => p.purchaseState !== 'pending');
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (fn: () => void) => { if (done) return; done = true; ok.remove(); bad.remove(); fn(); };
    const ok = m.purchaseUpdatedListener(async purchase => {
      if (purchase.productId !== plan.product || !purchase.purchaseToken) return;
      // Slow payment methods: Google confirms later, so there is nothing to grant yet.
      if (purchase.purchaseState === 'pending') { finish(() => resolve({ status: 'pendente', until: null })); return; }
      try {
        const r = await server({ productId: purchase.productId, purchaseToken: purchase.purchaseToken });
        finish(() => resolve(r));
      } catch (e) { finish(() => reject(e)); }
    });
    const bad = m.purchaseErrorListener(err => {
      const cancelled = /cancel/i.test(`${err.code} ${err.message}`);
      finish(() => reject(new Error(cancelled ? 'Você fechou antes de pagar. Nada foi cobrado.' : err.message || 'Não foi possível concluir a assinatura.')));
    });
    m.requestPurchase({
      type: 'subs',
      request: { google: {
        skus: [plan.product], obfuscatedAccountId: accountId, subscriptionOffers: [{ sku: plan.product, offerToken: offer.token }],
        ...(current?.purchaseToken ? { purchaseToken: current.purchaseToken, subscriptionProductReplacementParams: { oldProductId: current.productId, replacementMode: 'with-time-proration' as const } } : {}),
      } },
    }).catch(e => finish(() => reject(e instanceof Error ? e : new Error('Não foi possível abrir o Google Play.'))));
  });
}

/** Sends the server what this phone already paid (e.g. the app closed mid-way). */
export async function recoverPurchases(): Promise<number> {
  let n = 0;
  let failure: unknown = null;
  for (const p of await owned()) {
    if (p.purchaseState === 'pending') continue;
    // One that fails must not hold back the others.
    try { if ((await server({ productId: p.productId, purchaseToken: p.purchaseToken! })).status === 'aprovado') n++; } catch (e) { failure = e; }
  }
  if (!n && failure) throw failure;
  return n;
}

let checkedFor: string | null = null;
/**
 * Quietly, when the app opens: renewals, cancellations and refunds happen at Google, so the server asks
 * Google again. Anyone in the family triggers it. True when the access may have changed.
 */
export async function syncOnOpen(access: Access): Promise<boolean> {
  const key = `${access.userId}:${access.until}:${access.state}`;
  if (checkedFor === key) return false;
  checkedFor = key;
  let changed = false;
  if (billingAvailable) changed = await recoverPurchases().then(n => n > 0 && access.state !== 'paid', () => false);
  if (access.until) changed = (await server({ acao: 'atualizar' }).then(r => r.until !== null && Date.parse(r.until) !== Date.parse(access.until!), () => false)) || changed;
  return changed;
}
