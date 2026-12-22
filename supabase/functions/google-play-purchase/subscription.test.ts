import assert from "node:assert/strict";
import { test } from "node:test";
import { readSubscription } from "./subscription.ts";

const now = Date.parse("2027-01-10T12:00:00Z");
const make = (state: string, expiryTime: string, extra = {}) => readSubscription({
  subscriptionState: `SUBSCRIPTION_STATE_${state}`,
  acknowledgementState: "ACKNOWLEDGEMENT_STATE_PENDING",
  externalAccountIdentifiers: { obfuscatedExternalAccountId: "abc" },
  lineItems: [{ productId: "zelo_familia", expiryTime, autoRenewingPlan: { autoRenewEnabled: state !== "CANCELED" }, offerDetails: { basePlanId: "anual" } }],
  ...extra,
}, now);

test("active, grace and cancelled keep the paid time", () => {
  const a = make("ACTIVE", "2028-01-10T12:00:00Z")!;
  assert.deepEqual([a.plan, a.basePlan, a.renews, a.expiresAt, a.needsAcknowledge], ["max", "anual", true, "2028-01-10T12:00:00.000Z", true]);
  assert.equal(make("IN_GRACE_PERIOD", "2027-01-12T12:00:00Z")!.expiresAt, "2027-01-12T12:00:00.000Z");
  const c = make("CANCELED", "2027-06-01T00:00:00Z")!;
  assert.deepEqual([c.renews, c.expiresAt], [false, "2027-06-01T00:00:00.000Z"]);
});

test("on hold, paused, refunded and unknown states never give time ahead", () => {
  for (const s of ["ON_HOLD", "PAUSED", "EXPIRED", "SOMETHING_NEW"]) {
    const r = make(s, "2028-01-10T12:00:00Z")!;
    assert.equal(Date.parse(r.expiresAt), now); assert.equal(r.renews, false);
  }
});

test("pending payment and other products are not a subscription", () => {
  assert.equal(make("PENDING", "2028-01-10T12:00:00Z"), null);
  assert.equal(make("ACTIVE", "2028-01-10T12:00:00Z", { lineItems: [{ productId: "outro", expiryTime: "2028-01-10T12:00:00Z" }] }), null);
  assert.equal(make("ACTIVE", "2028-01-10T12:00:00Z", { lineItems: [{ productId: "toString", expiryTime: "2028-01-10T12:00:00Z" }] }), null);
  assert.equal(make("ACTIVE", "nunca"), null);
});

test("bought again on Google's own screen: uses the account of the old one", () => {
  const r = make("ACTIVE", "2028-01-10T12:00:00Z", { externalAccountIdentifiers: undefined, outOfAppPurchaseContext: { expiredExternalAccountIdentifiers: { obfuscatedExternalAccountId: "old" } } })!;
  assert.equal(r.accountId, "old");
});
