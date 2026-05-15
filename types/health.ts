export type MoodId = "great" | "calm" | "tired" | "stressed" | "sad";

export type MetricId = "steps" | "water" | "sleep" | "workout";

export type ReminderId = "water" | "food" | "move" | "catchup" | "sleep";

export type TabId = "home" | "progress" | "insights" | "profile";

export type ChartMetric = "score" | MetricId;

export type FriendMoodId = "happy" | "sad" | "angry" | "sleepy";

export type StartTabId = "home" | "rank" | "stats" | "profile";

export type WeekStartsOn = "sun" | "mon";

export type AppLanguage = "th" | "en";

export type MealType = "breakfast" | "lunch" | "dinner" | "snack";

export type EnergySex = "unspecified" | "female" | "male";

export type ActivityLevel = "sedentary" | "light" | "moderate" | "active" | "very_active";

export type EnergyGoalMode = "maintain" | "mild_loss" | "gain";

export type SubscriptionStatus = "free" | "trial" | "active" | "expired" | "billing_retry" | "revoked" | "unknown";

export type SubscriptionEntitlement = "free" | "premium";

export type SubscriptionSource = "local_preview" | "storekit" | "server";

export interface Goals {
  steps: number;
  water: number;
  sleep: number;
  workout: number;
}

export interface FoodItem {
  id: string;
  meal: MealType;
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  createdAt: string;
}

export interface FoodFavorite {
  id: string;
  meal: MealType;
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  createdAt: string;
}

export interface HealthSyncSnapshot {
  dateKey: string;
  syncedAt: string;
  steps: number;
  sleepHours: number;
  workoutMinutes: number;
  activeEnergyKcal: number;
  basalEnergyKcal: number;
  bodyMassKg: null | number;
  averageHeartRate: null | number;
  restingHeartRate: null | number;
  sourceNames: string[];
}

export interface ProgressPhoto {
  dataUrl: string;
  capturedAt: string;
  width: number;
  height: number;
  sizeBytes: number;
}

export interface HealthEntry {
  steps: number;
  water: number;
  sleep: number;
  workout: number;
  weightKg: null | number;
  meals: FoodItem[];
  health: HealthSyncSnapshot | null;
  progressPhoto: ProgressPhoto | null;
  mood: MoodId;
  notes: string;
}

export interface ReminderSetting {
  enabled: boolean;
  time: string;
}

export interface ReminderSettings {
  water: ReminderSetting;
  food: ReminderSetting;
  move: ReminderSetting;
  catchup: ReminderSetting;
  sleep: ReminderSetting;
}

export interface EnergyProfile {
  manualTdee: number | null;
  sex: EnergySex;
  age: number;
  heightCm: number;
  weightKg: number;
  bodyFatPercent: number | null;
  activityLevel: ActivityLevel;
  goalMode: EnergyGoalMode;
}

export interface ProfileSettings {
  name: string;
  profilePhoto: ProgressPhoto | null;
  goals: Goals;
  energy: EnergyProfile;
  foodFavorites: FoodFavorite[];
  reminders: ReminderSettings;
  equippedDecoration: string | null;
}

export interface UserAccount {
  id: string;
  username: string;
  email: string;
  mode: "local" | "cloud";
  joinedAt: string;
}

export interface AppPreferences {
  language: AppLanguage;
  startTab: StartTabId;
  weekStartsOn: WeekStartsOn;
  reduceMotion: boolean;
  coachEnabled: boolean;
  reminderBanners: boolean;
}

export interface FriendProfile {
  code: string;
  name: string;
  level: number;
  exp: number;
  mood: FriendMoodId;
  profilePhoto: ProgressPhoto | null;
  sharedAt: string;
}

export interface PublicFriendCard {
  version: number;
  code: string;
  name: string;
  level: number;
  exp: number;
  mood: FriendMoodId;
  profilePhoto: ProgressPhoto | null;
  sharedAt: string;
}

export interface HealthSyncState {
  enabled: boolean;
  autoSyncOnOpen: boolean;
  lastRequestedAt: string;
  lastSyncAt: string;
  lastError: string;
  latestSnapshot: HealthSyncSnapshot | null;
}

export interface SubscriptionState {
  productId: string;
  status: SubscriptionStatus;
  entitlement: SubscriptionEntitlement;
  source: SubscriptionSource;
  startedAt: string;
  trialEndsAt: string;
  currentPeriodEndsAt: string;
  renewsAt: string;
  lastVerifiedAt: string;
  originalTransactionId: string;
  environment: "unknown" | "sandbox" | "production";
}

export interface StepRecordBonus {
  dateKey: string;
  previousBest: number;
  newBest: number;
  bonusExp: number;
  createdAt: string;
}

export interface PerformanceRecords {
  bestSteps: number;
  bestStepsDate: string;
  stepBonuses: Record<string, StepRecordBonus>;
}

export interface AppState {
  version: number;
  createdAt: string;
  updatedAt: string;
  setupComplete: boolean;
  user: UserAccount;
  preferences: AppPreferences;
  playerCode: string;
  profile: ProfileSettings;
  friends: FriendProfile[];
  healthSync: HealthSyncState;
  subscription: SubscriptionState;
  records: PerformanceRecords;
  entries: Record<string, HealthEntry>;
}

export interface BackupPayload extends AppState {
  exportedAt: string;
}

export interface GoalProgress {
  steps: number;
  water: number;
  sleep: number;
  workout: number;
  completedCount: number;
}

export interface WeeklyPoint {
  date: string;
  label: string;
  entry: HealthEntry;
  score: number;
  completedCount: number;
}

export interface LifetimeStats {
  activeDays: number;
  totalScore: number;
  totalSteps: number;
  totalWater: number;
  totalSleep: number;
  totalWorkout: number;
  averageSteps: number;
  averageWater: number;
  averageSleep: number;
  averageWorkout: number;
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
  progress: number;
  goal: number;
  unit: string;
  done: boolean;
}

export interface PeriodSummary {
  activeDays: number;
  goalDays: number;
  averageScore: number;
  bestDayDate: string | null;
  bestDayScore: number;
  weakestMetric: MetricId;
  weakestMetricRate: number;
}
