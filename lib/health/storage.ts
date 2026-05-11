import {
  APP_VERSION,
  DEFAULT_ENTRY,
  DEFAULT_FOOD_FAVORITES,
  DEFAULT_GOALS,
  DEFAULT_HEALTH_SYNC,
  DEFAULT_PERFORMANCE_RECORDS,
  DEFAULT_PREFERENCES,
  DEFAULT_REMINDERS,
  DEFAULT_SUBSCRIPTION,
  FRIEND_CARD_REGISTRY_KEY,
  FRIEND_CARD_VERSION,
  LEGACY_FRIENDS_KEY,
  LEGACY_HISTORY_KEY,
  LEGACY_PLAYER_CODE_KEY,
  STORAGE_KEY,
} from "@/lib/health/constants";
import { getDateKey } from "@/lib/health/date";
import { normalizeEnergyProfile, normalizeEntry, sanitizeFoodItem, sanitizeGoalValue, sanitizeHealthSnapshot, sanitizeProgressPhoto } from "@/lib/health/logic";
import type {
  AppPreferences,
  AppState,
  EnergyProfile,
  FoodFavorite,
  FriendProfile,
  Goals,
  HealthSyncState,
  HealthEntry,
  ProfileSettings,
  ReminderSetting,
  ReminderSettings,
  StartTabId,
  UserAccount,
  WeekStartsOn,
  PublicFriendCard,
  PerformanceRecords,
  SubscriptionEntitlement,
  SubscriptionSource,
  SubscriptionState,
  SubscriptionStatus,
} from "@/types/health";

function generatePlayerCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let index = 0; index < 6; index += 1) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function generateUserId(): string {
  return `user_${Math.random().toString(36).slice(2, 10)}`;
}

function buildDefaultUsername(code: string): string {
  return `vela-${code.toLowerCase()}`;
}

function sanitizeUsername(value: unknown, fallbackCode: string): string {
  if (typeof value !== "string") return buildDefaultUsername(fallbackCode);

  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 24)
    .replace(/^[-_.]+|[-_.]+$/g, "");

  return normalized.length >= 3 ? normalized : buildDefaultUsername(fallbackCode);
}

function sanitizeEmail(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.trim().toLowerCase().slice(0, 180);
}

function sanitizeGoals(value?: Partial<Goals>): Goals {
  return {
    steps: sanitizeGoalValue("steps", Number(value?.steps) || DEFAULT_GOALS.steps),
    water: sanitizeGoalValue("water", Number(value?.water) || DEFAULT_GOALS.water),
    sleep: sanitizeGoalValue("sleep", Number(value?.sleep) || DEFAULT_GOALS.sleep),
    workout: sanitizeGoalValue("workout", Number(value?.workout) || DEFAULT_GOALS.workout),
  };
}

function sanitizeReminderTime(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;

  const trimmed = value.trim();
  if (!/^\d{2}:\d{2}$/.test(trimmed)) return fallback;

  const [hours, minutes] = trimmed.split(":").map(Number);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return fallback;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return fallback;
  return trimmed;
}

function sanitizeReminderSetting(
  value: Partial<ReminderSetting> | undefined,
  fallback: ReminderSetting,
): ReminderSetting {
  return {
    enabled: Boolean(value?.enabled),
    time: sanitizeReminderTime(value?.time, fallback.time),
  };
}

function sanitizeReminders(value?: Partial<ReminderSettings>): ReminderSettings {
  return {
    water: sanitizeReminderSetting(value?.water, DEFAULT_REMINDERS.water),
    food: sanitizeReminderSetting(value?.food, DEFAULT_REMINDERS.food),
    move: sanitizeReminderSetting(value?.move, DEFAULT_REMINDERS.move),
    catchup: sanitizeReminderSetting(value?.catchup, DEFAULT_REMINDERS.catchup),
    sleep: sanitizeReminderSetting(value?.sleep, DEFAULT_REMINDERS.sleep),
  };
}

function sanitizeEnergyProfile(value?: Partial<EnergyProfile>): EnergyProfile {
  return normalizeEnergyProfile(value);
}

function sanitizeFoodFavorites(value: unknown): FoodFavorite[] {
  if (!Array.isArray(value)) return [...DEFAULT_FOOD_FAVORITES];

  const seen = new Set<string>();
  return value
    .map((item) => sanitizeFoodItem(item))
    .filter((item): item is FoodFavorite => item !== null)
    .filter((item) => {
      const key = [
        item.meal,
        item.name.trim().toLowerCase(),
        item.calories,
        item.protein,
        item.carbs,
        item.fat,
      ].join(":");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 12);
}

function sanitizeProfile(value?: Partial<ProfileSettings>): ProfileSettings {
  const trimmedName = typeof value?.name === "string" ? value.name.trim() : "";
  return {
    name: trimmedName && trimmedName !== "คุณ" ? trimmedName : "Vela",
    profilePhoto: sanitizeProgressPhoto(value?.profilePhoto),
    goals: sanitizeGoals(value?.goals),
    energy: sanitizeEnergyProfile(value?.energy),
    foodFavorites: sanitizeFoodFavorites(value?.foodFavorites),
    reminders: sanitizeReminders(value?.reminders),
    equippedDecoration: typeof value?.equippedDecoration === "string" ? value.equippedDecoration : null,
  };
}

function sanitizeStartTab(value: unknown): StartTabId {
  return value === "home" || value === "rank" || value === "stats" || value === "profile"
    ? value
    : DEFAULT_PREFERENCES.startTab;
}

function sanitizeWeekStartsOn(value: unknown): WeekStartsOn {
  return value === "mon" || value === "sun" ? value : DEFAULT_PREFERENCES.weekStartsOn;
}

function sanitizeLanguage(value: unknown): AppPreferences["language"] {
  return value === "en" || value === "th" ? value : DEFAULT_PREFERENCES.language;
}

function sanitizePreferences(value?: Partial<AppPreferences>): AppPreferences {
  return {
    language: sanitizeLanguage(value?.language),
    startTab: sanitizeStartTab(value?.startTab),
    weekStartsOn: sanitizeWeekStartsOn(value?.weekStartsOn),
    reduceMotion: typeof value?.reduceMotion === "boolean" ? value.reduceMotion : DEFAULT_PREFERENCES.reduceMotion,
    coachEnabled: typeof value?.coachEnabled === "boolean" ? value.coachEnabled : DEFAULT_PREFERENCES.coachEnabled,
    reminderBanners: typeof value?.reminderBanners === "boolean" ? value.reminderBanners : DEFAULT_PREFERENCES.reminderBanners,
  };
}

function sanitizeUser(
  value: Partial<UserAccount> | undefined,
  fallbackCode: string,
  fallbackJoinedAt: string,
): UserAccount {
  return {
    id: typeof value?.id === "string" && value.id.trim() ? value.id.trim() : generateUserId(),
    username: sanitizeUsername(value?.username, fallbackCode),
    email: sanitizeEmail(value?.email),
    mode: value?.mode === "cloud" ? "cloud" : "local",
    joinedAt: typeof value?.joinedAt === "string" ? value.joinedAt : fallbackJoinedAt,
  };
}

function sanitizeFriends(value: unknown): FriendProfile[] {
  if (!Array.isArray(value)) return [];

  return value
    .map((entry) => {
      if (!entry || typeof entry !== "object") return null;

      const record = entry as Partial<FriendProfile>;
      const code = typeof record.code === "string" ? record.code.toUpperCase().trim() : "";
      if (code.length !== 6) return null;

      return {
        code,
        name: typeof record.name === "string" && record.name.trim() ? record.name.trim() : "Friend",
        level: Math.max(1, Number(record.level) || 1),
        exp: Math.max(0, Number(record.exp) || Math.max(0, ((Number(record.level) || 1) - 1) * 120)),
        mood:
          record.mood === "happy" ||
          record.mood === "sad" ||
          record.mood === "angry" ||
          record.mood === "sleepy"
            ? record.mood
            : "happy",
        profilePhoto: sanitizeProgressPhoto(record.profilePhoto),
        sharedAt: typeof record.sharedAt === "string" ? record.sharedAt : new Date().toISOString(),
      };
    })
    .filter((friend): friend is FriendProfile => friend !== null);
}

function sanitizeHealthSync(value: unknown): HealthSyncState {
  if (!value || typeof value !== "object") {
    return {
      ...DEFAULT_HEALTH_SYNC,
    };
  }

  const record = value as Partial<HealthSyncState>;
  return {
    enabled: typeof record.enabled === "boolean" ? record.enabled : DEFAULT_HEALTH_SYNC.enabled,
    autoSyncOnOpen:
      typeof record.autoSyncOnOpen === "boolean"
        ? record.autoSyncOnOpen
        : DEFAULT_HEALTH_SYNC.autoSyncOnOpen,
    lastRequestedAt:
      typeof record.lastRequestedAt === "string" ? record.lastRequestedAt : DEFAULT_HEALTH_SYNC.lastRequestedAt,
    lastSyncAt: typeof record.lastSyncAt === "string" ? record.lastSyncAt : DEFAULT_HEALTH_SYNC.lastSyncAt,
    lastError: typeof record.lastError === "string" ? record.lastError : DEFAULT_HEALTH_SYNC.lastError,
    latestSnapshot: sanitizeHealthSnapshot(record.latestSnapshot),
  };
}

function sanitizeStepRecordBonus(value: unknown): null | PerformanceRecords["stepBonuses"][string] {
  if (!value || typeof value !== "object") return null;
  const record = value as Partial<PerformanceRecords["stepBonuses"][string]>;
  const dateKey = typeof record.dateKey === "string" ? record.dateKey.trim() : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null;

  return {
    dateKey,
    previousBest: Math.max(0, Math.round(Number(record.previousBest) || 0)),
    newBest: Math.max(0, Math.round(Number(record.newBest) || 0)),
    bonusExp: Math.max(0, Math.round(Number(record.bonusExp) || 0)),
    createdAt: typeof record.createdAt === "string" ? record.createdAt : new Date().toISOString(),
  };
}

function sanitizePerformanceRecords(value: unknown): PerformanceRecords {
  if (!value || typeof value !== "object") {
    return {
      ...DEFAULT_PERFORMANCE_RECORDS,
      stepBonuses: {},
    };
  }

  const record = value as Partial<PerformanceRecords>;
  const stepBonuses = Object.fromEntries(
    Object.entries(record.stepBonuses ?? {})
      .map(([dateKey, bonus]) => {
        const safeBonus = sanitizeStepRecordBonus({
          ...(bonus && typeof bonus === "object" ? bonus : {}),
          dateKey,
        });
        return safeBonus ? [safeBonus.dateKey, safeBonus] : null;
      })
      .filter((entry): entry is [string, PerformanceRecords["stepBonuses"][string]] => entry !== null),
  );

  return {
    bestSteps: Math.max(0, Math.round(Number(record.bestSteps) || 0)),
    bestStepsDate: typeof record.bestStepsDate === "string" ? record.bestStepsDate.trim().slice(0, 10) : "",
    stepBonuses,
  };
}

function sanitizeSubscriptionStatus(value: unknown): SubscriptionStatus {
  return value === "trial" ||
    value === "active" ||
    value === "expired" ||
    value === "billing_retry" ||
    value === "revoked" ||
    value === "unknown" ||
    value === "free"
    ? value
    : DEFAULT_SUBSCRIPTION.status;
}

function sanitizeSubscriptionEntitlement(value: unknown): SubscriptionEntitlement {
  return value === "premium" || value === "free" ? value : DEFAULT_SUBSCRIPTION.entitlement;
}

function sanitizeSubscriptionSource(value: unknown): SubscriptionSource {
  return value === "storekit" || value === "server" || value === "local_preview"
    ? value
    : DEFAULT_SUBSCRIPTION.source;
}

function sanitizeSubscriptionDate(value: unknown): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  const timestamp = Date.parse(trimmed);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : "";
}

function sanitizeSubscription(value: unknown): SubscriptionState {
  if (!value || typeof value !== "object") {
    return {
      ...DEFAULT_SUBSCRIPTION,
    };
  }

  const record = value as Partial<SubscriptionState>;
  const environment =
    record.environment === "sandbox" || record.environment === "production"
      ? record.environment
      : DEFAULT_SUBSCRIPTION.environment;

  return {
    productId:
      typeof record.productId === "string" && record.productId.trim()
        ? record.productId.trim().slice(0, 120)
        : DEFAULT_SUBSCRIPTION.productId,
    status: sanitizeSubscriptionStatus(record.status),
    entitlement: sanitizeSubscriptionEntitlement(record.entitlement),
    source: sanitizeSubscriptionSource(record.source),
    startedAt: sanitizeSubscriptionDate(record.startedAt),
    trialEndsAt: sanitizeSubscriptionDate(record.trialEndsAt),
    currentPeriodEndsAt: sanitizeSubscriptionDate(record.currentPeriodEndsAt),
    renewsAt: sanitizeSubscriptionDate(record.renewsAt),
    lastVerifiedAt: sanitizeSubscriptionDate(record.lastVerifiedAt),
    originalTransactionId:
      typeof record.originalTransactionId === "string" ? record.originalTransactionId.trim().slice(0, 120) : "",
    environment,
  };
}

export function sanitizePublicFriendCard(value: unknown): null | PublicFriendCard {
  if (!value || typeof value !== "object") return null;

  const record = value as Partial<PublicFriendCard>;
  const code = typeof record.code === "string" ? record.code.toUpperCase().trim() : "";
  if (code.length !== 6) return null;

  return {
    version: FRIEND_CARD_VERSION,
    code,
    name: typeof record.name === "string" && record.name.trim() ? record.name.trim() : "Friend",
    level: Math.max(1, Number(record.level) || 1),
    exp: Math.max(0, Number(record.exp) || 0),
    mood:
      record.mood === "happy" ||
      record.mood === "sad" ||
      record.mood === "angry" ||
      record.mood === "sleepy"
        ? record.mood
        : "happy",
    profilePhoto: sanitizeProgressPhoto(record.profilePhoto),
    sharedAt: typeof record.sharedAt === "string" ? record.sharedAt : new Date().toISOString(),
  };
}

export function loadFriendCardRegistry(): Record<string, PublicFriendCard> {
  if (typeof window === "undefined") return {};

  try {
    const raw = localStorage.getItem(FRIEND_CARD_REGISTRY_KEY);
    if (!raw) return {};

    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};

    return Object.fromEntries(
      Object.entries(parsed as Record<string, unknown>)
        .map(([code, card]) => {
          const safeCard = sanitizePublicFriendCard(card);
          return safeCard && safeCard.code === code.toUpperCase() ? [safeCard.code, safeCard] : null;
        })
        .filter((entry): entry is [string, PublicFriendCard] => entry !== null),
    );
  } catch {
    return {};
  }
}

export function saveFriendCardRegistry(registry: Record<string, PublicFriendCard>): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(FRIEND_CARD_REGISTRY_KEY, JSON.stringify(registry));
}

export function upsertFriendCard(card: PublicFriendCard): void {
  const safeCard = sanitizePublicFriendCard(card);
  if (!safeCard) return;

  const registry = loadFriendCardRegistry();
  registry[safeCard.code] = safeCard;
  saveFriendCardRegistry(registry);
}

export function findFriendCardByCode(code: string): null | PublicFriendCard {
  const registry = loadFriendCardRegistry();
  return registry[code.toUpperCase().trim()] ?? null;
}

function sanitizeEntries(value: unknown): Record<string, HealthEntry> {
  if (!value || typeof value !== "object") return {};

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([dateKey, entry]) => [
      dateKey,
      normalizeEntry(entry as Partial<HealthEntry>),
    ]),
  );
}

function sanitizeLegacyHistory(value: unknown): Record<string, HealthEntry> {
  if (!value || typeof value !== "object") return {};

  return sanitizeEntries(
    Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([dateKey, entry]) => [
        dateKey,
        {
          ...DEFAULT_ENTRY,
          ...(entry && typeof entry === "object" ? entry : {}),
          notes: "",
        },
      ]),
    ),
  );
}

export function createDefaultState(todayKey = getDateKey()): AppState {
  const now = new Date().toISOString();
  const playerCode = generatePlayerCode();
  return {
    version: APP_VERSION,
    createdAt: now,
    updatedAt: now,
    setupComplete: false,
    user: sanitizeUser(undefined, playerCode, now),
    preferences: sanitizePreferences(),
    playerCode,
    profile: sanitizeProfile(),
    friends: [],
    healthSync: {
      ...DEFAULT_HEALTH_SYNC,
    },
    subscription: {
      ...DEFAULT_SUBSCRIPTION,
    },
    records: {
      ...DEFAULT_PERFORMANCE_RECORDS,
      stepBonuses: {},
    },
    entries: {
      [todayKey]: DEFAULT_ENTRY,
    },
  };
}

function migrateLegacyState(todayKey = getDateKey()): AppState {
  let history: Record<string, Partial<HealthEntry>> = {};
  try {
    history = JSON.parse(localStorage.getItem(LEGACY_HISTORY_KEY) || "{}") || {};
  } catch {
    history = {};
  }

  let friends: FriendProfile[] = [];
  try {
    friends = sanitizeFriends(JSON.parse(localStorage.getItem(LEGACY_FRIENDS_KEY) || "[]") || []);
  } catch {
    friends = [];
  }

  const migratedEntries = sanitizeEntries(
    Object.fromEntries(
      Object.entries(history).map(([dateKey, day]) => [
        dateKey,
        {
          ...DEFAULT_ENTRY,
          ...day,
          notes: "",
        },
      ]),
    ),
  );

  const playerCode = localStorage.getItem(LEGACY_PLAYER_CODE_KEY) || generatePlayerCode();
  const now = new Date().toISOString();
  const hasLegacyData = Object.keys(migratedEntries).length > 0;

  return {
    version: APP_VERSION,
    createdAt: now,
    updatedAt: now,
    setupComplete: hasLegacyData,
    user: sanitizeUser(undefined, playerCode, now),
    preferences: sanitizePreferences(),
    playerCode,
    profile: sanitizeProfile({ name: "Vela", goals: DEFAULT_GOALS }),
    friends,
    healthSync: {
      ...DEFAULT_HEALTH_SYNC,
    },
    subscription: {
      ...DEFAULT_SUBSCRIPTION,
    },
    records: {
      ...DEFAULT_PERFORMANCE_RECORDS,
      stepBonuses: {},
    },
    entries: {
      ...(hasLegacyData ? migratedEntries : {}),
      [todayKey]: migratedEntries[todayKey] ? migratedEntries[todayKey] : DEFAULT_ENTRY,
    },
  };
}

export function sanitizeState(value: unknown, todayKey = getDateKey()): AppState {
  if (!value || typeof value !== "object") {
    return createDefaultState(todayKey);
  }

  const record = value as Partial<AppState>;
  const recordWithLegacy = record as Partial<AppState> & { history?: unknown };
  const entries = sanitizeEntries(record.entries);
  const legacyEntries = Object.keys(entries).length === 0 ? sanitizeLegacyHistory(recordWithLegacy.history) : {};
  const mergedEntries = Object.keys(entries).length > 0 ? entries : legacyEntries;
  if (!mergedEntries[todayKey]) mergedEntries[todayKey] = DEFAULT_ENTRY;

  const createdAt = typeof record.createdAt === "string" ? record.createdAt : new Date().toISOString();
  const playerCode =
    typeof record.playerCode === "string" && record.playerCode.trim().length === 6
      ? record.playerCode.toUpperCase()
      : generatePlayerCode();

  return {
    version: APP_VERSION,
    createdAt,
    updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : new Date().toISOString(),
    setupComplete: Boolean(record.setupComplete),
    user: sanitizeUser(record.user, playerCode, createdAt),
    preferences: sanitizePreferences(record.preferences),
    playerCode,
    profile: sanitizeProfile(record.profile),
    friends: sanitizeFriends(record.friends),
    healthSync: sanitizeHealthSync(record.healthSync),
    subscription: sanitizeSubscription(record.subscription),
    records: sanitizePerformanceRecords(record.records),
    entries: mergedEntries,
  };
}

export function loadState(todayKey = getDateKey()): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return migrateLegacyState(todayKey);
    return sanitizeState(JSON.parse(raw), todayKey);
  } catch {
    return migrateLegacyState(todayKey);
  }
}

export function saveState(state: AppState): void {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      ...state,
      updatedAt: new Date().toISOString(),
    }),
  );
}

export function clearStoredState(): void {
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(FRIEND_CARD_REGISTRY_KEY);
  localStorage.removeItem(LEGACY_FRIENDS_KEY);
  localStorage.removeItem(LEGACY_HISTORY_KEY);
  localStorage.removeItem(LEGACY_PLAYER_CODE_KEY);
}
