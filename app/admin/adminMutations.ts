import "server-only";

import { DEFAULT_SUBSCRIPTION, VELA_PREMIUM_PRODUCT_ID } from "@/lib/health/constants";
import type { AppState, SubscriptionState } from "@/types/health";
import { getAdminConfig } from "./adminAuth";

export type AdminUserAction =
  | "grant_premium_30"
  | "grant_premium_365"
  | "grant_trial_31"
  | "set_free"
  | "delete_account";

interface DbProfileStateRow {
  id: string;
  app_state: Record<string, unknown> | null;
}

interface MutationResult {
  auditAction: "admin.user.premium" | "admin.user.trial" | "admin.user.free" | "admin.user.delete";
  notice: string;
  metadata: Record<string, unknown>;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const USER_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function assertUserId(userId: string): string {
  const normalized = userId.trim();
  if (!USER_ID_RE.test(normalized)) throw new Error("User id ไม่ถูกต้อง");
  return normalized;
}

function getConfigOrThrow() {
  const { config } = getAdminConfig();
  if (!config) throw new Error("Admin is not configured.");
  return config;
}

async function adminRest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const config = getConfigOrThrow();
  const res = await fetch(`${config.supabaseUrl}/rest/v1${path}`, {
    ...init,
    headers: {
      apikey: config.serviceRoleKey,
      Authorization: `Bearer ${config.serviceRoleKey}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
    cache: "no-store",
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `Supabase request failed: ${res.status}`);
  }

  if (res.status === 204) return null as T;
  const text = await res.text();
  return text ? (JSON.parse(text) as T) : (null as T);
}

async function optionalAdminRest(path: string, init: RequestInit = {}): Promise<void> {
  try {
    await adminRest(path, init);
  } catch {
    // Some older projects may not have every table/legacy column. Cleanup is best-effort.
  }
}

function addDays(now: Date, days: number): string {
  return new Date(now.getTime() + days * DAY_MS).toISOString();
}

function buildSubscription(action: AdminUserAction, now = new Date()): SubscriptionState {
  const nowIso = now.toISOString();

  if (action === "set_free") {
    return {
      ...DEFAULT_SUBSCRIPTION,
      productId: VELA_PREMIUM_PRODUCT_ID,
      status: "free",
      entitlement: "free",
      source: "server",
      lastVerifiedAt: nowIso,
      environment: "production",
    };
  }

  if (action === "grant_trial_31") {
    const endsAt = addDays(now, 31);
    return {
      ...DEFAULT_SUBSCRIPTION,
      productId: VELA_PREMIUM_PRODUCT_ID,
      status: "trial",
      entitlement: "premium",
      source: "server",
      startedAt: nowIso,
      trialEndsAt: endsAt,
      currentPeriodEndsAt: endsAt,
      renewsAt: endsAt,
      lastVerifiedAt: nowIso,
      originalTransactionId: `admin-trial-${now.getTime()}`,
      environment: "production",
    };
  }

  const days = action === "grant_premium_365" ? 365 : 30;
  const endsAt = addDays(now, days);
  return {
    ...DEFAULT_SUBSCRIPTION,
    productId: VELA_PREMIUM_PRODUCT_ID,
    status: "active",
    entitlement: "premium",
    source: "server",
    startedAt: nowIso,
    currentPeriodEndsAt: endsAt,
    renewsAt: endsAt,
    lastVerifiedAt: nowIso,
    originalTransactionId: `admin-premium-${days}-${now.getTime()}`,
    environment: "production",
  };
}

function toDbSubscription(userId: string, subscription: SubscriptionState) {
  return {
    user_id: userId,
    product_id: subscription.productId,
    status: subscription.status,
    entitlement: subscription.entitlement,
    source: subscription.source,
    original_transaction_id: subscription.originalTransactionId,
    environment: subscription.environment,
    trial_ends_at: subscription.trialEndsAt || null,
    current_period_ends_at: subscription.currentPeriodEndsAt || subscription.renewsAt || null,
    last_verified_at: subscription.lastVerifiedAt || new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

async function patchProfileSubscription(userId: string, subscription: SubscriptionState): Promise<void> {
  const rows = await adminRest<DbProfileStateRow[]>(
    `/vela_profiles?id=eq.${encodeURIComponent(userId)}&select=id,app_state&limit=1`,
  );
  const profile = rows[0];
  if (!profile) return;

  const appState = profile.app_state && typeof profile.app_state === "object" ? profile.app_state : {};
  await adminRest(`/vela_profiles?id=eq.${encodeURIComponent(userId)}`, {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({
      app_state: {
        ...appState,
        subscription,
        updatedAt: new Date().toISOString(),
      },
      updated_at: new Date().toISOString(),
    } satisfies Partial<{ app_state: Partial<AppState>; updated_at: string }>),
  });
}

async function setUserSubscription(userId: string, action: AdminUserAction): Promise<MutationResult> {
  const subscription = buildSubscription(action);

  await adminRest("/vela_subscriptions?on_conflict=user_id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(toDbSubscription(userId, subscription)),
  });
  await patchProfileSubscription(userId, subscription);

  if (action === "set_free") {
    return {
      auditAction: "admin.user.free",
      notice: "ตั้งผู้ใช้เป็น Free แล้ว",
      metadata: { action, status: subscription.status, entitlement: subscription.entitlement },
    };
  }

  if (action === "grant_trial_31") {
    return {
      auditAction: "admin.user.trial",
      notice: "ให้ Trial 31 วันแล้ว",
      metadata: { action, until: subscription.trialEndsAt },
    };
  }

  return {
    auditAction: "admin.user.premium",
    notice: action === "grant_premium_365" ? "ให้ Premium 1 ปีแล้ว" : "ให้ Premium 30 วันแล้ว",
    metadata: { action, until: subscription.currentPeriodEndsAt },
  };
}

async function deleteAuthUser(userId: string): Promise<void> {
  const config = getConfigOrThrow();
  const res = await fetch(`${config.supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
    method: "DELETE",
    headers: {
      apikey: config.serviceRoleKey,
      Authorization: `Bearer ${config.serviceRoleKey}`,
      "Content-Type": "application/json",
    },
    cache: "no-store",
  });

  if (!res.ok && res.status !== 404) {
    const text = await res.text();
    throw new Error(text || `Delete user failed: ${res.status}`);
  }
}

async function cleanupUserRows(userId: string): Promise<void> {
  const id = encodeURIComponent(userId);
  const friendshipQuery = `or=(requester_id.eq.${id},addressee_id.eq.${id})`;
  const legacyFriendshipQuery = `or=(user_id.eq.${id},friend_id.eq.${id})`;

  await Promise.allSettled([
    optionalAdminRest(`/vela_daily_entries?user_id=eq.${id}`, { method: "DELETE", headers: { Prefer: "return=minimal" } }),
    optionalAdminRest(`/vela_progress_photos?user_id=eq.${id}`, { method: "DELETE", headers: { Prefer: "return=minimal" } }),
    optionalAdminRest(`/vela_notification_events?user_id=eq.${id}`, { method: "DELETE", headers: { Prefer: "return=minimal" } }),
    optionalAdminRest(`/vela_subscriptions?user_id=eq.${id}`, { method: "DELETE", headers: { Prefer: "return=minimal" } }),
    optionalAdminRest(`/vela_friendships?${friendshipQuery}`, { method: "DELETE", headers: { Prefer: "return=minimal" } }),
    optionalAdminRest(`/vela_friendships?${legacyFriendshipQuery}`, { method: "DELETE", headers: { Prefer: "return=minimal" } }),
    optionalAdminRest(`/vela_public_cards?owner_id=eq.${id}`, { method: "DELETE", headers: { Prefer: "return=minimal" } }),
    optionalAdminRest(`/vela_profiles?id=eq.${id}`, { method: "DELETE", headers: { Prefer: "return=minimal" } }),
  ]);
}

async function deleteUserAccount(userId: string): Promise<MutationResult> {
  await deleteAuthUser(userId);
  await cleanupUserRows(userId);

  return {
    auditAction: "admin.user.delete",
    notice: "ลบบัญชีและข้อมูลหลักแล้ว",
    metadata: { action: "delete_account" },
  };
}

export async function runAdminUserAction(action: AdminUserAction, userIdValue: string): Promise<MutationResult> {
  const userId = assertUserId(userIdValue);

  if (action === "delete_account") {
    return deleteUserAccount(userId);
  }

  return setUserSubscription(userId, action);
}

