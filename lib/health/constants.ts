import type { AppPreferences, EnergyProfile, FoodFavorite, Goals, HealthEntry, HealthSyncState, MoodId, PerformanceRecords, ReminderSettings, SubscriptionState, TabId } from "@/types/health";

export const STORAGE_KEY = "vela_app_state_v2";
export const LEGACY_HISTORY_KEY = "vela_history";
export const LEGACY_FRIENDS_KEY = "vela_friends";
export const LEGACY_PLAYER_CODE_KEY = "vela_player_code";
export const REMINDER_LOG_KEY = "vela_reminder_log_v1";
export const FRIEND_CARD_REGISTRY_KEY = "vela_friend_cards_v1";
export const APP_VERSION = 10;
export const FRIEND_CARD_VERSION = 1;
export const VELA_PREMIUM_PRODUCT_ID = "com.vela.health.premium.monthly";
export const VELA_PREMIUM_MONTHLY_PRICE_THB = 60;
export const VELA_PREMIUM_INTRO_TRIAL_DAYS = 31;

export const DEFAULT_GOALS: Goals = {
  steps: 8000,
  water: 8,
  sleep: 8,
  workout: 45,
};

export const DEFAULT_REMINDERS: ReminderSettings = {
  water: { enabled: false, time: "10:30" },
  food: { enabled: false, time: "12:30" },
  move: { enabled: false, time: "15:00" },
  catchup: { enabled: false, time: "20:30" },
  sleep: { enabled: false, time: "22:00" },
};

export const DEFAULT_ENERGY_PROFILE: EnergyProfile = {
  manualTdee: null,
  sex: "unspecified",
  age: 28,
  heightCm: 170,
  weightKg: 65,
  bodyFatPercent: null,
  activityLevel: "light",
  goalMode: "maintain",
};

export const DEFAULT_FOOD_FAVORITES: FoodFavorite[] = [];

export const DEFAULT_PREFERENCES: AppPreferences = {
  language: "th",
  startTab: "home",
  weekStartsOn: "sun",
  reduceMotion: false,
  coachEnabled: true,
  reminderBanners: true,
};

export const DEFAULT_HEALTH_SYNC: HealthSyncState = {
  enabled: false,
  autoSyncOnOpen: true,
  lastRequestedAt: "",
  lastSyncAt: "",
  lastError: "",
  latestSnapshot: null,
};

export const DEFAULT_SUBSCRIPTION: SubscriptionState = {
  productId: VELA_PREMIUM_PRODUCT_ID,
  status: "free",
  entitlement: "free",
  source: "local_preview",
  startedAt: "",
  trialEndsAt: "",
  currentPeriodEndsAt: "",
  renewsAt: "",
  lastVerifiedAt: "",
  originalTransactionId: "",
  environment: "unknown",
};

export const DEFAULT_PERFORMANCE_RECORDS: PerformanceRecords = {
  bestSteps: 0,
  bestStepsDate: "",
  stepBonuses: {},
};

export const DEFAULT_ENTRY: HealthEntry = {
  steps: 0,
  water: 0,
  sleep: 0,
  workout: 0,
  weightKg: null,
  meals: [],
  health: null,
  progressPhoto: null,
  mood: "calm",
  notes: "",
};

export const LEVEL_TITLES = [
  "เริ่มต้น",
  "ขยับตัวเก่ง",
  "ฟิตขึ้นทุกวัน",
  "บาลานซ์ดีมาก",
  "สายสุขภาพตัวจริง",
] as const;

export const SCORE_TARGET = 100;
export const STREAK_SCORE_THRESHOLD = 70;

export const METRIC_META = {
  steps: {
    label: "ก้าวเดิน",
    unit: "ก้าว",
    accent: "var(--sky)",
    quickActions: [-1000, -500, 500, 1000],
    inputStep: 100,
  },
  water: {
    label: "น้ำ",
    unit: "แก้ว",
    accent: "var(--mint)",
    quickActions: [-1, 1, 2],
    inputStep: 1,
  },
  sleep: {
    label: "การนอน",
    unit: "ชั่วโมง",
    accent: "var(--violet)",
    quickActions: [-1, 1, 0.5],
    inputStep: 0.5,
  },
  workout: {
    label: "ออกกำลัง",
    unit: "นาที",
    accent: "var(--lime)",
    quickActions: [-15, 15, 30],
    inputStep: 5,
  },
} as const;

export const MOOD_META: Array<{
  id: MoodId;
  label: string;
  subtitle: string;
}> = [
  { id: "great", label: "สดใส", subtitle: "มีพลัง อารมณ์ดี พร้อมลุย" },
  { id: "calm", label: "โอเค", subtitle: "นิ่ง ๆ ปกติ ไม่ได้หนักมาก" },
  { id: "tired", label: "เพลีย", subtitle: "ง่วง พักไม่พอ หรือพลังต่ำ" },
  { id: "stressed", label: "เครียด", subtitle: "กดดัน หงุดหงิด หรือโหลดหนัก" },
  { id: "sad", label: "ไม่ค่อยดี", subtitle: "ใจตก เศร้า หรืออยากเบาใจ" },
];

export const NAV_ITEMS: Array<{ id: TabId; label: string }> = [
  { id: "home", label: "วันนี้" },
  { id: "progress", label: "ความคืบหน้า" },
  { id: "insights", label: "สรุปผล" },
  { id: "profile", label: "ตั้งค่า" },
];
