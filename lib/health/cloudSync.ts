import { DEFAULT_SUBSCRIPTION, FRIEND_CARD_VERSION, VELA_PREMIUM_PRODUCT_ID } from "@/lib/health/constants";
import type { AppState, FriendMoodId, FriendProfile, PublicFriendCard, SubscriptionState } from "@/types/health";

export const VELA_CLOUD_SESSION_KEY = "vela_cloud_session_v1";

export interface VelaCloudSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  userId: string;
  email: string;
}

interface VelaSecureStorePlugin {
  get(options: { key: string }): Promise<{ value?: string }>;
  set(options: { key: string; value: string }): Promise<{ saved?: boolean }>;
  remove(options: { key: string }): Promise<{ removed?: boolean }>;
}

interface CapacitorLike {
  Plugins?: Record<string, unknown>;
  isNativePlatform?: () => boolean;
  isPluginAvailable?: (name: string) => boolean;
  registerPlugin?: <T>(name: string) => T;
}

export interface VelaCloudStatus {
  configured: boolean;
  url: string;
}

export interface VelaCloudAuthCheck {
  ok: boolean;
  status?: number;
  message: string;
}

export interface VelaAppleIdentity {
  idToken: string;
  nonce: string;
  email?: string;
  fullName?: string;
}

export function buildCloudSafeAppState(state: AppState): AppState {
  return {
    ...state,
    subscription: {
      ...DEFAULT_SUBSCRIPTION,
    },
    profile: {
      ...state.profile,
      profilePhoto: null,
    },
    entries: Object.fromEntries(
      Object.entries(state.entries).map(([dateKey, entry]) => [
        dateKey,
        {
          ...entry,
          progressPhoto: null,
        },
      ]),
    ),
  };
}

interface SupabaseAuthUser {
  id: string;
  email?: string;
}

interface SupabaseAuthResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  user?: SupabaseAuthUser;
  error?: string;
  error_description?: string;
  msg?: string;
  message?: string;
}

interface SupabaseJwtPayload {
  sub?: string;
  email?: string;
  exp?: number;
}

export type VelaEmailLinkType = "email" | "magiclink" | "signup" | "invite" | "recovery";

interface CloudProfileRow {
  id: string;
  email: string;
  display_name: string;
  username: string;
  player_code: string;
  app_state: AppState | null;
  public_card: PublicFriendCard | null;
  updated_at: string;
}

interface CloudPublicCardRow {
  owner_id: string;
  player_code: string;
  display_name: string;
  level: number;
  exp: number;
  mood: FriendMoodId;
  profile_photo?: PublicFriendCard["profilePhoto"] | null;
  updated_at: string;
}

interface CloudFriendshipRow {
  requester_id: string;
  addressee_id: string;
  status: "accepted" | "blocked" | "pending";
}

interface CloudSubscriptionRow {
  user_id: string;
  product_id: string;
  status: SubscriptionState["status"];
  entitlement: SubscriptionState["entitlement"];
  source: SubscriptionState["source"];
  original_transaction_id: string;
  environment: SubscriptionState["environment"];
  trial_ends_at: string | null;
  current_period_ends_at: string | null;
  last_verified_at: string | null;
  updated_at: string;
}

interface AppleBillingVerifyResponse {
  ok?: boolean;
  subscription?: SubscriptionState;
  error?: string;
  message?: string;
}

function isLegacyFriendshipUserIdError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const message = error.message.toLowerCase();
  return (
    (message.includes("user_id") || message.includes("friend_id")) &&
    (message.includes("null") || message.includes("not-null"))
  );
}

function isDuplicateFriendshipError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const message = error.message.toLowerCase();
  return message.includes("duplicate") || message.includes("unique") || message.includes("already exists");
}

function isMissingProfilePhotoColumnError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const message = error.message.toLowerCase();
  return message.includes("profile_photo") && (message.includes("column") || message.includes("schema cache"));
}

function isMissingRpcError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const message = error.message.toLowerCase();
  return message.includes("function") || message.includes("schema cache") || message.includes("could not find");
}

function getCapacitor(): CapacitorLike | undefined {
  return (globalThis as { Capacitor?: CapacitorLike }).Capacitor;
}

function getSecureStorePlugin(): VelaSecureStorePlugin | null {
  const capacitor = getCapacitor();
  if (!capacitor) return null;

  try {
    if (typeof capacitor.registerPlugin === "function") {
      return capacitor.registerPlugin<VelaSecureStorePlugin>("VelaSecureStore");
    }
  } catch {
    // Fall back to the plugin object directly when registerPlugin is not available.
  }

  const plugin = capacitor.Plugins?.VelaSecureStore;
  return plugin && typeof plugin === "object" ? (plugin as VelaSecureStorePlugin) : null;
}

function isNativeSecureStoreAvailable(): boolean {
  const capacitor = getCapacitor();
  if (!capacitor || capacitor.isNativePlatform?.() !== true) return false;
  if (typeof capacitor.isPluginAvailable === "function") {
    return capacitor.isPluginAvailable("VelaSecureStore");
  }
  return Boolean(getSecureStorePlugin());
}

function parseCloudSession(raw: string | null): VelaCloudSession | null {
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<VelaCloudSession>;
    if (
      typeof parsed.accessToken !== "string" ||
      typeof parsed.refreshToken !== "string" ||
      typeof parsed.userId !== "string" ||
      typeof parsed.email !== "string" ||
      typeof parsed.expiresAt !== "number"
    ) {
      return null;
    }

    return {
      accessToken: parsed.accessToken,
      refreshToken: parsed.refreshToken,
      userId: parsed.userId,
      email: parsed.email,
      expiresAt: parsed.expiresAt,
    };
  } catch {
    return null;
  }
}

async function readSecureCloudSession(): Promise<VelaCloudSession | null> {
  if (!isNativeSecureStoreAvailable()) return null;
  const plugin = getSecureStorePlugin();
  if (!plugin) return null;

  try {
    const result = await plugin.get({ key: VELA_CLOUD_SESSION_KEY });
    return parseCloudSession(result.value ?? "");
  } catch {
    return null;
  }
}

async function writeSecureCloudSession(session: VelaCloudSession): Promise<void> {
  if (!isNativeSecureStoreAvailable()) return;
  const plugin = getSecureStorePlugin();
  if (!plugin) return;

  await plugin.set({
    key: VELA_CLOUD_SESSION_KEY,
    value: JSON.stringify(session),
  });
}

async function removeSecureCloudSession(): Promise<void> {
  if (!isNativeSecureStoreAvailable()) return;
  const plugin = getSecureStorePlugin();
  if (!plugin) return;

  await plugin.remove({ key: VELA_CLOUD_SESSION_KEY });
}

function normalizeSupabaseUrl(value: string | undefined): string {
  return (value ?? "")
    .trim()
    .replace(/\/+(rest|auth)\/v1\/?$/i, "")
    .replace(/\/+$/, "");
}

function getSupabaseConfig(): null | { anonKey: string; url: string } {
  const url = normalizeSupabaseUrl(process.env.NEXT_PUBLIC_VELA_SUPABASE_URL);
  const anonKey = process.env.NEXT_PUBLIC_VELA_SUPABASE_ANON_KEY?.trim();

  if (!url || !anonKey) return null;
  return { url, anonKey };
}

function getVelaApiBaseUrl(): string {
  const configured =
    process.env.NEXT_PUBLIC_VELA_API_URL?.trim() ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    "";
  if (configured) return configured.replace(/\/+$/, "");
  if (typeof window !== "undefined" && window.location.protocol.startsWith("http")) {
    return window.location.origin;
  }
  return "";
}

export function getVelaCloudStatus(): VelaCloudStatus {
  const config = getSupabaseConfig();
  return {
    configured: Boolean(config),
    url: config?.url ?? "",
  };
}

export async function checkVelaCloudAuthReady(): Promise<VelaCloudAuthCheck> {
  const config = getSupabaseConfig();
  if (!config) {
    return {
      ok: false,
      message: "Vela Cloud is not configured yet.",
    };
  }

  try {
    const response = await fetch(`${config.url}/auth/v1/settings`, {
      headers: {
        apikey: config.anonKey,
      },
    });
    const payload = await parseJsonResponse(response);
    if (response.ok) {
      return {
        ok: true,
        status: response.status,
        message: "Vela Cloud auth is ready.",
      };
    }

    return {
      ok: false,
      status: response.status,
      message: getCloudError(payload, "Vela Cloud auth is not ready.").message,
    };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Could not reach Vela Cloud auth.",
    };
  }
}

function getCloudError(payload: unknown, fallback: string): Error {
  if (payload && typeof payload === "object") {
    const record = payload as Partial<SupabaseAuthResponse>;
    const message = record.error_description || record.message || record.msg || record.error;
    if (typeof message === "string" && message.trim()) return new Error(message);
  }
  return new Error(fallback);
}

async function parseJsonResponse(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function authFetch(path: string, init: RequestInit): Promise<unknown> {
  const config = getSupabaseConfig();
  if (!config) {
    throw new Error("Vela Cloud is not configured yet. Add NEXT_PUBLIC_VELA_SUPABASE_URL and NEXT_PUBLIC_VELA_SUPABASE_ANON_KEY.");
  }

  const response = await fetch(`${config.url}/auth/v1${path}`, {
    ...init,
    headers: {
      apikey: config.anonKey,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  const payload = await parseJsonResponse(response);
  if (!response.ok) throw getCloudError(payload, "Vela Cloud auth request failed.");
  return payload;
}

async function restFetch<T>(session: VelaCloudSession, path: string, init: RequestInit = {}): Promise<T> {
  const config = getSupabaseConfig();
  if (!config) {
    throw new Error("Vela Cloud is not configured yet. Add Supabase environment variables first.");
  }

  const response = await fetch(`${config.url}/rest/v1${path}`, {
    ...init,
    headers: {
      apikey: config.anonKey,
      Authorization: `Bearer ${session.accessToken}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  const payload = await parseJsonResponse(response);
  if (!response.ok) throw getCloudError(payload, "Vela Cloud data request failed.");
  return payload as T;
}

export function loadVelaCloudSession(): VelaCloudSession | null {
  if (typeof window === "undefined") return null;

  return parseCloudSession(localStorage.getItem(VELA_CLOUD_SESSION_KEY));
}

export async function loadStoredVelaCloudSession(): Promise<VelaCloudSession | null> {
  if (typeof window === "undefined") return null;

  const secureSession = await readSecureCloudSession();
  if (secureSession) return secureSession;

  const localSession = loadVelaCloudSession();
  if (localSession && isNativeSecureStoreAvailable()) {
    await writeSecureCloudSession(localSession).catch(() => {});
    localStorage.removeItem(VELA_CLOUD_SESSION_KEY);
  }
  return localSession;
}

export function saveVelaCloudSession(session: VelaCloudSession): void {
  if (typeof window === "undefined") return;
  if (isNativeSecureStoreAvailable()) {
    localStorage.removeItem(VELA_CLOUD_SESSION_KEY);
    void writeSecureCloudSession(session).catch(() => {});
    return;
  }
  localStorage.setItem(VELA_CLOUD_SESSION_KEY, JSON.stringify(session));
}

export function clearVelaCloudSession(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(VELA_CLOUD_SESSION_KEY);
  void removeSecureCloudSession().catch(() => {});
}

export function normalizeCloudEmail(value: string): string {
  return value.trim().toLowerCase().slice(0, 180);
}

function assertValidCloudEmail(email: string): string {
  const normalizedEmail = normalizeCloudEmail(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error("Please enter a valid email address.");
  }
  return normalizedEmail;
}

function assertValidCloudPassword(password: string): string {
  const normalizedPassword = password.trim();
  if (normalizedPassword.length < 8) {
    throw new Error("Password must be at least 8 characters.");
  }
  return normalizedPassword;
}

function buildSession(payload: unknown, fallback = "Could not sign in."): VelaCloudSession {
  const data = payload as SupabaseAuthResponse;
  if (!data.access_token || !data.refresh_token || !data.user?.id) {
    throw getCloudError(payload, fallback);
  }

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + Math.max(60, data.expires_in ?? 3600) * 1000,
    userId: data.user.id,
    email: normalizeCloudEmail(data.user.email ?? ""),
  };
}

export async function signUpVelaWithPassword(
  email: string,
  password: string,
  displayName = "",
): Promise<VelaCloudSession> {
  const normalizedEmail = assertValidCloudEmail(email);
  const normalizedPassword = assertValidCloudPassword(password);

  const payload = await authFetch("/signup", {
    method: "POST",
    body: JSON.stringify({
      email: normalizedEmail,
      password: normalizedPassword,
      data: {
        app: "vela-health",
        display_name: displayName.trim().slice(0, 80),
      },
    }),
  });

  const data = payload as SupabaseAuthResponse;
  if (!data.access_token && data.user?.id) {
    throw new Error(
      "Account was created, but Supabase still requires email confirmation before login. Turn off email confirmation for instant password login, or confirm the email first.",
    );
  }

  const session = buildSession(payload, "Could not create that account.");
  saveVelaCloudSession(session);
  return session;
}

export async function signInVelaWithPassword(email: string, password: string): Promise<VelaCloudSession> {
  const normalizedEmail = assertValidCloudEmail(email);
  const normalizedPassword = assertValidCloudPassword(password);

  const payload = await authFetch("/token?grant_type=password", {
    method: "POST",
    body: JSON.stringify({
      email: normalizedEmail,
      password: normalizedPassword,
    }),
  });

  const session = buildSession(payload, "Email or password is not correct.");
  saveVelaCloudSession(session);
  return session;
}

function decodeBase64Url(value: string): string {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const binary = globalThis.atob(padded);
  return decodeURIComponent(
    Array.from(binary, (char) => `%${char.charCodeAt(0).toString(16).padStart(2, "0")}`).join(""),
  );
}

function decodeJwtPayload(accessToken: string): SupabaseJwtPayload {
  const [, payload] = accessToken.split(".");
  if (!payload) throw new Error("Login link did not include a valid access token.");
  return JSON.parse(decodeBase64Url(payload)) as SupabaseJwtPayload;
}

function buildSessionFromTokens(accessToken: string, refreshToken: string, expiresInValue: string | null): VelaCloudSession {
  const payload = decodeJwtPayload(accessToken);
  if (!payload.sub) throw new Error("Login link did not include a user id.");
  const expiresIn = Number(expiresInValue ?? "3600");

  return {
    accessToken,
    refreshToken,
    expiresAt: payload.exp
      ? payload.exp * 1000
      : Date.now() + Math.max(60, Number.isFinite(expiresIn) ? expiresIn : 3600) * 1000,
    userId: payload.sub,
    email: normalizeCloudEmail(payload.email ?? ""),
  };
}

function getUrlObject(urlValue: string): URL | null {
  try {
    if (typeof window !== "undefined") {
      return new URL(urlValue, window.location.href);
    }
    return new URL(urlValue);
  } catch {
    return null;
  }
}

function getHashParams(hash: string): URLSearchParams {
  let value = hash.startsWith("#") ? hash.slice(1) : hash;
  if (value.startsWith("/")) {
    const queryIndex = value.indexOf("?");
    value = queryIndex >= 0 ? value.slice(queryIndex + 1) : value.slice(1);
  }
  if (value.startsWith("?")) value = value.slice(1);
  return new URLSearchParams(value);
}

function getAuthParam(url: URL, name: string): string {
  const hashValue = getHashParams(url.hash).get(name);
  return hashValue ?? url.searchParams.get(name) ?? "";
}

function getAuthError(url: URL): string {
  return getAuthParam(url, "error_description") || getAuthParam(url, "error");
}

export function getVelaCloudSessionFromAuthUrl(urlValue: string): VelaCloudSession | null {
  const url = getUrlObject(urlValue);
  if (!url) return null;

  const errorMessage = getAuthError(url);
  if (errorMessage) throw new Error(decodeURIComponent(errorMessage.replace(/\+/g, " ")));

  const accessToken = getAuthParam(url, "access_token");
  const refreshToken = getAuthParam(url, "refresh_token");
  if (!accessToken || !refreshToken) return null;

  return buildSessionFromTokens(accessToken, refreshToken, getAuthParam(url, "expires_in") || null);
}

function normalizeEmailLinkType(value: string): VelaEmailLinkType {
  return value === "magiclink" ||
    value === "signup" ||
    value === "invite" ||
    value === "recovery" ||
    value === "email"
    ? value
    : "email";
}

export function getVelaEmailLinkTokenFromAuthUrl(
  urlValue: string,
): { tokenHash: string; type: VelaEmailLinkType } | null {
  const url = getUrlObject(urlValue);
  if (!url) return null;

  const tokenHash = getAuthParam(url, "token_hash") || getAuthParam(url, "token");
  if (!tokenHash) return null;

  return {
    tokenHash,
    type: normalizeEmailLinkType(getAuthParam(url, "type")),
  };
}

export async function verifyVelaEmailLinkToken(
  tokenHash: string,
  type: VelaEmailLinkType = "email",
): Promise<VelaCloudSession> {
  const normalizedTokenHash = tokenHash.trim();
  if (!normalizedTokenHash) throw new Error("Login link is missing its verification token.");

  const payload = await authFetch("/verify", {
    method: "POST",
    body: JSON.stringify({
      token_hash: normalizedTokenHash,
      type,
    }),
  });
  const session = buildSession(payload);
  saveVelaCloudSession(session);
  return session;
}

export function clearVelaAuthParamsFromCurrentUrl(): void {
  if (typeof window === "undefined") return;
  const currentUrl = new URL(window.location.href);
  const sensitiveParams = [
    "access_token",
    "refresh_token",
    "expires_in",
    "token_type",
    "type",
    "token",
    "token_hash",
    "error",
    "error_description",
  ];

  sensitiveParams.forEach((param) => currentUrl.searchParams.delete(param));
  currentUrl.hash = "";
  const nextUrl = `${currentUrl.pathname}${currentUrl.search}`;
  window.history.replaceState(null, document.title, nextUrl || "/");
}

export async function verifyVelaAppleIdentityToken(identity: VelaAppleIdentity): Promise<VelaCloudSession> {
  const idToken = identity.idToken.trim();
  const nonce = identity.nonce.trim();
  if (!idToken || !nonce) throw new Error("Sign in with Apple did not return the required token.");

  const payload = await authFetch("/token?grant_type=id_token", {
    method: "POST",
    body: JSON.stringify({
      provider: "apple",
      id_token: idToken,
      nonce,
    }),
  });
  const session = buildSession(payload);
  const fallbackEmail = normalizeCloudEmail(identity.email ?? "");
  const nextSession = {
    ...session,
    email: session.email || fallbackEmail,
  };
  saveVelaCloudSession(nextSession);
  return nextSession;
}

export async function refreshVelaCloudSession(session: VelaCloudSession): Promise<VelaCloudSession> {
  const payload = await authFetch("/token?grant_type=refresh_token", {
    method: "POST",
    body: JSON.stringify({
      refresh_token: session.refreshToken,
    }),
  });
  const refreshed = buildSession(payload);
  saveVelaCloudSession(refreshed);
  return refreshed;
}

export async function getValidVelaCloudSession(session: VelaCloudSession): Promise<VelaCloudSession> {
  if (session.expiresAt - Date.now() > 90_000) return session;
  return refreshVelaCloudSession(session);
}

export function buildPublicFriendCardFromState(
  state: AppState,
  level: number,
  exp: number,
  mood: FriendMoodId,
): PublicFriendCard {
  return {
    version: FRIEND_CARD_VERSION,
    code: state.playerCode,
    name: state.profile.name?.trim() || "Vela",
    level: Math.max(1, Math.round(level)),
    exp: Math.max(0, Math.round(exp)),
    mood,
    profilePhoto: state.profile.profilePhoto ?? null,
    sharedAt: new Date().toISOString(),
  };
}

function mapPublicCardRow(row: CloudPublicCardRow): PublicFriendCard {
  return {
    version: FRIEND_CARD_VERSION,
    code: row.player_code,
    name: row.display_name || "Friend",
    level: Math.max(1, Math.round(row.level || 1)),
    exp: Math.max(0, Math.round(row.exp || 0)),
    mood:
      row.mood === "sad" || row.mood === "angry" || row.mood === "sleepy"
        ? row.mood
        : "happy",
    profilePhoto: row.profile_photo ?? null,
    sharedAt: row.updated_at || new Date().toISOString(),
  };
}

function mapSubscriptionRow(row: CloudSubscriptionRow): SubscriptionState {
  return {
    ...DEFAULT_SUBSCRIPTION,
    productId: row.product_id || VELA_PREMIUM_PRODUCT_ID,
    status: row.status || DEFAULT_SUBSCRIPTION.status,
    entitlement: row.entitlement || DEFAULT_SUBSCRIPTION.entitlement,
    source: row.source || "server",
    startedAt: row.updated_at || row.last_verified_at || "",
    trialEndsAt: row.trial_ends_at ?? "",
    currentPeriodEndsAt: row.current_period_ends_at ?? "",
    renewsAt: row.current_period_ends_at ?? "",
    lastVerifiedAt: row.last_verified_at ?? row.updated_at ?? "",
    originalTransactionId: row.original_transaction_id || "",
    environment: row.environment || DEFAULT_SUBSCRIPTION.environment,
  };
}

export function mapPublicCardToFriend(card: PublicFriendCard): FriendProfile {
  return {
    code: card.code,
    name: card.name,
    level: card.level,
    exp: card.exp,
    mood: card.mood,
    profilePhoto: card.profilePhoto ?? null,
    sharedAt: card.sharedAt,
  };
}

export async function upsertVelaCloudProfile(
  session: VelaCloudSession,
  state: AppState,
  publicCard: PublicFriendCard,
): Promise<void> {
  await restFetch<CloudProfileRow[]>(session, "/vela_profiles?on_conflict=id", {
    method: "POST",
    headers: {
      Prefer: "resolution=merge-duplicates,return=minimal",
    },
    body: JSON.stringify({
      id: session.userId,
      email: session.email || state.user.email,
      display_name: state.profile.name?.trim() || "Vela",
      username: state.user.username,
        player_code: state.playerCode,
        app_state: buildCloudSafeAppState(state),
      public_card: publicCard,
      updated_at: new Date().toISOString(),
    }),
  });

  const publicCardRow = {
    owner_id: session.userId,
    player_code: publicCard.code,
    display_name: publicCard.name,
    level: publicCard.level,
    exp: publicCard.exp,
    mood: publicCard.mood,
    profile_photo: publicCard.profilePhoto ?? null,
    updated_at: publicCard.sharedAt,
  };
  const upsertPublicCard = (body: typeof publicCardRow | Omit<typeof publicCardRow, "profile_photo">) =>
    restFetch<CloudPublicCardRow[]>(session, "/vela_public_cards?on_conflict=owner_id", {
      method: "POST",
      headers: {
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify(body),
    });

  try {
    await upsertPublicCard(publicCardRow);
  } catch (error) {
    if (!isMissingProfilePhotoColumnError(error)) throw error;
    const legacyPublicCardRow: Omit<typeof publicCardRow, "profile_photo"> = {
      owner_id: publicCardRow.owner_id,
      player_code: publicCardRow.player_code,
      display_name: publicCardRow.display_name,
      level: publicCardRow.level,
      exp: publicCardRow.exp,
      mood: publicCardRow.mood,
      updated_at: publicCardRow.updated_at,
    };
    await upsertPublicCard(legacyPublicCardRow);
  }
}

export async function fetchVelaCloudProfile(session: VelaCloudSession): Promise<CloudProfileRow | null> {
  const rows = await restFetch<CloudProfileRow[]>(
    session,
    `/vela_profiles?id=eq.${encodeURIComponent(session.userId)}&select=id,email,display_name,username,player_code,app_state,public_card,updated_at`,
  );
  return rows[0] ?? null;
}

export async function fetchVelaCloudSubscription(session: VelaCloudSession): Promise<SubscriptionState | null> {
  const rows = await restFetch<CloudSubscriptionRow[]>(
    session,
    `/vela_subscriptions?user_id=eq.${encodeURIComponent(session.userId)}&select=user_id,product_id,status,entitlement,source,original_transaction_id,environment,trial_ends_at,current_period_ends_at,last_verified_at,updated_at&limit=1`,
  );
  return rows[0] ? mapSubscriptionRow(rows[0]) : null;
}

export async function verifyVelaAppleSubscription(
  session: VelaCloudSession,
  signedTransactionJws: string,
): Promise<SubscriptionState> {
  const transaction = signedTransactionJws.trim();
  if (!transaction) throw new Error("StoreKit did not return a transaction to verify.");

  const baseUrl = getVelaApiBaseUrl();
  if (!baseUrl) throw new Error("Vela billing API is not configured for this build.");

  const response = await fetch(`${baseUrl}/api/billing/apple/verify`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${session.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ signedTransactionJws: transaction }),
  });
  const payload = (await response.json().catch(() => ({}))) as AppleBillingVerifyResponse;
  if (!response.ok || !payload.ok || !payload.subscription) {
    throw new Error(payload.message || payload.error || "Could not verify your App Store subscription.");
  }

  return payload.subscription;
}

export async function findVelaCloudFriendByCode(
  session: VelaCloudSession,
  code: string,
): Promise<null | { ownerId: string; card: PublicFriendCard }> {
  const normalizedCode = code.toUpperCase().trim();
  if (!/^[A-Z0-9]{6}$/.test(normalizedCode)) return null;

  let rows: CloudPublicCardRow[];
  try {
    try {
      rows = await restFetch<CloudPublicCardRow[]>(session, "/rpc/vela_find_public_card_by_code", {
        method: "POST",
        body: JSON.stringify({ lookup_code: normalizedCode }),
      });
    } catch (error) {
      if (!isMissingRpcError(error)) throw error;
      rows = await restFetch<CloudPublicCardRow[]>(
        session,
        `/vela_public_cards?player_code=eq.${encodeURIComponent(normalizedCode)}&select=owner_id,player_code,display_name,level,exp,mood,profile_photo,updated_at&limit=1`,
      );
    }
  } catch (error) {
    if (!isMissingProfilePhotoColumnError(error)) throw error;
    rows = await restFetch<CloudPublicCardRow[]>(
      session,
      `/vela_public_cards?player_code=eq.${encodeURIComponent(normalizedCode)}&select=owner_id,player_code,display_name,level,exp,mood,updated_at&limit=1`,
    );
  }
  const row = rows[0];
  if (!row) return null;

  return {
    ownerId: row.owner_id,
    card: mapPublicCardRow(row),
  };
}

export async function addVelaCloudFriend(
  session: VelaCloudSession,
  friendOwnerId: string,
): Promise<void> {
  if (friendOwnerId === session.userId) throw new Error("You cannot add your own account.");

  const selfId = encodeURIComponent(session.userId);
  const friendId = encodeURIComponent(friendOwnerId);
  const existingFriendship = await restFetch<CloudFriendshipRow[]>(
    session,
    `/vela_friendships?or=(and(requester_id.eq.${selfId},addressee_id.eq.${friendId}),and(requester_id.eq.${friendId},addressee_id.eq.${selfId}))&select=requester_id,addressee_id,status&limit=1`,
  );
  if (existingFriendship.length > 0) return;

  const body = {
      requester_id: session.userId,
      addressee_id: friendOwnerId,
      status: "accepted",
  };
  const insertFriendship = (payload: Record<string, string>) =>
    restFetch<CloudFriendshipRow[]>(session, "/vela_friendships?on_conflict=requester_id,addressee_id", {
      method: "POST",
      headers: {
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify(payload),
    });

  try {
    await insertFriendship(body);
  } catch (error) {
    if (isDuplicateFriendshipError(error)) return;
    if (isLegacyFriendshipUserIdError(error)) {
      await insertFriendship({ ...body, user_id: session.userId, friend_id: friendOwnerId });
      return;
    }
    throw error;
  }
}

export async function removeVelaCloudFriend(
  session: VelaCloudSession,
  friendOwnerId: string,
): Promise<void> {
  if (friendOwnerId === session.userId) throw new Error("You cannot remove your own account.");

  const selfId = encodeURIComponent(session.userId);
  const friendId = encodeURIComponent(friendOwnerId);
  await restFetch<CloudFriendshipRow[]>(
    session,
    `/vela_friendships?or=(and(requester_id.eq.${selfId},addressee_id.eq.${friendId}),and(requester_id.eq.${friendId},addressee_id.eq.${selfId}))`,
    {
      method: "DELETE",
      headers: {
        Prefer: "return=minimal",
      },
    },
  );
}

export async function fetchVelaCloudFriends(session: VelaCloudSession): Promise<FriendProfile[]> {
  const friendships = await restFetch<CloudFriendshipRow[]>(
    session,
    `/vela_friendships?or=(requester_id.eq.${encodeURIComponent(session.userId)},addressee_id.eq.${encodeURIComponent(session.userId)})&status=eq.accepted&select=requester_id,addressee_id,status`,
  );
  const friendIds = Array.from(
    new Set(
      friendships
        .map((friendship) =>
          friendship.requester_id === session.userId ? friendship.addressee_id : friendship.requester_id,
        )
        .filter((id) => id && id !== session.userId),
    ),
  );

  if (friendIds.length === 0) return [];

  const encodedIds = friendIds.map((id) => encodeURIComponent(id)).join(",");
  let rows: CloudPublicCardRow[];
  try {
    try {
      rows = await restFetch<CloudPublicCardRow[]>(session, "/rpc/vela_public_cards_by_owner_ids", {
        method: "POST",
        body: JSON.stringify({ owner_ids: friendIds }),
      });
    } catch (error) {
      if (!isMissingRpcError(error)) throw error;
      rows = await restFetch<CloudPublicCardRow[]>(
        session,
        `/vela_public_cards?owner_id=in.(${encodedIds})&select=owner_id,player_code,display_name,level,exp,mood,profile_photo,updated_at`,
      );
    }
  } catch (error) {
    if (!isMissingProfilePhotoColumnError(error)) throw error;
    rows = await restFetch<CloudPublicCardRow[]>(
      session,
      `/vela_public_cards?owner_id=in.(${encodedIds})&select=owner_id,player_code,display_name,level,exp,mood,updated_at`,
    );
  }
  return rows.map((row) => mapPublicCardToFriend(mapPublicCardRow(row)));
}

export async function fetchVelaGlobalLeaderboard(
  session: VelaCloudSession,
  limit = 50,
): Promise<PublicFriendCard[]> {
  const safeLimit = Math.min(50, Math.max(5, Math.round(limit) || 50));
  let rows: CloudPublicCardRow[];

  try {
    try {
      rows = await restFetch<CloudPublicCardRow[]>(session, "/rpc/vela_global_leaderboard", {
        method: "POST",
        body: JSON.stringify({ row_limit: safeLimit }),
      });
    } catch (error) {
      if (!isMissingRpcError(error)) throw error;
      rows = await restFetch<CloudPublicCardRow[]>(
        session,
        `/vela_public_cards?select=owner_id,player_code,display_name,level,exp,mood,profile_photo,updated_at&order=exp.desc,level.desc&limit=${safeLimit}`,
      );
    }
  } catch (error) {
    if (!isMissingProfilePhotoColumnError(error)) throw error;
    rows = await restFetch<CloudPublicCardRow[]>(
      session,
      `/vela_public_cards?select=owner_id,player_code,display_name,level,exp,mood,updated_at&order=exp.desc,level.desc&limit=${safeLimit}`,
    );
  }

  return rows.map(mapPublicCardRow);
}
