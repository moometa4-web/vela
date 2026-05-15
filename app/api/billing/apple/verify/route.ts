import { verify as verifySignature, X509Certificate } from "node:crypto";
import { NextResponse } from "next/server";
import { getAdminConfig } from "@/app/admin/adminAuth";
import { DEFAULT_SUBSCRIPTION, VELA_PREMIUM_PRODUCT_ID } from "@/lib/health/constants";
import type { SubscriptionState } from "@/types/health";

export const runtime = "nodejs";

interface AuthUser {
  id: string;
  email: string;
}

interface StoreKitTransactionPayload {
  appAccountToken?: string;
  bundleId?: string;
  environment?: "Sandbox" | "Production" | string;
  expiresDate?: number;
  inAppOwnershipType?: string;
  offerType?: number;
  originalTransactionId?: string;
  productId?: string;
  purchaseDate?: number;
  revocationDate?: number;
  transactionId?: string;
  type?: string;
  webOrderLineItemId?: string;
}

interface VerifiedAppleSubscription {
  subscription: SubscriptionState;
  transactionId: string;
  webOrderLineItemId: string;
  rawPayload: StoreKitTransactionPayload;
}

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Vary": "Authorization",
    },
  });
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Vary": "Authorization",
    },
  });
}

function safeText(value: unknown, maxLength: number): string {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{12}$/i.test(value);
}

function getBearerToken(request: Request): string {
  const value = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(value.trim());
  return match?.[1]?.trim() ?? "";
}

async function getAuthUser(request: Request): Promise<AuthUser | null> {
  const token = getBearerToken(request);
  if (!token) return null;

  const { config } = getAdminConfig();
  if (!config) return null;

  try {
    const response = await fetch(`${config.supabaseUrl}/auth/v1/user`, {
      headers: {
        apikey: config.serviceRoleKey,
        Authorization: `Bearer ${token}`,
      },
      cache: "no-store",
    });
    if (!response.ok) return null;

    const payload = (await response.json()) as Record<string, unknown>;
    const id = safeText(payload.id, 80);
    if (!isUuid(id)) return null;

    return {
      id,
      email: safeText(payload.email, 180).toLowerCase(),
    };
  } catch {
    return null;
  }
}

function base64UrlToBuffer(value: string): Buffer {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="), "base64");
}

function parseBase64UrlJson<T>(value: string): T {
  return JSON.parse(base64UrlToBuffer(value).toString("utf8")) as T;
}

function assertAppleCertificateChain(certificates: string[]): X509Certificate {
  if (certificates.length === 0) throw new Error("Apple transaction is missing certificate data.");

  const chain = certificates.map((certificate) => new X509Certificate(Buffer.from(certificate, "base64")));
  const leaf = chain[0];
  const now = Date.now();
  for (const certificate of chain) {
    const validFrom = Date.parse(certificate.validFrom);
    const validTo = Date.parse(certificate.validTo);
    if (!Number.isFinite(validFrom) || !Number.isFinite(validTo) || now < validFrom || now > validTo) {
      throw new Error("Apple transaction certificate is expired or not yet valid.");
    }
  }

  for (let index = 0; index < chain.length - 1; index += 1) {
    if (!chain[index].verify(chain[index + 1].publicKey)) {
      throw new Error("Apple transaction certificate chain is invalid.");
    }
  }

  const root = chain.at(-1);
  if (!root || !/Apple/i.test(root.subject) || !root.verify(root.publicKey)) {
    throw new Error("Apple transaction certificate root is not trusted.");
  }

  return leaf;
}

function isoFromMs(value: number | undefined): string {
  if (!Number.isFinite(value)) return "";
  return new Date(Number(value)).toISOString();
}

function verifyStoreKitTransactionJws(jws: string): StoreKitTransactionPayload {
  const [encodedHeader, encodedPayload, encodedSignature] = jws.split(".");
  if (!encodedHeader || !encodedPayload || !encodedSignature) {
    throw new Error("Apple transaction is not a valid JWS.");
  }

  const header = parseBase64UrlJson<{ alg?: string; x5c?: string[] }>(encodedHeader);
  if (header.alg !== "ES256") throw new Error("Apple transaction uses an unsupported signature algorithm.");
  if (!Array.isArray(header.x5c)) throw new Error("Apple transaction is missing certificate chain.");

  const leaf = assertAppleCertificateChain(header.x5c);
  const signatureValid = verifySignature(
    "sha256",
    Buffer.from(`${encodedHeader}.${encodedPayload}`),
    { key: leaf.publicKey, dsaEncoding: "ieee-p1363" },
    base64UrlToBuffer(encodedSignature),
  );
  if (!signatureValid) throw new Error("Apple transaction signature is invalid.");

  return parseBase64UrlJson<StoreKitTransactionPayload>(encodedPayload);
}

function buildVerifiedSubscription(payload: StoreKitTransactionPayload, userId: string): VerifiedAppleSubscription {
  const expectedBundleId = process.env.VELA_APPLE_BUNDLE_ID?.trim() || "com.vela.health";
  const expectedProductId = process.env.VELA_APPLE_PREMIUM_PRODUCT_ID?.trim() || VELA_PREMIUM_PRODUCT_ID;
  const expectedEnvironment = process.env.VELA_APPLE_EXPECTED_ENVIRONMENT?.trim();

  if (payload.bundleId !== expectedBundleId) throw new Error("Apple transaction bundle id does not match this app.");
  if (payload.productId !== expectedProductId) throw new Error("Apple transaction product id does not match Vela Premium.");
  if (expectedEnvironment && payload.environment !== expectedEnvironment) {
    throw new Error("Apple transaction environment does not match this deployment.");
  }
  if (payload.appAccountToken && payload.appAccountToken !== userId) {
    throw new Error("Apple transaction belongs to a different account.");
  }

  const now = Date.now();
  const expiresAt = Number(payload.expiresDate) || 0;
  const revoked = Number.isFinite(payload.revocationDate) && Number(payload.revocationDate) > 0;
  const current = !revoked && expiresAt > now;
  const isTrial = current && payload.offerType === 1;
  const status: SubscriptionState["status"] = revoked
    ? "revoked"
    : current
      ? isTrial ? "trial" : "active"
      : "expired";

  return {
    subscription: {
      ...DEFAULT_SUBSCRIPTION,
      productId: payload.productId || expectedProductId,
      status,
      entitlement: current ? "premium" : "free",
      source: "storekit",
      startedAt: isoFromMs(payload.purchaseDate),
      trialEndsAt: isTrial ? isoFromMs(payload.expiresDate) : "",
      currentPeriodEndsAt: isoFromMs(payload.expiresDate),
      renewsAt: isoFromMs(payload.expiresDate),
      lastVerifiedAt: new Date().toISOString(),
      originalTransactionId: safeText(payload.originalTransactionId, 120),
      environment:
        payload.environment === "Production"
          ? "production"
          : payload.environment === "Sandbox"
            ? "sandbox"
            : "unknown",
    },
    transactionId: safeText(payload.transactionId, 120),
    webOrderLineItemId: safeText(payload.webOrderLineItemId, 120),
    rawPayload: payload,
  };
}

async function upsertSubscription(user: AuthUser, verified: VerifiedAppleSubscription): Promise<void> {
  const { config } = getAdminConfig();
  if (!config) throw new Error("Billing is not configured.");

  const subscription = verified.subscription;
  const response = await fetch(`${config.supabaseUrl}/rest/v1/vela_subscriptions?on_conflict=user_id`, {
    method: "POST",
    headers: {
      apikey: config.serviceRoleKey,
      Authorization: `Bearer ${config.serviceRoleKey}`,
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=minimal",
    },
    body: JSON.stringify({
      user_id: user.id,
      product_id: subscription.productId,
      status: subscription.status,
      entitlement: subscription.entitlement,
      source: subscription.source,
      original_transaction_id: subscription.originalTransactionId,
      environment: subscription.environment,
      trial_ends_at: subscription.trialEndsAt || null,
      current_period_ends_at: subscription.currentPeriodEndsAt || null,
      last_verified_at: subscription.lastVerifiedAt,
      updated_at: new Date().toISOString(),
      provider: "apple",
      apple_transaction_id: verified.transactionId,
      apple_original_transaction_id: subscription.originalTransactionId,
      apple_web_order_line_item_id: verified.webOrderLineItemId,
      raw_verification: {
        source: "storekit_signed_transaction_jws",
        verified_at: subscription.lastVerifiedAt,
        transaction: verified.rawPayload,
      },
    }),
    cache: "no-store",
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || "Could not save Apple subscription.");
  }
}

export async function POST(request: Request) {
  const user = await getAuthUser(request);
  if (!user) return json({ ok: false, error: "auth_required" }, 401);

  let payload: Record<string, unknown>;
  try {
    payload = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ ok: false, error: "invalid_json" }, 400);
  }

  const signedTransactionJws = safeText(payload.signedTransactionJws, 20_000);
  if (!signedTransactionJws) return json({ ok: false, error: "missing_transaction" }, 400);

  try {
    const transaction = verifyStoreKitTransactionJws(signedTransactionJws);
    const verified = buildVerifiedSubscription(transaction, user.id);
    await upsertSubscription(user, verified);

    return json({
      ok: true,
      subscription: verified.subscription,
      transactionId: verified.transactionId,
    });
  } catch (error) {
    return json(
      {
        ok: false,
        error: "verification_failed",
        message: error instanceof Error ? error.message : "Apple transaction verification failed.",
      },
      400,
    );
  }
}
