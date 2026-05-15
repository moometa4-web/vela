/**
 * Supabase client — single instance for the entire app.
 *
 * Usage:
 *   import { getSupabase, isSupabaseConfigured } from "@/lib/health/cloud/supabaseClient";
 *   const sb = getSupabase();          // returns SupabaseClient | null
 *   if (isSupabaseConfigured()) { … }
 *
 * The module lazily creates the client so it works safely during SSR /
 * static export (Capacitor iOS) where the env vars might not be present.
 */

// ---------- tiny Supabase-like REST wrapper (no SDK dependency) ----------

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

let _cachedConfig: SupabaseConfig | null | undefined;

function normalizeSupabaseUrl(value: string | undefined): string {
  return (value ?? "")
    .trim()
    .replace(/\/+(rest|auth)\/v1\/?$/i, "")
    .replace(/\/+$/, "");
}

export function getSupabaseConfig(): SupabaseConfig | null {
  if (_cachedConfig !== undefined) return _cachedConfig;

  const url = normalizeSupabaseUrl(
    typeof process !== "undefined"
      ? process.env.NEXT_PUBLIC_VELA_SUPABASE_URL
      : undefined,
  );

  const anonKey = (typeof process !== "undefined"
    ? process.env.NEXT_PUBLIC_VELA_SUPABASE_ANON_KEY
    : undefined
  )?.trim();

  _cachedConfig = url && anonKey ? { url, anonKey } : null;
  return _cachedConfig;
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

// ---------- Auth helpers (thin wrappers around GoTrue REST) ----------

interface AuthHeaders {
  apikey: string;
  "Content-Type": string;
  Authorization?: string;
}

function buildHeaders(accessToken?: string): AuthHeaders {
  const config = getSupabaseConfig();
  if (!config) throw new Error("Supabase is not configured.");

  const headers: AuthHeaders = {
    apikey: config.anonKey,
    "Content-Type": "application/json",
  };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  return headers;
}

async function safeParse(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function extractError(payload: unknown, fallback: string): Error {
  if (payload && typeof payload === "object") {
    const p = payload as Record<string, unknown>;
    const msg =
      (typeof p.error_description === "string" && p.error_description) ||
      (typeof p.message === "string" && p.message) ||
      (typeof p.msg === "string" && p.msg) ||
      (typeof p.error === "string" && p.error);
    if (msg) return new Error(msg);
  }
  return new Error(fallback);
}

/**
 * Low-level authenticated fetch against the GoTrue `/auth/v1` API.
 */
export async function authRequest(
  path: string,
  init: RequestInit,
): Promise<unknown> {
  const config = getSupabaseConfig();
  if (!config) throw new Error("Supabase not configured.");

  const res = await fetch(`${config.url}/auth/v1${path}`, {
    ...init,
    headers: {
      ...buildHeaders(),
      ...(init.headers ?? {}),
    },
  });
  const body = await safeParse(res);
  if (!res.ok) throw extractError(body, "Auth request failed.");
  return body;
}

/**
 * Low-level authenticated fetch against the PostgREST `/rest/v1` API.
 */
export async function restRequest<T>(
  accessToken: string,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const config = getSupabaseConfig();
  if (!config) throw new Error("Supabase not configured.");

  const res = await fetch(`${config.url}/rest/v1${path}`, {
    ...init,
    headers: {
      ...buildHeaders(accessToken),
      ...(init.headers ?? {}),
    },
  });
  const body = await safeParse(res);
  if (!res.ok) throw extractError(body, "REST request failed.");
  return body as T;
}

// ---------- Database table type definitions ----------

export interface DbProfile {
  id: string;
  email: string;
  display_name: string;
  username: string;
  player_code: string;
  app_state: Record<string, unknown> | null;
  public_card: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

export interface DbPublicCard {
  owner_id: string;
  player_code: string;
  display_name: string;
  level: number;
  exp: number;
  mood: string;
  profile_photo?: Record<string, unknown> | null;
  updated_at: string;
}

export interface DbDailyEntry {
  user_id: string;
  date_key: string;
  entry: Record<string, unknown>;
  source: string;
  updated_at: string;
}

export interface DbFriendship {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: "pending" | "accepted" | "blocked";
  created_at: string;
  updated_at: string;
}

export interface DbSubscription {
  user_id: string;
  product_id: string;
  status: string;
  entitlement: string;
  source: string;
  original_transaction_id: string;
  environment: string;
  trial_ends_at: string | null;
  current_period_ends_at: string | null;
  last_verified_at: string | null;
  updated_at: string;
}
