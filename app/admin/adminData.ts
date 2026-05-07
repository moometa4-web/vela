import "server-only";

import type { AppState, HealthEntry } from "@/types/health";
import type { DbProfile, DbPublicCard, DbSubscription } from "@/lib/health/cloud";
import { getAdminConfig } from "./adminAuth";

interface DbDailyEntryLite {
  user_id: string;
  date_key: string;
  source: string;
  updated_at: string;
}

interface DbFriendshipLite {
  requester_id: string;
  addressee_id: string;
  status: "pending" | "accepted" | "blocked";
  updated_at: string;
}

interface DbNotificationEventLite {
  id: string;
  user_id: string;
  title: string;
  body: string;
  kind: string;
  created_at: string;
}

interface DbAdminAuditLogLite {
  id: string;
  actor: string;
  action: string;
  outcome: "success" | "failure" | "blocked";
  target_user_id: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

interface DbSupportMessageLite {
  id: string;
  user_id: string | null;
  player_code: string;
  email: string;
  display_name: string;
  category: string;
  message: string;
  status: "open" | "read" | "closed";
  device: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

interface DbSupportReplyLite {
  id: string;
  support_id: string;
  target_user_id: string | null;
  player_code: string;
  email: string;
  display_name: string;
  reply: string;
  admin_actor: string;
  created_at: string;
}

interface AdminSubscriptionSnapshot {
  status?: string;
  entitlement?: string;
  source?: string;
  current_period_ends_at?: string | null;
  currentPeriodEndsAt?: string;
}

export type AdminRiskLevel = "ok" | "watch" | "attention";
export type AdminSyncStatus = "today" | "recent" | "stale" | "never";

export interface AdminDashboardFilters {
  status?: "all" | "premium" | "trial" | "free" | "attention";
  sync?: "all" | AdminSyncStatus;
}

export interface AdminActivityItem {
  id: string;
  type: "profile" | "sync" | "subscription" | "notification" | "admin" | "support";
  userId: string;
  userLabel: string;
  description: string;
  createdAt: string;
  tone: "green" | "orange" | "muted" | "red" | "blue";
}

export interface AdminSupportMessage {
  id: string;
  userId: string;
  playerCode: string;
  email: string;
  displayName: string;
  category: string;
  message: string;
  status: "open" | "read" | "closed";
  createdAt: string;
  updatedAt: string;
  source: "support_messages" | "audit_fallback";
  replies: AdminSupportReply[];
}

export interface AdminSupportReply {
  id: string;
  supportId: string;
  userId: string;
  playerCode: string;
  email: string;
  displayName: string;
  reply: string;
  adminActor: string;
  createdAt: string;
  source: "support_replies" | "audit_fallback";
}

export interface AdminUserRow {
  id: string;
  email: string;
  displayName: string;
  username: string;
  playerCode: string;
  createdAt: string;
  updatedAt: string;
  setupComplete: boolean;
  language: string;
  level: number;
  exp: number;
  mood: string;
  activeDays: number;
  latestEntryDate: string;
  latestEntryUpdatedAt: string;
  totalMeals: number;
  goals: string;
  knownTdee: string;
  healthSync: string;
  subscriptionStatus: string;
  subscriptionEntitlement: string;
  subscriptionSource: string;
  subscriptionEndsAt: string;
  friendsCount: number;
  syncStatus: AdminSyncStatus;
  lastSeenDays: number | null;
  lastSeenLabel: string;
  riskLevel: AdminRiskLevel;
  riskReasons: string[];
  rawSummary: Record<string, unknown>;
}

export interface AdminDashboardData {
  users: AdminUserRow[];
  activity: AdminActivityItem[];
  supportMessages: AdminSupportMessage[];
  totals: {
    users: number;
    visibleUsers: number;
    premium: number;
    trial: number;
    free: number;
    attention: number;
    staleSync: number;
    setupIncomplete: number;
    syncedToday: number;
    entries: number;
    supportOpen: number;
  };
  generatedAt: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

async function adminRequest<T>(path: string): Promise<T> {
  const { config } = getAdminConfig();
  if (!config) throw new Error("Admin is not configured.");

  const res = await fetch(`${config.supabaseUrl}/rest/v1${path}`, {
    headers: {
      apikey: config.serviceRoleKey,
      Authorization: `Bearer ${config.serviceRoleKey}`,
      "Content-Type": "application/json",
    },
    cache: "no-store",
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(errorText || `Supabase request failed: ${res.status}`);
  }

  return (await res.json()) as T;
}

async function optionalAdminRequest<T>(path: string, fallback: T): Promise<T> {
  try {
    return await adminRequest<T>(path);
  } catch {
    return fallback;
  }
}

function asAppState(value: DbProfile["app_state"]): Partial<AppState> {
  return value && typeof value === "object" ? (value as Partial<AppState>) : {};
}

function countMeals(entries: Record<string, HealthEntry> | undefined): number {
  if (!entries) return 0;
  return Object.values(entries).reduce((total, entry) => {
    const meals = Array.isArray(entry?.meals) ? entry.meals.length : 0;
    return total + meals;
  }, 0);
}

function formatGoals(state: Partial<AppState>): string {
  const goals = state.profile?.goals;
  if (!goals) return "ยังไม่มี";
  return `${goals.steps?.toLocaleString() ?? 0} ก้าว · น้ำ ${goals.water ?? 0} · นอน ${goals.sleep ?? 0} · ออกกำลัง ${goals.workout ?? 0}`;
}

function formatKnownTdee(state: Partial<AppState>): string {
  const tdee = state.profile?.energy?.manualTdee;
  return tdee ? `${tdee.toLocaleString()} kcal` : "ให้ Vela คำนวณ";
}

function formatHealthSync(state: Partial<AppState>): string {
  if (!state.healthSync?.enabled) return "ยังไม่เปิด";
  return state.healthSync.lastSyncAt ? `เปิด · ล่าสุด ${formatDateTime(state.healthSync.lastSyncAt)}` : "เปิดแล้ว";
}

function formatDate(value: string | null | undefined): string {
  if (!value) return "ยังไม่มี";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "ยังไม่มี";
  return date.toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric" });
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return "ยังไม่มี";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "ยังไม่มี";
  return date.toLocaleString("th-TH", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function daysSince(value: string | null | undefined): number | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const diff = Date.now() - date.getTime();
  return Math.max(0, Math.floor(diff / DAY_MS));
}

function getSyncStatus(value: string | null | undefined): AdminSyncStatus {
  const days = daysSince(value);
  if (days === null) return "never";
  if (days === 0) return "today";
  if (days <= 7) return "recent";
  return "stale";
}

function formatLastSeen(value: string | null | undefined): string {
  const days = daysSince(value);
  if (days === null) return "ยังไม่มีข้อมูลซิงก์";
  if (days === 0) return "วันนี้";
  if (days === 1) return "เมื่อวาน";
  return `${days.toLocaleString("th-TH")} วันก่อน`;
}

function isPremiumUser(user: Pick<AdminUserRow, "subscriptionEntitlement" | "subscriptionStatus">): boolean {
  return user.subscriptionEntitlement === "premium" || user.subscriptionStatus === "active";
}

function isTrialUser(user: Pick<AdminUserRow, "subscriptionStatus">): boolean {
  return user.subscriptionStatus === "trial" || user.subscriptionStatus === "trialing";
}

function assessRisk(input: {
  email: string;
  playerCode: string;
  setupComplete: boolean;
  activeDays: number;
  syncStatus: AdminSyncStatus;
  lastSeenDays: number | null;
  subscriptionStatus: string;
}): { riskLevel: AdminRiskLevel; riskReasons: string[] } {
  const riskReasons: string[] = [];
  const status = input.subscriptionStatus.toLowerCase();

  if (!input.setupComplete) riskReasons.push("onboarding ยังไม่จบ");
  if (!input.playerCode) riskReasons.push("ไม่มีรหัส Vela");
  if (!input.email) riskReasons.push("ไม่มีอีเมล");
  if (input.activeDays === 0) riskReasons.push("ยังไม่มีบันทึกสุขภาพ");
  if (input.syncStatus === "never") riskReasons.push("ไม่เคยซิงก์ข้อมูล");
  if (input.syncStatus === "stale") riskReasons.push("ไม่ได้ซิงก์เกิน 7 วัน");
  if (["past_due", "unpaid", "expired"].includes(status)) riskReasons.push("สมาชิกมีปัญหาการชำระเงิน");

  const riskLevel =
    !input.setupComplete ||
    input.syncStatus === "never" ||
    (input.lastSeenDays !== null && input.lastSeenDays > 14) ||
    ["past_due", "unpaid", "expired"].includes(status)
      ? "attention"
      : riskReasons.length > 0
        ? "watch"
        : "ok";

  return { riskLevel, riskReasons };
}

function matchesStatusFilter(user: AdminUserRow, status: AdminDashboardFilters["status"]): boolean {
  if (!status || status === "all") return true;
  if (status === "premium") return isPremiumUser(user);
  if (status === "trial") return isTrialUser(user);
  if (status === "free") return !isPremiumUser(user) && !isTrialUser(user);
  if (status === "attention") return user.riskLevel === "attention";
  return true;
}

function matchesSyncFilter(user: AdminUserRow, sync: AdminDashboardFilters["sync"]): boolean {
  if (!sync || sync === "all") return true;
  return user.syncStatus === sync;
}

function pickSubscription(
  userId: string,
  subscriptionsByUser: Map<string, DbSubscription>,
  state: Partial<AppState>,
): AdminSubscriptionSnapshot {
  return (subscriptionsByUser.get(userId) ?? state.subscription ?? {}) as AdminSubscriptionSnapshot;
}

function metadataText(metadata: Record<string, unknown> | null, key: string): string {
  const value = metadata?.[key];
  return typeof value === "string" ? value : "";
}

function normalizeSupportReplies(
  supportReplies: DbSupportReplyLite[],
  auditLogs: DbAdminAuditLogLite[],
): AdminSupportReply[] {
  const tableReplies = supportReplies.map((reply) => ({
    id: reply.id,
    supportId: reply.support_id ?? "",
    userId: reply.target_user_id ?? "",
    playerCode: reply.player_code ?? "",
    email: reply.email ?? "",
    displayName: reply.display_name ?? "",
    reply: reply.reply ?? "",
    adminActor: reply.admin_actor || "Admin",
    createdAt: reply.created_at,
    source: "support_replies" as const,
  }));

  const fallbackReplies = auditLogs
    .filter((log) => log.action === "support.reply")
    .map((log) => ({
      id: `audit-reply-${log.id}`,
      supportId: metadataText(log.metadata, "support_id"),
      userId: log.target_user_id ?? metadataText(log.metadata, "raw_user_id"),
      playerCode: metadataText(log.metadata, "player_code"),
      email: metadataText(log.metadata, "email"),
      displayName: metadataText(log.metadata, "display_name"),
      reply: metadataText(log.metadata, "reply"),
      adminActor: log.actor || metadataText(log.metadata, "admin_actor") || "Admin",
      createdAt: log.created_at,
      source: "audit_fallback" as const,
    }))
    .filter((reply) => reply.reply);

  return [...tableReplies, ...fallbackReplies]
    .filter((reply) => !Number.isNaN(new Date(reply.createdAt).getTime()))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 200);
}

function normalizeSupportMessages(
  supportMessages: DbSupportMessageLite[],
  auditLogs: DbAdminAuditLogLite[],
  supportReplies: AdminSupportReply[],
): AdminSupportMessage[] {
  const getReplies = (message: { id: string; userId: string; playerCode: string; email: string }) =>
    supportReplies.filter((reply) => {
      if (reply.supportId && reply.supportId === message.id) return true;
      if (message.playerCode && reply.playerCode === message.playerCode) return true;
      if (message.email && reply.email && reply.email.toLowerCase() === message.email.toLowerCase()) return true;
      return Boolean(message.userId && reply.userId === message.userId);
    });

  const tableMessages = supportMessages.map((message) => ({
    id: message.id,
    userId: message.user_id ?? "",
    playerCode: message.player_code ?? "",
    email: message.email ?? "",
    displayName: message.display_name ?? "",
    category: message.category || "other",
    message: message.message ?? "",
    status: message.status ?? "open",
    createdAt: message.created_at,
    updatedAt: message.updated_at,
    source: "support_messages" as const,
  })).map((message) => ({ ...message, replies: getReplies(message) }));

  const fallbackMessages = auditLogs
    .filter((log) => log.action === "support.message")
    .map((log) => ({
      id: `audit-${log.id}`,
      userId: log.target_user_id ?? metadataText(log.metadata, "raw_user_id"),
      playerCode: metadataText(log.metadata, "player_code"),
      email: metadataText(log.metadata, "email"),
      displayName: metadataText(log.metadata, "display_name"),
      category: metadataText(log.metadata, "category") || "other",
      message: metadataText(log.metadata, "message"),
      status: "open" as const,
      createdAt: log.created_at,
      updatedAt: log.created_at,
      source: "audit_fallback" as const,
    }))
    .map((message) => ({ ...message, replies: getReplies(message) }))
    .filter((message) => message.message);

  return [...tableMessages, ...fallbackMessages]
    .filter((message) => !Number.isNaN(new Date(message.createdAt).getTime()))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 100);
}

function buildActivityFeed(input: {
  profiles: DbProfile[];
  subscriptions: DbSubscription[];
  dailyEntries: DbDailyEntryLite[];
  notifications: DbNotificationEventLite[];
  auditLogs: DbAdminAuditLogLite[];
  supportMessages: AdminSupportMessage[];
  userLabels: Map<string, string>;
}): AdminActivityItem[] {
  const supportItems = input.supportMessages.slice(0, 30).map((message) => ({
    id: `support-${message.id}`,
    type: "support" as const,
    userId: message.userId,
    userLabel: message.displayName || message.email || message.playerCode || "ผู้ใช้",
    description: `${message.category} · ${message.message}`,
    createdAt: message.createdAt,
    tone: "red" as const,
  }));

  const auditItems = input.auditLogs
    .filter((log) => log.action !== "support.message")
    .map((log) => ({
      id: `admin-${log.id}`,
      type: "admin" as const,
      userId: log.target_user_id ?? "",
      userLabel: log.actor || "Admin",
      description: `${log.action} · ${log.outcome}`,
      createdAt: log.created_at,
      tone: log.outcome === "blocked" || log.outcome === "failure" ? "red" as const : "blue" as const,
    }));

  const profileItems = input.profiles.slice(0, 20).map((profile) => ({
    id: `profile-${profile.id}-${profile.updated_at}`,
    type: "profile" as const,
    userId: profile.id,
    userLabel: input.userLabels.get(profile.id) ?? profile.display_name ?? "Vela",
    description: "อัปเดตโปรไฟล์หรือข้อมูลหลัก",
    createdAt: profile.updated_at,
    tone: "muted" as const,
  }));

  const syncItems = input.dailyEntries.slice(0, 30).map((entry) => ({
    id: `sync-${entry.user_id}-${entry.date_key}-${entry.updated_at}`,
    type: "sync" as const,
    userId: entry.user_id,
    userLabel: input.userLabels.get(entry.user_id) ?? "Vela",
    description: `ซิงก์ข้อมูลสุขภาพวันที่ ${entry.date_key} (${entry.source})`,
    createdAt: entry.updated_at,
    tone: "green" as const,
  }));

  const subscriptionItems = input.subscriptions.slice(0, 20).map((subscription) => ({
    id: `subscription-${subscription.user_id}-${subscription.updated_at}`,
    type: "subscription" as const,
    userId: subscription.user_id,
    userLabel: input.userLabels.get(subscription.user_id) ?? "Vela",
    description: `สถานะสมาชิก ${subscription.status} · ${subscription.entitlement}`,
    createdAt: subscription.updated_at,
    tone: subscription.entitlement === "premium" || subscription.status === "active" ? "green" as const : "orange" as const,
  }));

  const notificationItems = input.notifications.map((event) => ({
    id: `notification-${event.id}`,
    type: "notification" as const,
    userId: event.user_id,
    userLabel: input.userLabels.get(event.user_id) ?? "Vela",
    description: `${event.title}${event.body ? ` · ${event.body}` : ""}`,
    createdAt: event.created_at,
    tone: "orange" as const,
  }));

  return [...supportItems, ...auditItems, ...profileItems, ...syncItems, ...subscriptionItems, ...notificationItems]
    .filter((item) => !Number.isNaN(new Date(item.createdAt).getTime()))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 50);
}

export async function fetchAdminDashboardData(
  query = "",
  filters: AdminDashboardFilters = {},
): Promise<AdminDashboardData> {
  const [profiles, subscriptions, dailyEntries, publicCards, friendships, notifications, auditLogs, supportMessagesRaw, supportRepliesRaw] = await Promise.all([
    adminRequest<DbProfile[]>(
      "/vela_profiles?select=id,email,display_name,username,player_code,app_state,public_card,created_at,updated_at&order=updated_at.desc&limit=500",
    ),
    optionalAdminRequest<DbSubscription[]>("/vela_subscriptions?select=*&order=updated_at.desc&limit=500", []),
    optionalAdminRequest<DbDailyEntryLite[]>(
      "/vela_daily_entries?select=user_id,date_key,source,updated_at&order=updated_at.desc&limit=10000",
      [],
    ),
    optionalAdminRequest<DbPublicCard[]>("/vela_public_cards?select=*&limit=500", []),
    optionalAdminRequest<DbFriendshipLite[]>("/vela_friendships?select=requester_id,addressee_id,status,updated_at&limit=10000", []),
    optionalAdminRequest<DbNotificationEventLite[]>(
      "/vela_notification_events?select=id,user_id,title,body,kind,created_at&order=created_at.desc&limit=100",
      [],
    ),
    optionalAdminRequest<DbAdminAuditLogLite[]>(
      "/vela_admin_audit_logs?select=id,actor,action,outcome,target_user_id,metadata,created_at&order=created_at.desc&limit=100",
      [],
    ),
    optionalAdminRequest<DbSupportMessageLite[]>(
      "/vela_support_messages?select=id,user_id,player_code,email,display_name,category,message,status,device,created_at,updated_at&order=created_at.desc&limit=100",
      [],
    ),
    optionalAdminRequest<DbSupportReplyLite[]>(
      "/vela_support_replies?select=id,support_id,target_user_id,player_code,email,display_name,reply,admin_actor,created_at&order=created_at.desc&limit=200",
      [],
    ),
  ]);

  const supportReplies = normalizeSupportReplies(supportRepliesRaw, auditLogs);
  const supportMessages = normalizeSupportMessages(supportMessagesRaw, auditLogs, supportReplies);
  const subscriptionsByUser = new Map(subscriptions.map((item) => [item.user_id, item]));
  const publicCardsByUser = new Map(publicCards.map((item) => [item.owner_id, item]));
  const dailyEntriesByUser = new Map<string, DbDailyEntryLite[]>();
  const friendsByUser = new Map<string, number>();
  const userLabels = new Map(profiles.map((profile) => [profile.id, profile.display_name || profile.email || "Vela"]));

  for (const entry of dailyEntries) {
    const list = dailyEntriesByUser.get(entry.user_id) ?? [];
    list.push(entry);
    dailyEntriesByUser.set(entry.user_id, list);
  }

  for (const friendship of friendships) {
    if (friendship.status !== "accepted") continue;
    friendsByUser.set(friendship.requester_id, (friendsByUser.get(friendship.requester_id) ?? 0) + 1);
    friendsByUser.set(friendship.addressee_id, (friendsByUser.get(friendship.addressee_id) ?? 0) + 1);
  }

  const normalizedQuery = query.trim().toLowerCase();
  const rows = profiles
    .map((profile) => {
      const state = asAppState(profile.app_state);
      const entriesFromState = state.entries ?? {};
      const entryRows = dailyEntriesByUser.get(profile.id) ?? [];
      const latestEntry = entryRows[0];
      const publicCard = publicCardsByUser.get(profile.id);
      const subscription = pickSubscription(profile.id, subscriptionsByUser, state);
      const subscriptionStatus = subscription.status ?? "free";
      const subscriptionEndsAt =
        "current_period_ends_at" in subscription
          ? subscription.current_period_ends_at
          : subscription.currentPeriodEndsAt;
      const activeDays = Math.max(Object.keys(entriesFromState).length, entryRows.length);
      const totalMeals = countMeals(entriesFromState);
      const latestEntryUpdatedAt = latestEntry?.updated_at ?? state.updatedAt ?? profile.updated_at;
      const syncStatus = getSyncStatus(latestEntryUpdatedAt);
      const lastSeenDays = daysSince(latestEntryUpdatedAt);
      const email = profile.email || state.user?.email || "";
      const playerCode = profile.player_code || state.playerCode || "";
      const setupComplete = state.setupComplete === true;
      const risk = assessRisk({
        email,
        playerCode,
        setupComplete,
        activeDays,
        syncStatus,
        lastSeenDays,
        subscriptionStatus,
      });

      return {
        id: profile.id,
        email,
        displayName: profile.display_name || state.profile?.name || "Vela",
        username: profile.username || state.user?.username || "",
        playerCode,
        createdAt: profile.created_at,
        updatedAt: profile.updated_at,
        setupComplete,
        language: state.preferences?.language ?? "th",
        level: publicCard?.level ?? 1,
        exp: publicCard?.exp ?? 0,
        mood: publicCard?.mood ?? "happy",
        activeDays,
        latestEntryDate: latestEntry?.date_key ?? Object.keys(entriesFromState).sort().at(-1) ?? "",
        latestEntryUpdatedAt,
        totalMeals,
        goals: formatGoals(state),
        knownTdee: formatKnownTdee(state),
        healthSync: formatHealthSync(state),
        subscriptionStatus,
        subscriptionEntitlement: subscription.entitlement ?? "free",
        subscriptionSource: subscription.source ?? "unknown",
        subscriptionEndsAt: formatDate(subscriptionEndsAt),
        friendsCount: friendsByUser.get(profile.id) ?? state.friends?.length ?? 0,
        syncStatus,
        lastSeenDays,
        lastSeenLabel: formatLastSeen(latestEntryUpdatedAt),
        riskLevel: risk.riskLevel,
        riskReasons: risk.riskReasons,
        rawSummary: {
          userId: profile.id,
          playerCode: profile.player_code,
          profile: state.profile ?? null,
          preferences: state.preferences ?? null,
          healthSync: state.healthSync ?? null,
          subscription: state.subscription ?? null,
          dailyEntryRows: entryRows.length,
          appStateEntryDays: Object.keys(entriesFromState).length,
          updatedAt: profile.updated_at,
        },
      } satisfies AdminUserRow;
    })
    .filter((user) => {
      if (!normalizedQuery) return true;
      return [user.displayName, user.email, user.playerCode, user.username, user.id]
        .join(" ")
        .toLowerCase()
        .includes(normalizedQuery);
    })
    .filter((user) => matchesStatusFilter(user, filters.status))
    .filter((user) => matchesSyncFilter(user, filters.sync));
  const allRows = profiles.map((profile) => {
    const state = asAppState(profile.app_state);
    const entriesFromState = state.entries ?? {};
    const entryRows = dailyEntriesByUser.get(profile.id) ?? [];
    const latestEntry = entryRows[0];
    const publicCard = publicCardsByUser.get(profile.id);
    const subscription = pickSubscription(profile.id, subscriptionsByUser, state);
    const subscriptionStatus = subscription.status ?? "free";
    const subscriptionEndsAt =
      "current_period_ends_at" in subscription
        ? subscription.current_period_ends_at
        : subscription.currentPeriodEndsAt;
    const activeDays = Math.max(Object.keys(entriesFromState).length, entryRows.length);
    const latestEntryUpdatedAt = latestEntry?.updated_at ?? state.updatedAt ?? profile.updated_at;
    const syncStatus = getSyncStatus(latestEntryUpdatedAt);
    const lastSeenDays = daysSince(latestEntryUpdatedAt);
    const email = profile.email || state.user?.email || "";
    const playerCode = profile.player_code || state.playerCode || "";
    const setupComplete = state.setupComplete === true;
    const risk = assessRisk({
      email,
      playerCode,
      setupComplete,
      activeDays,
      syncStatus,
      lastSeenDays,
      subscriptionStatus,
    });

    return {
      id: profile.id,
      email,
      displayName: profile.display_name || state.profile?.name || "Vela",
      username: profile.username || state.user?.username || "",
      playerCode,
      createdAt: profile.created_at,
      updatedAt: profile.updated_at,
      setupComplete,
      language: state.preferences?.language ?? "th",
      level: publicCard?.level ?? 1,
      exp: publicCard?.exp ?? 0,
      mood: publicCard?.mood ?? "happy",
      activeDays,
      latestEntryDate: latestEntry?.date_key ?? Object.keys(entriesFromState).sort().at(-1) ?? "",
      latestEntryUpdatedAt,
      totalMeals: countMeals(entriesFromState),
      goals: formatGoals(state),
      knownTdee: formatKnownTdee(state),
      healthSync: formatHealthSync(state),
      subscriptionStatus,
      subscriptionEntitlement: subscription.entitlement ?? "free",
      subscriptionSource: subscription.source ?? "unknown",
      subscriptionEndsAt: formatDate(subscriptionEndsAt),
      friendsCount: friendsByUser.get(profile.id) ?? state.friends?.length ?? 0,
      syncStatus,
      lastSeenDays,
      lastSeenLabel: formatLastSeen(latestEntryUpdatedAt),
      riskLevel: risk.riskLevel,
      riskReasons: risk.riskReasons,
      rawSummary: {
        userId: profile.id,
        playerCode: profile.player_code,
        profile: state.profile ?? null,
        preferences: state.preferences ?? null,
        healthSync: state.healthSync ?? null,
        subscription: state.subscription ?? null,
        dailyEntryRows: entryRows.length,
        appStateEntryDays: Object.keys(entriesFromState).length,
        updatedAt: profile.updated_at,
      },
    } satisfies AdminUserRow;
  });

  return {
    users: rows,
    activity: buildActivityFeed({
      profiles,
      subscriptions,
      dailyEntries,
      notifications,
      auditLogs,
      supportMessages,
      userLabels,
    }),
    supportMessages,
    totals: {
      users: profiles.length,
      visibleUsers: rows.length,
      premium: allRows.filter(isPremiumUser).length,
      trial: allRows.filter(isTrialUser).length,
      free: allRows.filter((user) => !isPremiumUser(user) && !isTrialUser(user)).length,
      attention: allRows.filter((user) => user.riskLevel === "attention").length,
      staleSync: allRows.filter((user) => user.syncStatus === "stale" || user.syncStatus === "never").length,
      setupIncomplete: allRows.filter((user) => !user.setupComplete).length,
      syncedToday: allRows.filter((user) => user.syncStatus === "today").length,
      entries: dailyEntries.length,
      supportOpen: supportMessages.filter((message) => message.status === "open" && message.replies.length === 0).length,
    },
    generatedAt: new Date().toISOString(),
  };
}
