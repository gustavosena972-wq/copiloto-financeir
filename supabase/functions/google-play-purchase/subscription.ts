// Reads a subscription as Google describes it (purchases.subscriptionsv2). Pure, so it can be tested.

export const subscriptionPlans: Record<string, string> = { zelo_pessoal: "pro", zelo_familia: "max" };

export type GoogleSubscription = {
  subscriptionState?: string;
  acknowledgementState?: string;
  linkedPurchaseToken?: string;
  latestOrderId?: string;
  testPurchase?: unknown;
  externalAccountIdentifiers?: { obfuscatedExternalAccountId?: string };
  outOfAppPurchaseContext?: { expiredExternalAccountIdentifiers?: { obfuscatedExternalAccountId?: string } };
  lineItems?: {
    productId?: string;
    expiryTime?: string;
    latestSuccessfulOrderId?: string;
    autoRenewingPlan?: { autoRenewEnabled?: boolean };
    offerDetails?: { basePlanId?: string };
  }[];
};

export type Subscription = {
  productId: string;
  plan: string;
  basePlan: string | null;
  state: string;
  /** Until when there is access. Never in the future unless Google says the person is entitled now. */
  expiresAt: string;
  renews: boolean;
  orderId: string | null;
  accountId: string | null;
  needsAcknowledge: boolean;
  replaces: string | null;
};

// Cancelled still counts: it was paid until the end of the period, and Google gives that date.
const ENTITLED = new Set([
  "SUBSCRIPTION_STATE_ACTIVE",
  "SUBSCRIPTION_STATE_IN_GRACE_PERIOD",
  "SUBSCRIPTION_STATE_CANCELED",
]);

/** Null when it is not one of our plans or there is nothing paid yet. */
export function readSubscription(data: GoogleSubscription, now = Date.now()): Subscription | null {
  const items = (data.lineItems ?? [])
    .filter((i) => i.productId && Object.hasOwn(subscriptionPlans, i.productId) && Number.isFinite(Date.parse(i.expiryTime ?? "")))
    .sort((a, b) => Date.parse(b.expiryTime!) - Date.parse(a.expiryTime!));
  const item = items[0];
  const state = data.subscriptionState ?? "";
  if (!item || state === "SUBSCRIPTION_STATE_PENDING" || state === "SUBSCRIPTION_STATE_PENDING_PURCHASE_CANCELED") return null;
  const entitled = ENTITLED.has(state);
  const expiry = Date.parse(item.expiryTime!);
  return {
    productId: item.productId!,
    plan: subscriptionPlans[item.productId!],
    basePlan: item.offerDetails?.basePlanId ?? null,
    state: state.replace("SUBSCRIPTION_STATE_", ""),
    expiresAt: new Date(entitled ? expiry : Math.min(expiry, now)).toISOString(),
    renews: entitled && item.autoRenewingPlan?.autoRenewEnabled === true,
    orderId: item.latestSuccessfulOrderId ?? data.latestOrderId ?? null,
    accountId: data.externalAccountIdentifiers?.obfuscatedExternalAccountId
      || data.outOfAppPurchaseContext?.expiredExternalAccountIdentifiers?.obfuscatedExternalAccountId
      || null,
    needsAcknowledge: data.acknowledgementState === "ACKNOWLEDGEMENT_STATE_PENDING",
    replaces: data.linkedPurchaseToken ?? null,
  };
}
