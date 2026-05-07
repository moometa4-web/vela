import { DEFAULT_SUBSCRIPTION, VELA_PREMIUM_INTRO_TRIAL_DAYS, VELA_PREMIUM_PRODUCT_ID } from "@/lib/health/constants";
import type { SubscriptionState } from "@/types/health";

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const BILLING_MODE = process.env.NEXT_PUBLIC_VELA_BILLING_MODE;

function addDays(date: Date, days: number): string {
  return new Date(date.getTime() + days * ONE_DAY_MS).toISOString();
}

function isFutureDate(value: string, now = new Date()): boolean {
  if (!value) return false;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && timestamp > now.getTime();
}

export function createPreviewTrial(now = new Date()): SubscriptionState {
  if (BILLING_MODE === "production") {
    return DEFAULT_SUBSCRIPTION;
  }

  const trialEndsAt = addDays(now, VELA_PREMIUM_INTRO_TRIAL_DAYS);

  return {
    ...DEFAULT_SUBSCRIPTION,
    productId: VELA_PREMIUM_PRODUCT_ID,
    status: "trial",
    entitlement: "premium",
    source: "local_preview",
    startedAt: now.toISOString(),
    trialEndsAt,
    currentPeriodEndsAt: trialEndsAt,
    renewsAt: trialEndsAt,
    lastVerifiedAt: now.toISOString(),
  };
}

export function isPremiumEntitled(subscription: SubscriptionState, now = new Date()): boolean {
  if (BILLING_MODE === "production" && subscription.source === "local_preview") return false;
  if (subscription.entitlement !== "premium") return false;
  if (subscription.status !== "trial" && subscription.status !== "active" && subscription.status !== "billing_retry") {
    return false;
  }

  const accessUntil = subscription.currentPeriodEndsAt || subscription.trialEndsAt || subscription.renewsAt;
  return isFutureDate(accessUntil, now);
}

export function getSubscriptionDisplayStatus(subscription: SubscriptionState, now = new Date()): SubscriptionState["status"] {
  if (subscription.status === "trial" && !isFutureDate(subscription.trialEndsAt, now)) return "expired";
  if (subscription.status === "active" && !isFutureDate(subscription.currentPeriodEndsAt || subscription.renewsAt, now)) {
    return "expired";
  }
  return subscription.status;
}

export function mergeSubscriptionStatus(
  current: SubscriptionState,
  patch: Partial<SubscriptionState>,
  source: SubscriptionState["source"],
): SubscriptionState {
  const now = new Date().toISOString();

  return {
    ...DEFAULT_SUBSCRIPTION,
    ...current,
    ...patch,
    productId: patch.productId || current.productId || VELA_PREMIUM_PRODUCT_ID,
    source,
    lastVerifiedAt: patch.lastVerifiedAt || now,
  };
}

export function formatSubscriptionDate(value: string, language: "th" | "en"): string {
  if (!value) return language === "th" ? "ยังไม่มี" : "Not yet";
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return language === "th" ? "ยังไม่มี" : "Not yet";

  return new Date(timestamp).toLocaleDateString(language === "th" ? "th-TH" : "en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
