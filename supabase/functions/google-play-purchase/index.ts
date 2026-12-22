import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { parseJsonObjectRequest } from "../_shared/security.ts";
import { type GoogleSubscription, readSubscription, type Subscription, subscriptionPlans } from "./subscription.ts";

const ALLOWED_ORIGINS = new Set([
  "https://gustavosena972-wq.github.io",
  "https://appassets.androidplatform.net",
]);

function corsHeadersFor(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
  };
  if (origin && ALLOWED_ORIGINS.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

const products: Record<string, { plan: string; amount: number }> = {
  copiloto_pro_30d: { plan: "pro", amount: 23.90 },
  copiloto_max_30d: { plan: "max", amount: 35.90 },
  copiloto_ultra_30d: { plan: "ultra", amount: 59.90 },
};

function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function pemToBytes(pem: string): ArrayBuffer {
  const body = pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  const binary = atob(body);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

async function googleAccessToken(): Promise<string> {
  const raw = Deno.env.get("GOOGLE_PLAY_SERVICE_ACCOUNT_JSON");
  if (!raw) throw new Error("GOOGLE_PLAY_SERVICE_ACCOUNT_JSON não configurado");
  const account = JSON.parse(raw);
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(new TextEncoder().encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claim = base64url(new TextEncoder().encode(JSON.stringify({
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/androidpublisher",
    aud: account.token_uri || "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3300,
  })));
  const unsigned = header + "." + claim;
  const key = await crypto.subtle.importKey(
    "pkcs8", pemToBytes(account.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"],
  );
  const signature = new Uint8Array(await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned),
  ));
  const assertion = unsigned + "." + base64url(signature);
  const response = await fetch(account.token_uri || "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  const token = await response.json();
  if (!response.ok || !token.access_token) throw new Error("Não foi possível autenticar na API Google Play");
  return token.access_token;
}

async function verifyPurchase(accessToken: string, packageName: string, productId: string, purchaseToken: string) {
  const url = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/"
    + encodeURIComponent(packageName) + "/purchases/products/"
    + encodeURIComponent(productId) + "/tokens/" + encodeURIComponent(purchaseToken);
  const response = await fetch(url, { headers: { Authorization: "Bearer " + accessToken } });
  const data = await response.json();
  if (!response.ok) throw new Error("A Google Play não confirmou esta compra");
  if ((data.productId != null && data.productId !== productId) || data.purchaseState !== 0 || (data.quantity ?? 1) !== 1) {
    throw new Error("Compra não está em estado válido");
  }
  return data;
}


async function consumePurchase(
  accessToken: string,
  packageName: string,
  productId: string,
  purchaseToken: string,
  consumptionState: unknown,
): Promise<void> {
  if (Number(consumptionState) === 1) return;
  const url = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/"
    + encodeURIComponent(packageName) + "/purchases/products/"
    + encodeURIComponent(productId) + "/tokens/" + encodeURIComponent(purchaseToken) + ":consume";
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json" },
    body: "{}",
  });
  if (!response.ok) throw new Error("A Google Play não confirmou o processamento da compra.");
}

const PLAY = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/";

/** Google's current answer about a subscription. */
async function fetchSubscription(accessToken: string, packageName: string, purchaseToken: string): Promise<GoogleSubscription> {
  const response = await fetch(
    `${PLAY}${encodeURIComponent(packageName)}/purchases/subscriptionsv2/tokens/${encodeURIComponent(purchaseToken)}`,
    { headers: { Authorization: "Bearer " + accessToken } },
  );
  const data = await response.json();
  if (!response.ok) throw new Error("A Google Play não confirmou esta assinatura");
  return data;
}

/** Google refunds a new subscription that nobody acknowledges within 3 days. */
async function acknowledge(accessToken: string, packageName: string, productId: string, purchaseToken: string): Promise<void> {
  const response = await fetch(
    `${PLAY}${encodeURIComponent(packageName)}/purchases/subscriptions/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}:acknowledge`,
    { method: "POST", headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json" }, body: "{}" },
  );
  if (!response.ok) throw new Error("A Google Play não registrou a confirmação");
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: corsHeadersFor(origin) });

  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return new Response(JSON.stringify({ error: "Origem não autorizada." }), {
      status: 403,
      headers: corsHeadersFor(null),
    });
  }
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeadersFor(origin) });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);

  try {
    const parsedRequest = await parseJsonObjectRequest(req);
    if (!parsedRequest.ok) {
      return json({ error: parsedRequest.error }, parsedRequest.status);
    }
    const payload = parsedRequest.value;
    const authorization = req.headers.get("Authorization") || "";
    const jwt = authorization.replace(/^Bearer\s+/i, "");
    if (!jwt || jwt === authorization) return json({ error: "Sessão não encontrada." }, 401);

    const url = Deno.env.get("SUPABASE_URL");
    const anon = Deno.env.get("SUPABASE_ANON_KEY");
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    // Public name of the app, not a secret. The setting only overrides it.
    const packageName = Deno.env.get("GOOGLE_PLAY_PACKAGE_NAME") || "br.com.copiloto.financeiro";
    if (!url || !anon || !service) {
      return json({ error: "Integração Google Play ainda não configurada no servidor." }, 503);
    }

    const userClient = createClient(url, anon, {
      global: { headers: { Authorization: "Bearer " + jwt } },
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser(jwt);
    if (userError || !userData.user) return json({ error: "Sessão inválida." }, 401);

    const refresh = payload.acao === "atualizar";
    const productId = typeof payload.productId === "string" ? payload.productId : "";
    const purchaseToken = typeof payload.purchaseToken === "string" ? payload.purchaseToken : "";
    const isSubscription = Object.hasOwn(subscriptionPlans, productId);
    if (!refresh && (!(isSubscription || Object.hasOwn(products, productId))
        || purchaseToken.length < 20 || purchaseToken.length > 4096)) {
      return json({ error: "Dados da compra inválidos." }, 400);
    }

    const admin = createClient(url, service, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: membership, error: memberError } = await admin
      .from("membros").select("familia_id").eq("usuario_id", userData.user.id).maybeSingle();
    if (memberError || !membership?.familia_id) {
      return json({ error: "Não encontramos a família vinculada a esta conta." }, 403);
    }

    const ip = req.headers.get("cf-connecting-ip")
      || req.headers.get("x-real-ip")
      || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
      || "";
    const rateChecks = await Promise.all([
      admin.rpc("consume_auth_rate_limit", {
        p_bucket_key: (refresh ? "purchase-sync:user:" : "purchase:user:") + await sha256(userData.user.id),
        p_max_attempts: refresh ? 20 : 10,
        p_window_seconds: 600,
      }),
      ...(ip ? [admin.rpc("consume_auth_rate_limit", {
        p_bucket_key: "purchase:ip:" + await sha256(ip),
        p_max_attempts: 60,
        p_window_seconds: 600,
      })] : []),
    ]);
    if (rateChecks.some((check) => check.error)) {
      console.error("google-play-purchase rate-limit unavailable");
      return json({ error: "Validação temporariamente indisponível. Tente novamente." }, 503);
    }
    if (rateChecks.some((check) => check.data !== true)) {
      return json({ error: "Muitas tentativas de compra. Aguarde alguns minutos." }, 429);
    }

    const save = (sub: Subscription, token: string, hash: string, owner: string, family: string, replaces: string | null) =>
      admin.rpc("registrar_assinatura_google_play", {
        p_usuario: owner, p_familia: family, p_produto: sub.productId, p_plano: sub.plan, p_plano_base: sub.basePlan, p_pacote: packageName,
        p_token: token, p_token_hash: hash, p_pedido: sub.orderId, p_estado: sub.state, p_renova: sub.renews, p_expira: sub.expiresAt,
        p_substitui_hash: replaces,
      });

    // Renewals, cancellations and refunds happen at Google: ask again about what this family already has.
    if (refresh) {
      const list = await admin.from("google_play_assinaturas").select("usuario_id,token_compra,token_hash,expira_em,conferida_em")
        .eq("familia_id", membership.familia_id).eq("substituida", false).not("usuario_id", "is", null)
        .order("expira_em", { ascending: false }).limit(2);
      if (list.error) throw list.error;
      const due = (list.data ?? []).filter((r) => {
        const checked = Date.now() - Date.parse(r.conferida_em);
        const ended = Date.now() - Date.parse(r.expira_em);
        // Google forgets a token 60 days after the end.
        return ended < 60 * 864e5 && checked > (ended > 0 ? 60_000 : 6 * 36e5);
      });
      if (due.length) {
        const token = await googleAccessToken();
        for (const row of due) {
          const sub = readSubscription(await fetchSubscription(token, packageName, row.token_compra));
          if (!sub) continue;
          const saved = await save(sub, row.token_compra, row.token_hash, row.usuario_id, membership.familia_id, null);
          if (saved.error) throw saved.error;
        }
      }
      const family = await admin.from("familias").select("acesso_ate").eq("id", membership.familia_id).single();
      if (family.error) throw family.error;
      return json({ ok: true, status: "aprovado", acesso_ate: family.data.acesso_ate });
    }

    const googleToken = await googleAccessToken();

    if (isSubscription) {
      const sub = readSubscription(await fetchSubscription(googleToken, packageName, purchaseToken));
      if (!sub) return json({ ok: true, status: "pendente" });
      const owner = userData.user.id;
      if (sub.accountId !== await sha256(`copiloto-play-v1:${owner}:${membership.familia_id}`)) {
        return json({ error: "Esta assinatura pertence a outra conta. Entre com a conta que assinou." }, 409);
      }
      const saved = await save(sub, purchaseToken, await sha256(purchaseToken), owner, membership.familia_id,
        sub.replaces ? await sha256(sub.replaces) : null);
      if (saved.error || !saved.data) throw saved.error || new Error("Assinatura não registrada");
      // Google is told only after the access is saved. If this fails, the app tries again when it opens.
      if (sub.needsAcknowledge && Date.parse(sub.expiresAt) > Date.now()) {
        await acknowledge(googleToken, packageName, sub.productId, purchaseToken);
      }
      return json({ ok: true, status: Date.parse(sub.expiresAt) > Date.now() ? "aprovado" : "encerrado", acesso_ate: saved.data });
    }

    const purchase = await verifyPurchase(googleToken, packageName, productId, purchaseToken);
    const tokenHash = await sha256(purchaseToken);

    const userId = userData.user.id;
    const familyId = membership.familia_id;
    const boundAccount = purchase.obfuscatedExternalAccountId;
    const automatic = typeof boundAccount === "string" && boundAccount.length > 0;
    if (automatic && boundAccount !== await sha256(`copiloto-play-v1:${userId}:${familyId}`)) {
      return json({ error: "Esta compra pertence a outra conta ou família." }, 409);
    }

    const fields = "id,status,usuario_id,familia_id,produto_id";
    const readPurchase = () => admin.from("google_play_compras").select(fields)
      .eq("token_hash", tokenHash).maybeSingle();
    const initial = await readPurchase();
    if (initial.error) throw initial.error;
    let order = initial.data;
    if (!order) {
      if (purchase.consumptionState === 1) {
        return json({ error: "Esta compra já foi utilizada. Consulte o suporte." }, 409);
      }
      const product = products[productId];
      const inserted = await admin.from("google_play_compras").insert({
        familia_id: familyId,
        usuario_id: userId,
        produto_id: productId,
        plano: product.plan,
        valor: product.amount,
        pacote: packageName,
        pedido_google: purchase.orderId || null,
        token_compra: purchaseToken,
        token_hash: tokenHash,
        comprado_em: purchase.purchaseTimeMillis
          ? new Date(Number(purchase.purchaseTimeMillis)).toISOString()
          : null,
        status: "pendente",
      }).select(fields).single();
      if (inserted.error?.code === "23505") {
        const raced = await readPurchase();
        if (raced.error || !raced.data) throw raced.error || inserted.error;
        order = raced.data;
      } else {
        if (inserted.error || !inserted.data) throw inserted.error || new Error("Compra não registrada");
        order = inserted.data;
      }
    }

    if (order.usuario_id !== userId || order.familia_id !== familyId || order.produto_id !== productId) {
      return json({ error: "Esta compra já está vinculada a outra conta." }, 409);
    }
    if (order.status === "recusado") return json({ ok: true, status: "recusado" });

    if (!automatic) {
      // Older installed clients do not send an account identifier to Google.
      // Preserve the existing review flow until they can be replaced.
      await consumePurchase(googleToken, packageName, productId, purchaseToken, purchase.consumptionState);
      return json({ ok: true, status: order.status });
    }

    const { data: expiresAt, error: grantError } = await admin.rpc("ativar_compra_google_play_verificada", {
      p_compra: order.id,
      p_usuario: userId,
      p_familia: familyId,
    });
    if (grantError || !expiresAt) throw grantError || new Error("Acesso não atualizado");

    // Google is notified after entitlement is durable. A retry reuses the same grant.
    try {
      await consumePurchase(googleToken, packageName, productId, purchaseToken, purchase.consumptionState);
    } catch (error) {
      const latest = await verifyPurchase(googleToken, packageName, productId, purchaseToken);
      if (latest.consumptionState !== 1) throw error;
    }
    return json({ ok: true, status: "aprovado", acesso_ate: expiresAt });
  } catch (error) {
    console.error("google-play-purchase", error instanceof Error ? error.name : "database_error");
    return json({ error: "Não foi possível validar a compra. Tente novamente." }, 500);
  }
});
