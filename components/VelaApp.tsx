'use client';

import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import Link from 'next/link';

import { DEFAULT_ENTRY, DEFAULT_GOALS, DEFAULT_PERFORMANCE_RECORDS, DEFAULT_PREFERENCES, DEFAULT_REMINDERS, DEFAULT_SUBSCRIPTION, FRIEND_CARD_REGISTRY_KEY, FRIEND_CARD_VERSION, REMINDER_LOG_KEY, STORAGE_KEY, VELA_PREMIUM_MONTHLY_PRICE_THB, VELA_PREMIUM_PRODUCT_ID } from '@/lib/health/constants';
import FloatingDevTools from '@/components/vela/FloatingDevTools';
import { formatSubscriptionDate, getSubscriptionDisplayStatus, isPremiumEntitled } from '@/lib/health/billing';
import { type AdRewardGrant, type AdWatchState, claimAdReward, isFeatureUnlocked, loadAdState, saveAdState, FREE_FOOD_FAVORITES_LIMIT, canWatchRewardedAd, getAvailableCampaigns, DEMO_CAMPAIGNS } from '@/lib/health/ads';
import { AdGatedOverlay, AdRewardSummary, RewardedAdButton } from '@/components/ads/VelaAds';
import { initializeAdMob, showRewardedAd } from '@/lib/health/admob';
import {
  addVelaCloudFriend,
  buildPublicFriendCardFromState,
  checkVelaCloudAuthReady,
  clearVelaAuthParamsFromCurrentUrl,
  clearVelaCloudSession,
  fetchVelaCloudFriends,
  fetchVelaGlobalLeaderboard,
  fetchVelaCloudProfile,
  fetchVelaCloudSubscription,
  findVelaCloudFriendByCode,
  getVelaCloudSessionFromAuthUrl,
  getVelaEmailLinkTokenFromAuthUrl,
  getValidVelaCloudSession,
  getVelaCloudStatus,
  loadStoredVelaCloudSession,
  normalizeCloudEmail,
  removeVelaCloudFriend,
  saveVelaCloudSession,
  signInVelaWithPassword,
  signUpVelaWithPassword,
  upsertVelaCloudProfile,
  verifyVelaAppleSubscription,
  verifyVelaAppleIdentityToken,
  verifyVelaEmailLinkToken,
  type VelaCloudSession,
} from '@/lib/health/cloudSync';
import { getDateKey, shiftDateKey } from '@/lib/health/date';
import { signInWithNativeAppleId } from '@/lib/health/nativeAppleAuth';
import { getNativeBillingStatus, purchaseNativeMonthly, restoreNativePurchases, type NativeBillingStatus } from '@/lib/health/nativeBilling';
import { getInitialVelaDeepLink, listenForVelaDeepLinks } from '@/lib/health/nativeDeepLink';
import { getNativeHealthStatus, requestNativeHealthPermissions, syncNativeHealthDate, type NativeHealthSyncStatus } from '@/lib/health/nativeSync';
import { addNativeWatchWaterListener, syncNativeWatchSnapshot } from '@/lib/health/nativeWatchSync';
import {
  canScheduleNativeReminders,
  getNativeReminderStatus,
  requestNativeReminderPermission,
  syncNativeDailyReminders,
  type NativeReminderStatus,
} from '@/lib/health/nativeReminders';
import {
  getAchievements,
  getBestStreak,
  getCompletionRate,
  getCurrentStreak,
  getDailyScore,
  getEnergySummary,
  getFoodTotals,
  getLevel,
  getLifetimeStats,
  getMonthlyTotalScore,
  getPeriodSummary,
  normalizeEntry,
  normalizeEnergyProfile,
  sanitizeGoalValue,
} from '@/lib/health/logic';
import {
  clearStoredState,
  createDefaultState,
  findFriendCardByCode,
  loadState,
  sanitizePublicFriendCard,
  sanitizeState,
  saveState,
  upsertFriendCard,
} from '@/lib/health/storage';
import type {
  AppLanguage,
  AppState,
  BackupPayload,
  EnergyProfile,
  EnergyGoalMode,
  ActivityLevel,
  EnergySex,
  FoodFavorite,
  FoodItem,
  FriendProfile,
  FriendMoodId,
  Goals,
  HealthEntry,
  HealthSyncSnapshot,
  MealType,
  MetricId,
  MoodId,
  PerformanceRecords,
  ProgressPhoto,
  PublicFriendCard,
  ReminderId,
  ReminderSetting,
} from '@/types/health';

/* ════════════════════════════════════
   Types
   ════════════════════════════════════ */
interface DayData {
  water: number;
  steps: number;
  workout: number;
  sleep: number;
  weightKg: null | number;
  meals: FoodItem[];
  progressPhoto: ProgressPhoto | null;
  mood: FriendMoodId;
  notes: string;
}

type TabId = 'home' | 'rank' | 'stats' | 'profile';
type Metric = 'overall' | MetricId | 'energy' | 'weight';
type MetricDetailId = MetricId | 'weight';
type PetMood = FriendMoodId;
type AppNotificationKind = 'reminder' | 'system';
type ChartRange = '7d' | '30d' | 'month' | 'year';
type CloudAuthMode = 'signin' | 'signup';
type SupportCategory = 'login' | 'sync' | 'ads' | 'friends' | 'notifications' | 'billing' | 'other';

interface AppNotificationEvent {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  kind: AppNotificationKind;
}

interface SupportReply {
  id: string;
  supportId: string;
  reply: string;
  adminName: string;
  createdAt: string;
}

interface SupportThread {
  id: string;
  category: SupportCategory;
  message: string;
  status: 'open' | 'read' | 'closed';
  createdAt: string;
  replies: SupportReply[];
}

interface LeaderboardEntry {
  name: string;
  level: number;
  exp: number;
  isMe: boolean;
  code: string;
  mood: FriendMoodId;
  profilePhoto: ProgressPhoto | null;
  playerRank: ReturnType<typeof getPlayerRank>;
}

interface DailyExpSummary {
  dateKey: string;
  exp: number;
  levelBefore: number;
  levelAfter: number;
  rank: string;
}

interface HeartDecoration {
  id: string;
  labelTh: string;
  labelEn: string;
  descriptionTh: string;
  descriptionEn: string;
  unlockLevel: number;
  accent: string;
  heartGlow?: string;
  heartStops?: Array<{ offset: string; color: string; opacity?: number }>;
  heartStroke?: string;
  heartOverlay?: string;
}


/* ════════════════════════════════════
   Constants
   ════════════════════════════════════ */
const DEFAULT_HEART_SKIN_STOPS: Array<{ offset: string; color: string; opacity?: number }> = [
  { offset: '0%', color: '#FFB347' },
  { offset: '100%', color: '#FF4B00' },
];

function hexToRgba(hex: string, alpha: number): string {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) return `rgba(255,107,0,${alpha})`;
  const value = match[1];
  const red = Number.parseInt(value.slice(0, 2), 16);
  const green = Number.parseInt(value.slice(2, 4), 16);
  const blue = Number.parseInt(value.slice(4, 6), 16);
  return `rgba(${red},${green},${blue},${alpha})`;
}

const HEART_SKIN_LABEL: Record<AppLanguage, string> = {
  en: 'Inside Core',
  th: 'สกินในหัวใจ',
};

const P_RANKS = ['Beginner', 'Amateur', 'Fighter', 'Master', 'Legend'];
const P_RANKS_BY_LANGUAGE: Record<AppLanguage, string[]> = {
  en: P_RANKS,
  th: ['มือใหม่', 'เริ่มคล่อง', 'นักสู้', 'มาสเตอร์', 'ตำนาน'],
};
const PLAYER_RANK_TIERS = [
  { id: 'rookie', minLevel: 1, labelEn: 'Rookie', labelTh: 'มือใหม่', icon: 'diamond', accent: '#94A3B8' },
  { id: 'bronze', minLevel: 3, labelEn: 'Bronze', labelTh: 'บรอนซ์', icon: 'double-diamond', accent: '#CD7F32' },
  { id: 'silver', minLevel: 6, labelEn: 'Silver', labelTh: 'ซิลเวอร์', icon: 'star', accent: '#C0C7D1' },
  { id: 'gold', minLevel: 10, labelEn: 'Gold', labelTh: 'โกลด์', icon: 'star', accent: '#FFB347' },
  { id: 'emerald', minLevel: 14, labelEn: 'Emerald', labelTh: 'มรกต', icon: 'gem', accent: '#34D399' },
  { id: 'platinum', minLevel: 18, labelEn: 'Platinum', labelTh: 'แพลทินัม', icon: 'crown', accent: '#7DD3FC' },
  { id: 'diamond', minLevel: 23, labelEn: 'Diamond', labelTh: 'ไดมอนด์', icon: 'crown', accent: '#8B5CF6' },
  { id: 'master', minLevel: 28, labelEn: 'Master', labelTh: 'มาสเตอร์', icon: 'sword', accent: '#F43F5E' },
  { id: 'grandmaster', minLevel: 35, labelEn: 'Grandmaster', labelTh: 'แกรนด์มาสเตอร์', icon: 'wings', accent: '#F59E0B' },
  { id: 'legend', minLevel: 45, labelEn: 'Legend', labelTh: 'ตำนาน', icon: 'flame', accent: '#FF6B00' },
] as const;
const EN_DAYS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const EN_DAYS_MON = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const TH_DAYS = ['อา','จ','อ','พ','พฤ','ศ','ส'];
const TH_DAYS_MON = ['จ','อ','พ','พฤ','ศ','ส','อา'];
const NOTIFICATION_EVENTS_KEY = 'vela_notification_events_v1';
const TINY_NUDGE_LOG_KEY = 'vela_tiny_nudge_log_v1';
const VELA_AUTH_CHOICE_KEY = 'vela_auth_choice_v1';
const FREE_REMINDER_LIMIT = 2;
const SUPPORT_CATEGORIES: SupportCategory[] = ['login', 'sync', 'ads', 'friends', 'notifications', 'billing', 'other'];
const FALLBACK_SUPPORT_API_URL = 'https://vela-health-rouge.vercel.app/api/support';
type VelaAuthChoice = 'cloud' | 'guest';

function readVelaAuthChoice(): VelaAuthChoice | null {
  if (typeof window === 'undefined') return null;
  const value = localStorage.getItem(VELA_AUTH_CHOICE_KEY);
  return value === 'cloud' || value === 'guest' ? value : null;
}

function rememberVelaAuthChoice(choice: VelaAuthChoice): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(VELA_AUTH_CHOICE_KEY, choice);
}

function clearVelaAuthChoice(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(VELA_AUTH_CHOICE_KEY);
}

const FACES: Record<string, string> = {
  happy: `<circle cx="34" cy="38" r="4.5" fill="#FFF" class="pet-eye" style="transform-origin: 34px 38px;"/><circle cx="66" cy="38" r="4.5" fill="#FFF" class="pet-eye" style="transform-origin: 66px 38px;"/><path d="M 45 47 Q 50 54 55 47" fill="none" stroke="#FFF" stroke-width="3.5" stroke-linecap="round"/>`,
  sad:   `<circle cx="34" cy="38" r="4.5" fill="#FFF"/><circle cx="66" cy="38" r="4.5" fill="#FFF"/><path d="M 45 52 Q 50 46 55 52" fill="none" stroke="#FFF" stroke-width="3.5" stroke-linecap="round"/>`,
  angry: `<path d="M 28 32 L 38 36" stroke="#FFF" stroke-width="3" stroke-linecap="round"/><path d="M 72 32 L 62 36" stroke="#FFF" stroke-width="3" stroke-linecap="round"/><circle cx="34" cy="40" r="4" fill="#FFF"/><circle cx="66" cy="40" r="4" fill="#FFF"/><path d="M 45 49 L 55 49" stroke="#FFF" stroke-width="3.5" stroke-linecap="round"/>`,
  sleepy:`<path d="M 30 38 Q 34 35 38 38" fill="none" stroke="#FFF" stroke-width="3" stroke-linecap="round"/><path d="M 62 38 Q 66 35 70 38" fill="none" stroke="#FFF" stroke-width="3" stroke-linecap="round"/><circle cx="50" cy="48" r="2.5" fill="#FFF"/>`,
};


const HEART_DECORATIONS: HeartDecoration[] = [
  {
    id: 'skin_warm_core',
    labelTh: 'Warm Core',
    labelEn: 'Warm Core',
    descriptionTh: 'สกินเริ่มต้น โทนส้มสะอาด',
    descriptionEn: 'A clean orange starter skin.',
    unlockLevel: 1,
    accent: '#FFB347',
    heartStroke: 'rgba(255,179,71,0.34)',
    heartOverlay: '<circle cx="34" cy="27" r="4" fill="#FFFFFF" opacity="0.14"/><circle cx="64" cy="68" r="10" fill="#FFFFFF" opacity="0.05"/>',
  },
  {
    id: 'skin_glass',
    labelTh: 'Glass',
    labelEn: 'Glass',
    descriptionTh: 'ผิวแก้วใส มีแสงสะท้อนในหัวใจ',
    descriptionEn: 'A glassy Core skin with inner highlights.',
    unlockLevel: 3,
    accent: '#8DEAFF',
    heartStops: [
      { offset: '0%', color: '#FFE6B7' },
      { offset: '46%', color: '#FF7A1A' },
      { offset: '100%', color: '#00C2FF' },
    ],
    heartStroke: 'rgba(141,234,255,0.5)',
    heartOverlay: '<ellipse cx="36" cy="25" rx="13" ry="7" fill="#FFFFFF" opacity="0.18"/><circle cx="31" cy="29" r="3" fill="#FFFFFF" opacity="0.26"/><ellipse cx="67" cy="64" rx="18" ry="10" fill="#8DEAFF" opacity="0.1"/>',
  },
  {
    id: 'skin_ember',
    labelTh: 'Ember',
    labelEn: 'Ember',
    descriptionTh: 'ส้มเข้ม มีประกายไฟเล็กในหัวใจ',
    descriptionEn: 'A deep orange skin with tiny inner sparks.',
    unlockLevel: 5,
    accent: '#FF6B00',
    heartStops: [
      { offset: '0%', color: '#FFC15F' },
      { offset: '48%', color: '#FF6B00' },
      { offset: '100%', color: '#A52D08' },
    ],
    heartStroke: 'rgba(255,107,0,0.55)',
    heartOverlay: '<circle cx="31" cy="28" r="2.2" fill="#FFF2A8" opacity="0.55"/><circle cx="66" cy="31" r="1.8" fill="#FFFFFF" opacity="0.38"/><circle cx="43" cy="68" r="1.8" fill="#FFF2A8" opacity="0.44"/><path d="M26 55 C39 47 55 49 70 39" fill="none" stroke="#FFF2A8" stroke-width="1.5" stroke-linecap="round" opacity="0.22"/>',
  },
  {
    id: 'skin_magma',
    labelTh: 'Magma',
    labelEn: 'Magma',
    descriptionTh: 'ผิวลาวาเข้ม มีรอยพลังงานใน Core',
    descriptionEn: 'A dark magma Core with inner cracks.',
    unlockLevel: 8,
    accent: '#FF6B00',
    heartStops: [
      { offset: '0%', color: '#FFB347' },
      { offset: '44%', color: '#B93008' },
      { offset: '100%', color: '#260A06' },
    ],
    heartStroke: 'rgba(255,179,71,0.38)',
    heartOverlay: '<path d="M31 20 C38 34 34 43 45 54 C51 60 46 68 54 80" fill="none" stroke="#FFF2A8" stroke-width="2.1" stroke-linecap="round" opacity="0.52"/><path d="M66 23 C56 37 67 45 56 58" fill="none" stroke="#FF6B00" stroke-width="3" stroke-linecap="round" opacity="0.55"/><path d="M23 48 C35 45 41 51 48 42" fill="none" stroke="#FFB347" stroke-width="1.9" stroke-linecap="round" opacity="0.42"/>',
  },
  {
    id: 'skin_neon',
    labelTh: 'Neon',
    labelEn: 'Neon',
    descriptionTh: 'หัวใจนีออน ลายแสงอยู่ในทรงหัวใจ',
    descriptionEn: 'A neon Core with lines contained inside.',
    unlockLevel: 12,
    accent: '#00C2FF',
    heartStops: [
      { offset: '0%', color: '#8DEAFF' },
      { offset: '48%', color: '#FF6B00' },
      { offset: '100%', color: '#AF52DE' },
    ],
    heartStroke: 'rgba(0,194,255,0.58)',
    heartOverlay: '<path d="M20 35 H80 M18 52 H82 M28 69 H72" stroke="#FFFFFF" stroke-width="0.9" opacity="0.2"/><path d="M37 14 V82 M62 14 V82" stroke="#00C2FF" stroke-width="1.1" opacity="0.22"/><circle cx="50" cy="24" r="17" fill="#FFFFFF" opacity="0.08"/>',
  },
  {
    id: 'skin_pulse_graph',
    labelTh: 'Pulse Graph',
    labelEn: 'Pulse Graph',
    descriptionTh: 'ลายกราฟชีพจรอยู่ในหัวใจ',
    descriptionEn: 'A heartbeat graph clipped inside the Core.',
    unlockLevel: 16,
    accent: '#CFFF24',
    heartStops: [
      { offset: '0%', color: '#FFB347' },
      { offset: '58%', color: '#FF6B00' },
      { offset: '100%', color: '#6F260A' },
    ],
    heartStroke: 'rgba(207,255,36,0.45)',
    heartOverlay: '<path d="M14 58 H25 L30 48 L36 70 L45 32 L53 58 H64 L70 50 L76 58 H88" fill="none" stroke="#CFFF24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.58"/><path d="M18 38 H82 M20 68 H80" stroke="#FFFFFF" stroke-width="0.7" opacity="0.1"/>',
  },
  {
    id: 'skin_aurora',
    labelTh: 'Aurora',
    labelEn: 'Aurora',
    descriptionTh: 'ไล่สีม่วงฟ้าแบบแสงเหนือ',
    descriptionEn: 'A blue-violet aurora gradient.',
    unlockLevel: 22,
    accent: '#AF52DE',
    heartStops: [
      { offset: '0%', color: '#8DEAFF' },
      { offset: '45%', color: '#AF52DE' },
      { offset: '100%', color: '#FF6B00' },
    ],
    heartStroke: 'rgba(175,82,222,0.5)',
    heartOverlay: '<path d="M18 42 C33 26 46 62 61 45 C70 35 78 39 84 48" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" opacity="0.22"/><path d="M22 63 C36 50 48 76 66 58" fill="none" stroke="#8DEAFF" stroke-width="1.6" stroke-linecap="round" opacity="0.38"/>',
  },
  {
    id: 'skin_frost',
    labelTh: 'Frost',
    labelEn: 'Frost',
    descriptionTh: 'น้ำแข็งใส โทนเย็นดูสะอาด',
    descriptionEn: 'A clean icy skin in cool tones.',
    unlockLevel: 28,
    accent: '#8DEAFF',
    heartStops: [
      { offset: '0%', color: '#E9FBFF' },
      { offset: '46%', color: '#8DEAFF' },
      { offset: '100%', color: '#1C6D8F' },
    ],
    heartStroke: 'rgba(233,251,255,0.48)',
    heartOverlay: '<path d="M34 20 V78 M22 43 H73 M28 31 L67 70 M67 31 L28 70" stroke="#FFFFFF" stroke-width="1" stroke-linecap="round" opacity="0.24"/><path d="M24 27 C36 19 52 20 67 32" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" opacity="0.34"/>',
  },
  {
    id: 'skin_mint_recovery',
    labelTh: 'Recovery Mint',
    labelEn: 'Recovery Mint',
    descriptionTh: 'เขียวมิ้นต์นุ่มสำหรับวันฟื้นตัว',
    descriptionEn: 'A soft mint recovery skin.',
    unlockLevel: 36,
    accent: '#4ADE80',
    heartStops: [
      { offset: '0%', color: '#CFFFE5' },
      { offset: '52%', color: '#4ADE80' },
      { offset: '100%', color: '#0D6B45' },
    ],
    heartStroke: 'rgba(74,222,128,0.5)',
    heartOverlay: '<path d="M23 64 C35 75 64 75 77 64" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" opacity="0.24"/><path d="M31 37 C44 25 56 25 69 37" fill="none" stroke="#FFFFFF" stroke-width="1.4" stroke-linecap="round" opacity="0.2"/><circle cx="51" cy="52" r="21" fill="#FFFFFF" opacity="0.06"/>',
  },
  {
    id: 'skin_obsidian',
    labelTh: 'Obsidian',
    labelEn: 'Obsidian',
    descriptionTh: 'หัวใจหินดำหรู มีแสงส้มซ่อนอยู่',
    descriptionEn: 'A premium black-stone Core with hidden heat.',
    unlockLevel: 50,
    accent: '#C7C7CC',
    heartStops: [
      { offset: '0%', color: '#3A3A40' },
      { offset: '48%', color: '#171719' },
      { offset: '100%', color: '#FF4B00' },
    ],
    heartStroke: 'rgba(255,179,71,0.3)',
    heartOverlay: '<path d="M25 25 C39 31 35 45 48 50 C61 55 60 68 73 75" fill="none" stroke="#C7C7CC" stroke-width="1.3" stroke-linecap="round" opacity="0.28"/><path d="M67 20 C57 34 69 42 58 56" fill="none" stroke="#FF6B00" stroke-width="1.8" stroke-linecap="round" opacity="0.35"/><circle cx="35" cy="34" r="13" fill="#FFFFFF" opacity="0.04"/>',
  },
  {
    id: 'skin_solar',
    labelTh: 'Solar',
    labelEn: 'Solar',
    descriptionTh: 'ทองสว่างแบบพลังงานสูง',
    descriptionEn: 'A bright golden high-energy skin.',
    unlockLevel: 65,
    accent: '#FFD166',
    heartStops: [
      { offset: '0%', color: '#FFF2A8' },
      { offset: '45%', color: '#FFB347' },
      { offset: '100%', color: '#D94300' },
    ],
    heartStroke: 'rgba(255,209,102,0.52)',
    heartOverlay: '<circle cx="50" cy="44" r="23" fill="#FFFFFF" opacity="0.08"/><path d="M25 51 C40 38 60 38 75 51" fill="none" stroke="#FFF2A8" stroke-width="2" stroke-linecap="round" opacity="0.36"/><path d="M32 65 C44 71 56 71 68 65" fill="none" stroke="#FFFFFF" stroke-width="1.3" stroke-linecap="round" opacity="0.26"/>',
  },
  {
    id: 'skin_stellar',
    labelTh: 'Stellar',
    labelEn: 'Stellar',
    descriptionTh: 'ลายดาวเล็ก ๆ อยู่ข้างในหัวใจ',
    descriptionEn: 'Tiny stars contained inside the Core.',
    unlockLevel: 80,
    accent: '#AF52DE',
    heartStops: [
      { offset: '0%', color: '#8DEAFF' },
      { offset: '42%', color: '#AF52DE' },
      { offset: '100%', color: '#101827' },
    ],
    heartStroke: 'rgba(141,234,255,0.52)',
    heartOverlay: '<circle cx="32" cy="27" r="2.2" fill="#FFFFFF" opacity="0.72"/><circle cx="66" cy="30" r="1.8" fill="#FFF2A8" opacity="0.8"/><circle cx="41" cy="67" r="1.7" fill="#8DEAFF" opacity="0.72"/><circle cx="69" cy="61" r="2.1" fill="#AF52DE" opacity="0.78"/><path d="M24 54 C39 42 61 42 76 54" fill="none" stroke="#FFFFFF" stroke-width="1.2" opacity="0.24"/>',
  },
  {
    id: 'skin_legend_gold',
    labelTh: 'Legend Gold',
    labelEn: 'Legend Gold',
    descriptionTh: 'ทองดำสำหรับเลเวลสูง',
    descriptionEn: 'A black-gold skin for high levels.',
    unlockLevel: 95,
    accent: '#FFD166',
    heartStops: [
      { offset: '0%', color: '#FFD166' },
      { offset: '38%', color: '#FF6B00' },
      { offset: '100%', color: '#15100A' },
    ],
    heartStroke: 'rgba(255,209,102,0.58)',
    heartOverlay: '<circle cx="50" cy="22" r="3" fill="#FFF2A8" opacity="0.5"/><circle cx="31" cy="31" r="2.2" fill="#FFFFFF" opacity="0.28"/><circle cx="69" cy="32" r="2" fill="#FFD166" opacity="0.36"/><circle cx="50" cy="70" r="7" fill="#FFF2A8" opacity="0.06"/>',
  },
  {
    id: 'skin_cosmic_core',
    labelTh: 'Cosmic Core',
    labelEn: 'Cosmic Core',
    descriptionTh: 'สกินจักรวาลขั้นสุดท้ายในหัวใจ',
    descriptionEn: 'An endgame cosmic skin inside the Core.',
    unlockLevel: 110,
    accent: '#8DEAFF',
    heartStops: [
      { offset: '0%', color: '#B7F8FF' },
      { offset: '35%', color: '#AF52DE' },
      { offset: '70%', color: '#FF6B00' },
      { offset: '100%', color: '#101827' },
    ],
    heartStroke: 'rgba(141,234,255,0.6)',
    heartOverlay: '<circle cx="50" cy="48" r="25" fill="none" stroke="#FFFFFF" stroke-width="1.2" opacity="0.18"/><circle cx="50" cy="48" r="13" fill="#FFFFFF" opacity="0.08"/><circle cx="30" cy="32" r="2" fill="#FFFFFF" opacity="0.75"/><circle cx="68" cy="35" r="2.2" fill="#FFF2A8" opacity="0.74"/><circle cx="40" cy="70" r="1.8" fill="#8DEAFF" opacity="0.76"/><path d="M20 53 C36 38 64 38 80 53" fill="none" stroke="#8DEAFF" stroke-width="1.4" stroke-linecap="round" opacity="0.34"/>',
  },
];

const HEART_PATH = "M50 85 l-4-4 C 18 53, 10 40, 10 28 C 10 16, 18 8, 30 8 C 38 8, 45 13, 50 20 C 55 13, 62 8, 70 8 C 82 8, 90 16, 90 28 C 90 40, 82 53, 54 81 l-4 4 z";
const REMINDER_ORDER: ReminderId[] = ['water', 'food', 'move', 'catchup', 'sleep'];
const REMINDER_META_BY_LANGUAGE: Record<AppLanguage, Record<ReminderId, { label: string; helper: string; accent: string }>> = {
  en: {
    water: { label: 'Hydration', helper: 'Quick nudge to drink a glass of water.', accent: '#0D9488' },
    food: { label: 'Meal Log', helper: 'Capture lunch or a snack before the day gets away.', accent: '#FFB347' },
    move: { label: 'Move Break', helper: 'Stretch or take a short walk.', accent: '#00C2FF' },
    catchup: { label: 'Goal Catch-up', helper: 'Evening check for goals that are still unfinished.', accent: '#FF6B00' },
    sleep: { label: 'Sleep Wind-down', helper: 'Start relaxing before bed.', accent: '#AF52DE' },
  },
  th: {
    water: { label: 'ดื่มน้ำ', helper: 'เตือนให้ดื่มน้ำสักแก้วระหว่างวัน', accent: '#0D9488' },
    food: { label: 'บันทึกอาหาร', helper: 'อย่าลืมบันทึกมื้อเที่ยงหรือของว่าง', accent: '#FFB347' },
    move: { label: 'ขยับร่างกาย', helper: 'ลุกขึ้นยืดเส้นยืดสายหรือเดินเล่นสักนิด', accent: '#00C2FF' },
    catchup: { label: 'เก็บเป้าหมาย', helper: 'เช็กเป้าหมายประจำวันที่ยังขาดอยู่', accent: '#FF6B00' },
    sleep: { label: 'เตรียมเข้านอน', helper: 'เริ่มพักผ่อนก่อนถึงเวลานอน', accent: '#AF52DE' },
  }
};
const REMINDER_COPY_BY_LANGUAGE: Record<AppLanguage, Record<ReminderId, { title: string; body: string }>> = {
  en: {
    water: { title: 'Hydration check', body: 'Time for a fresh glass of water.' },
    food: { title: 'Meal check', body: 'Add your latest meal so today’s energy stays accurate.' },
    move: { title: 'Move break', body: 'Stand up, stretch, or take a short walk.' },
    catchup: { title: 'Goal catch-up', body: 'A few daily goals still have room before the day ends.' },
    sleep: { title: 'Sleep wind-down', body: 'Start winding down so recovery stays strong.' },
  },
  th: {
    water: { title: 'ได้เวลาดื่มน้ำ', body: 'ดื่มน้ำเพิ่มสักแก้วให้สดชื่น' },
    food: { title: 'อย่าลืมบันทึกอาหาร', body: 'บันทึกมื้อล่าสุดเพื่อให้พลังงานวันนี้แม่นยำ' },
    move: { title: 'พักยืดเส้นยืดสาย', body: 'ลุกขึ้นยืน ยืดเส้นยืดสาย หรือเดินเล่นสักหน่อย' },
    catchup: { title: 'เก็บเป้าหมายที่เหลือ', body: 'ยังมีเป้าหมายวันนี้ที่ยังทำได้เพิ่มอีกนิดก่อนหมดวัน' },
    sleep: { title: 'เตรียมตัวนอน', body: 'เริ่มพักผ่อนให้ร่างกายฟื้นฟูเต็มที่' },
  }
};
const METRIC_LABELS: Record<MetricId, string> = {
  steps: 'Steps',
  water: 'Water',
  sleep: 'Sleep',
  workout: 'Workout',
};
const METRIC_LABELS_BY_LANGUAGE: Record<AppLanguage, Record<MetricId, string>> = {
  en: METRIC_LABELS,
  th: {

    steps: 'ก้าวเดิน',
    water: 'น้ำ',
    sleep: 'การนอน',
    workout: 'ออกกำลัง',
  },
};
const METRIC_UNITS: Record<MetricId, string> = {
  steps: 'steps',
  water: 'glasses',
  sleep: 'hours',
  workout: 'min',
};
const METRIC_UNITS_BY_LANGUAGE: Record<AppLanguage, Record<MetricId, string>> = {
  en: METRIC_UNITS,
  th: {
    steps: 'ก้าว',
    water: 'แก้ว',
    sleep: 'ชั่วโมง',
    workout: 'นาที',
  },
};
const QUICK_PRESET_META = [
  { id: 'recovery', label: 'Recovery', helper: 'Sleep + water', accent: '#AF52DE' },
  { id: 'balanced', label: 'Balanced', helper: 'Steady day', accent: 'var(--orn)' },
  { id: 'goal', label: 'Goal Day', helper: 'Full targets', accent: '#00C2FF' },
] as const;
type QuickPresetId = typeof QUICK_PRESET_META[number]['id'];
const QUICK_PRESET_COPY: Record<AppLanguage, Record<QuickPresetId, { label: string; helper: string }>> = {
  en: {

    recovery: { label: 'Recovery', helper: 'Sleep + water' },
    balanced: { label: 'Balanced', helper: 'Steady day' },
    goal: { label: 'Goal Day', helper: 'Full targets' },
  },
  th: {
    recovery: { label: 'พักฟื้น', helper: 'นอน + น้ำ' },
    balanced: { label: 'สมดุล', helper: 'วันแบบพอดี' },
    goal: { label: 'เต็มเป้า', helper: 'เติมครบเป้า' },
  },
};
const FOOD_PRESETS = [
  { id: 'snack', label: 'Snack', meal: 'snack', calories: 180, protein: 6, carbs: 22, fat: 7 },
  { id: 'balanced', label: 'Meal', meal: 'lunch', calories: 520, protein: 28, carbs: 58, fat: 18 },
  { id: 'protein', label: 'Protein', meal: 'snack', calories: 260, protein: 32, carbs: 16, fat: 7 },
] as const;
type FoodPresetId = typeof FOOD_PRESETS[number]['id'];
const FOOD_PRESET_COPY: Record<AppLanguage, Record<FoodPresetId, string>> = {
  en: {
    snack: 'Snack',
    balanced: 'Meal',
    protein: 'Protein',
  },
  th: {
    snack: 'ของว่าง',
    balanced: 'มื้อหลัก',
    protein: 'โปรตีน',
  },
};
const MEAL_LABELS: Record<MealType, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  dinner: 'Dinner',
  snack: 'Snack',
};
const MEAL_LABELS_BY_LANGUAGE: Record<AppLanguage, Record<MealType, string>> = {
  en: MEAL_LABELS,
  th: {
    breakfast: 'มื้อเช้า',
    lunch: 'มื้อกลางวัน',
    dinner: 'มื้อเย็น',
    snack: 'ของว่าง',
  },
};
const ACTIVITY_LABELS: Record<ActivityLevel, string> = {
  sedentary: 'Low',
  light: 'Light',
  moderate: 'Moderate',
  active: 'Active',
  very_active: 'Very active',
};
const ACTIVITY_LABELS_BY_LANGUAGE: Record<AppLanguage, Record<ActivityLevel, string>> = {
  en: ACTIVITY_LABELS,
  th: {
    sedentary: 'น้อย',
    light: 'เบา',
    moderate: 'ปานกลาง',
    active: 'แอคทีฟ',
    very_active: 'หนักมาก',
  },
};
const ENERGY_GOAL_LABELS: Record<EnergyGoalMode, string> = {
  maintain: 'Maintain',
  mild_loss: 'Mild loss',
  gain: 'Gain',
};
const ENERGY_GOAL_LABELS_BY_LANGUAGE: Record<AppLanguage, Record<EnergyGoalMode, string>> = {
  en: ENERGY_GOAL_LABELS,
  th: {
    maintain: 'คงน้ำหนัก',
    mild_loss: 'ลดเบา ๆ',
    gain: 'เพิ่มน้ำหนัก',
  },
};
const SEX_LABELS: Record<EnergySex, string> = {
  unspecified: 'Not set',
  female: 'Female',
  male: 'Male',
};
const SEX_LABELS_BY_LANGUAGE: Record<AppLanguage, Record<EnergySex, string>> = {
  en: SEX_LABELS,
  th: {
    unspecified: 'ไม่ระบุ',
    female: 'หญิง',
    male: 'ชาย',
  },
};
const UI_COPY = {
  en: {
    onboarding: {
      welcome: 'Welcome to Vela',
      setRhythm: 'Set your first rhythm',
      description: 'Give Vela your name and pick a starter pace. You can change every goal later without changing the look of the app.',
      name: 'Name',
      namePlaceholder: 'What should Vela call you?',
      languagePrompt: 'Choose Language',
      sexPrompt: 'Sex for energy estimate',
      sexHelper: 'Used for BMR, TDEE, and safe calorie targets. You can change it later in Profile.',
      starterPlan: 'Starter plan',
      energyTitle: 'TDEE setup (daily energy burn)',
      energyHelper: 'If you already know your TDEE, enter it first. If not, open the calculator menu and Vela will estimate it from basic body data.',
      knownTdee: 'TDEE (daily energy burn)',
      knownTdeePlaceholder: 'e.g. 2100',
      calculateTdee: 'I do not know my TDEE yet',
      calculatorHelper: 'Use age, height, weight, activity, and optional body fat to estimate TDEE.',
      estimatedEnergy: 'Estimated energy',
      startVela: 'Start Vela',
    },
    settings: {
      healthTitle: 'Apple Health & Apple Watch',
      healthPlatform: 'Device',
      healthAsked: 'Permission',
      healthLastSync: 'Last Sync',
      healthLatestImport: 'Latest import',
      healthImportDesc: 'Connect Health to fill today’s movement, sleep, workout, energy, and heart-rate summary.',
      healthWatchUsed: 'Apple Watch',
      healthWatchDesc: 'If you wear Apple Watch, Vela can use the Health data you allow.',
      healthAutoSync: 'Auto Sync on Open',
      healthAutoSyncDesc: 'Update today’s Health data when Vela opens.',
      healthConnect: 'Connect Apple Health',
      healthReconnect: 'Reconnect Health',
      healthSyncToday: 'Sync Today',
      healthSyncing: 'Syncing…',
      healthRefresh: 'Refresh Status',
      healthSource: 'Updated from',
      healthIPhone: 'iPhone Health',
      healthBrowser: 'This device',
      billingTitle: 'Vela Premium',
        billingDesc: 'First month free, then 60 THB/month.',
      billingBadgePremium: 'Premium',
      billingBadgeFree: 'Free',
      billingFreeTrial: 'First month free',
      billingStatus: 'Status',
      billingPrice: 'Monthly price',
        billingPricePending: '60 THB/month',
      billingTrialEnds: 'Trial ends',
      billingRenews: 'Renews',
      billingSource: 'Status from',
      billingStoreKit: 'Apple',
      billingPreview: 'Preview',
      billingServer: 'Vela',
      billingStartTrial: 'Start 1-month free trial',
      billingPreviewTrial: 'Preview trial locally',
      billingRestore: 'Restore Purchase',
      billingCheck: 'Check Status',
        billingNativeOnly: 'Subscription will be available when Vela Premium is ready on the App Store.',
      billingPreviewStarted: 'Trial preview started.',
      billingRestored: 'Purchase status refreshed.',
      billingSecurityTitle: 'Safe access',
      billingSecurityDesc: 'Your purchase can be restored from your Apple account.',
      billingComplianceTitle: 'App Store disclosure',
        billingComplianceDesc: 'First month free, then 60 THB/month. Manage or cancel anytime in Apple ID subscriptions.',
      billingFree: 'Free',
      billingTrial: 'Trial',
      billingActive: 'Active',
      billingExpired: 'Expired',
      billingRetry: 'Billing issue',
      billingRevoked: 'Revoked',
      billingUnknown: 'Unknown',
      remindersTitle: 'Smart Reminders',
      remindersFoot: 'Vela will remind you at the times you choose after notifications are allowed.',
      privacyTitle: 'Privacy & Support',
      privacyDesc: 'Keep the trust layer easy to find. These pages explain how Vela stores data and where users can get help.',
      privacyPolicy: 'Privacy Policy',
      privacyPolicyDesc: 'See what stays on device and what users can control',
      support: 'Support & FAQ',
      supportDesc: 'Usage tips and help',
      contactAdminTitle: 'Contact Admin',
      contactAdminDesc: 'Send a problem report directly to the admin inbox.',
      contactCategory: 'Topic',
      contactMessage: 'Message',
      contactPlaceholder: 'Tell us what happened, which screen, and what you expected.',
      contactSend: 'Send to Admin',
      contactSending: 'Sending...',
      contactSent: 'Sent. The admin inbox has your message.',
      contactShort: 'Please write at least 10 characters so the admin can help.',
      contactFailed: 'Could not send right now. Please try again.',
      contactReplies: 'Admin replies',
      contactNoReplies: 'No admin reply yet.',
      contactRefreshReplies: 'Refresh Replies',
      contactReplyFrom: 'Reply from admin',
      contactCategories: {
        login: 'Login',
        sync: 'Sync',
        ads: 'Ads',
        friends: 'Friends',
        notifications: 'Notifications',
        billing: 'Premium',
        other: 'Other',
      },
      friendsTitle: 'Friends',
      friendsDesc: 'Add friends with a Vela code or a file they share with you.',
      exportFriend: 'Share My Card',
      importFriend: 'Add from File',
      addByCode: 'Add by Code',
      addByCodeDesc: 'Enter your friend’s 6-character Vela code.',
      friendPlaceholder: 'Enter a friend code',
      addFriend: 'Add',
      friendsListTitle: 'Friends',
      noFriendsYet: 'No friends yet. Add a Vela code to start.',
      code: 'Code:',
      mood: 'Mood:',
      remove: 'Remove',
      backupTitle: 'Backup & Restore',
      backupDesc: 'Save a copy of your data, restore it later, or start fresh.',
      exportBackup: 'Export Backup',
      importBackup: 'Import Backup',
      deleteLocalData: 'Delete Local Data',
      syncWarning: 'Keep a backup if you plan to move devices.',
    },

    nav: { home: 'Home', rank: 'Score', stats: 'Stats', profile: 'Profile' },
    decorations: { title: 'Core Skin', equip: 'Activate', unequip: 'Clear Skin', locked: 'Lv. %s' },
    home: {
      greeting: 'Good morning',
      monthExp: 'Total EXP',
      notifications: 'Notifications',
      notificationCenter: 'Notification Center',
      notificationHelper: 'History of notifications Vela has actually sent to the user.',
      noNotifications: 'No app notifications yet. When Vela sends a reminder or system notice, it will appear here.',
      smartReminders: 'Smart Reminders',
      smartReminderHelper: 'Quickly tune reminder times without leaving Home.',
      enabledReminders: 'enabled',
      latest: 'Latest',
      done: 'Done',
      dailyTarget: 'Daily Target',
      nextLevelIn: 'Next Level in',
      pendingExp: 'Today pending',
      finalExpHelper: 'EXP is finalized after the day ends.',
      foodEnergy: 'Food & Energy',
      caloriesExercise: 'Exercise Burn',
      caloriesUsedToday: 'Used Today',
      caloriesIn: 'Calories In',
      caloriesInEstimated: 'Estimated Food',
      caloriesRemaining: 'Remaining',
      caloriesUsedSourceApple: 'Health: resting + active',
      caloriesUsedSourceManual: 'Your TDEE setting',
      caloriesUsedSourceEstimate: 'BMR + activity estimate',
      dailyCalorieTarget: 'Daily Target',
      details: 'Details',
      weight: 'Weight',
      latestWeight: 'Latest weight',
      weightHelper: 'Logged weight updates TDEE estimates.',
      kg: 'kg',
      protein: 'Protein',
      dailyNotes: 'Daily Notes',
      savedFor: 'Saved for',
      tapNote: 'Tap to add a note',
      quickPresets: 'Quick Presets',
      oneTapFill: 'One-tap fill',
      futureLocked: 'Future dates stay locked.',
      editingSaved: 'Editing saved entry for',
      goal: 'Goal',
      glasses: 'Glasses',
      oneGlass: '1 glass = 250 ml',
      hours: 'Hours',
      minutesShort: 'min',
      progressPhotoTitle: 'Daily Photo',
      progressPhotoHelper: 'Save one photo for the selected day. Full before-after comparison lives in Stats.',
      todayPhoto: 'Selected day',
      previousPhoto: 'Previous photo',
      noPhoto: 'No photo yet',
      noPreviousPhoto: 'Take photos on more days to compare changes.',
      takePhoto: 'Take Photo',
      choosePhoto: 'Choose Photo',
      replacePhoto: 'Replace Photo',
      removePhoto: 'Remove Photo',
      photoSaved: 'Progress photo saved.',
      photoRemoved: 'Progress photo removed.',
      photoInvalid: 'Please choose an image file.',
      photoFailed: 'Could not read that photo.',
      photoLocked: 'Future dates cannot save photos yet.',
      foodPlaceholder: 'Food',
      add: 'Add',
      noFoodLogged: 'No food logged yet.',
      foodEstimateShort: 'Default used because no food was logged',
      foodEstimateWarning: 'Food calories are estimated from the sex default and may be inaccurate because no meal was logged.',
      foodLocked: 'Food log is locked for future dates.',
      remove: 'Remove',
      favoriteFoods: 'Favorites',
      noFavoriteFoods: 'Save a meal here for faster logging next time.',
      saveFavorite: 'Save Favorite',
      favoriteSaved: 'Saved to favorites.',
      favoriteExists: 'Already in favorites.',
      favoriteRemoved: 'Favorite removed.',
      foodCaloriesFirst: 'Add calories first so Vela can calculate your energy.',
      foodAdded: 'added to',
      presetApplied: 'applied for',
      grams: 'grams',
    },
    score: {
      title: 'Player Stats',
      progressTo: 'Progress to',
      currentStreak: 'Current Streak',
      bestStreak: 'Best Streak',
      goalRate: 'Goal Rate',
      friends: 'Friends Leaderboard',
      noFriends: 'Add friends in Profile to see the leaderboard!',
      todaysGoals: "Today's Goals",
      achievements: 'Achievements & Quests',
      done: 'Done!',
      toGo: 'to go',
      logMeal: 'log a meal to start energy tracking',
      balanced: 'Balanced',
      days: 'days',
      strongDays: 'strong days',
      player: 'Player',
      energy: 'Energy',
      completed: 'Completed',
      kcalOver: 'kcal over',
      kcalRemaining: 'kcal remaining',
    },
    stats: {
      title: 'Insights & Stats',
      weekMonth: 'Week & Month Snapshot',
      lifetimeAverages: 'Lifetime Averages',
      totalActiveDays: 'Total Active Days',
      noData: 'No data',
      low: 'Low',
      medium: 'Medium',
      goal: 'Goal!',
      trendTitle: 'Trend',
      overallScore: 'Overall Score',
      energy: 'Energy',
      thisWeek: 'This Week',
      thisMonth: 'This Month',
      monStart: 'Mon start',
      sunStart: 'Sun start',
      activeDays: 'active days',
      strong: 'strong',
      bestDay: 'Best day',
      noDataYet: 'No data yet',
      focusNext: 'Focus next',
      startTracking: 'Start tracking',
      startFoodLogging: 'Start food logging',
      foodLogDays: 'food-log days',
      kcalAvg: 'kcal avg',
      todayTarget: 'Today target',
      avgBalance: 'Avg balance',
      proteinAvg: 'protein avg',
      now: 'now',
      lastWeek: 'Last week',
      dailySteps: 'Daily Steps',
      dailyWater: 'Daily Water',
      dailySleep: 'Daily Sleep',
      dailyWorkout: 'Daily Workout',
      loggedCalories: 'Logged Calories',
      loggedProtein: 'Logged Protein',
      perDay: 'day',
      foodDay: 'food day',
      progressCompareTitle: 'Before-After Photos',
      progressCompareHelper: 'Compare the selected day with the latest earlier photo.',
    },
    profile: {
      title: 'Profile',
      playerCode: 'My Player Code',
      copy: 'Copy',
      shareCode: 'Share this code with friends to connect',
      account: 'Account & Identity',
        accountHelper: 'Sign in to keep Vela ready across your devices.',
      localAccount: 'Local Account',
      cloudAccount: 'Online Account',
      cloudNotConfigured: 'Online sync is not ready yet',
        cloudLoginTitle: 'Sign in',
      cloudLoginHelper: 'Use email and your own password to keep your data available on another device.',
      cloudEmail: 'Login email',
      cloudPassword: 'Password',
      cloudPasswordConfirm: 'Confirm password',
      signInWithApple: 'Continue with Apple',
      appleLoginNativeOnly: 'Sign in with Apple will be available in the iPhone and iPad app.',
      sendLoginCode: 'Sign In',
      verifyLogin: 'Sign In & Sync',
      syncNow: 'Save Online',
      pullCloud: 'Get Latest Data',
      logoutCloud: 'Log Out',
      cloudConnected: 'Connected',
      cloudDisconnected: 'Not signed in',
      cloudLastSync: 'Last Update',
      neverSynced: 'Not yet',
      cloudSecurityTitle: 'Security',
      cloudSecurityDesc: 'Only the data you choose to sync is used for your account.',
      profilePhoto: 'Profile Photo',
      profilePhotoHelper: 'Choose a photo for your profile.',
      chooseProfilePhoto: 'Choose Photo',
      replaceProfilePhoto: 'Replace Photo',
      removeProfilePhoto: 'Remove Photo',
      profilePhotoSaved: 'Profile photo updated.',
      profilePhotoRemoved: 'Profile photo removed.',
      profilePhotoInvalid: 'Please choose an image file.',
      profilePhotoFailed: 'Could not read that photo.',
      memberSince: 'Member Since',
      userId: 'Account Code',
      syncMode: 'Data',
      onDevice: 'On device',
      onCloud: 'Online',
      displayName: 'Display Name',
      username: 'Username',
      email: 'Email',
      dailyGoals: 'Daily Goals',
      tdeeTitle: 'Food & TDEE Setup (daily energy burn)',
      tdeeHelper: 'Enter a known TDEE if you already have one. Otherwise Vela estimates it from body data; Apple Health can still improve daily energy in the iPhone app.',
      tdeeMetric: 'TDEE (daily energy burn)',
      knownTdee: 'Known TDEE',
      knownTdeePlaceholder: 'optional, kcal per day',
      source: 'How it was set',
      formula: 'Estimate',
      age: 'Age',
      height: 'Height (cm)',
      weight: 'Weight (kg)',
      bodyFat: 'Body fat % (optional)',
      optional: 'optional',
      sex: 'Sex for BMR',
      dailyActivity: 'Daily activity',
      dailyActivityHelper: 'Helps Vela estimate your daily energy.',
      energyGoal: 'Energy goal',
      energyGoalHelper: 'Maintain, gently reduce, or build with a small calorie shift',
      appSettings: 'App Settings',
      appSettingsHelper: 'Choose language, start screen, weekly calendar, motion, and guidance.',
      language: 'Language',
      languageHelper: 'Changes app labels immediately and is saved on this device.',
      startScreen: 'Start Screen',
      startScreenHelper: 'Where Vela opens next time',
      weekStartsOn: 'Week Starts On',
      weekStartsHelper: 'Used by the calendar and weekly review',
      sunday: 'Sunday',
      monday: 'Monday',
      reduceMotion: 'Reduce Motion',
      reduceMotionHelper: 'Keep the heart and level-up moments calmer.',
      coach: 'Vela Coach',
      coachHelper: 'Show the coaching card and the next-focus hint in Stats.',
      reminders: 'Reminder Banners',
      remindersHelper: 'Show in-app reminder cards while Vela is open.',
      on: 'On',
      off: 'Off',
    },
  },
  th: {
    onboarding: {
      welcome: 'ยินดีต้อนรับสู่ Vela',
      setRhythm: 'ตั้งเป้าหมายแรกของคุณ',
      description: 'บอกชื่อคุณกับ Vela และเลือกแผนเริ่มต้น คุณเปลี่ยนเป้าหมายทีหลังได้เสมอ การเปลี่ยนเป้าหมายจะไม่กระทบดีไซน์ของแอป',
      name: 'ชื่อ',
      namePlaceholder: 'ให้ Vela เรียกคุณว่าอะไร?',
      languagePrompt: 'เลือกภาษา',
      sexPrompt: 'เพศสำหรับคำนวณพลังงาน',
      sexHelper: 'ใช้กับสูตร BMR, TDEE และเป้าแคลอรีที่เหมาะกับร่างกาย เปลี่ยนทีหลังได้ในโปรไฟล์',
      starterPlan: 'แผนเริ่มต้น',
      energyTitle: 'ตั้งค่า TDEE (พลังงานที่ร่างกายใช้ต่อวัน)',
      energyHelper: 'ถ้ารู้ค่า TDEE อยู่แล้ว กรอกได้เลยก่อนเริ่มใช้งาน ถ้ายังไม่รู้ค่อยเปิดเมนูคำนวณจากข้อมูลร่างกายพื้นฐาน',
      knownTdee: 'TDEE (พลังงานที่ร่างกายใช้ต่อวัน)',
      knownTdeePlaceholder: 'เช่น 2100',
      calculateTdee: 'ยังไม่รู้ค่า TDEE ให้คำนวณจากข้อมูลร่างกาย',
      calculatorHelper: 'ใช้ อายุ ส่วนสูง น้ำหนัก กิจกรรมต่อวัน และ body fat ถ้ามี เพื่อประมาณค่า TDEE',
      estimatedEnergy: 'พลังงานที่คำนวณได้',
      startVela: 'เริ่มใช้งาน Vela',
    },
    settings: {
      healthTitle: 'Apple Health & Apple Watch',
      healthPlatform: 'อุปกรณ์',
      healthAsked: 'อนุญาตแล้ว',
      healthLastSync: 'ซิงก์ล่าสุด',
      healthLatestImport: 'นำเข้าล่าสุด',
      healthImportDesc: 'เชื่อมต่อ Health เพื่อเติมข้อมูลก้าว การนอน ออกกำลัง พลังงาน และชีพจรของวันนี้',
      healthWatchUsed: 'Apple Watch',
      healthWatchDesc: 'ถ้าใช้ Apple Watch ข้อมูลที่คุณอนุญาตจะช่วยให้ Vela แม่นขึ้น',
      healthAutoSync: 'ซิงก์อัตโนมัติเมื่อเปิดแอป',
      healthAutoSyncDesc: 'เปิดแอปแล้วอัปเดตข้อมูลวันนี้ให้อัตโนมัติ',
      healthConnect: 'เชื่อมต่อ Apple Health',
      healthReconnect: 'เชื่อมต่อ Health อีกครั้ง',
      healthSyncToday: 'ซิงก์ข้อมูลวันนี้',
      healthSyncing: 'กำลังซิงก์…',
      healthRefresh: 'รีเฟรชสถานะ',
      healthSource: 'อัปเดตจาก',
      healthIPhone: 'iPhone Health',
      healthBrowser: 'เครื่องนี้',
      billingTitle: 'Vela Premium',
        billingDesc: 'ใช้ฟรีเดือนแรก หลังจากนั้น 60 บาท/เดือน',
      billingBadgePremium: 'พรีเมียม',
      billingBadgeFree: 'ฟรี',
      billingFreeTrial: 'ฟรีเดือนแรก',
      billingStatus: 'สถานะ',
      billingPrice: 'ราคารายเดือน',
        billingPricePending: '60 บาท/เดือน',
      billingTrialEnds: 'ทดลองใช้ฟรีถึง',
      billingRenews: 'ต่ออายุ',
      billingSource: 'สถานะจาก',
      billingStoreKit: 'Apple',
      billingPreview: 'ทดลองใช้',
      billingServer: 'Vela',
      billingStartTrial: 'เริ่มทดลองใช้ฟรี 1 เดือน',
      billingPreviewTrial: 'พรีวิวทดลองใช้ฟรีในเครื่อง',
      billingRestore: 'กู้คืนการซื้อ',
      billingCheck: 'เช็กสถานะ',
        billingNativeOnly: 'การสมัครจะใช้งานได้เมื่อ Vela Premium พร้อมบน App Store',
      billingPreviewStarted: 'เริ่มทดลองใช้ฟรีแล้ว',
      billingRestored: 'รีเฟรชสถานะการซื้อแล้ว',
      billingSecurityTitle: 'สิทธิ์การใช้งาน',
      billingSecurityDesc: 'กู้คืนการซื้อได้จากบัญชี Apple ของคุณ',
      billingComplianceTitle: 'ข้อมูลที่ต้องบอกก่อนซื้อ',
        billingComplianceDesc: 'ฟรีเดือนแรก หลังจากนั้น 60 บาท/เดือน จัดการหรือยกเลิกได้ทุกเมื่อใน Apple ID subscriptions',
      billingFree: 'ฟรี',
      billingTrial: 'ทดลองใช้ฟรี',
      billingActive: 'ใช้งานอยู่',
      billingExpired: 'หมดอายุ',
      billingRetry: 'ปัญหาการชำระเงิน',
      billingRevoked: 'ถูกยกเลิกสิทธิ์',
      billingUnknown: 'ไม่ทราบสถานะ',
      remindersTitle: 'Smart Reminders (แจ้งเตือน)',
      remindersFoot: 'Vela จะเตือนตามเวลาที่เลือกหลังจากอนุญาตแจ้งเตือน',
      privacyTitle: 'ความเป็นส่วนตัว & ช่วยเหลือ',
      privacyDesc: 'เราให้ความสำคัญกับความปลอดภัย ข้อมูลเหล่านี้จะอธิบายการจัดเก็บข้อมูลและการขอความช่วยเหลือ',
      privacyPolicy: 'นโยบายความเป็นส่วนตัว',
      privacyPolicyDesc: 'ดูว่าข้อมูลอะไรอยู่ในเครื่อง และผู้ใช้ควบคุมอะไรได้บ้าง',
      support: 'ความช่วยเหลือ & FAQ',
      supportDesc: 'ทิปส์การใช้งานและความช่วยเหลือ',
      contactAdminTitle: 'ติดต่อแอดมิน',
      contactAdminDesc: 'ส่งปัญหาเข้ากล่องข้อความของเว็บแอดมินโดยตรง',
      contactCategory: 'เรื่อง',
      contactMessage: 'ข้อความ',
      contactPlaceholder: 'พิมพ์ปัญหาที่เจอ หน้าไหนเกิดอะไร และอยากให้ช่วยอะไร',
      contactSend: 'ส่งถึงแอดมิน',
      contactSending: 'กำลังส่ง...',
      contactSent: 'ส่งแล้ว ข้อความเข้าเว็บแอดมินแล้ว',
      contactShort: 'พิมพ์อย่างน้อย 10 ตัวอักษร เพื่อให้แอดมินช่วยได้จริง',
      contactFailed: 'ส่งไม่สำเร็จตอนนี้ ลองใหม่อีกครั้ง',
      contactReplies: 'คำตอบจากแอดมิน',
      contactNoReplies: 'ยังไม่มีคำตอบจากแอดมิน',
      contactRefreshReplies: 'รีเฟรชคำตอบ',
      contactReplyFrom: 'แอดมินตอบ',
      contactCategories: {
        login: 'ล็อกอิน',
        sync: 'ซิงก์ข้อมูล',
        ads: 'โฆษณา',
        friends: 'เพื่อน',
        notifications: 'แจ้งเตือน',
        billing: 'พรีเมียม',
        other: 'อื่น ๆ',
      },
      friendsTitle: 'เพื่อน',
      friendsDesc: 'เพิ่มเพื่อนด้วยรหัส Vela หรือไฟล์ที่เพื่อนส่งให้',
      exportFriend: 'แชร์การ์ดของฉัน',
      importFriend: 'เพิ่มจากไฟล์',
      addByCode: 'เพิ่มด้วยรหัส',
      addByCodeDesc: 'กรอกรหัส Vela 6 ตัวของเพื่อน',
      friendPlaceholder: 'กรอกรหัสเพื่อน',
      addFriend: 'เพิ่ม',
      friendsListTitle: 'รายชื่อเพื่อน',
      noFriendsYet: 'ยังไม่มีเพื่อน เพิ่มด้วยรหัส Vela ได้เลย',
      code: 'รหัส:',
      mood: 'อารมณ์:',
      remove: 'ลบ',
      backupTitle: 'สำรองและกู้คืนข้อมูล',
      backupDesc: 'เก็บข้อมูลไว้ใช้ย้ายเครื่อง กู้คืนภายหลัง หรือเริ่มใหม่เมื่อจำเป็น',
      exportBackup: 'สำรองข้อมูล',
      importBackup: 'กู้คืนข้อมูล',
      deleteLocalData: 'ลบข้อมูลทั้งหมด',
      syncWarning: 'ควรสำรองข้อมูลไว้ก่อนย้ายเครื่อง',
    },

    nav: { home: 'วันนี้', rank: 'คะแนน', stats: 'สรุป', profile: 'ตั้งค่า' },
    decorations: { title: 'สกิน Core', equip: 'ใช้สกิน', unequip: 'ถอดสกิน', locked: 'Lv. %s' },
    home: {
      greeting: 'สวัสดี',
      monthExp: 'EXP รวม',
      notifications: 'แจ้งเตือน',
      notificationCenter: 'ศูนย์แจ้งเตือน',
      notificationHelper: 'ประวัติแจ้งเตือนที่ Vela ส่งให้ผู้ใช้จริง',
      noNotifications: 'ยังไม่มีแจ้งเตือนจากแอป เมื่อ Vela ส่ง Reminder หรือข้อความระบบแล้วจะมาแสดงตรงนี้',
      smartReminders: 'Smart Reminders',
      smartReminderHelper: 'ปรับเวลาเตือนอย่างรวดเร็วจากหน้าแรก ไม่ต้องเข้า Settings',
      enabledReminders: 'เปิดอยู่',
      latest: 'ล่าสุด',
      done: 'เสร็จ',
      dailyTarget: 'คะแนนวันนี้',
      nextLevelIn: 'อีก',
      pendingExp: 'รอสรุปวันนี้',
      finalExpHelper: 'EXP จะเข้าหลังจบวัน',
      foodEnergy: 'อาหาร & พลังงาน',
      caloriesExercise: 'แคลออกกำลัง',
      caloriesUsedToday: 'แคลที่ใช้วันนี้',
      caloriesIn: 'แคลอรีที่กิน',
      caloriesInEstimated: 'แคลอาหารประมาณ',
      caloriesRemaining: 'เหลือ/เกิน',
      caloriesUsedSourceApple: 'Health: พัก + กิจกรรม',
      caloriesUsedSourceManual: 'จาก TDEE ที่กรอก',
      caloriesUsedSourceEstimate: 'BMR + กิจกรรมโดยประมาณ',
      dailyCalorieTarget: 'เป้าต่อวัน',
      details: 'รายละเอียด',
      weight: 'น้ำหนัก',
      latestWeight: 'น้ำหนักล่าสุด',
      weightHelper: 'บันทึกน้ำหนักเพื่อให้ TDEE แม่นขึ้น',
      kg: 'กก.',
      protein: 'โปรตีน',
      dailyNotes: 'โน้ตวันนี้',
      savedFor: 'บันทึกของ',
      tapNote: 'แตะเพื่อเพิ่มโน้ต',
      quickPresets: 'เติมข้อมูลด่วน',
      oneTapFill: 'เติมค่าเร็วสำหรับ',
      futureLocked: 'วันในอนาคตยังแก้ไม่ได้',
      editingSaved: 'กำลังแก้ข้อมูลของ',
      goal: 'เป้า',
      glasses: 'แก้ว',
      oneGlass: '1 แก้ว = 250 ml',
      hours: 'ชั่วโมง',
      minutesShort: 'นาที',
      progressPhotoTitle: 'รูปประจำวัน',
      progressPhotoHelper: 'ถ่ายหรือเลือกรูปของวันที่เลือก ส่วนเทียบก่อน-หลังอยู่ในหน้าสรุป',
      todayPhoto: 'วันที่เลือก',
      previousPhoto: 'รูปก่อนหน้า',
      noPhoto: 'ยังไม่มีรูป',
      noPreviousPhoto: 'ถ่ายเพิ่มอีกวันเพื่อเริ่มเทียบความเปลี่ยนแปลง',
      takePhoto: 'ถ่ายรูป',
      choosePhoto: 'เลือกรูป',
      replacePhoto: 'เปลี่ยนรูป',
      removePhoto: 'ลบรูป',
      photoSaved: 'บันทึกรูปแล้ว',
      photoRemoved: 'ลบรูปแล้ว',
      photoInvalid: 'กรุณาเลือกรูปภาพ',
      photoFailed: 'อ่านรูปนี้ไม่ได้',
      photoLocked: 'วันในอนาคตยังบันทึกรูปไม่ได้',
      foodPlaceholder: 'อาหาร',
      add: 'เพิ่ม',
      noFoodLogged: 'ยังไม่ได้บันทึกอาหาร',
      foodEstimateShort: 'ใช้ค่ามาตรฐาน เพราะยังไม่ได้กรอกอาหาร',
      foodEstimateWarning: 'แคลอาหารเป็นค่าประมาณตามเพศ อาจคลาดเคลื่อนเพราะยังไม่ได้กรอกอาหารจริง',
      foodLocked: 'วันในอนาคตยังบันทึกอาหารไม่ได้',
      remove: 'ลบ',
      favoriteFoods: 'เมนูโปรด',
      noFavoriteFoods: 'บันทึกเมนูที่กินบ่อยไว้กดซ้ำเร็ว ๆ',
      saveFavorite: 'บันทึกเป็นโปรด',
      favoriteSaved: 'บันทึกเป็นเมนูโปรดแล้ว',
      favoriteExists: 'มีเมนูนี้ในโปรดแล้ว',
      favoriteRemoved: 'ลบเมนูโปรดแล้ว',
      foodCaloriesFirst: 'ใส่แคลอรีก่อน เพื่อให้ Vela คำนวณพลังงานได้',
      foodAdded: 'เพิ่มเข้า',
      presetApplied: 'เติมให้',
      grams: 'กรัม',
    },
    score: {
      title: 'สถานะผู้เล่น',
      progressTo: 'ความคืบหน้าไป',
      currentStreak: 'สตรีกตอนนี้',
      bestStreak: 'สตรีกดีที่สุด',
      goalRate: 'อัตราวันดี',
      friends: 'อันดับเพื่อน',
      noFriends: 'เพิ่มเพื่อนในหน้าตั้งค่าเพื่อดูอันดับ',
      todaysGoals: 'เป้าหมายวันนี้',
      achievements: 'ความสำเร็จ & เควสต์',
      done: 'สำเร็จแล้ว',
      toGo: 'ที่เหลือ',
      logMeal: 'บันทึกอาหารเพื่อเริ่มคำนวณพลังงาน',
      balanced: 'พอดี',
      days: 'วัน',
      strongDays: 'วันดี',
      player: 'ผู้เล่น',
      energy: 'พลังงาน',
      completed: 'สำเร็จ',
      kcalOver: 'kcal เกิน',
      kcalRemaining: 'kcal เหลือ',
    },
    stats: {
      title: 'สรุปผลสุขภาพ',
      weekMonth: 'ภาพรวมสัปดาห์ & เดือน',
      lifetimeAverages: 'ค่าเฉลี่ยทั้งหมด',
      totalActiveDays: 'วันที่บันทึกทั้งหมด',
      noData: 'ไม่มีข้อมูล',
      low: 'น้อย',
      medium: 'กลาง',
      goal: 'ถึงเป้า',
      trendTitle: 'แนวโน้ม',
      overallScore: 'คะแนนรวม',
      energy: 'พลังงาน',
      thisWeek: 'สัปดาห์นี้',
      thisMonth: 'เดือนนี้',
      monStart: 'เริ่มจันทร์',
      sunStart: 'เริ่มอาทิตย์',
      activeDays: 'วันที่มีข้อมูล',
      strong: 'วันดี',
      bestDay: 'วันที่ดีที่สุด',
      noDataYet: 'ยังไม่มีข้อมูล',
      focusNext: 'โฟกัสต่อ',
      startTracking: 'เริ่มบันทึก',
      startFoodLogging: 'เริ่มบันทึกอาหาร',
      foodLogDays: 'วันที่บันทึกอาหาร',
      kcalAvg: 'kcal เฉลี่ย',
      todayTarget: 'เป้าวันนี้',
      avgBalance: 'สมดุลเฉลี่ย',
      proteinAvg: 'โปรตีนเฉลี่ย',
      now: 'ตอนนี้',
      lastWeek: 'สัปดาห์ก่อน',
      dailySteps: 'ก้าวต่อวัน',
      dailyWater: 'น้ำต่อวัน',
      dailySleep: 'นอนต่อวัน',
      dailyWorkout: 'ออกกำลังต่อวัน',
      loggedCalories: 'แคลอรีที่บันทึก',
      loggedProtein: 'โปรตีนที่บันทึก',
      perDay: 'วัน',
      foodDay: 'วันที่บันทึกอาหาร',
      progressCompareTitle: 'เทียบรูปก่อน-หลัง',
      progressCompareHelper: 'เทียบรูปของวันที่เลือกกับรูปก่อนหน้าล่าสุด',
    },
    profile: {
      title: 'ตั้งค่า',
      playerCode: 'รหัสผู้เล่น',
      copy: 'คัดลอก',
      shareCode: 'ใช้รหัสนี้เชื่อมต่อกับเพื่อน',
      account: 'บัญชี & ตัวตน',
        accountHelper: 'ล็อกอินเพื่อให้ข้อมูลพร้อมใช้บนอุปกรณ์อื่น',
      localAccount: 'บัญชีในเครื่อง',
      cloudAccount: 'บัญชีออนไลน์',
      cloudNotConfigured: 'ยังไม่เปิดใช้งานบัญชีออนไลน์',
        cloudLoginTitle: 'ล็อกอิน',
        cloudLoginHelper: 'ใช้อีเมลกับรหัสผ่านที่ตั้งเอง เพื่อเก็บข้อมูลให้พร้อมใช้บนอุปกรณ์อื่น',
        cloudEmail: 'อีเมลสำหรับล็อกอิน',
        cloudPassword: 'รหัสผ่าน',
        cloudPasswordConfirm: 'ยืนยันรหัสผ่าน',
        signInWithApple: 'ดำเนินการต่อด้วย Apple',
        appleLoginNativeOnly: 'Sign in with Apple จะพร้อมใช้ในแอป iPhone และ iPad',
      sendLoginCode: 'ล็อกอิน',
      verifyLogin: 'ล็อกอินและซิงก์',
      syncNow: 'บันทึกออนไลน์',
      pullCloud: 'ดึงข้อมูลล่าสุด',
      logoutCloud: 'ออกจากระบบ',
      cloudConnected: 'เชื่อมต่อแล้ว',
      cloudDisconnected: 'ยังไม่ล็อกอิน',
      cloudLastSync: 'อัปเดตล่าสุด',
      neverSynced: 'ยังไม่เคย',
      cloudSecurityTitle: 'ความปลอดภัย',
      cloudSecurityDesc: 'ใช้เฉพาะข้อมูลที่คุณเลือกซิงก์กับบัญชีของคุณ',
      profilePhoto: 'รูปโปรไฟล์',
      profilePhotoHelper: 'เลือกรูปแทนตัวใน Vela',
      chooseProfilePhoto: 'เลือกรูป',
      replaceProfilePhoto: 'เปลี่ยนรูป',
      removeProfilePhoto: 'ลบรูป',
      profilePhotoSaved: 'อัปเดตรูปโปรไฟล์แล้ว',
      profilePhotoRemoved: 'ลบรูปโปรไฟล์แล้ว',
      profilePhotoInvalid: 'กรุณาเลือกรูปภาพ',
      profilePhotoFailed: 'อ่านรูปนี้ไม่ได้',
      memberSince: 'เริ่มใช้เมื่อ',
      userId: 'รหัสบัญชี',
      syncMode: 'ข้อมูล',
      onDevice: 'บนเครื่องนี้',
      onCloud: 'ออนไลน์',
      displayName: 'ชื่อที่แสดง',
      username: 'ชื่อผู้ใช้',
      email: 'อีเมล',
      dailyGoals: 'เป้าหมายรายวัน',
      tdeeTitle: 'พลังงาน & TDEE (พลังงานที่ร่างกายใช้ต่อวัน)',
      tdeeHelper: 'ถ้ามีค่า TDEE อยู่แล้วให้กรอกเองได้เลย ถ้าไม่รู้ Vela จะประมาณจากข้อมูลร่างกาย และ Apple Health ยังช่วยปรับพลังงานรายวันในแอป iPhone ได้',
      tdeeMetric: 'TDEE (พลังงานที่ร่างกายใช้ต่อวัน)',
      knownTdee: 'ค่า TDEE ที่รู้แล้ว',
      knownTdeePlaceholder: 'ไม่บังคับ, kcal ต่อวัน',
      source: 'ตั้งค่าจาก',
      formula: 'ค่าประมาณ',
      age: 'อายุ',
      height: 'ส่วนสูง (ซม.)',
      weight: 'น้ำหนัก (กก.)',
      bodyFat: 'Body fat % (ไม่บังคับ)',
      optional: 'ไม่บังคับ',
      sex: 'เพศสำหรับ BMR',
      dailyActivity: 'กิจกรรมต่อวัน',
      dailyActivityHelper: 'ช่วยให้ Vela ประมาณพลังงานต่อวันได้ใกล้ขึ้น',
      energyGoal: 'เป้าพลังงาน',
      energyGoalHelper: 'คงน้ำหนัก ลดเบา ๆ หรือเพิ่มน้ำหนักด้วยการปรับแคลอรีเล็กน้อย',
      appSettings: 'ตั้งค่าแอป',
      appSettingsHelper: 'เลือกภาษา หน้าแรก ปฏิทินรายสัปดาห์ การเคลื่อนไหว และคำแนะนำ',
      language: 'ภาษา',
      languageHelper: 'เปลี่ยนข้อความในแอปทันที และบันทึกไว้ในเครื่องนี้',
      startScreen: 'หน้าแรกเมื่อเปิดแอป',
      startScreenHelper: 'หน้าที่ Vela จะเปิดขึ้นครั้งถัดไป',
      weekStartsOn: 'เริ่มสัปดาห์ที่',
      weekStartsHelper: 'ใช้กับปฏิทินและสรุปรายสัปดาห์',
      sunday: 'วันอาทิตย์',
      monday: 'วันจันทร์',
      reduceMotion: 'ลดแอนิเมชัน',
      reduceMotionHelper: 'ทำให้หัวใจและเอฟเฟกต์เลเวลอัปนิ่งขึ้น',
      coach: 'โค้ช Vela',
      coachHelper: 'แสดงการ์ดคำแนะนำและจุดโฟกัสในหน้าสรุป',
      reminders: 'แบนเนอร์เตือน',
      remindersHelper: 'แสดงการเตือนในแอประหว่างที่เปิด Vela อยู่',
      on: 'เปิด',
      off: 'ปิด',
    },
  },
} as const;
const MOOD_COPY: Record<AppLanguage, Record<PetMood, { label: string; helper: string }>> = {
  en: {
    happy: { label: 'Good', helper: 'Positive, steady, and ready to go' },
    sad: { label: 'Low', helper: 'Feeling down or emotionally heavy' },
    angry: { label: 'Stressed', helper: 'Tense, pressured, or overloaded' },
    sleepy: { label: 'Tired', helper: 'Sleepy, under-recovered, or low energy' },
  },
  th: {
    happy: { label: 'สดใส', helper: 'พลังดี อารมณ์บวก พร้อมลุย' },
    sad: { label: 'เศร้า', helper: 'ใจตก ไม่ค่อยโอเค หรืออยากเบาใจ' },
    angry: { label: 'เครียด', helper: 'กดดัน หงุดหงิด หรือโหลดหนัก' },
    sleepy: { label: 'เพลีย', helper: 'ง่วง พักไม่พอ หรือพลังต่ำ' },
  },
};
const PET_STATUS_COPY: Record<AppLanguage, { resting: string; energized: string; awake: string; question: string }> = {
  en: {
    resting: 'Resting',
    energized: 'Energized',
    awake: 'Awake',
    question: 'How do you feel?',
  },
  th: {
    resting: 'พักอยู่',
    energized: 'พลังดี',
    awake: 'ตื่นตัว',
    question: 'วันนี้รู้สึกยังไง',
  },
};
const STARTER_PLANS = [
  {
    id: 'balanced',
    label: 'Balanced',
    helper: 'ดีสำหรับเริ่มแบบกลาง ๆ',
    accent: 'var(--orn)',
    goals: { steps: 8000, water: 8, sleep: 8, workout: 45 },
  },
  {
    id: 'hydration',
    label: 'Hydration',
    helper: 'เน้นน้ำและการพัก',
    accent: '#0D9488',
    goals: { steps: 7000, water: 10, sleep: 8, workout: 30 },
  },
  {
    id: 'active',
    label: 'Active',
    helper: 'เน้นเดินและขยับตัว',
    accent: '#00C2FF',
    goals: { steps: 10000, water: 8, sleep: 8, workout: 50 },
  },
] as const;
type StarterPlanId = typeof STARTER_PLANS[number]['id'];

/* ════════════════════════════════════
   Utilities
   ════════════════════════════════════ */
function calcTotal(entry: Partial<HealthEntry> | undefined, goals: Goals): number {
  return getDailyScore(normalizeEntry(entry), goals);
}

function getPlayerRank(level: number, language: AppLanguage) {
  const safeLevel = Math.max(1, Math.floor(level || 1));
  const tier = [...PLAYER_RANK_TIERS]
    .reverse()
    .find((item) => safeLevel >= item.minLevel) ?? PLAYER_RANK_TIERS[0];
  return getPlayerRankTierDisplay(tier, language);
}

function getPlayerRankTierDisplay(tier: (typeof PLAYER_RANK_TIERS)[number], language: AppLanguage) {
  return {
    ...tier,
    label: language === 'th' ? tier.labelTh : tier.labelEn,
    next: PLAYER_RANK_TIERS.find((item) => item.minLevel > tier.minLevel) ?? null,
  };
}

function RankEmblem({
  rank,
  size = 34,
}: {
  rank: ReturnType<typeof getPlayerRankTierDisplay>;
  size?: number;
}) {
  const accent = rank.accent;
  const rankSvgId = useId().replace(/:/g, '');
  const gradientId = `rank-gradient-${rank.id}-${rankSvgId}`;
  const glowId = `rank-glow-${rank.id}-${rankSvgId}`;
  return (
    <span
      className="rank-emblem"
      style={{ width: size, height: size, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 64 64" width="100%" height="100%">
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FFF" stopOpacity="0.35" />
            <stop offset="100%" stopColor={accent} stopOpacity="1" />
          </linearGradient>
          <filter id={glowId} x="-40%" y="-40%" width="180%" height="180%">
            <feDropShadow dx="0" dy="0" stdDeviation="3" floodColor={accent} floodOpacity="0.55"/>
          </filter>
        </defs>
        {rank.id === 'rookie' && (
          /* Simple shield shape */
          <g filter={`url(#${glowId})`}>
            <path d="M32 6 L52 18 V38 Q52 52 32 60 Q12 52 12 38 V18 Z"
              fill={`url(#${gradientId})`} stroke={accent} strokeWidth="2"/>
            <path d="M32 22 L36 30 L32 34 L28 30 Z"
              fill="#FFF" opacity="0.85"/>
          </g>
        )}
        {rank.id === 'bronze' && (
          /* Double diamond / shield with two gems */
          <g filter={`url(#${glowId})`}>
            <path d="M32 6 L52 18 V38 Q52 52 32 60 Q12 52 12 38 V18 Z"
              fill={`url(#${gradientId})`} stroke={accent} strokeWidth="2"/>
            <path d="M32 16 L38 24 L32 30 L26 24 Z"
              fill="#FFF" opacity="0.9"/>
            <path d="M32 30 L38 38 L32 44 L26 38 Z"
              fill="#FFF" opacity="0.6"/>
          </g>
        )}
        {rank.id === 'silver' && (
          /* Circle with star */
          <g filter={`url(#${glowId})`}>
            <circle cx="32" cy="32" r="26" fill={`url(#${gradientId})`} stroke={accent} strokeWidth="2.5"/>
            <path d="M32 12 L36.5 23 L48 24.5 L39.5 32.5 L41.5 44 L32 38.5 L22.5 44 L24.5 32.5 L16 24.5 L27.5 23 Z"
              fill="#FFF" opacity="0.9"/>
          </g>
        )}
        {rank.id === 'gold' && (
          /* Circle with star + laurel accents */
          <g filter={`url(#${glowId})`}>
            <circle cx="32" cy="32" r="26" fill={`url(#${gradientId})`} stroke={accent} strokeWidth="2.5"/>
            <path d="M32 14 L35.8 23.5 L46 24.8 L38.5 31.8 L40.2 42 L32 37.2 L23.8 42 L25.5 31.8 L18 24.8 L28.2 23.5 Z"
              fill="#FFF" opacity="0.92"/>
            {/* Small laurel leaves */}
            <path d="M10 48 Q16 38 14 28" fill="none" stroke="#FFF" strokeWidth="1.5" opacity="0.35"/>
            <path d="M54 48 Q48 38 50 28" fill="none" stroke="#FFF" strokeWidth="1.5" opacity="0.35"/>
          </g>
        )}
        {rank.id === 'platinum' && (
          /* Hexagonal badge with crown */
          <g filter={`url(#${glowId})`}>
            <path d="M32 4 L56 18 V46 L32 60 L8 46 V18 Z"
              fill={`url(#${gradientId})`} stroke={accent} strokeWidth="2"/>
            <path d="M18 36 h28 l3-16 -9 7 -8-11 -8 11 -9-7 3 16Z"
              fill="#FFF" opacity="0.9"/>
            <rect x="18" y="38" width="28" height="4" rx="2" fill="#FFF" opacity="0.7"/>
          </g>
        )}
        {rank.id === 'diamond' && (
          /* Ornate hexagon with crown + gem sparkle */
          <g filter={`url(#${glowId})`}>
            <path d="M32 4 L56 18 V46 L32 60 L8 46 V18 Z"
              fill={`url(#${gradientId})`} stroke={accent} strokeWidth="2.5"/>
            <path d="M32 4 L56 18 V46 L32 60 L8 46 V18 Z"
              fill="none" stroke="#FFF" strokeWidth="1" opacity="0.25" strokeDasharray="3 2"/>
            <path d="M18 36 h28 l3-16 -9 7 -8-11 -8 11 -9-7 3 16Z"
              fill="#FFF" opacity="0.9"/>
            <rect x="18" y="38" width="28" height="4" rx="2" fill="#FFF" opacity="0.7"/>
            <path d="M32 8 L33 11 L36 12 L33 13 L32 16 L31 13 L28 12 L31 11 Z"
              fill="#FFF" opacity="0.8"/>
          </g>
        )}
        {rank.id === 'emerald' && (
          /* Pentagon with faceted gem */
          <g filter={`url(#${glowId})`}>
            <path d="M32 4 L58 24 L48 58 L16 58 L6 24 Z"
              fill={`url(#${gradientId})`} stroke={accent} strokeWidth="2"/>
            {/* Emerald cut gem */}
            <path d="M32 18 L42 28 L38 46 L26 46 L22 28 Z"
              fill="#FFF" opacity="0.85"/>
            <path d="M26 28 L38 28" stroke={accent} strokeWidth="1.5" opacity="0.5"/>
          </g>
        )}
        {rank.id === 'master' && (
          /* Ornate shield with crossed swords */
          <g filter={`url(#${glowId})`}>
            <path d="M32 4 L56 16 V40 Q56 56 32 62 Q8 56 8 40 V16 Z"
              fill={`url(#${gradientId})`} stroke={accent} strokeWidth="2.5"/>
            <path d="M32 4 L56 16 V40 Q56 56 32 62 Q8 56 8 40 V16 Z"
              fill="none" stroke="#FFF" strokeWidth="0.8" opacity="0.2"/>
            {/* Crossed swords */}
            <line x1="20" y1="18" x2="44" y2="48" stroke="#FFF" strokeWidth="3" strokeLinecap="round" opacity="0.9"/>
            <line x1="44" y1="18" x2="20" y2="48" stroke="#FFF" strokeWidth="3" strokeLinecap="round" opacity="0.9"/>
            {/* Sword guards */}
            <circle cx="32" cy="33" r="4" fill="#FFF" opacity="0.7"/>
          </g>
        )}
        {rank.id === 'grandmaster' && (
          /* Winged emblem with star */
          <g filter={`url(#${glowId})`}>
            <circle cx="32" cy="32" r="20" fill={`url(#${gradientId})`} stroke={accent} strokeWidth="2.5"/>
            {/* Wings */}
            <path d="M12 32 Q4 22 2 10 Q10 18 18 22 Z" fill={accent} opacity="0.7"/>
            <path d="M52 32 Q60 22 62 10 Q54 18 46 22 Z" fill={accent} opacity="0.7"/>
            <path d="M12 32 Q4 40 6 50 Q12 42 18 40 Z" fill={accent} opacity="0.5"/>
            <path d="M52 32 Q60 40 58 50 Q52 42 46 40 Z" fill={accent} opacity="0.5"/>
            {/* Star in center */}
            <path d="M32 18 L35 27 L44 28 L37.5 34 L39 43 L32 39 L25 43 L26.5 34 L20 28 L29 27 Z"
              fill="#FFF" opacity="0.92"/>
          </g>
        )}
        {rank.id === 'legend' && (
          /* Flaming crown — ultimate rank */
          <g filter={`url(#${glowId})`}>
            {/* Fire background */}
            <path d="M32 2 Q40 14 44 8 Q46 20 54 14 Q50 28 56 24 L56 46 L32 60 L8 46 L8 24 Q14 28 14 14 Q22 20 20 8 Q24 14 32 2Z"
              fill={`url(#${gradientId})`} stroke={accent} strokeWidth="2"/>
            <path d="M32 6 Q38 16 42 12 Q42 22 48 18 L48 44 L32 54 L16 44 L16 18 Q22 22 22 12 Q26 16 32 6Z"
              fill="#FFF" opacity="0.12"/>
            {/* Crown */}
            <path d="M18 38 h28 l3-14 -9 6 -8-10 -8 10 -9-6 3 14Z"
              fill="#FFF" opacity="0.92"/>
            <rect x="18" y="40" width="28" height="4" rx="2" fill="#FFF" opacity="0.7"/>
            {/* Sparkles */}
            <circle cx="32" cy="12" r="2" fill="#FFF" opacity="0.9"/>
            <circle cx="22" cy="18" r="1.2" fill="#FFF" opacity="0.6"/>
            <circle cx="42" cy="18" r="1.2" fill="#FFF" opacity="0.6"/>
          </g>
        )}
      </svg>
    </span>
  );
}

function getBestStepsBefore(entries: Record<string, HealthEntry>, dateKey: string): { steps: number; dateKey: string } {
  return Object.entries(entries).reduce(
    (best, [entryDateKey, entry]) => {
      if (entryDateKey === dateKey || entryDateKey > dateKey) return best;
      const steps = Math.max(0, Math.round(normalizeEntry(entry).steps || 0));
      return steps > best.steps ? { steps, dateKey: entryDateKey } : best;
    },
    { steps: 0, dateKey: '' },
  );
}

function isRealLeaderboardCard(card: PublicFriendCard): boolean {
  const name = card.name.trim().toLowerCase();
  if (!card.code || card.code.length !== 6) return false;
  if (/(^|\s)(bot|demo|sample|seed|fixture|fake)(\s|$)/i.test(name)) return false;
  if (/^friend\s+(don|fix|test)\b/i.test(name)) return false;
  return true;
}

function getStepRecordBonusExp(previousBest: number, nextSteps: number): number {
  if (previousBest <= 0 || nextSteps <= previousBest) return 0;
  const improvement = nextSteps - previousBest;
  return Math.min(80, 20 + Math.floor(improvement / 1000) * 5);
}

function getStepRecordBonusTotal(
  records: PerformanceRecords | undefined,
  predicate: (dateKey: string) => boolean = () => true,
): number {
  return Object.values(records?.stepBonuses ?? {}).reduce(
    (sum, bonus) => sum + (predicate(bonus.dateKey) ? Math.max(0, bonus.bonusExp) : 0),
    0,
  );
}

function applyStepRecordState(current: AppState, dateKey: string, nextEntry: HealthEntry): AppState {
  const records = current.records ?? DEFAULT_PERFORMANCE_RECORDS;
  const nextSteps = Math.max(0, Math.round(nextEntry.steps || 0));
  const previousBest = getBestStepsBefore(current.entries, dateKey);
  const existingBonus = records.stepBonuses?.[dateKey];
  const nextBestSteps = Math.max(records.bestSteps || 0, previousBest.steps, nextSteps);
  const nextBestDate = nextBestSteps === nextSteps
    ? dateKey
    : records.bestStepsDate || previousBest.dateKey;
  const baseState: AppState = {
    ...current,
    records: {
      ...records,
      bestSteps: nextBestSteps,
      bestStepsDate: nextBestDate,
      stepBonuses: {
        ...(records.stepBonuses ?? {}),
      },
    },
    entries: {
      ...current.entries,
      [dateKey]: nextEntry,
    },
  };

  if (existingBonus && existingBonus.newBest >= nextSteps) return baseState;

  const bonusExp = getStepRecordBonusExp(previousBest.steps, nextSteps);
  if (bonusExp <= 0) return baseState;

  return {
    ...baseState,
    records: {
      ...baseState.records,
      bestSteps: Math.max(baseState.records.bestSteps, nextSteps),
      bestStepsDate: dateKey,
      stepBonuses: {
        ...baseState.records.stepBonuses,
        [dateKey]: {
          dateKey,
          previousBest: previousBest.steps,
          newBest: nextSteps,
          bonusExp,
          createdAt: new Date().toISOString(),
        },
      },
    },
  };
}


function getPetMood(mood: MoodId | undefined): PetMood {
  if (mood === 'sad') return 'sad';
  if (mood === 'stressed') return 'angry';
  if (mood === 'tired') return 'sleepy';
  return 'happy';
}

function getEntryMood(mood: PetMood): MoodId {
  if (mood === 'sad') return 'sad';
  if (mood === 'angry') return 'stressed';
  if (mood === 'sleepy') return 'tired';
  return 'great';
}

function toDisplayDayData(value: Partial<HealthEntry> | undefined): DayData {
  const record = normalizeEntry(value);
  return {
    water: record.water,
    steps: record.steps,
    workout: record.workout,
    sleep: record.sleep,
    weightKg: record.weightKg,
    meals: record.meals,
    progressPhoto: record.progressPhoto,
    mood: getPetMood(record.mood),
    notes: record.notes,
  };
}

function hasEntryContent(value: Partial<HealthEntry> | undefined): boolean {
  const record = normalizeEntry(value);
  return record.steps > 0 || record.water > 0 || record.sleep > 0 || record.workout > 0 || record.weightKg !== null || record.meals.length > 0 || Boolean(record.progressPhoto) || Boolean(record.notes.trim());
}

const DAILY_EXP_SUMMARY_KEY = 'vela_daily_exp_summary_v1';

function getDailySummaryIdentity(state: AppState): string {
  return state.user.mode === 'cloud' && state.user.id
    ? `cloud:${state.user.id}`
    : `device:${state.playerCode}`;
}

function readDailySummaryReceipts(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const parsed = JSON.parse(localStorage.getItem(DAILY_EXP_SUMMARY_KEY) || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as Record<string, string>
      : {};
  } catch {
    return {};
  }
}

function hasSeenDailyExpSummary(identity: string, dateKey: string): boolean {
  return readDailySummaryReceipts()[identity] === dateKey;
}

function rememberDailyExpSummary(identity: string, dateKey: string): void {
  if (typeof window === 'undefined') return;
  const receipts = readDailySummaryReceipts();
  receipts[identity] = dateKey;
  localStorage.setItem(DAILY_EXP_SUMMARY_KEY, JSON.stringify(receipts));
}

function getCloudStateSignature(state: AppState, levelBonus: number): string {
  const safeState = {
    ...state,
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

  return JSON.stringify({
    user: safeState.user,
    preferences: safeState.preferences,
    playerCode: safeState.playerCode,
    profile: safeState.profile,
    friends: safeState.friends,
    healthSync: safeState.healthSync,
    subscription: safeState.subscription,
    records: safeState.records,
    entries: safeState.entries,
    levelBonus,
  });
}

function formatAppDateLabel(dateKey: string, language: AppLanguage): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Intl.DateTimeFormat(language === 'th' ? 'th-TH' : 'en-US', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  }).format(new Date(year, month - 1, day));
}

function formatAppShortDateLabel(dateKey: string, language: AppLanguage): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Intl.DateTimeFormat(language === 'th' ? 'th-TH' : 'en-US', {
    day: 'numeric',
    month: 'short',
  }).format(new Date(year, month - 1, day));
}

function readFileAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function buildProgressPhoto(file: File): Promise<ProgressPhoto> {
  if (!file.type.startsWith('image/')) {
    throw new Error('invalid-image');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const nextImage = new Image();
      nextImage.onload = () => resolve(nextImage);
      nextImage.onerror = () => reject(new Error('image-load-failed'));
      nextImage.src = objectUrl;
    });

    const maxSide = 960;
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('canvas-unavailable');
    context.drawImage(image, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/jpeg', 0.78);
    });
    const output = blob ?? file;
    const dataUrl = await readFileAsDataUrl(output);

    return {
      dataUrl,
      capturedAt: new Date().toISOString(),
      width,
      height,
      sizeBytes: output.size,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function readReminderLog(): Record<string, string> {
  if (typeof window === 'undefined') return {};

  try {
    const raw = localStorage.getItem(REMINDER_LOG_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function persistReminderLog(value: Record<string, string>) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(REMINDER_LOG_KEY, JSON.stringify(value));
}

function readNotificationEvents(): AppNotificationEvent[] {
  if (typeof window === 'undefined') return [];

  try {
    const raw = localStorage.getItem(NOTIFICATION_EVENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    return parsed
      .filter((item): item is AppNotificationEvent => {
        return Boolean(
          item &&
          typeof item.id === 'string' &&
          typeof item.title === 'string' &&
          typeof item.body === 'string' &&
          typeof item.createdAt === 'string' &&
          (item.kind === 'reminder' || item.kind === 'system')
        );
      })
      .slice(0, 30);
  } catch {
    return [];
  }
}

function persistNotificationEvents(value: AppNotificationEvent[]) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(NOTIFICATION_EVENTS_KEY, JSON.stringify(value.slice(0, 30)));
}

function readTinyNudgeLog(): Record<string, string> {
  if (typeof window === 'undefined') return {};

  try {
    const raw = localStorage.getItem(TINY_NUDGE_LOG_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function persistTinyNudgeLog(value: Record<string, string>) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(TINY_NUDGE_LOG_KEY, JSON.stringify(value));
}

function getSupportApiUrl(): string {
  const configured = process.env.NEXT_PUBLIC_VELA_SUPPORT_API_URL?.trim();
  if (configured) return configured;

  if (typeof window !== 'undefined' && window.location.protocol.startsWith('http')) {
    return `${window.location.origin}/api/support`;
  }

  return FALLBACK_SUPPORT_API_URL;
}

function isSupportCategory(value: string): value is SupportCategory {
  return SUPPORT_CATEGORIES.includes(value as SupportCategory);
}

function normalizeSupportThread(value: unknown): SupportThread | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Partial<SupportThread>;
  const id = typeof record.id === 'string' && record.id.trim() ? record.id.trim() : `local-${Date.now()}`;
  const category = typeof record.category === 'string' && isSupportCategory(record.category) ? record.category : 'other';
  const message = typeof record.message === 'string' ? record.message.trim() : '';
  if (!message) return null;

  return {
    id,
    category,
    message,
    status: record.status === 'read' || record.status === 'closed' ? record.status : 'open',
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : new Date().toISOString(),
    replies: [],
  };
}

function buildSupportThreads(messages: SupportThread[], replies: SupportReply[]): SupportThread[] {
  const threads = new Map(messages.map((message) => [message.id, { ...message, replies: [] as SupportReply[] }]));

  for (const reply of replies) {
    const supportId = reply.supportId || `reply-${reply.id}`;
    const thread = threads.get(supportId);
    if (thread) {
      thread.replies.push(reply);
    } else {
      threads.set(supportId, {
        id: supportId,
        category: 'other',
        message: '',
        status: 'read',
        createdAt: reply.createdAt,
        replies: [reply],
      });
    }
  }

  return Array.from(threads.values())
    .map((thread) => ({
      ...thread,
      replies: [...thread.replies].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()),
    }))
    .sort((a, b) => {
      const aLatest = a.replies.at(-1)?.createdAt ?? a.createdAt;
      const bLatest = b.replies.at(-1)?.createdAt ?? b.createdAt;
      return new Date(bLatest).getTime() - new Date(aLatest).getTime();
    });
}

function getRecentHealthDateKeys(endDateKey: string, dayCount: number) {
  return Array.from({ length: dayCount }, (_, index) => shiftDateKey(endDateKey, index - dayCount + 1));
}

function CollapsibleSettingsCard({
  title,
  helper,
  badge,
  children,
  className = '',
  defaultOpen = false,
  language = 'th',
}: {
  title: string;
  helper?: string;
  badge?: ReactNode;
  children: ReactNode;
  className?: string;
  defaultOpen?: boolean;
  language?: AppLanguage;
}) {
  const closedLabel = language === 'th' ? 'ดูรายละเอียด' : 'Details';
  const openLabel = language === 'th' ? 'ย่อ' : 'Collapse';

  return (
    <details className={`settings-card collapsible-settings${className ? ` ${className}` : ''}`} open={defaultOpen}>
      <summary className="settings-summary">
        <span className="settings-summary-copy">
          <span className="settings-title">{title}</span>
          {helper ? <span className="settings-helper">{helper}</span> : null}
        </span>
        <span className="settings-summary-meta">
          {badge}
          <span className="settings-summary-action" aria-hidden="true">
            <span className="settings-summary-label settings-summary-label--closed">{closedLabel}</span>
            <span className="settings-summary-label settings-summary-label--open">{openLabel}</span>
            <span className="settings-summary-chevron" />
          </span>
        </span>
      </summary>
      <div className="settings-panel-body">{children}</div>
    </details>
  );
}

function DefaultPersonAvatar({
  size = 30,
  highlight = false,
}: {
  size?: number;
  highlight?: boolean;
}) {
  const wrapperStyle: CSSProperties = {
    width: size,
    height: size,
    borderRadius: '50%',
    flexShrink: 0,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    background: highlight
      ? 'linear-gradient(135deg, rgba(255,107,0,0.22), rgba(255,179,71,0.1))'
      : 'linear-gradient(135deg, rgba(255,255,255,0.14), rgba(255,255,255,0.05))',
    border: highlight ? '2px solid rgba(255,107,0,0.72)' : '1px solid rgba(255,255,255,0.14)',
    boxShadow: highlight ? '0 0 18px rgba(255,107,0,0.22)' : 'none',
    color: highlight ? '#FFB347' : 'rgba(255,255,255,0.72)',
  };

  return (
    <span style={wrapperStyle} aria-hidden="true">
      <svg width="68%" height="68%" viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="8.2" r="3.25" fill="currentColor" opacity="0.92" />
        <path
          d="M5.25 20.4c.72-4.1 3.1-6.15 6.75-6.15s6.03 2.05 6.75 6.15"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

function heartSVGForCalendar(mood: string, score: number): string {
  const moodFaces: Record<string, string> = {
    happy: `<circle cx="34" cy="38" r="4.5" fill="#FFF"/><circle cx="66" cy="38" r="4.5" fill="#FFF"/><path d="M 45 47 Q 50 54 55 47" fill="none" stroke="#FFF" stroke-width="4" stroke-linecap="round"/>`,
    sad:   `<circle cx="34" cy="38" r="4.5" fill="#FFF"/><circle cx="66" cy="38" r="4.5" fill="#FFF"/><path d="M 45 52 Q 50 46 55 52" fill="none" stroke="#FFF" stroke-width="4" stroke-linecap="round"/>`,
    angry: `<path d="M 28 32 L 38 36" stroke="#FFF" stroke-width="3" stroke-linecap="round"/><path d="M 72 32 L 62 36" stroke="#FFF" stroke-width="3" stroke-linecap="round"/><circle cx="34" cy="40" r="4.5" fill="#FFF"/><circle cx="66" cy="40" r="4.5" fill="#FFF"/><path d="M 45 49 L 55 49" stroke="#FFF" stroke-width="4" stroke-linecap="round"/>`,
    sleepy:`<path d="M 30 38 Q 34 35 38 38" fill="none" stroke="#FFF" stroke-width="3.5" stroke-linecap="round"/><path d="M 62 38 Q 66 35 70 38" fill="none" stroke="#FFF" stroke-width="3.5" stroke-linecap="round"/><circle cx="50" cy="48" r="3" fill="#FFF"/>`,
    none:  `<circle cx="34" cy="36" r="3.5" fill="#FFF"/><circle cx="66" cy="36" r="3.5" fill="#FFF"/><path d="M 43 46 Q 50 50 57 46" fill="none" stroke="#FFF" stroke-width="3.5" stroke-linecap="round"/>`,
  };
  const opacity = score === 0 ? 0.12 : score < 50 ? 0.4 : score < 100 ? 0.7 : 1.0;
  const face = moodFaces[mood] || moodFaces.none;
  return `<svg viewBox="0 0 100 100" aria-hidden="true" style="overflow:visible;width:100%;height:100%;">
    <path d="${HEART_PATH}" fill="#FF6B00" opacity="${opacity}"/>
    ${score > 0 ? face : ''}
  </svg>`;
}

function mergeFriendProfiles(localFriends: FriendProfile[], cloudFriends: FriendProfile[]): FriendProfile[] {
  const byCode = new Map<string, FriendProfile>();

  [...localFriends, ...cloudFriends].forEach((friend) => {
    const existing = byCode.get(friend.code);
    byCode.set(friend.code, {
      ...existing,
      ...friend,
      profilePhoto: friend.profilePhoto ?? existing?.profilePhoto ?? null,
    });
  });

  return Array.from(byCode.values()).sort((a, b) => b.level - a.level || b.exp - a.exp);
}

function shouldForgetCloudSession(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /refresh token|invalid token|invalid jwt|jwt expired|auth session|token not found|not found.*token/i.test(message);
}

function mergeCloudStateWithLocalDeviceData(
  localState: AppState | null,
  cloudState: AppState,
  session: VelaCloudSession,
  cloudFriends: FriendProfile[],
  todayKey: string,
): AppState {
  const sameAccountOnThisDevice = localState?.user.mode === 'cloud' && localState.user.id === session.userId;
  const localEntries = sameAccountOnThisDevice ? localState?.entries ?? {} : {};
  const cloudEntries = Object.fromEntries(
    Object.entries(cloudState.entries).map(([dateKey, entry]) => [
      dateKey,
      {
        ...entry,
        progressPhoto: entry.progressPhoto ?? localEntries[dateKey]?.progressPhoto ?? null,
      },
    ]),
  );
  const localOnlyEntries = Object.fromEntries(
    Object.entries(localEntries).filter(([dateKey]) => !cloudState.entries[dateKey]),
  );

  return sanitizeState({
    ...cloudState,
    setupComplete: cloudState.setupComplete,
    user: {
      ...cloudState.user,
      id: session.userId,
      email: session.email || cloudState.user.email,
      mode: 'cloud',
    },
    profile: {
      ...cloudState.profile,
      profilePhoto: cloudState.profile.profilePhoto ?? (sameAccountOnThisDevice ? localState?.profile.profilePhoto ?? null : null),
    },
    entries: {
      ...localOnlyEntries,
      ...cloudEntries,
    },
    friends: mergeFriendProfiles(sameAccountOnThisDevice ? cloudState.friends : [], cloudFriends),
  }, todayKey);
}

/* ════════════════════════════════════
   Main Component
   ════════════════════════════════════ */
export default function VelaApp() {
  const [realTodayKey, setRealTodayKey] = useState(() => getDateKey());
  const REAL_TODAY = realTodayKey;
  const DEFAULT_HEALTH_RUNTIME: NativeHealthSyncStatus = {
    available: false,
    platform: 'web',
    permissionRequested: false,
    permissionRequestedAt: null,
  };
  const DEFAULT_NATIVE_REMINDER_STATUS: NativeReminderStatus = {
    available: false,
    platform: 'web',
    status: 'unsupported',
  };

  // ── State ──
  const [appState, setAppState] = useState<AppState | null>(null);
  const [currentDate, setCurrentDate] = useState<string>(REAL_TODAY);
  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [showDecorationModal, setShowDecorationModal] = useState(false);
  const [chartMetric, setChartMetric] = useState<Metric>('overall');
  const [chartRange, setChartRange] = useState<ChartRange>('7d');
  const [calYear, setCalYear] = useState(new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(new Date().getMonth());
  const [friendInput, setFriendInput] = useState('');
  const [friendMsg, setFriendMsg] = useState('');
  const [friendShareMsg, setFriendShareMsg] = useState('');
  const [supportCategory, setSupportCategory] = useState<SupportCategory>('other');
  const [supportMessage, setSupportMessage] = useState('');
  const [supportBusy, setSupportBusy] = useState(false);
  const [supportMsg, setSupportMsg] = useState('');
  const [supportMsgIsError, setSupportMsgIsError] = useState(false);
  const [supportReplies, setSupportReplies] = useState<SupportReply[]>([]);
  const [supportThreads, setSupportThreads] = useState<SupportThread[]>([]);
  const [supportChatOpen, setSupportChatOpen] = useState(false);
  const [serverLeaderboard, setServerLeaderboard] = useState<PublicFriendCard[]>([]);
  const [leaderboardSheet, setLeaderboardSheet] = useState<null | 'server' | 'friends'>(null);
  const [serverLeaderboardBusy, setServerLeaderboardBusy] = useState(false);
  const [rankSheetOpen, setRankSheetOpen] = useState(false);
  const [metricDetail, setMetricDetail] = useState<MetricDetailId | null>(null);
  const [copyLabel, setCopyLabel] = useState('Copy');
  const [backupMsg, setBackupMsg] = useState('');
  const [cloudSession, setCloudSession] = useState<VelaCloudSession | null>(null);
  const [cloudEmail, setCloudEmail] = useState('');
  const [cloudPassword, setCloudPassword] = useState('');
  const [cloudPasswordConfirm, setCloudPasswordConfirm] = useState('');
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudMsg, setCloudMsg] = useState('');
  const [cloudLastSync, setCloudLastSync] = useState('');
  const [cloudAuthChecked, setCloudAuthChecked] = useState(false);
  const [cloudAuthReady, setCloudAuthReady] = useState(false);
  const [cloudAuthProblem, setCloudAuthProblem] = useState('');
  const [cloudSessionLoaded, setCloudSessionLoaded] = useState(false);
  const [cloudBootstrapped, setCloudBootstrapped] = useState(false);
  const [cloudAuthMode, setCloudAuthMode] = useState<CloudAuthMode>('signin');
  const [cloudAuthName, setCloudAuthName] = useState('');
  const [guestMode, setGuestMode] = useState(false);
  const [noteEditorOpen, setNoteEditorOpen] = useState(false);
  const [notificationCenterOpen, setNotificationCenterOpen] = useState(false);
  const [smartReminderOpen, setSmartReminderOpen] = useState(false);
  const [notificationEvents, setNotificationEvents] = useState<AppNotificationEvent[]>(() => readNotificationEvents());
  const [localLevelBonus, setLocalLevelBonus] = useState(0);
  const [onboardingName, setOnboardingName] = useState('');
  const [starterPlan, setStarterPlan] = useState<StarterPlanId>('balanced');
  const [onboardingEnergyProfile, setOnboardingEnergyProfile] = useState<EnergyProfile>(() => normalizeEnergyProfile());
  const [presetMsg, setPresetMsg] = useState('');
  const [reminderToast, setReminderToast] = useState<{ title: string; body: string } | null>(null);
  const [notificationState, setNotificationState] = useState<NotificationPermission | 'unsupported'>('default');
  const [healthRuntime, setHealthRuntime] = useState<NativeHealthSyncStatus>(DEFAULT_HEALTH_RUNTIME);
  const [healthBusy, setHealthBusy] = useState(false);
  const [healthMsg, setHealthMsg] = useState('');
  const [billingRuntime, setBillingRuntime] = useState<NativeBillingStatus | null>(null);
  const [billingBusy, setBillingBusy] = useState(false);
  const [billingMsg, setBillingMsg] = useState('');
  const [nativeReminderStatus, setNativeReminderStatus] = useState<NativeReminderStatus>(DEFAULT_NATIVE_REMINDER_STATUS);
  const [profilePhotoMsg, setProfilePhotoMsg] = useState('');
  const [foodName, setFoodName] = useState('');
  const [foodMeal, setFoodMeal] = useState<MealType>('lunch');
  const [foodCalories, setFoodCalories] = useState('450');
  const [foodProtein, setFoodProtein] = useState('20');
  const [foodMsg, setFoodMsg] = useState('');
  const [photoMsg, setPhotoMsg] = useState('');
  const [adState, setAdState] = useState<AdWatchState>(() => loadAdState(REAL_TODAY));
  const [backupAdWatching, setBackupAdWatching] = useState(false);
  const [levelUpVisible, setLevelUpVisible] = useState(false);
  const [levelUpData, setLevelUpData] = useState({ level: 2, rank: '' });
  const [levelUpCardVisible, setLevelUpCardVisible] = useState(false);
  const [dailyExpSummary, setDailyExpSummary] = useState<DailyExpSummary | null>(null);
  const [stepRecordOpen, setStepRecordOpen] = useState(false);
  const [confettiItems, setConfettiItems] = useState<React.CSSProperties[]>([]);
  const prevLevelRef = useRef<number | null>(null);
  const hasInitializedTabRef = useRef(false);
  const skipNextSaveRef = useRef(false);
  const cloudBootstrapRef = useRef(false);
  const cloudHandledAuthUrlRef = useRef('');
  const cloudAutoSaveTimerRef = useRef<number | null>(null);
  const cloudLastSavedSignatureRef = useRef('');
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const friendCardInputRef = useRef<HTMLInputElement | null>(null);
  const profilePhotoInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const photoLibraryInputRef = useRef<HTMLInputElement | null>(null);
  const reminderLogRef = useRef<Record<string, string>>({});
  const reminderToastTimeoutRef = useRef<number | null>(null);
  const presetMsgTimeoutRef = useRef<number | null>(null);
  const healthMsgTimeoutRef = useRef<number | null>(null);
  const billingMsgTimeoutRef = useRef<number | null>(null);
  const cloudMsgTimeoutRef = useRef<number | null>(null);
  const profilePhotoMsgTimeoutRef = useRef<number | null>(null);
  const foodMsgTimeoutRef = useRef<number | null>(null);
  const photoMsgTimeoutRef = useRef<number | null>(null);
  const healthAutoSyncRef = useRef(false);
  const healthAutoPermissionRef = useRef(false);
  const tinyNudgeLogRef = useRef<Record<string, string>>({});
  const supportMsgTimeoutRef = useRef<number | null>(null);


  // ── Load from localStorage on mount ──
  useEffect(() => {
    const refreshTodayKey = () => {
      const nextTodayKey = getDateKey();
      if (nextTodayKey === REAL_TODAY) return;
      setRealTodayKey(nextTodayKey);
      setCurrentDate(nextTodayKey);
      setAdState(loadAdState(nextTodayKey));
      healthAutoSyncRef.current = false;
      healthAutoPermissionRef.current = false;
    };

    refreshTodayKey();
    const intervalId = window.setInterval(refreshTodayKey, 60 * 1000);
    window.addEventListener('focus', refreshTodayKey);
    document.addEventListener('visibilitychange', refreshTodayKey);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refreshTodayKey);
      document.removeEventListener('visibilitychange', refreshTodayKey);
    };
  }, [REAL_TODAY]);

  useEffect(() => {
    const loaded = loadState(REAL_TODAY);
    const authChoice = readVelaAuthChoice();
    healthAutoSyncRef.current = false;
    setAppState(loaded);
    setCurrentDate(REAL_TODAY);
    setCloudEmail(loaded.user.email || '');

    void loadStoredVelaCloudSession()
      .then((loadedCloudSession) => {
        setCloudSession(loadedCloudSession);
        setCloudEmail(loadedCloudSession?.email || loaded.user.email || '');
        if (loadedCloudSession) {
          setGuestMode(false);
          rememberVelaAuthChoice('cloud');
        } else {
          const shouldContinueLocal = authChoice === 'guest' || loaded.setupComplete;
          setGuestMode(shouldContinueLocal);
          if (shouldContinueLocal) rememberVelaAuthChoice('guest');
          setCloudBootstrapped(true);
        }
      })
      .catch(() => {
        clearVelaCloudSession();
        setCloudSession(null);
        const shouldContinueLocal = authChoice === 'guest' || loaded.setupComplete;
        setGuestMode(shouldContinueLocal);
        if (shouldContinueLocal) rememberVelaAuthChoice('guest');
        setCloudBootstrapped(true);
      })
      .finally(() => setCloudSessionLoaded(true));

    // Initialize AdMob
    void initializeAdMob();
  }, [REAL_TODAY]);

  useEffect(() => {
    reminderLogRef.current = readReminderLog();
    tinyNudgeLogRef.current = readTinyNudgeLog();

    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotificationState('unsupported');
      return;
    }

    setNotificationState(Notification.permission);
  }, []);

  useEffect(() => {
    void getNativeReminderStatus().then(setNativeReminderStatus);
  }, []);

  useEffect(() => {
    if (!appState) return;
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return;
    }
    saveState(appState);
  }, [appState]);

  useEffect(() => {
    const syncFromStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY || !event.newValue) return;

      try {
        const nextState = sanitizeState(JSON.parse(event.newValue), REAL_TODAY);
        skipNextSaveRef.current = true;
        setAppState(nextState);
      } catch {
        // Ignore malformed cross-tab data and keep the current in-memory state.
      }
    };

    window.addEventListener('storage', syncFromStorage);
    return () => window.removeEventListener('storage', syncFromStorage);
  }, [REAL_TODAY]);

  useEffect(() => {
    if (!appState || appState.setupComplete) return;

    setOnboardingName(appState.profile.name === 'Vela' ? '' : appState.profile.name);
    const matchedPlan = STARTER_PLANS.find((plan) =>
      plan.goals.steps === appState.profile.goals.steps &&
      plan.goals.water === appState.profile.goals.water &&
      plan.goals.sleep === appState.profile.goals.sleep &&
      plan.goals.workout === appState.profile.goals.workout,
    );
    setStarterPlan(matchedPlan?.id ?? 'balanced');
    setOnboardingEnergyProfile(normalizeEnergyProfile(appState.profile.energy));
  }, [appState]);

  useEffect(() => {
    if (!appState || hasInitializedTabRef.current) return;
    setActiveTab(appState.setupComplete ? appState.preferences.startTab : 'home');
    hasInitializedTabRef.current = true;
  }, [appState]);

  useEffect(() => () => {
    if (reminderToastTimeoutRef.current) {
      window.clearTimeout(reminderToastTimeoutRef.current);
    }
    if (presetMsgTimeoutRef.current) {
      window.clearTimeout(presetMsgTimeoutRef.current);
    }
    if (healthMsgTimeoutRef.current) {
      window.clearTimeout(healthMsgTimeoutRef.current);
    }
    if (billingMsgTimeoutRef.current) {
      window.clearTimeout(billingMsgTimeoutRef.current);
    }
    if (cloudMsgTimeoutRef.current) {
      window.clearTimeout(cloudMsgTimeoutRef.current);
    }
    if (profilePhotoMsgTimeoutRef.current) {
      window.clearTimeout(profilePhotoMsgTimeoutRef.current);
    }
    if (foodMsgTimeoutRef.current) {
      window.clearTimeout(foodMsgTimeoutRef.current);
    }
    if (photoMsgTimeoutRef.current) {
      window.clearTimeout(photoMsgTimeoutRef.current);
    }
    if (cloudAutoSaveTimerRef.current) {
      window.clearTimeout(cloudAutoSaveTimerRef.current);
    }
  }, []);

  const handleAdRewardClaimed = useCallback((reward: AdRewardGrant, nextState: AdWatchState) => {
    setAdState(nextState);
    saveAdState(nextState);
  }, []);

  const patchState = useCallback((updater: (current: AppState) => AppState) => {
    setAppState((current) => {
      if (!current) return current;
      return {
        ...updater(current),
        updatedAt: new Date().toISOString(),
      };
    });
  }, []);

  const setHealthFeedback = useCallback((message: string) => {
    setHealthMsg(message);
    if (healthMsgTimeoutRef.current) {
      window.clearTimeout(healthMsgTimeoutRef.current);
    }
    if (!message) return;
    healthMsgTimeoutRef.current = window.setTimeout(() => setHealthMsg(''), 4200);
  }, []);

  const setBillingFeedback = useCallback((message: string) => {
    setBillingMsg(message);
    if (billingMsgTimeoutRef.current) {
      window.clearTimeout(billingMsgTimeoutRef.current);
    }
    if (!message) return;
    billingMsgTimeoutRef.current = window.setTimeout(() => setBillingMsg(''), 5200);
  }, []);

  const setCloudFeedback = useCallback((message: string, persist = false) => {
    setCloudMsg(message);
    if (cloudMsgTimeoutRef.current) {
      window.clearTimeout(cloudMsgTimeoutRef.current);
    }
    if (!message || persist) return;
    cloudMsgTimeoutRef.current = window.setTimeout(() => setCloudMsg(''), 5200);
  }, []);

  const setProfilePhotoFeedback = useCallback((message: string) => {
    setProfilePhotoMsg(message);
    if (profilePhotoMsgTimeoutRef.current) {
      window.clearTimeout(profilePhotoMsgTimeoutRef.current);
    }
    if (!message) return;
    profilePhotoMsgTimeoutRef.current = window.setTimeout(() => setProfilePhotoMsg(''), 3000);
  }, []);

  const setFoodFeedback = useCallback((message: string) => {
    setFoodMsg(message);
    if (foodMsgTimeoutRef.current) {
      window.clearTimeout(foodMsgTimeoutRef.current);
    }
    if (!message) return;
    foodMsgTimeoutRef.current = window.setTimeout(() => setFoodMsg(''), 3000);
  }, []);

  const setPhotoFeedback = useCallback((message: string) => {
    setPhotoMsg(message);
    if (photoMsgTimeoutRef.current) {
      window.clearTimeout(photoMsgTimeoutRef.current);
    }
    if (!message) return;
    photoMsgTimeoutRef.current = window.setTimeout(() => setPhotoMsg(''), 3000);
  }, []);

  const refreshHealthStatus = useCallback(async () => {
    const nextStatus = await getNativeHealthStatus();
    setHealthRuntime(nextStatus);
    return nextStatus;
  }, []);

  useEffect(() => {
    void refreshHealthStatus();
  }, [refreshHealthStatus]);

  const applyBillingStatus = useCallback((status: NativeBillingStatus, fallbackMessage = '') => {
    setBillingRuntime(status);

    if (status.message || fallbackMessage) {
      setBillingFeedback(status.message || fallbackMessage);
    }
  }, [setBillingFeedback]);

  const refreshBillingStatus = useCallback(async (feedbackMessage = '') => {
    const status = await getNativeBillingStatus(VELA_PREMIUM_PRODUCT_ID);
    applyBillingStatus(status, feedbackMessage);
    return status;
  }, [applyBillingStatus]);

  useEffect(() => {
    if (!appState?.setupComplete) return;
    void refreshBillingStatus();
  }, [appState?.setupComplete, refreshBillingStatus]);

  const updateHealthSyncSetting = useCallback((key: 'autoSyncOnOpen', value: boolean) => {
    patchState((current) => ({
      ...current,
      healthSync: {
        ...current.healthSync,
        [key]: value,
      },
    }));
  }, [patchState]);

  const applyHealthSnapshot = useCallback((snapshot: HealthSyncSnapshot, requestStamp?: null | string) => {
    const normalizedSnapshot: HealthSyncSnapshot = {
      ...snapshot,
      steps: Math.max(0, Math.round(snapshot.steps)),
      sleepHours: Number(Math.max(0, snapshot.sleepHours).toFixed(1)),
      workoutMinutes: Math.max(0, Math.round(snapshot.workoutMinutes)),
      activeEnergyKcal: Math.max(0, Math.round(snapshot.activeEnergyKcal)),
      basalEnergyKcal: Math.max(0, Math.round(snapshot.basalEnergyKcal)),
      bodyMassKg: snapshot.bodyMassKg === null ? null : Number(Math.max(0, snapshot.bodyMassKg).toFixed(1)),
      averageHeartRate: snapshot.averageHeartRate === null ? null : Math.max(0, Math.round(snapshot.averageHeartRate)),
      restingHeartRate: snapshot.restingHeartRate === null ? null : Math.max(0, Math.round(snapshot.restingHeartRate)),
      sourceNames: Array.from(new Set(snapshot.sourceNames.filter((entry) => entry.trim()))),
    };

    patchState((current) => {
      const currentEntry = normalizeEntry(current.entries[normalizedSnapshot.dateKey] ?? DEFAULT_ENTRY);
      const nextEntry = normalizeEntry({
        ...currentEntry,
        steps: normalizedSnapshot.steps > 0 ? normalizedSnapshot.steps : currentEntry.steps,
        sleep: normalizedSnapshot.sleepHours > 0 ? Math.round(normalizedSnapshot.sleepHours * 2) / 2 : currentEntry.sleep,
        workout: normalizedSnapshot.workoutMinutes > 0 ? normalizedSnapshot.workoutMinutes : currentEntry.workout,
        weightKg: normalizedSnapshot.bodyMassKg && normalizedSnapshot.bodyMassKg > 0 ? normalizedSnapshot.bodyMassKg : currentEntry.weightKg,
        health: normalizedSnapshot,
      });

      return applyStepRecordState({
        ...current,
        setupComplete: current.setupComplete,
        profile: normalizedSnapshot.bodyMassKg && normalizedSnapshot.bodyMassKg > 0 && normalizedSnapshot.dateKey === REAL_TODAY
          ? {
              ...current.profile,
              energy: {
                ...current.profile.energy,
                weightKg: normalizedSnapshot.bodyMassKg,
              },
            }
          : current.profile,
        healthSync: {
          ...current.healthSync,
          enabled: true,
          lastRequestedAt: requestStamp ?? current.healthSync.lastRequestedAt,
          lastSyncAt: normalizedSnapshot.syncedAt,
          lastError: '',
          latestSnapshot: normalizedSnapshot,
        },
      }, normalizedSnapshot.dateKey, nextEntry);
    });

    return normalizedSnapshot;
  }, [REAL_TODAY, patchState]);

  const syncAppleHealthDates = useCallback(async (dateKeys: string[], requestStamp?: null | string) => {
    const appliedSnapshots: HealthSyncSnapshot[] = [];

    for (const dateKey of dateKeys) {
      const snapshot = await syncNativeHealthDate(dateKey);
      appliedSnapshots.push(applyHealthSnapshot(snapshot, requestStamp));
    }

    return appliedSnapshots;
  }, [applyHealthSnapshot]);

  const connectAppleHealth = useCallback(async () => {
    setHealthBusy(true);
    try {
      const status = await requestNativeHealthPermissions();
      setHealthRuntime(status);
      const requestedAt = status.permissionRequestedAt ?? new Date().toISOString();

      patchState((current) => ({
        ...current,
        healthSync: {
          ...current.healthSync,
          enabled: true,
          lastRequestedAt: requestedAt,
          lastError: '',
        },
      }));

      const syncedSnapshots = await syncAppleHealthDates(getRecentHealthDateKeys(REAL_TODAY, 7), requestedAt);
      await refreshHealthStatus();

      const todaySnapshot = syncedSnapshots.find((snapshot) => snapshot.dateKey === REAL_TODAY) ?? syncedSnapshots[syncedSnapshots.length - 1];
      const syncedDays = syncedSnapshots.filter((snapshot) =>
        snapshot.steps > 0 ||
        snapshot.sleepHours > 0 ||
        snapshot.workoutMinutes > 0 ||
        snapshot.activeEnergyKcal > 0 ||
        snapshot.basalEnergyKcal > 0,
      ).length;
      const feedbackLanguage = appState?.preferences.language ?? DEFAULT_PREFERENCES.language;

      setHealthFeedback(
        feedbackLanguage === 'th'
          ? `เชื่อมต่อแล้ว และดึงข้อมูล Health ${syncedDays || syncedSnapshots.length} วันเข้าเป้าหมาย คะแนน สรุป และ TDEE แล้ว${todaySnapshot ? ` วันนี้ ${todaySnapshot.steps.toLocaleString()} ก้าว` : ''}`
          : `Connected and imported ${syncedDays || syncedSnapshots.length} Health days into goals, score, stats, and TDEE${todaySnapshot ? ` (${todaySnapshot.steps.toLocaleString()} steps today)` : ''}.`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not connect Apple Health right now.';
      patchState((current) => ({
        ...current,
        healthSync: {
          ...current.healthSync,
          lastError: message,
        },
      }));
      setHealthFeedback(message);
    } finally {
      setHealthBusy(false);
    }
  }, [REAL_TODAY, appState?.preferences.language, patchState, refreshHealthStatus, setHealthFeedback, syncAppleHealthDates]);

  const syncAppleHealthToday = useCallback(async () => {
    setHealthBusy(true);
    try {
      const snapshot = await syncNativeHealthDate(REAL_TODAY);
      const appliedSnapshot = applyHealthSnapshot(snapshot);
      await refreshHealthStatus();

      const summaryBits = [
        appliedSnapshot.steps > 0 ? `${appliedSnapshot.steps.toLocaleString()} steps` : '',
        appliedSnapshot.sleepHours > 0 ? `${appliedSnapshot.sleepHours.toFixed(1)}h sleep` : '',
        appliedSnapshot.workoutMinutes > 0 ? `${appliedSnapshot.workoutMinutes} min workout` : '',
        appliedSnapshot.activeEnergyKcal > 0 ? `${appliedSnapshot.activeEnergyKcal.toLocaleString()} kcal active` : '',
      ].filter(Boolean);
      const feedbackLanguage = appState?.preferences.language ?? DEFAULT_PREFERENCES.language;

      setHealthFeedback(
        feedbackLanguage === 'th'
          ? summaryBits.length > 0
            ? `ซิงก์วันนี้แล้ว ข้อมูลถูกใส่ในเป้าหมาย คะแนน สรุป และ TDEE: ${summaryBits.join(' • ')}`
            : 'เชื่อมต่อ Apple Health แล้ว แต่วันนี้ยังไม่มีข้อมูลใหม่'
          : summaryBits.length > 0
            ? `Synced today into goals, score, stats, and TDEE: ${summaryBits.join(' • ')}`
            : 'Apple Health is connected, but there is no new data for today yet.',
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not sync Apple Health right now.';
      patchState((current) => ({
        ...current,
        healthSync: {
          ...current.healthSync,
          lastError: message,
        },
      }));
      setHealthFeedback(message);
    } finally {
      setHealthBusy(false);
    }
  }, [REAL_TODAY, appState?.preferences.language, applyHealthSnapshot, patchState, refreshHealthStatus, setHealthFeedback]);

  const history = appState?.entries ?? {};
  const friends = appState?.friends ?? [];
  const myCode = appState?.playerCode ?? '------';
  const user = appState?.user;
  const preferences = appState?.preferences ?? DEFAULT_PREFERENCES;
  const language = preferences.language;
  const copy = UI_COPY[language];
  const moodCopy = MOOD_COPY[language];
  const petStatusCopy = PET_STATUS_COPY[language];
  const rankTitles = P_RANKS_BY_LANGUAGE[language];
  const metricLabels = METRIC_LABELS_BY_LANGUAGE[language];
  const metricUnits = METRIC_UNITS_BY_LANGUAGE[language];
  const mealLabels = MEAL_LABELS_BY_LANGUAGE[language];
  const quickPresetCopy = QUICK_PRESET_COPY[language];
  const foodPresetCopy = FOOD_PRESET_COPY[language];
  const activityLabels = ACTIVITY_LABELS_BY_LANGUAGE[language];
  const energyGoalLabels = ENERGY_GOAL_LABELS_BY_LANGUAGE[language];
  const sexLabels = SEX_LABELS_BY_LANGUAGE[language];
  const goals = appState?.profile.goals ?? DEFAULT_GOALS;
  const energyProfile = normalizeEnergyProfile(appState?.profile.energy);
  const normalizedOnboardingEnergy = normalizeEnergyProfile(onboardingEnergyProfile);
  const onboardingSelectedPlan = STARTER_PLANS.find((plan) => plan.id === starterPlan) ?? STARTER_PLANS[0];
  const onboardingEnergySummary = getEnergySummary(DEFAULT_ENTRY, normalizedOnboardingEnergy, onboardingSelectedPlan.goals);
  const healthSyncState = appState?.healthSync ?? {
    enabled: false,
    autoSyncOnOpen: true,
    lastRequestedAt: '',
    lastSyncAt: '',
    lastError: '',
    latestSnapshot: null,
  };
  const fitnessLockedMetricLabel = 'Fitness';
  const isFitnessMetricLocked = useCallback((metric: MetricId) => metric === 'steps' || metric === 'workout', []);
  const profileName = appState?.profile.name?.trim() || 'Vela';
  const profilePhoto = appState?.profile.profilePhoto ?? null;
  const memberSinceLabel = user?.joinedAt
    ? new Date(user.joinedAt).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })
    : '-';

  // ── Computed values ──
  const todayEntry = normalizeEntry(history[REAL_TODAY]);
  const todayMood = getPetMood(todayEntry.mood);
  const selectedEntry = normalizeEntry(history[currentDate]);
  const D = toDisplayDayData(selectedEntry);
  const selectedEnergy = getEnergySummary(selectedEntry, energyProfile, goals);
  const todayEnergy = getEnergySummary(todayEntry, energyProfile, goals);
  const selectedHasLoggedFood = selectedEntry.meals.length > 0;
  const todayHasLoggedFood = todayEntry.meals.length > 0;
  const finalizedHistory = Object.fromEntries(
    Object.entries(history).filter(([dateKey]) => dateKey < REAL_TODAY),
  );
  const selectedEnergySourceLabel =
    selectedEnergy.source === 'Known TDEE'
      ? language === 'th' ? 'TDEE ที่กรอกเอง' : 'Known TDEE'
      : selectedEnergy.source === 'Vela estimate'
      ? language === 'th' ? 'Vela คำนวณให้' : 'Vela estimate'
      : selectedEnergy.source;
  const lifetimeStats = getLifetimeStats(history, goals);
  const selectedFoodTotals = getFoodTotals(selectedEntry);
  const selectedWeightKg = selectedEntry.weightKg ?? energyProfile.weightKg;
  const latestLoggedWeight = Object.entries(history)
    .filter(([dateKey, entry]) => dateKey <= currentDate && normalizeEntry(entry).weightKg !== null)
    .sort(([a], [b]) => b.localeCompare(a))[0] ?? null;
  const latestLoggedWeightEntry = latestLoggedWeight ? normalizeEntry(latestLoggedWeight[1]) : null;
  const previousLoggedWeight = Object.entries(history)
    .filter(([dateKey, entry]) => dateKey < currentDate && normalizeEntry(entry).weightKg !== null)
    .sort(([a], [b]) => b.localeCompare(a))[0] ?? null;
  const previousLoggedWeightEntry = previousLoggedWeight ? normalizeEntry(previousLoggedWeight[1]) : null;
  const foodFavorites = appState?.profile.foodFavorites ?? [];
  const performanceRecords = appState?.records ?? DEFAULT_PERFORMANCE_RECORDS;
  const finalizedStepRecordExp = getStepRecordBonusTotal(performanceRecords, (dateKey) => dateKey < REAL_TODAY);
  const todayStepRecordBonus = performanceRecords.stepBonuses[REAL_TODAY]?.bonusExp ?? 0;
  const selectedStepRecordBonus = performanceRecords.stepBonuses[currentDate] ?? null;
  const selectedBestBefore = getBestStepsBefore(history, currentDate);
  const stepsUntilRecord = Math.max(0, selectedBestBefore.steps + 1 - selectedEntry.steps);
  const selectedCaloriesLabel = selectedEnergy.caloriesInEstimated
    ? `${selectedEnergy.caloriesIn.toLocaleString()} kcal`
    : selectedEnergy.caloriesIn > 0
    ? `${selectedEnergy.caloriesIn.toLocaleString()} kcal`
    : language === 'th' ? 'ยังไม่มีแคลอรี' : 'No calories yet';
  const selectedFoodEstimateWarning = selectedEnergy.caloriesInEstimated
    ? `${copy.home.foodEstimateWarning} (${sexLabels[energyProfile.sex]} ${selectedEnergy.estimatedFoodCalories.toLocaleString()} kcal)`
    : '';
  const selectedExerciseCaloriesLabel = `${selectedEnergy.activeEnergyKcal.toLocaleString()} kcal`;
  const selectedCaloriesRemaining = selectedEnergy.tdee - selectedEnergy.caloriesIn;
  const selectedCaloriesRemainingLabel = selectedCaloriesRemaining >= 0
    ? `${selectedCaloriesRemaining.toLocaleString()} kcal`
    : language === 'th'
      ? `เกิน ${Math.abs(selectedCaloriesRemaining).toLocaleString()} kcal`
      : `${Math.abs(selectedCaloriesRemaining).toLocaleString()} kcal over`;
  const selectedUsedCaloriesHelper =
    selectedEnergy.source === 'Apple Health'
      ? copy.home.caloriesUsedSourceApple
      : selectedEnergy.source === 'Known TDEE'
      ? copy.home.caloriesUsedSourceManual
      : copy.home.caloriesUsedSourceEstimate;
  const selectedRemainingTdeeHelper = `TDEE ${selectedEnergy.tdee.toLocaleString()} kcal · ${selectedUsedCaloriesHelper}`;
  const selectedRemainingTdeeCompactHelper = `TDEE ${selectedEnergy.tdee.toLocaleString()} kcal`;
  const finalizedStats = getLifetimeStats(finalizedHistory, goals);
  const todayPendingExp = getDailyScore(todayEntry, goals) + todayStepRecordBonus;
  const monthlyBaseExp = getMonthlyTotalScore(finalizedHistory, goals, REAL_TODAY) + getStepRecordBonusTotal(performanceRecords, (dateKey) => {
    const [year, month] = dateKey.split('-').map(Number);
    const realToday = new Date();
    return dateKey < REAL_TODAY && year === realToday.getFullYear() && month === realToday.getMonth() + 1;
  });
  const T = finalizedStats.totalScore + finalizedStepRecordExp + localLevelBonus;
  const L = getLevel(T);
  const playerRank = getPlayerRank(L, language);
  const cloudStatus = getVelaCloudStatus();
  const cloudCanAuth = cloudStatus.configured && cloudAuthChecked && cloudAuthReady;
  const cloudBadgeLabel = !cloudStatus.configured
    ? copy.profile.cloudNotConfigured
    : cloudAuthChecked && !cloudAuthReady
    ? language === 'th' ? 'ตั้งค่าบัญชีไม่ถูกต้อง' : 'Account setup issue'
    : !cloudAuthChecked
    ? language === 'th' ? 'กำลังตรวจบัญชี...' : 'Checking account...'
    : cloudSession
    ? copy.profile.cloudConnected
    : copy.profile.cloudDisconnected;
  const cloudLastSyncLabel = cloudLastSync
    ? new Date(cloudLastSync).toLocaleString(language === 'th' ? 'th-TH' : 'en-US', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : copy.profile.neverSynced;
  const cloudMsgIsError = Boolean(cloudMsg) && !/(sent|synced|connected|loaded|ส่ง|ซิงก์|เชื่อมต่อ|ดึง)/i.test(cloudMsg);

  useEffect(() => {
    let cancelled = false;

    if (!cloudStatus.configured) {
      setCloudAuthChecked(true);
      setCloudAuthReady(false);
      setCloudAuthProblem(copy.profile.cloudNotConfigured);
      return;
    }

    setCloudAuthChecked(false);
    setCloudAuthReady(false);
    setCloudAuthProblem('');

    void checkVelaCloudAuthReady().then((result) => {
      if (cancelled) return;
      setCloudAuthChecked(true);
      setCloudAuthReady(result.ok);
      setCloudAuthProblem(result.ok ? '' : result.message);
    });

    return () => {
      cancelled = true;
    };
  }, [cloudStatus.configured, copy.profile.cloudNotConfigured]);

  const rankIdx = Math.min(4, Math.floor((L - 1) / 5));
  const rankTitle = rankTitles[rankIdx];
  const D_TOTAL = calcTotal(selectedEntry, goals);
  const todayScore = calcTotal(todayEntry, goals);
  const expNeed = Math.max(0, (L * 120) - T);
  const rankPct = Math.min((T - ((L - 1) * 120)) / 120 * 100, 100);
  const isFuture = currentDate > REAL_TODAY;
  const isPast = currentDate < REAL_TODAY;
  const selectedDateLabel = currentDate === REAL_TODAY ? (language === 'th' ? 'วันนี้' : 'today') : formatAppDateLabel(currentDate, language);
  const previousDateKey = shiftDateKey(currentDate, -1);
  const previousEntry = normalizeEntry(history[previousDateKey]);
  const previousPhotoEntry = Object.keys(history)
    .filter((dateKey) => dateKey < currentDate)
    .sort((a, b) => b.localeCompare(a))
    .map((dateKey) => ({ dateKey, photo: normalizeEntry(history[dateKey]).progressPhoto }))
    .find((item) => item.photo);
  const previousProgressPhoto = previousPhotoEntry?.photo ?? null;
  const previousPhotoLabel = previousPhotoEntry ? formatAppShortDateLabel(previousPhotoEntry.dateKey, language) : '';
  const healthSnapshot = healthSyncState.latestSnapshot;
  const selectedHealthSnapshot = selectedEntry.health;
  const healthPreviewSnapshot = selectedHealthSnapshot ?? healthSnapshot;
  const healthStatusLabel = !healthRuntime.available
    ? 'Web Preview'
    : healthPreviewSnapshot
    ? 'Connected'
    : healthSyncState.lastRequestedAt
    ? 'Ready to Sync'
    : 'iPhone Only';
  const healthHelper = !healthRuntime.available
    ? 'Apple Watch data comes through Apple Health in the iPhone app. This browser preview cannot read HealthKit directly.'
    : healthPreviewSnapshot
    ? 'Steps, sleep, workout time, active energy, resting energy, and heart-rate summaries can flow into Vela from Apple Health.'
    : 'Connect Apple Health once, then Vela can pull data that Apple Watch syncs into your iPhone Health app.';
  const healthLastSyncLabel = healthSyncState.lastSyncAt
    ? new Date(healthSyncState.lastSyncAt).toLocaleString('th-TH', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Not yet';
  const healthRequestedLabel = healthSyncState.lastRequestedAt
    ? new Date(healthSyncState.lastRequestedAt).toLocaleDateString('th-TH', {
        day: 'numeric',
        month: 'short',
      })
    : 'Never';
  const healthSourceLabel = selectedHealthSnapshot?.sourceNames.length
    ? selectedHealthSnapshot.sourceNames.slice(0, 2).join(', ')
    : healthSnapshot?.sourceNames.length
    ? healthSnapshot.sourceNames.slice(0, 2).join(', ')
    : 'Apple Health';
  const calorieDeltaLabel =
    selectedEnergy.balance === 0
      ? language === 'th' ? 'ตรงเป้า' : 'On target'
      : selectedEnergy.balance > 0
      ? `+${selectedEnergy.balance.toLocaleString()}`
      : selectedEnergy.balance.toLocaleString();
  const nativeRemindersReady = nativeReminderStatus.available && canScheduleNativeReminders(nativeReminderStatus.status);
  const reminderHelperText = nativeReminderStatus.available
    ? nativeRemindersReady
      ? (language === 'th' ? 'เปิดแจ้งเตือนแล้ว Vela จะเตือนรายวันได้แม้ไม่ได้เปิดแอป' : 'Alerts are on. Vela can remind you even when the app is not on screen.')
      : nativeReminderStatus.status === 'denied'
      ? (language === 'th' ? 'การแจ้งเตือนถูกบล็อกในการตั้งค่า แต่การเตือนในแอปยังทำงานเมื่อเปิด Vela' : 'Alerts are blocked in system settings, but in-app reminders still work while Vela is open.')
      : (language === 'th' ? 'เปิดการแจ้งเตือนเพื่อรับการเตือนรายวัน' : 'Turn on alerts for daily reminders.')
    : notificationState === 'granted'
    ? (language === 'th' ? 'เปิดแจ้งเตือนสำหรับเครื่องนี้แล้ว' : 'Alerts are on for this device.')
    : notificationState === 'denied'
    ? (language === 'th' ? 'การแจ้งเตือนถูกบล็อก แต่การเตือนในแอปยังคงทำงานเมื่อเปิด Vela' : 'Alerts are blocked, but reminders still appear in-app while Vela is open.')
    : notificationState === 'unsupported'
    ? (language === 'th' ? 'เครื่องนี้รองรับเฉพาะการเตือนในแอป' : 'This device supports in-app reminders only.')
    : (language === 'th' ? 'เปิดการแจ้งเตือนเพื่อรับเตือนตามเวลา' : 'Turn on alerts for timed reminders.');
  const reminderButtonLabel = nativeReminderStatus.available
    ? nativeRemindersReady
      ? 'Alerts On'
      : nativeReminderStatus.status === 'denied'
      ? 'Blocked'
      : 'Enable Alerts'
    : notificationState === 'granted'
    ? 'Alerts On'
    : notificationState === 'denied'
    ? 'Blocked'
    : notificationState === 'unsupported'
    ? 'In-App Only'
    : 'Enable Alerts';
  const reminderButtonDisabled = nativeReminderStatus.available
    ? nativeRemindersReady || nativeReminderStatus.status === 'denied'
    : notificationState === 'granted' || notificationState === 'unsupported' || notificationState === 'denied';

  useEffect(() => {
    if (!appState) return;
    if (!appState.setupComplete) return;
    if (!cloudSessionLoaded) return;
    if (!guestMode && (!cloudSession || !cloudBootstrapped)) return;
    if (!healthRuntime.available || healthBusy || healthAutoPermissionRef.current) return;
    if (healthSyncState.lastRequestedAt || healthSyncState.enabled) return;

    healthAutoPermissionRef.current = true;
    void connectAppleHealth().catch(() => {
      healthAutoPermissionRef.current = false;
    });
  }, [
    appState,
    cloudBootstrapped,
    cloudSession,
    cloudSessionLoaded,
    connectAppleHealth,
    guestMode,
    healthBusy,
    healthRuntime.available,
    healthSyncState.enabled,
    healthSyncState.lastRequestedAt,
  ]);

  const subscription = appState?.subscription ?? DEFAULT_SUBSCRIPTION;
  const subscriptionStatus = getSubscriptionDisplayStatus(subscription);
  const subscriptionIsPremium = isPremiumEntitled(subscription);
  const subscriptionBadge = subscriptionIsPremium ? copy.settings.billingBadgePremium : copy.settings.billingBadgeFree;
  const subscriptionStatusLabel = {
    free: copy.settings.billingFree,
    trial: copy.settings.billingTrial,
    active: copy.settings.billingActive,
    expired: copy.settings.billingExpired,
    billing_retry: copy.settings.billingRetry,
    revoked: copy.settings.billingRevoked,
    unknown: copy.settings.billingUnknown,
  }[subscriptionStatus];
    const configuredMonthlyPriceLabel =
      language === 'th'
        ? `${VELA_PREMIUM_MONTHLY_PRICE_THB} บาท/เดือน`
        : `${VELA_PREMIUM_MONTHLY_PRICE_THB} THB/month`;
    const subscriptionPriceLabel = billingRuntime?.displayPrice || configuredMonthlyPriceLabel;
  const subscriptionTrialEndsLabel = formatSubscriptionDate(subscription.trialEndsAt, language);
  const subscriptionRenewsLabel = formatSubscriptionDate(subscription.renewsAt || subscription.currentPeriodEndsAt, language);

  const startMonthlySubscription = useCallback(async () => {
    setBillingBusy(true);
    try {
      if (!cloudSession) {
        throw new Error(language === 'th' ? 'ล็อกอินก่อนสมัคร Premium' : 'Sign in before subscribing to Premium.');
      }
      const session = await getValidVelaCloudSession(cloudSession);
      setCloudSession(session);
      saveVelaCloudSession(session);

      const status = await purchaseNativeMonthly(VELA_PREMIUM_PRODUCT_ID, session.userId);
      setBillingRuntime(status);
      if (!status.signedTransactionJws) {
        setBillingFeedback(status.message || copy.settings.billingNativeOnly);
        return;
      }

      const serverSubscription = await verifyVelaAppleSubscription(session, status.signedTransactionJws);
      patchState((current) => ({
        ...current,
        user: {
          ...current.user,
          id: session.userId,
          email: session.email || current.user.email,
          mode: 'cloud',
        },
        subscription: serverSubscription,
      }));
      setBillingFeedback(copy.settings.billingActive);
    } catch (error) {
      setBillingFeedback(error instanceof Error ? error.message : copy.settings.billingNativeOnly);
    } finally {
      setBillingBusy(false);
    }
  }, [cloudSession, copy.settings.billingActive, copy.settings.billingNativeOnly, language, patchState, setBillingFeedback]);

  const restoreSubscription = useCallback(async () => {
    setBillingBusy(true);
    try {
      if (!cloudSession) {
        throw new Error(language === 'th' ? 'ล็อกอินก่อนกู้คืน Premium' : 'Sign in before restoring Premium.');
      }
      const session = await getValidVelaCloudSession(cloudSession);
      setCloudSession(session);
      saveVelaCloudSession(session);

      const status = await restoreNativePurchases(VELA_PREMIUM_PRODUCT_ID);
      setBillingRuntime(status);
      if (!status.signedTransactionJws) {
        setBillingFeedback(status.message || copy.settings.billingNativeOnly);
        return;
      }

      const serverSubscription = await verifyVelaAppleSubscription(session, status.signedTransactionJws);
      patchState((current) => ({
        ...current,
        user: {
          ...current.user,
          id: session.userId,
          email: session.email || current.user.email,
          mode: 'cloud',
        },
        subscription: serverSubscription,
      }));
      setBillingFeedback(copy.settings.billingRestored);
    } catch (error) {
      setBillingFeedback(error instanceof Error ? error.message : copy.settings.billingNativeOnly);
    } finally {
      setBillingBusy(false);
    }
  }, [cloudSession, copy.settings.billingNativeOnly, copy.settings.billingRestored, language, patchState, setBillingFeedback]);

  // Heart fill progress
  const heartFillPct = Math.min(D_TOTAL / 100, 1);
  const heartFillY = 86 - (86 * heartFillPct);

  // Pet status
  const petStatus = D_TOTAL === 0 ? petStatusCopy.resting : D_TOTAL >= 80 ? petStatusCopy.energized : petStatusCopy.awake;
  const petStatusStyle: React.CSSProperties =
    D_TOTAL === 0
      ? { color: '#888', borderColor: '#444', background: 'rgba(0,0,0,0.2)' }
      : D_TOTAL >= 80
      ? { color: 'var(--orn)', borderColor: 'rgba(255,107,0,0.3)', background: 'rgba(255,107,0,0.15)' }
      : { color: '#FFF', borderColor: 'rgba(255,255,255,0.3)', background: 'rgba(255,255,255,0.05)' };
  const petAnimClass =
    preferences.reduceMotion
      ? 'pet-heart-container'
      : D_TOTAL === 0
      ? 'pet-heart-container pulse-heart hungry'
      : D_TOTAL >= 80
      ? 'pet-heart-container pulse-heart hyper'
      : 'pet-heart-container pulse-heart';
  const equippedDecoration = appState?.profile.equippedDecoration
    ? HEART_DECORATIONS.find((decoration) => decoration.id === appState.profile.equippedDecoration)
    : undefined;
  const activeHeartStops = equippedDecoration?.heartStops ?? DEFAULT_HEART_SKIN_STOPS;
  const activeHeartStroke = equippedDecoration?.heartStroke ?? 'rgba(255,107,0,0.15)';
  const activeHeartGlow = equippedDecoration?.heartGlow ?? equippedDecoration?.accent ?? '#FF6B00';
  const moodSkinStyle = {
    '--mood-skin-accent': activeHeartGlow,
    '--mood-skin-soft': hexToRgba(activeHeartGlow, 0.14),
    '--mood-skin-ring': hexToRgba(activeHeartGlow, 0.22),
    '--mood-skin-shadow': hexToRgba(activeHeartGlow, 0.26),
  } as CSSProperties;

  const currentStreak = getCurrentStreak(history, goals, REAL_TODAY);
  const hasAppState = Boolean(appState);

  useEffect(() => {
    if (!hasAppState) return;

    let active = true;
    let handle: { remove: () => Promise<void> } | null = null;

    void addNativeWatchWaterListener((event) => {
      const rawAmount = Number(event.amount);
      const amount = Number.isFinite(rawAmount) ? rawAmount : 1;
      const rawWater = Number(event.water);

      if (amount <= 0) return;

      patchState((current) => {
        const entry = normalizeEntry(current.entries[REAL_TODAY] ?? DEFAULT_ENTRY);
        const waterFromWatch = Number.isFinite(rawWater) ? Math.max(entry.water, rawWater) : entry.water + amount;
        const nextWater = Math.min(99, Math.max(0, waterFromWatch));

        return {
          ...current,
          setupComplete: true,
          entries: {
            ...current.entries,
            [REAL_TODAY]: normalizeEntry({
              ...entry,
              water: nextWater,
            }),
          },
        };
      });
    }).then((listenerHandle) => {
      if (!listenerHandle) return;

      if (!active) {
        void listenerHandle.remove();
        return;
      }

      handle = listenerHandle;
    });

    return () => {
      active = false;
      if (handle) {
        void handle.remove();
      }
    };
  }, [REAL_TODAY, hasAppState, patchState]);

  useEffect(() => {
    if (!appState) return;

    void syncNativeWatchSnapshot({
      name: profileName,
      level: L,
      exp: T,
      score: todayScore,
      mood: todayMood,
      streak: currentStreak,
      steps: todayEntry.steps ?? 0,
      water: todayEntry.water ?? 0,
      sleepHours: todayEntry.sleep ?? 0,
      workoutMinutes: todayEntry.workout ?? 0,
      activeEnergyKcal: todayEntry.health?.activeEnergyKcal ?? 0,
      updatedAt: new Date().toISOString(),
    });
  }, [
    appState,
    currentStreak,
    L,
    profileName,
    T,
    todayEntry.health?.activeEnergyKcal,
    todayEntry.sleep,
    todayEntry.steps,
    todayEntry.water,
    todayEntry.workout,
    todayMood,
    todayScore,
  ]);

  const bestStreak = getBestStreak(history, goals);
  const completionRate = getCompletionRate(history, goals);
  const canCopyPreviousDay = !isFuture && hasEntryContent(previousEntry);
  const todayDate = new Date();
  const todayWeekday = todayDate.getDay();
  const thisWeekStart = shiftDateKey(REAL_TODAY, -(preferences.weekStartsOn === 'mon' ? (todayWeekday + 6) % 7 : todayWeekday));
  const lastWeekEnd = shiftDateKey(thisWeekStart, -1);
  const lastWeekStart = shiftDateKey(lastWeekEnd, -6);
  const thisMonthStart = getDateKey(new Date(todayDate.getFullYear(), todayDate.getMonth(), 1));
  const calendarDayLabels = language === 'th'
    ? preferences.weekStartsOn === 'mon' ? TH_DAYS_MON : TH_DAYS
    : preferences.weekStartsOn === 'mon' ? EN_DAYS_MON : EN_DAYS;
  const weekSummary = getPeriodSummary(history, goals, thisWeekStart, REAL_TODAY);
  const lastWeekSummary = getPeriodSummary(history, goals, lastWeekStart, lastWeekEnd);
  const monthSummary = getPeriodSummary(history, goals, thisMonthStart, REAL_TODAY);
  const achievements = getAchievements(history, goals, REAL_TODAY);

  useEffect(() => {
    if (!appState?.setupComplete) return;
    if (!cloudSessionLoaded || (cloudSession && !cloudBootstrapped)) return;

    const summaryDateKey = shiftDateKey(REAL_TODAY, -1);
    const identity = getDailySummaryIdentity(appState);
    if (hasSeenDailyExpSummary(identity, summaryDateKey)) return;

    const summaryEntry = normalizeEntry(history[summaryDateKey]);
    if (!hasEntryContent(summaryEntry)) {
      rememberDailyExpSummary(identity, summaryDateKey);
      return;
    }

    const historyBeforeSummaryDate = Object.fromEntries(
      Object.entries(history).filter(([dateKey]) => dateKey < summaryDateKey),
    );
    const expBefore = getLifetimeStats(historyBeforeSummaryDate, goals).totalScore
      + getStepRecordBonusTotal(performanceRecords, (dateKey) => dateKey < summaryDateKey)
      + localLevelBonus;
    const exp = getDailyScore(summaryEntry, goals) + (performanceRecords.stepBonuses[summaryDateKey]?.bonusExp ?? 0);
    const levelBefore = getLevel(expBefore);
    const levelAfter = getLevel(expBefore + exp);
    const rankIndex = Math.min(4, Math.floor((levelAfter - 1) / 5));

    setDailyExpSummary({
      dateKey: summaryDateKey,
      exp,
      levelBefore,
      levelAfter,
      rank: rankTitles[rankIndex],
    });
    rememberDailyExpSummary(identity, summaryDateKey);
  }, [
    REAL_TODAY,
    appState,
    cloudBootstrapped,
    cloudSession,
    cloudSessionLoaded,
    goals,
    history,
    localLevelBonus,
    performanceRecords,
    rankTitles,
  ]);

  const strongestWindow = monthSummary.goalDays > weekSummary.goalDays ? copy.stats.thisMonth : copy.stats.thisWeek;
  const weeklyScoreDelta = weekSummary.averageScore - lastWeekSummary.averageScore;
  const weeklyGoalDelta = weekSummary.goalDays - lastWeekSummary.goalDays;
  const weeklyReview =
    language === 'th'
    ? weekSummary.activeDays === 0
      ? {
          title: 'สรุปรายสัปดาห์',
          headline: 'เริ่มบันทึกอีกสักไม่กี่วันก่อน',
          body: 'พอสัปดาห์นี้มีข้อมูลมากขึ้น Vela จะเริ่มเทียบจังหวะและบอกสิ่งที่กำลังดีขึ้นให้ได้',
          action: 'เริ่มง่ายสุดคืนนี้: เติมน้ำและการนอนก่อน',
          accent: 'rgba(255,255,255,0.72)',
        }
      : lastWeekSummary.activeDays === 0
      ? {
          title: 'สรุปรายสัปดาห์',
          headline: 'แพตเทิร์นแรกของคุณกำลังก่อตัว',
          body: `สัปดาห์นี้เฉลี่ย ${weekSummary.averageScore}/100 และมี ${weekSummary.goalDays} ${copy.score.strongDays} แล้ว`,
          action:
            weekSummary.weakestMetricRate < 70
              ? `พรุ่งนี้ลองดัน ${metricLabels[weekSummary.weakestMetric]} ให้ใกล้เป้าขึ้นอีกนิด`
              : 'รักษารูทีนเดิมอีกวันเพื่อให้จังหวะนิ่งขึ้น',
          accent: 'var(--orn)',
        }
      : weeklyScoreDelta >= 6
      ? {
          title: 'สรุปรายสัปดาห์',
          headline: `ดีขึ้น ${weeklyScoreDelta} คะแนนจากสัปดาห์ก่อน`,
          body: `สัปดาห์นี้มี ${weekSummary.goalDays} ${copy.score.strongDays} เทียบกับสัปดาห์ก่อน ${lastWeekSummary.goalDays}`,
          action:
            weekSummary.weakestMetricRate < 100
              ? `โอกาสโตต่อ: รักษา ${metricLabels[weekSummary.weakestMetric]} ให้ดีขึ้น`
              : 'ทุกด้านกำลังลงตัว พรุ่งนี้รักษาความสมดุลไว้ต่อ',
          accent: 'var(--orn)',
        }
      : weeklyScoreDelta <= -6
      ? {
          title: 'สรุปรายสัปดาห์',
          headline: `ลดลง ${Math.abs(weeklyScoreDelta)} คะแนนจากสัปดาห์ก่อน`,
          body: `สัปดาห์นี้มี ${weekSummary.goalDays} ${copy.score.strongDays} จากสัปดาห์ก่อน ${lastWeekSummary.goalDays}`,
          action:
            weekSummary.weakestMetricRate < 70
              ? `จุดฟื้นตัวก่อน: เติม ${metricLabels[weekSummary.weakestMetric]}`
              : 'พรุ่งนี้โฟกัสน้ำกับการนอนให้เสถียรขึ้น คะแนนจะค่อย ๆ กลับมา',
          accent: '#FFB347',
        }
      : {
          title: 'สรุปรายสัปดาห์',
          headline: 'จังหวะยังค่อนข้างนิ่ง',
          body: `สัปดาห์นี้ ${weekSummary.averageScore}/100 เทียบกับสัปดาห์ก่อน ${lastWeekSummary.averageScore}/100 วันดีเปลี่ยนไป ${weeklyGoalDelta >= 0 ? '+' : ''}${weeklyGoalDelta}`,
          action:
            weekSummary.weakestMetricRate < 100
              ? `โฟกัสเบา ๆ: ${metricLabels[weekSummary.weakestMetric]} ยังมีพื้นที่ให้โต`
              : 'ความสม่ำเสมอกำลังทำงาน ลองทำให้ง่ายและทำซ้ำอีกสองวัน',
          accent: 'rgba(255,255,255,0.82)',
        }
    : weekSummary.activeDays === 0
      ? {
          title: 'Weekly Review',
          headline: 'Start logging a few days first',
          body: 'Once this week has a little activity, Vela will compare your rhythm and show what is improving.',
          action: 'Quickest start: log water and sleep tonight.',
          accent: 'rgba(255,255,255,0.72)',
        }
      : lastWeekSummary.activeDays === 0
      ? {
          title: 'Weekly Review',
          headline: 'Your first full pattern is forming',
          body: `This week is averaging ${weekSummary.averageScore}/100 with ${weekSummary.goalDays} strong days already recorded.`,
          action:
            weekSummary.weakestMetricRate < 70
              ? `Next lift: bring ${metricLabels[weekSummary.weakestMetric]} closer to target tomorrow.`
              : 'Keep the same routine one more day to lock in your pattern.',
          accent: 'var(--orn)',
        }
      : weeklyScoreDelta >= 6
      ? {
          title: 'Weekly Review',
          headline: `Up ${weeklyScoreDelta} points from last week`,
          body: `You logged ${weekSummary.goalDays} strong days this week versus ${lastWeekSummary.goalDays} last week.`,
          action:
            weekSummary.weakestMetricRate < 100
              ? `Best next gain: protect ${metricLabels[weekSummary.weakestMetric]}.`
              : 'Everything is landing well. Keep tomorrow balanced to extend the climb.',
          accent: 'var(--orn)',
        }
      : weeklyScoreDelta <= -6
      ? {
          title: 'Weekly Review',
          headline: `Down ${Math.abs(weeklyScoreDelta)} points from last week`,
          body: `This week has ${weekSummary.goalDays} strong days, compared with ${lastWeekSummary.goalDays} last week.`,
          action:
            weekSummary.weakestMetricRate < 70
              ? `Recovery move: top up ${metricLabels[weekSummary.weakestMetric]} first.`
              : 'A steadier water + sleep day tomorrow should bring the score back up.',
          accent: '#FFB347',
        }
      : {
          title: 'Weekly Review',
          headline: 'You held a steady rhythm',
          body: `${weekSummary.averageScore}/100 this week versus ${lastWeekSummary.averageScore}/100 last week. Strong days changed by ${weeklyGoalDelta >= 0 ? '+' : ''}${weeklyGoalDelta}.`,
          action:
            weekSummary.weakestMetricRate < 100
              ? `Gentle focus: ${metricLabels[weekSummary.weakestMetric]} has the most room to grow.`
              : 'Consistency is working. Keep the next two days simple and repeatable.',
          accent: 'rgba(255,255,255,0.82)',
        };
  const insightCards = language === 'th'
    ? [
        {
          label: 'สมดุล 7 วัน',
          value: `${weekSummary.averageScore}/100`,
          helper: weekSummary.activeDays ? `${weekSummary.goalDays} ${copy.score.strongDays} ในสัปดาห์ล่าสุด` : 'บันทึกอีกไม่กี่วันเพื่ออ่านแพตเทิร์น',
        },
        {
          label: 'วันที่ดีที่สุดล่าสุด',
          value: weekSummary.bestDayDate ? formatAppShortDateLabel(weekSummary.bestDayDate, language) : copy.stats.noData,
          helper: weekSummary.bestDayDate ? `${weekSummary.bestDayScore} คะแนนในวันที่ดีที่สุด` : 'วันที่แข็งแรงที่สุดจะแสดงตรงนี้',
        },
        {
          label: 'จังหวะเข้าเป้า',
          value: `${completionRate}%`,
          helper: completionRate ? `แรงส่งดีที่สุดมาจาก${strongestWindow}` : 'วันดีจะค่อย ๆ สะสมตรงนี้',
        },
        {
          label: 'พลังสตรีก',
          value: `${currentStreak} ${copy.score.days}`,
          helper: bestStreak > currentStreak ? `สตรีกดีที่สุด: ${bestStreak} ${copy.score.days}` : currentStreak ? 'พรุ่งนี้นิ่งต่ออีกวันเพื่อยืดสตรีก' : 'วันดีวันนี้คือจุดเริ่มสตรีกใหม่',
        },
      ]
    : [
        {
          label: '7-Day Balance',
          value: `${weekSummary.averageScore}/100`,
          helper: weekSummary.activeDays ? `${weekSummary.goalDays} strong days in your recent week` : 'Track a few days to unlock pattern reading',
        },
        {
          label: 'Best Recent Day',
          value: weekSummary.bestDayDate ? formatAppShortDateLabel(weekSummary.bestDayDate, language) : 'No data',
          helper: weekSummary.bestDayDate ? `${weekSummary.bestDayScore} score on your best day` : 'Your strongest day will appear here',
        },
        {
          label: 'Goal Rhythm',
          value: `${completionRate}%`,
          helper: completionRate ? `Best momentum is coming from ${strongestWindow}` : 'Strong days will stack up here',
        },
        {
          label: 'Streak Energy',
          value: `${currentStreak}d`,
          helper: bestStreak > currentStreak ? `Best streak so far: ${bestStreak} days` : currentStreak ? 'Keep tomorrow steady to extend it' : 'A strong day today starts a new streak',
        },
      ];
  const coachNote =
    language === 'th'
    ? weekSummary.activeDays < 3
      ? {
          title: 'ขอข้อมูลอีกนิด',
          body: 'บันทึกเพิ่มอีกสองสามวัน แล้ว Vela จะจับแพตเทิร์นให้ชัดขึ้น',
        }
      : weekSummary.weakestMetricRate < 70
      ? {
          title: `โฟกัส ${metricLabels[weekSummary.weakestMetric]}`,
          body: `ด้านนี้ยังตามหลังในสัปดาห์นี้ ถ้าพรุ่งนี้แตะ ${goals[weekSummary.weakestMetric].toLocaleString()} ${metricUnits[weekSummary.weakestMetric]} คะแนนจะขึ้นเร็วสุด`,
        }
      : currentStreak >= 3
      ? {
          title: `โมเมนตัม ${currentStreak} ${copy.score.days}`,
          body: 'กำลังต่อเนื่องดี รักษาน้ำกับการนอนให้เสถียรเพื่อปกป้องสตรีก',
        }
      : monthSummary.goalDays >= 5
      ? {
          title: 'เดือนนี้เริ่มนิ่งแล้ว',
          body: 'คุณมีวันดีหลายวันในเดือนนี้แล้ว เพิ่มอีกวันแบบสมดุลน่าจะดันค่าเฉลี่ยขึ้นได้',
        }
      : {
          title: 'นอน + น้ำ คือชัยชนะที่ง่ายสุด',
          body: 'สองอย่างนี้เข้าใกล้เป้าเมื่อไหร่ คะแนนรายวันมักจะขึ้นเร็วที่สุด',
        }
    : weekSummary.activeDays < 3
      ? {
          title: 'Need a little more data',
          body: 'Log a couple more days and Vela will spot clearer patterns for you.',
        }
      : weekSummary.weakestMetricRate < 70
      ? {
          title: `Focus on ${metricLabels[weekSummary.weakestMetric]}`,
          body: `That area lagged this week. Hitting ${goals[weekSummary.weakestMetric].toLocaleString()} ${metricUnits[weekSummary.weakestMetric]} tomorrow will lift your score fastest.`,
        }
      : currentStreak >= 3
      ? {
          title: `${currentStreak}-day momentum`,
          body: 'You are on a strong run. Keep water and sleep steady to protect the streak.',
        }
      : monthSummary.goalDays >= 5
      ? {
          title: 'Your month is stabilizing',
          body: 'You already have several strong days this month. One more balanced day should raise the average again.',
        }
      : {
          title: 'Sleep + water is the easiest win',
          body: 'When those two stay close to target, your daily score usually climbs the fastest.',
        };

  useEffect(() => {
    if (!appState) return;

    upsertFriendCard({
      version: FRIEND_CARD_VERSION,
      code: myCode,
      name: profileName,
      level: L,
      exp: T,
      mood: todayMood,
      profilePhoto,
      sharedAt: new Date().toISOString(),
    });
  }, [appState, L, T, myCode, profileName, profilePhoto, todayMood]);

  useEffect(() => {
    if (!appState) return;
    if (!healthRuntime.available) return;
    if (!healthSyncState.enabled || !healthSyncState.autoSyncOnOpen) return;

    const shouldThrottleAutoSync = () => {
      const lastSyncTime = Date.parse(healthSyncState.lastSyncAt);
      return Number.isFinite(lastSyncTime) && Date.now() - lastSyncTime < 15 * 60 * 1000;
    };

    const runAutoSync = () => {
      if (healthAutoSyncRef.current || healthBusy || shouldThrottleAutoSync()) return;

      healthAutoSyncRef.current = true;
      setHealthBusy(true);

      void (async () => {
        try {
          const snapshot = await syncNativeHealthDate(REAL_TODAY);
          applyHealthSnapshot(snapshot);
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Auto sync could not finish right now.';
          patchState((current) => ({
            ...current,
            healthSync: {
              ...current.healthSync,
              lastError: message,
            },
          }));
        } finally {
          healthAutoSyncRef.current = false;
          setHealthBusy(false);
        }
      })();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        runAutoSync();
      }
    };

    runAutoSync();
    window.addEventListener('focus', runAutoSync);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('focus', runAutoSync);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [
    REAL_TODAY,
    appState,
    applyHealthSnapshot,
    healthBusy,
    healthRuntime.available,
    healthSyncState.autoSyncOnOpen,
    healthSyncState.enabled,
    healthSyncState.lastSyncAt,
    patchState,
  ]);

  // ── Act (modify metrics) ──
  const act = useCallback((type: MetricId, val: number) => {
    if (currentDate > REAL_TODAY) return;
    if (isFitnessMetricLocked(type)) return;
    patchState((current) => {
      const nextEntry = normalizeEntry(current.entries[currentDate] ?? DEFAULT_ENTRY);
      nextEntry[type] = Math.max(0, nextEntry[type] + val);
      return applyStepRecordState({
        ...current,
        setupComplete: true,
      }, currentDate, nextEntry);
    });
  }, [currentDate, isFitnessMetricLocked, patchState, REAL_TODAY]);

  const setMetricValue = useCallback((type: MetricId, value: number) => {
    if (currentDate > REAL_TODAY) return;
    if (isFitnessMetricLocked(type)) return;
    patchState((current) => {
      const nextEntry = normalizeEntry({
        ...(current.entries[currentDate] ?? DEFAULT_ENTRY),
        [type]: Math.max(0, Number.isFinite(value) ? value : 0),
      });
      return applyStepRecordState({
        ...current,
        setupComplete: true,
      }, currentDate, nextEntry);
    });
  }, [currentDate, isFitnessMetricLocked, patchState, REAL_TODAY]);

  const setWeightValue = useCallback((value: number) => {
    if (currentDate > REAL_TODAY) return;
    const nextWeight = Number.isFinite(value) && value > 0
      ? Number(Math.min(400, Math.max(20, value)).toFixed(1))
      : null;
    patchState((current) => {
      const nextEntry = normalizeEntry({
        ...(current.entries[currentDate] ?? DEFAULT_ENTRY),
        weightKg: nextWeight,
      });
      return {
        ...current,
        setupComplete: true,
        profile: currentDate === REAL_TODAY && nextWeight !== null
          ? {
              ...current.profile,
              energy: {
                ...current.profile.energy,
                weightKg: nextWeight,
              },
            }
          : current.profile,
        entries: {
          ...current.entries,
          [currentDate]: nextEntry,
        },
      };
    });
  }, [currentDate, patchState, REAL_TODAY]);

  // ── Level Up detection ──
  useEffect(() => {
    if (!appState) return;
    if (prevLevelRef.current !== null && L > prevLevelRef.current) {
      triggerLevelUp(L);
    }
    prevLevelRef.current = L;
  }, [L, appState]);

  const triggerLevelUp = (newLevel: number) => {
    const rIdx = Math.min(4, Math.floor((newLevel - 1) / 5));
    setLevelUpData({ level: newLevel, rank: rankTitles[rIdx] });
    if (preferences.reduceMotion) {
      setConfettiItems([]);
      setLevelUpVisible(true);
      setLevelUpCardVisible(true);
      return;
    }
    const colors = ['#FF6B00', '#FFB347', '#FFF', '#FF4B00', '#FFD700', '#FF69B4'];
    const items: React.CSSProperties[] = [];
    for (let i = 0; i < 40; i++) {
      const size = Math.random() * 10 + 5;
      items.push({
        position: 'absolute',
        width: size, height: size,
        background: colors[Math.floor(Math.random() * colors.length)],
        borderRadius: Math.random() > 0.5 ? '50%' : '2px',
        left: `${Math.random() * 100}%`,
        top: '-10px',
        animation: `confettiFall ${1.5 + Math.random() * 2}s ${Math.random() * 0.8}s ease-in forwards`,
      });
    }
    setConfettiItems(items);
    setLevelUpVisible(true);
    requestAnimationFrame(() => requestAnimationFrame(() => setLevelUpCardVisible(true)));
  };

  const closeLevelUp = () => {
    setLevelUpCardVisible(false);
    setTimeout(() => setLevelUpVisible(false), 300);
  };

  // ── Mood ──
  const setMood = (mood: PetMood) => {
    if (currentDate > REAL_TODAY) return;
    patchState((current) => ({
      ...current,
      setupComplete: true,
      entries: {
        ...current.entries,
        [currentDate]: normalizeEntry({
          ...(current.entries[currentDate] ?? DEFAULT_ENTRY),
          mood: getEntryMood(mood),
        }),
      },
    }));
  };

  const updateDailyNotes = (value: string) => {
    if (currentDate > REAL_TODAY) return;
    patchState((current) => ({
      ...current,
      setupComplete: true,
      entries: {
        ...current.entries,
        [currentDate]: normalizeEntry({
          ...(current.entries[currentDate] ?? DEFAULT_ENTRY),
          notes: value,
        }),
      },
    }));
  };

  const copyPreviousDay = () => {
    if (!canCopyPreviousDay) return;
    patchState((current) => ({
      ...current,
      setupComplete: true,
      entries: {
        ...current.entries,
        [currentDate]: {
          ...previousEntry,
        },
      },
    }));
  };

  const applyQuickPreset = (presetId: QuickPresetId) => {
    if (currentDate > REAL_TODAY) return;

    patchState((current) => {
      const entry = normalizeEntry(current.entries[currentDate] ?? DEFAULT_ENTRY);
      let nextEntry: HealthEntry = { ...entry };

      if (presetId === 'recovery') {
        nextEntry = normalizeEntry({
          ...entry,
          water: Math.max(entry.water, goals.water),
          sleep: Math.max(entry.sleep, goals.sleep),
          mood: entry.mood === 'sad' ? 'calm' : entry.mood,
        });
      }

      if (presetId === 'balanced') {
        nextEntry = normalizeEntry({
          ...entry,
          water: Math.max(entry.water, Math.max(6, goals.water - 1)),
          sleep: Math.max(entry.sleep, Math.max(7, goals.sleep - 0.5)),
          mood: entry.mood === 'sad' || entry.mood === 'stressed' ? 'calm' : entry.mood,
        });
      }

      if (presetId === 'goal') {
        nextEntry = normalizeEntry({
          ...entry,
          water: Math.max(entry.water, goals.water),
          sleep: Math.max(entry.sleep, Math.max(7, goals.sleep)),
          mood: 'great',
        });
      }

      return {
        ...current,
        setupComplete: true,
        entries: {
          ...current.entries,
          [currentDate]: nextEntry,
        },
      };
    });

    const appliedLabel = quickPresetCopy[presetId]?.label || 'Preset';
    setPresetMsg(`${appliedLabel} ${copy.home.presetApplied} ${selectedDateLabel}.`);
    if (presetMsgTimeoutRef.current) {
      window.clearTimeout(presetMsgTimeoutRef.current);
    }
    presetMsgTimeoutRef.current = window.setTimeout(() => setPresetMsg(''), 2600);
  };

  const saveProgressPhoto = useCallback(async (file: File | undefined | null) => {
    if (currentDate > REAL_TODAY) {
      setPhotoFeedback(copy.home.photoLocked);
      return;
    }
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setPhotoFeedback(copy.home.photoInvalid);
      return;
    }

    try {
      const photo = await buildProgressPhoto(file);
      patchState((current) => {
        const entry = normalizeEntry(current.entries[currentDate] ?? DEFAULT_ENTRY);
        return {
          ...current,
          setupComplete: true,
          entries: {
            ...current.entries,
            [currentDate]: normalizeEntry({
              ...entry,
              progressPhoto: photo,
            }),
          },
        };
      });
      setPhotoFeedback(copy.home.photoSaved);
    } catch {
      setPhotoFeedback(copy.home.photoFailed);
    }
  }, [
    REAL_TODAY,
    copy.home.photoFailed,
    copy.home.photoInvalid,
    copy.home.photoLocked,
    copy.home.photoSaved,
    currentDate,
    patchState,
    setPhotoFeedback,
  ]);

  const handleProgressPhotoInput = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    void saveProgressPhoto(file);
  };

  const removeProgressPhoto = () => {
    if (currentDate > REAL_TODAY) {
      setPhotoFeedback(copy.home.photoLocked);
      return;
    }

    patchState((current) => {
      const entry = normalizeEntry(current.entries[currentDate] ?? DEFAULT_ENTRY);
      return {
        ...current,
        entries: {
          ...current.entries,
          [currentDate]: normalizeEntry({
            ...entry,
            progressPhoto: null,
          }),
        },
      };
    });
    setPhotoFeedback(copy.home.photoRemoved);
  };

  const addFoodItem = useCallback((item: Omit<FoodItem, 'id' | 'createdAt'>) => {
    if (currentDate > REAL_TODAY) return;

    const nextItem: FoodItem = {
      ...item,
      id: `food_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: item.name.trim() || mealLabels[item.meal],
      calories: Math.max(0, Math.round(item.calories)),
      protein: Math.max(0, Math.round(item.protein)),
      carbs: Math.max(0, Math.round(item.carbs)),
      fat: Math.max(0, Math.round(item.fat)),
      createdAt: new Date().toISOString(),
    };

    if (nextItem.calories <= 0) {
      setFoodFeedback(copy.home.foodCaloriesFirst);
      return;
    }

    patchState((current) => {
      const entry = normalizeEntry(current.entries[currentDate] ?? DEFAULT_ENTRY);
      return {
        ...current,
        setupComplete: true,
        entries: {
          ...current.entries,
          [currentDate]: normalizeEntry({
            ...entry,
            meals: [...entry.meals, nextItem],
          }),
        },
      };
    });

    setFoodName('');
    setFoodCalories('450');
    setFoodProtein('20');
    setFoodFeedback(`${nextItem.name} ${copy.home.foodAdded} ${selectedDateLabel}.`);
  }, [REAL_TODAY, copy.home.foodAdded, copy.home.foodCaloriesFirst, currentDate, mealLabels, patchState, selectedDateLabel, setFoodFeedback]);

  const addFoodFromForm = () => {
    addFoodItem({
      meal: foodMeal,
      name: foodName,
      calories: Number(foodCalories) || 0,
      protein: Number(foodProtein) || 0,
      carbs: 0,
      fat: 0,
    });
  };

  const getFoodFavoriteKey = (item: Omit<FoodFavorite, 'id' | 'createdAt'>) => [
    item.meal,
    item.name.trim().toLowerCase(),
    Math.round(item.calories),
    Math.round(item.protein),
    Math.round(item.carbs),
    Math.round(item.fat),
  ].join(':');

  const saveFoodFavorite = (item: Omit<FoodFavorite, 'id' | 'createdAt'>) => {
    const favorite: FoodFavorite = {
      ...item,
      id: `food_fav_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: item.name.trim() || mealLabels[item.meal],
      calories: Math.max(0, Math.round(item.calories)),
      protein: Math.max(0, Math.round(item.protein)),
      carbs: Math.max(0, Math.round(item.carbs)),
      fat: Math.max(0, Math.round(item.fat)),
      createdAt: new Date().toISOString(),
    };

    if (favorite.calories <= 0) {
      setFoodFeedback(copy.home.foodCaloriesFirst);
      return;
    }

    const favoriteKey = getFoodFavoriteKey(favorite);
    const alreadySaved = foodFavorites.some((saved) => getFoodFavoriteKey(saved) === favoriteKey);

    if (!alreadySaved) {
      const isUnlocked = subscriptionIsPremium || isFeatureUnlocked('food_favorites', false, adState);
      if (!isUnlocked && foodFavorites.length >= FREE_FOOD_FAVORITES_LIMIT) {
        setFoodFeedback(language === 'th' ? "เต็มแล้ว (ดูโฆษณาเมนูโปรดด้านล่างเพื่อเพิ่มไม่จำกัด)" : "Limit reached (Watch Ad below to unlock)");
        return;
      }
    }

    patchState((current) => {
      const currentFavorites = current.profile.foodFavorites ?? [];
      const nextFavorites = [
        favorite,
        ...currentFavorites.filter((saved) => getFoodFavoriteKey(saved) !== favoriteKey),
      ].slice(0, 12);

      return {
        ...current,
        profile: {
          ...current.profile,
          foodFavorites: nextFavorites,
        },
      };
    });

    setFoodFeedback(alreadySaved ? copy.home.favoriteExists : copy.home.favoriteSaved);
  };

  const saveFoodFavoriteFromForm = () => {
    saveFoodFavorite({
      meal: foodMeal,
      name: foodName,
      calories: Number(foodCalories) || 0,
      protein: Number(foodProtein) || 0,
      carbs: 0,
      fat: 0,
    });
  };

  const saveFoodFavoriteFromMeal = (meal: FoodItem) => {
    saveFoodFavorite({
      meal: meal.meal,
      name: meal.name,
      calories: meal.calories,
      protein: meal.protein,
      carbs: meal.carbs,
      fat: meal.fat,
    });
  };

  const applyFoodFavorite = (favorite: FoodFavorite) => {
    addFoodItem({
      meal: favorite.meal,
      name: favorite.name,
      calories: favorite.calories,
      protein: favorite.protein,
      carbs: favorite.carbs,
      fat: favorite.fat,
    });
  };

  const removeFoodFavorite = (favoriteId: string) => {
    patchState((current) => ({
      ...current,
      profile: {
        ...current.profile,
        foodFavorites: (current.profile.foodFavorites ?? []).filter((favorite) => favorite.id !== favoriteId),
      },
    }));
    setFoodFeedback(copy.home.favoriteRemoved);
  };

  const applyFoodPreset = (presetId: FoodPresetId) => {
    const preset = FOOD_PRESETS.find((item) => item.id === presetId);
    if (!preset) return;

    addFoodItem({
      meal: preset.meal,
      name: foodPresetCopy[preset.id],
      calories: preset.calories,
      protein: preset.protein,
      carbs: preset.carbs,
      fat: preset.fat,
    });
  };

  const removeFoodItem = (foodId: string) => {
    if (currentDate > REAL_TODAY) return;

    patchState((current) => {
      const entry = normalizeEntry(current.entries[currentDate] ?? DEFAULT_ENTRY);
      return {
        ...current,
        entries: {
          ...current.entries,
          [currentDate]: normalizeEntry({
            ...entry,
            meals: entry.meals.filter((item) => item.id !== foodId),
          }),
        },
      };
    });
  };

  // ── Calendar days (strip) ──
  const calStripDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    const dStr = getDateKey(d);
    const dayLabels = language === 'th' ? TH_DAYS : EN_DAYS;
    const entry = normalizeEntry(history[dStr]);
    const energy = getEnergySummary(entry, energyProfile, goals);
    const netCalories = energy.tdee - energy.caloriesIn;
    const hasEnergy = hasEntryContent(entry);
    return {
      dStr,
      dayName: dayLabels[d.getDay()],
      dateNum: d.getDate(),
      netCalories,
      hasEnergy,
    };
  });

  // ── Full calendar ──
  const firstDayRaw = new Date(calYear, calMonth, 1).getDay();
  const firstDay = preferences.weekStartsOn === 'mon' ? (firstDayRaw + 6) % 7 : firstDayRaw;
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const calNavMonth = (dir: number) => {
    setCalMonth(prev => {
      let m = prev + dir;
      if (m > 11) { setCalYear(y => y + 1); m = 0; }
      if (m < 0)  { setCalYear(y => y - 1); m = 11; }
      return m;
    });
  };

  // ── Stats calculations ──
  const totalDays = lifetimeStats.activeDays || 1;
  const sSt = lifetimeStats.totalSteps;
  const sWa = lifetimeStats.totalWater;
  const sSl = lifetimeStats.totalSleep;
  const sWo = lifetimeStats.totalWorkout;
  const energyHistory = Object.values(history).map((entry) => {
    const normalized = normalizeEntry(entry);
    return {
      entry: normalized,
      energy: getEnergySummary(normalized, energyProfile, goals),
    };
  });
  const loggedEnergyHistory = energyHistory.filter(({ entry }) => entry.meals.length > 0);
  const foodLoggedDays = loggedEnergyHistory.length;
  const totalCaloriesIn = loggedEnergyHistory.reduce((sum, item) => sum + item.energy.loggedCaloriesIn, 0);
  const totalProteinIn = loggedEnergyHistory.reduce((sum, item) => sum + item.energy.protein, 0);
  const totalEnergyBalance = loggedEnergyHistory.reduce((sum, item) => sum + item.energy.balance, 0);
  const averageCaloriesIn = foodLoggedDays ? Math.round(totalCaloriesIn / foodLoggedDays) : 0;
  const averageProteinIn = foodLoggedDays ? Math.round(totalProteinIn / foodLoggedDays) : 0;
  const averageEnergyBalance = foodLoggedDays ? Math.round(totalEnergyBalance / foodLoggedDays) : 0;
  const todayEnergyDone = !todayEnergy.caloriesInEstimated && todayEnergy.caloriesIn > 0 && Math.abs(todayEnergy.balance) <= 150;
  const todayEnergyProgress = Math.min(100, (todayEnergy.caloriesIn / Math.max(1, todayEnergy.targetCalories)) * 100);

  const chartLocale = language === 'th' ? 'th-TH' : 'en-US';
  const shortDayFormatter = new Intl.DateTimeFormat(chartLocale, { weekday: 'short' });
  const shortDateFormatter = new Intl.DateTimeFormat(chartLocale, { day: 'numeric', month: 'short' });
  const shortMonthFormatter = new Intl.DateTimeFormat(chartLocale, { month: 'short' });
  const chartRangeOptions: Array<{ id: ChartRange; label: string }> = language === 'th'
    ? [
        { id: '7d', label: '7 วัน' },
        { id: '30d', label: '30 วัน' },
        { id: 'month', label: 'เดือนนี้' },
        { id: 'year', label: 'ปีนี้' },
      ]
    : [
        { id: '7d', label: '7 days' },
        { id: '30d', label: '30 days' },
        { id: 'month', label: 'This month' },
        { id: 'year', label: 'This year' },
      ];
  const chartRangeLabel = chartRangeOptions.find((option) => option.id === chartRange)?.label ?? chartRangeOptions[0].label;
  const getChartValueForDate = (dateKey: string) => {
    if (dateKey > REAL_TODAY) return 0;
    if (chartMetric === 'overall') return calcTotal(history[dateKey], goals);
    if (chartMetric === 'energy') return getEnergySummary(normalizeEntry(history[dateKey]), energyProfile, goals).caloriesIn;
    if (chartMetric === 'weight') return normalizeEntry(history[dateKey]).weightKg ?? 0;
    return Number(normalizeEntry(history[dateKey])[chartMetric]) || 0;
  };
  const createDailyChartPoint = (dateKey: string) => {
    const [year, month, day] = dateKey.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    const label = chartRange === '7d' ? shortDayFormatter.format(date) : String(day);
    return {
      key: dateKey,
      name: label,
      helper: shortDateFormatter.format(date),
      val: getChartValueForDate(dateKey),
    };
  };
  const aggregateChartValue = (dateKeys: string[]) => {
    const values = dateKeys.map(getChartValueForDate).filter((value) => value > 0);
    if (values.length === 0) return 0;
    return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
  };
  const chartPoints =
    chartRange === 'year'
      ? Array.from({ length: 12 }, (_, monthIndex) => {
          const date = new Date(todayDate.getFullYear(), monthIndex, 1);
          const daysInMonth = new Date(todayDate.getFullYear(), monthIndex + 1, 0).getDate();
          const dateKeys = Array.from({ length: daysInMonth }, (_, dayIndex) =>
            getDateKey(new Date(todayDate.getFullYear(), monthIndex, dayIndex + 1)),
          ).filter((dateKey) => dateKey <= REAL_TODAY);
          return {
            key: `${todayDate.getFullYear()}-${String(monthIndex + 1).padStart(2, '0')}`,
            name: shortMonthFormatter.format(date),
            helper: shortMonthFormatter.format(date),
            val: aggregateChartValue(dateKeys),
          };
        })
      : chartRange === 'month'
      ? Array.from({ length: todayDate.getDate() }, (_, index) =>
          createDailyChartPoint(getDateKey(new Date(todayDate.getFullYear(), todayDate.getMonth(), index + 1))),
        )
      : Array.from({ length: chartRange === '30d' ? 30 : 7 }, (_, index) => {
          const days = chartRange === '30d' ? 30 : 7;
          const date = new Date();
          date.setDate(date.getDate() - (days - 1 - index));
          return createDailyChartPoint(getDateKey(date));
        });
  const maxVal = Math.max(1, ...chartPoints.map(d => d.val));
  const chartRangeHelper = chartRange === 'year'
    ? language === 'th'
      ? 'ปีนี้แสดงค่าเฉลี่ยของวันที่มีข้อมูลในแต่ละเดือน'
      : 'Year view shows the average of logged days in each month.'
    : language === 'th'
    ? `กำลังดู ${chartRangeLabel} ล่าสุด`
    : `Showing ${chartRangeLabel.toLowerCase()}.`;
  const chartColors: Record<string, string> = { overall: '#FF6B00', steps: '#00C2FF', water: '#0D9488', sleep: '#AF52DE', workout: '#D4ED31', energy: '#FFB347', weight: '#F472B6' };
  const cTheme = chartColors[chartMetric];

  // Leaderboard
  const myLevel = L;
  const myLeaderboardEntry = {
    name: profileName || 'You',
    level: myLevel,
    exp: T,
    isMe: true,
    code: myCode,
    mood: todayMood,
    profilePhoto,
    playerRank,
  } satisfies LeaderboardEntry;
  const lbEntries: LeaderboardEntry[] = [
    myLeaderboardEntry,
    ...friends.map((f): LeaderboardEntry => ({
      name: f.name || 'Friend',
      level: f.level || 1,
      exp: f.exp || 0,
      isMe: false,
      code: f.code,
      mood: f.mood || 'happy',
      profilePhoto: f.profilePhoto ?? null,
      playerRank: getPlayerRank(f.level || 1, language),
    })),
  ].sort((a, b) => b.level !== a.level ? b.level - a.level : b.exp - a.exp);
  const serverLeaderboardMap = new Map<string, LeaderboardEntry>();
  for (const card of serverLeaderboard.filter(isRealLeaderboardCard).slice(0, 50)) {
    if (!card.code) continue;
    serverLeaderboardMap.set(card.code, {
      name: card.name || 'Vela',
      level: card.level || 1,
      exp: card.exp || 0,
      isMe: card.code === myCode,
      code: card.code,
      mood: card.mood || 'happy',
      profilePhoto: card.profilePhoto ?? null,
      playerRank: getPlayerRank(card.level || 1, language),
    });
  }
  const serverEntries = Array.from(serverLeaderboardMap.values())
    .sort((a, b) => b.exp !== a.exp ? b.exp - a.exp : b.level - a.level)
    .slice(0, 50);
  const rankLabels = ['#1', '#2', '#3'];
  const renderLeaderboardRows = (entries: LeaderboardEntry[], emptyText: string) => (
    <div style={{ background: 'var(--bg-card)', borderRadius: 'var(--rad-lg)', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.04)' }}>
      <div style={{ display: 'grid', gridTemplateColumns: '32px 1fr 64px 64px', gap: 8, padding: '10px 16px', background: 'rgba(255,255,255,0.04)', fontSize: '0.65rem', color: 'var(--text-g)', textTransform: 'uppercase', fontWeight: 700 }}>
        <span>#</span><span>{copy.score.player}</span><span style={{ textAlign: 'center' }}>Lv.</span><span style={{ textAlign: 'right' }}>EXP</span>
      </div>
      {entries.map((e, i) => (
        <div key={`${e.code}-${i}`} style={{ display: 'grid', gridTemplateColumns: '32px 1fr 64px 64px', gap: 8, padding: '12px 16px', background: e.isMe ? 'rgba(255,107,0,0.1)' : 'transparent', borderLeft: e.isMe ? '3px solid var(--orn)' : '3px solid transparent', alignItems: 'center', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
          <span style={{ fontSize: i < 3 ? '0.85rem' : '0.8rem', textAlign: 'center', color: 'var(--text-g)', fontWeight: 800 }}>{rankLabels[i] || `${i + 1}`}</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, overflow: 'hidden' }}>
            {e.profilePhoto ? (
              <img
                src={e.profilePhoto.dataUrl}
                alt={e.name}
                style={{ width: 30, height: 30, borderRadius: '50%', objectFit: 'cover', flexShrink: 0, border: e.isMe ? '2px solid var(--orn)' : '1px solid rgba(255,255,255,0.16)' }}
              />
            ) : (
              <DefaultPersonAvatar size={30} highlight={e.isMe} />
            )}
            <div style={{ minWidth: 0 }}>
              <div style={{ color: e.isMe ? 'var(--orn)' : '#FFF', fontWeight: e.isMe ? 800 : 600, fontSize: '0.85rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{e.name}</div>
              <div style={{ color: e.playerRank.accent, fontSize: '0.66rem', fontWeight: 900, marginTop: 2, display: 'flex', alignItems: 'center', gap: 5 }}>
                <RankEmblem rank={e.playerRank} size={18} />
                <span>{e.playerRank.label}</span>
              </div>
            </div>
          </div>
          <span style={{ textAlign: 'center', color: 'var(--orn)', fontSize: '0.85rem', fontWeight: 700 }}>Lv.{e.level}</span>
          <span style={{ textAlign: 'right', color: 'var(--text-m)', fontSize: '0.8rem' }}>{e.exp.toLocaleString()}</span>
        </div>
      ))}
      {entries.length === 0 && (
        <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-g)', fontSize: '0.8rem' }}>
          {emptyText}
        </div>
      )}
    </div>
  );
  const serverLeaderboardSection = (
    <section style={{ marginBottom: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 12 }}>
        <div>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: '#FFF' }}>{language === 'th' ? 'อันดับทั้งเซิร์ฟ' : 'Server Leaderboard'}</h3>
          <div style={{ color: 'var(--text-g)', fontSize: '0.68rem', lineHeight: 1.35, marginTop: 3 }}>
            {language === 'th' ? 'แสดงเฉพาะบัญชีจริงที่ซิงก์ออนไลน์ ไม่มีแถวบอท/ตัวอย่าง' : 'Only real synced accounts are shown. No bot or sample rows.'}
          </div>
        </div>
        <button type="button" className="leaderboard-more-btn" onClick={() => setLeaderboardSheet('server')}>
          {language === 'th' ? 'ดู 50 อันดับ' : 'Top 50'}
        </button>
      </div>
      {renderLeaderboardRows(serverEntries.slice(0, 5), serverLeaderboardBusy
        ? language === 'th' ? 'กำลังโหลดอันดับ...' : 'Loading leaderboard...'
        : language === 'th' ? 'ซิงก์ออนไลน์เพื่อขึ้นอันดับทั้งเซิร์ฟ' : 'Sync online to join the server leaderboard.')}
    </section>
  );
  const leaderboardSection = (
    <section style={{ marginBottom: 26 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 12 }}>
        <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: '#FFF' }}>{copy.score.friends}</h3>
        <button type="button" className="leaderboard-more-btn" onClick={() => setLeaderboardSheet('friends')}>
          {language === 'th' ? 'ดูเพื่อนทั้งหมด' : 'All friends'}
        </button>
      </div>
      {renderLeaderboardRows(lbEntries.slice(0, 5), copy.score.noFriends)}
    </section>
  );
  const friendMsgIsError = ['Code must', "That's", 'This code', 'That file', 'Could not'].some((prefix) => friendMsg.startsWith(prefix));

  // Goals for today
  const GOALS = [
    { key: 'steps',   label: metricLabels.steps,   goal: goals.steps, unit: metricUnits.steps,   color: '#00C2FF',
      icon: <svg width="18" height="18" fill="currentColor" viewBox="0 0 24 24"><path d="M6 10c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm12 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm-6 4c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z"/></svg> },
    { key: 'water',   label: metricLabels.water,   goal: goals.water,    unit: metricUnits.water, color: '#0D9488',
      icon: <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/></svg> },
    { key: 'sleep',   label: metricLabels.sleep,   goal: goals.sleep,    unit: metricUnits.sleep,     color: '#AF52DE',
      icon: <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg> },
    { key: 'workout', label: metricLabels.workout, goal: goals.workout,   unit: metricUnits.workout,     color: '#D4ED31',
      icon: <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg> },
  ] as const;
  const detailTrendDates = Array.from({ length: 7 }, (_, index) => shiftDateKey(currentDate, index - 6)).filter((dateKey) => dateKey <= REAL_TODAY);
  const getDetailTrendValue = (id: MetricDetailId, entry: HealthEntry): number => {
    if (id === 'weight') return entry.weightKg ?? 0;
    return Number(entry[id]) || 0;
  };
  const metricDetailData = metricDetail ? (() => {
    const sourceLabel = healthSourceLabel;
    const trendValues = detailTrendDates.map((dateKey) => {
      const entry = normalizeEntry(history[dateKey]);
      return {
        dateKey,
        label: formatAppShortDateLabel(dateKey, language),
        value: getDetailTrendValue(metricDetail, entry),
      };
    });
    const trendMax = Math.max(1, ...trendValues.map((point) => point.value));
    const trend = trendValues.map((point) => ({
      ...point,
      pct: Math.max(5, Math.min(100, (point.value / trendMax) * 100)),
    }));
    const labelOf = (key: MetricDetailId) => key === 'weight' ? copy.home.weight : metricLabels[key];
    const unitOf = (key: MetricDetailId) => key === 'weight' ? copy.home.kg : metricUnits[key];
    const progressOf = (value: number, goal: number) => Math.min(100, Math.max(0, (value / Math.max(1, goal)) * 100));
    const previousWeight = previousLoggedWeightEntry?.weightKg ?? null;
    const weightDelta = selectedWeightKg && previousWeight ? Number((selectedWeightKg - previousWeight).toFixed(1)) : null;
    const common = {
      id: metricDetail,
      title: labelOf(metricDetail),
      unit: unitOf(metricDetail),
      trend,
    };

    if (metricDetail === 'steps') {
      const remaining = Math.max(0, goals.steps - D.steps);
      const distanceKm = Number((D.steps * 0.00075).toFixed(1));
      return {
        ...common,
        accent: '#00C2FF',
        value: D.steps.toLocaleString(),
        progressPct: progressOf(D.steps, goals.steps),
        subtitle: language === 'th' ? `จาก Apple Health · เป้า ${goals.steps.toLocaleString()} ${metricUnits.steps}` : `From Apple Health · Goal ${goals.steps.toLocaleString()} ${metricUnits.steps}`,
        stats: [
          { label: language === 'th' ? 'เหลือถึงเป้า' : 'To goal', value: `${remaining.toLocaleString()} ${metricUnits.steps}` },
          { label: language === 'th' ? 'สถิติเดิม' : 'Best before', value: `${selectedBestBefore.steps.toLocaleString()} ${metricUnits.steps}` },
          { label: language === 'th' ? 'ระยะประมาณ' : 'Approx distance', value: `${distanceKm.toLocaleString()} km` },
          { label: language === 'th' ? 'แหล่งข้อมูล' : 'Source', value: sourceLabel },
        ],
        note: language === 'th' ? 'ก้าวเดินใช้ทำลายสถิติและรับ EXP เพิ่มหลังจบวันเมื่อทำสถิติใหม่' : 'Steps can break your record and grant bonus EXP after the day ends.',
      };
    }

    if (metricDetail === 'water') {
      const remaining = Math.max(0, goals.water - D.water);
      return {
        ...common,
        accent: '#0D9488',
        value: D.water.toLocaleString(),
        progressPct: progressOf(D.water, goals.water),
        subtitle: language === 'th' ? `1 แก้ว = 250 ml · เป้า ${goals.water} แก้ว` : `1 glass = 250 ml · Goal ${goals.water} glasses`,
        stats: [
          { label: language === 'th' ? 'ดื่มแล้ว' : 'Logged', value: `${Math.round(D.water * 250).toLocaleString()} ml` },
          { label: language === 'th' ? 'เหลือ' : 'Remaining', value: `${remaining.toLocaleString()} ${metricUnits.water}` },
          { label: language === 'th' ? 'ความคืบหน้า' : 'Progress', value: `${Math.round(progressOf(D.water, goals.water))}%` },
        ],
        note: language === 'th' ? 'การดื่มน้ำยังกรอกเองได้ เพราะ Apple Health ไม่ได้มีข้อมูลน้ำในทุกเครื่อง' : 'Hydration stays manual because Apple Health does not reliably provide water logs on every device.',
      };
    }

    if (metricDetail === 'sleep') {
      const gap = Number(Math.max(0, goals.sleep - D.sleep).toFixed(1));
      return {
        ...common,
        accent: '#AF52DE',
        value: D.sleep.toLocaleString(),
        progressPct: progressOf(D.sleep, goals.sleep),
        subtitle: language === 'th' ? `จาก Apple Health หรือกรอกเอง · เป้า ${goals.sleep} ชั่วโมง` : `From Apple Health or manual · Goal ${goals.sleep} hours`,
        stats: [
          { label: language === 'th' ? 'เหลือถึงเป้า' : 'To goal', value: `${gap.toLocaleString()} ${metricUnits.sleep}` },
          { label: language === 'th' ? 'คุณภาพวันนี้' : 'Today status', value: D.sleep >= goals.sleep ? (language === 'th' ? 'ถึงเป้า' : 'On goal') : (language === 'th' ? 'ยังขาด' : 'Needs more') },
          { label: language === 'th' ? 'แหล่งข้อมูล' : 'Source', value: sourceLabel },
        ],
        note: language === 'th' ? 'ข้อมูลการนอนช่วยให้คะแนนและสรุปรายสัปดาห์แม่นขึ้น โดยเฉพาะวันที่พักไม่พอ' : 'Sleep data improves score and weekly review accuracy, especially on low-recovery days.',
      };
    }

    if (metricDetail === 'workout') {
      const workoutKcal = selectedHealthSnapshot?.activeEnergyKcal ?? Math.round(D.workout * 5.5);
      return {
        ...common,
        accent: '#D4ED31',
        value: D.workout.toLocaleString(),
        progressPct: progressOf(D.workout, goals.workout),
        subtitle: language === 'th' ? 'เก็บ “นาทีออกกำลัง” แยกจากก้าวเดิน เพื่อไม่ให้นับซ้ำ' : 'Workout minutes stay separate from steps so activity is not double-counted.',
        stats: [
          { label: language === 'th' ? 'เป้าวันนี้' : 'Goal', value: `${goals.workout} ${metricUnits.workout}` },
          { label: language === 'th' ? 'แคลกิจกรรม' : 'Active kcal', value: `${workoutKcal.toLocaleString()} kcal` },
          { label: language === 'th' ? 'แหล่งข้อมูล' : 'Source', value: sourceLabel },
        ],
        note: language === 'th' ? 'ควรมีฟังก์ชันนี้ไว้ เพราะก้าวเดินคือการเคลื่อนไหวทั่วไป ส่วนออกกำลังคือ session/นาที workout จาก Fitness/Health' : 'This should stay: steps are general movement, while workout tracks exercise sessions from Fitness/Health.',
      };
    }

    return {
      ...common,
      accent: '#F472B6',
      value: selectedWeightKg ? selectedWeightKg.toLocaleString() : '—',
      progressPct: 100,
      subtitle: language === 'th' ? 'น้ำหนักรายวัน ใช้ช่วยคำนวณ BMR/TDEE ให้ตรงขึ้น' : 'Daily weight helps keep BMR/TDEE estimates current.',
      stats: [
        { label: copy.home.latestWeight, value: latestLoggedWeightEntry?.weightKg ? `${latestLoggedWeightEntry.weightKg.toLocaleString()} ${copy.home.kg}` : `${energyProfile.weightKg.toLocaleString()} ${copy.home.kg}` },
        { label: language === 'th' ? 'เทียบครั้งก่อน' : 'Vs previous', value: weightDelta === null ? '—' : `${weightDelta > 0 ? '+' : ''}${weightDelta.toLocaleString()} ${copy.home.kg}` },
        { label: 'TDEE', value: `${selectedEnergy.tdee.toLocaleString()} kcal` },
      ],
      note: language === 'th' ? 'ถ้ากรอกน้ำหนักวันนี้ ระบบจะอัปเดตค่าน้ำหนักที่ใช้คำนวณ TDEE ด้วย' : 'Logging today’s weight also updates the profile weight used for TDEE.',
    };
  })() : null;
  const renderMetricDetailButton = (id: MetricDetailId, accent: string) => (
    <button
      type="button"
      className="metric-detail-btn"
      style={{ '--metric-accent': accent } as CSSProperties}
      onClick={(event) => {
        event.stopPropagation();
        setMetricDetail(id);
      }}
    >
      {copy.home.details}
    </button>
  );

  const persistStateToCloud = useCallback(async (session: VelaCloudSession, state: AppState) => {
    const stateForCloud = sanitizeState({
      ...state,
      user: {
        ...state.user,
        id: session.userId,
        email: session.email || state.user.email,
        mode: 'cloud',
      },
    }, REAL_TODAY);
    const statsForCloud = getLifetimeStats(stateForCloud.entries, stateForCloud.profile.goals);
    const totalForCloud = statsForCloud.totalScore + getStepRecordBonusTotal(stateForCloud.records) + localLevelBonus;
    const levelForCloud = getLevel(totalForCloud);
    const moodForCloud = getPetMood(normalizeEntry(stateForCloud.entries[REAL_TODAY]).mood);
    const publicCard = buildPublicFriendCardFromState(stateForCloud, levelForCloud, totalForCloud, moodForCloud);

    await upsertVelaCloudProfile(session, stateForCloud, publicCard);
    cloudLastSavedSignatureRef.current = getCloudStateSignature(stateForCloud, localLevelBonus);
    return stateForCloud;
  }, [REAL_TODAY, localLevelBonus]);

  const saveCurrentStateToCloud = useCallback(async (
    sessionOverride?: VelaCloudSession,
    feedbackMessage?: string,
  ) => {
    if (!appState) return;
    const baseSession = sessionOverride ?? cloudSession;
    if (!cloudStatus.configured) throw new Error(copy.profile.cloudNotConfigured);
    if (!baseSession) throw new Error(language === 'th' ? 'กรุณาล็อกอินก่อนบันทึกออนไลน์' : 'Sign in before saving online.');

    const session = await getValidVelaCloudSession(baseSession);
    setCloudSession(session);
    saveVelaCloudSession(session);

    await persistStateToCloud(session, appState);

    const [cloudFriends, serverSubscription] = await Promise.all([
      fetchVelaCloudFriends(session).catch(() => []),
      fetchVelaCloudSubscription(session).catch(() => null),
    ]);
    patchState((current) => ({
      ...current,
      user: {
        ...current.user,
        id: session.userId,
        email: session.email || current.user.email,
        mode: 'cloud',
      },
      subscription: serverSubscription ?? current.subscription,
      friends: mergeFriendProfiles(current.friends, cloudFriends),
    }));

    const syncedAt = new Date().toISOString();
    setCloudLastSync(syncedAt);
    setCloudFeedback(
      feedbackMessage ??
        (language === 'th'
          ? 'บันทึกข้อมูลออนไลน์แล้ว'
          : 'Saved online.'),
    );
  }, [
    appState,
    cloudSession,
    cloudStatus.configured,
    copy.profile.cloudNotConfigured,
    language,
    patchState,
    persistStateToCloud,
    setCloudFeedback,
    ]);

    const finishCloudSignIn = useCallback(async (
      session: VelaCloudSession,
      feedbackMessage: string,
      preferredDisplayName = '',
    ) => {
      cloudBootstrapRef.current = true;
      const activeSession = await getValidVelaCloudSession(session);
      setCloudEmail(activeSession.email);
      setCloudSession(activeSession);
      setGuestMode(false);
      rememberVelaAuthChoice('cloud');
      saveVelaCloudSession(activeSession);

      const [profileRow, cloudFriends, serverSubscription] = await Promise.all([
        fetchVelaCloudProfile(activeSession),
        fetchVelaCloudFriends(activeSession).catch(() => []),
        fetchVelaCloudSubscription(activeSession).catch(() => null),
      ]);

      if (profileRow?.app_state) {
        const cloudState = sanitizeState({
          ...profileRow.app_state,
          subscription: serverSubscription ?? profileRow.app_state.subscription,
        }, REAL_TODAY);
        const mergedState = mergeCloudStateWithLocalDeviceData(appState, cloudState, activeSession, cloudFriends, REAL_TODAY);
        setAppState(mergedState);
        setCurrentDate(REAL_TODAY);
        setActiveTab('home');
        setSmartReminderOpen(false);
        setNotificationCenterOpen(false);
        setCloudLastSync(new Date().toISOString());
        setCloudFeedback(feedbackMessage);
        setCloudBootstrapped(true);
        window.requestAnimationFrame(() => {
          document.getElementById('view-home')?.scrollTo({ top: 0 });
        });
        return;
      }

      const currentState = appState ?? createDefaultState(REAL_TODAY);
      const displayName = preferredDisplayName.trim();
      const nextState = sanitizeState({
        ...currentState,
        user: {
          ...currentState.user,
          id: activeSession.userId,
          email: activeSession.email || currentState.user.email,
          mode: 'cloud',
        },
        profile: {
          ...currentState.profile,
          name: displayName && currentState.profile.name === 'Vela' ? displayName : currentState.profile.name,
        },
        subscription: serverSubscription ?? currentState.subscription,
      }, REAL_TODAY);

      await persistStateToCloud(activeSession, nextState);
      setAppState(nextState);
      setCurrentDate(REAL_TODAY);
      setActiveTab('home');
      setSmartReminderOpen(false);
      setNotificationCenterOpen(false);
      setCloudLastSync(new Date().toISOString());
      setCloudFeedback(
        language === 'th'
          ? 'สร้างบัญชี/ล็อกอินแล้ว และบันทึกข้อมูลออนไลน์แล้ว'
          : 'Account ready and saved online.',
      );
      setCloudBootstrapped(true);
      window.requestAnimationFrame(() => {
        document.getElementById('view-home')?.scrollTo({ top: 0 });
      });
    }, [
      REAL_TODAY,
      appState,
      language,
      persistStateToCloud,
      setCloudFeedback,
    ]);

  const completeCloudAuthFromUrl = useCallback(async (authUrl: string) => {
    if (!cloudStatus.configured || !authUrl.trim()) return false;

    let sessionFromUrl: VelaCloudSession | null = null;
    let linkToken: ReturnType<typeof getVelaEmailLinkTokenFromAuthUrl> = null;

    try {
      sessionFromUrl = getVelaCloudSessionFromAuthUrl(authUrl);
      linkToken = sessionFromUrl ? null : getVelaEmailLinkTokenFromAuthUrl(authUrl);
    } catch (error) {
      setCloudFeedback(error instanceof Error ? error.message : language === 'th' ? 'ลิงก์ล็อกอินไม่ถูกต้อง' : 'Login link is not valid.', true);
      clearVelaAuthParamsFromCurrentUrl();
      return false;
    }

    if (!sessionFromUrl && !linkToken) return false;
    if (cloudHandledAuthUrlRef.current === authUrl) return true;
    cloudHandledAuthUrlRef.current = authUrl;

    setCloudBusy(true);
    try {
      let session = sessionFromUrl;
      if (!session) {
        if (!linkToken) return false;
        session = await verifyVelaEmailLinkToken(linkToken.tokenHash, linkToken.type);
      }
      setCloudPassword('');
      setCloudPasswordConfirm('');
      await finishCloudSignIn(
        session,
        language === 'th'
          ? 'ล็อกอินจากลิงก์อีเมลแล้ว และดึงข้อมูลเดิมแล้ว'
          : 'Signed in from your email link and loaded existing data.',
      );
      setCloudAuthMode('signin');
      clearVelaAuthParamsFromCurrentUrl();
      return true;
    } catch (error) {
      setCloudSession(null);
      clearVelaCloudSession();
      setCloudBootstrapped(true);
      setCloudFeedback(error instanceof Error ? error.message : language === 'th' ? 'ลิงก์ล็อกอินใช้ไม่ได้หรือหมดอายุแล้ว' : 'Login link is invalid or expired.', true);
      clearVelaAuthParamsFromCurrentUrl();
      return false;
    } finally {
      setCloudBusy(false);
    }
  }, [
    cloudStatus.configured,
    finishCloudSignIn,
    language,
    setCloudFeedback,
  ]);

    const submitCloudPasswordAuth = useCallback(async () => {
      setCloudBusy(true);
      try {
        const targetEmail = normalizeCloudEmail(cloudEmail || appState?.user.email || '');
        setCloudEmail(targetEmail);

        if (cloudAuthMode === 'signup' && cloudPassword !== cloudPasswordConfirm) {
          throw new Error(language === 'th' ? 'รหัสผ่านสองช่องไม่ตรงกัน' : 'Passwords do not match.');
        }

        const session = cloudAuthMode === 'signup'
          ? await signUpVelaWithPassword(targetEmail, cloudPassword, cloudAuthName)
          : await signInVelaWithPassword(targetEmail, cloudPassword);

        setCloudPassword('');
        setCloudPasswordConfirm('');
        await finishCloudSignIn(
          session,
          language === 'th'
            ? cloudAuthMode === 'signup'
              ? 'สมัครสมาชิกด้วยรหัสผ่านแล้ว และบันทึกข้อมูลบัญชีแล้ว'
              : 'ล็อกอินด้วยรหัสผ่านแล้ว และดึงข้อมูลเดิมแล้ว'
            : cloudAuthMode === 'signup'
            ? 'Account created with your password and saved online.'
            : 'Signed in with your password and loaded existing data.',
          cloudAuthMode === 'signup' ? cloudAuthName : '',
        );
        setCloudAuthMode('signin');
      } catch (error) {
        setCloudFeedback(error instanceof Error ? error.message : 'Could not sign in.', true);
      } finally {
        setCloudBusy(false);
      }
    }, [
      appState?.user.email,
      cloudAuthMode,
      cloudAuthName,
      cloudEmail,
      cloudPassword,
      cloudPasswordConfirm,
      finishCloudSignIn,
      language,
      setCloudFeedback,
    ]);

    const signInWithApple = useCallback(async () => {
      setCloudBusy(true);
      try {
        if (!cloudStatus.configured) throw new Error(copy.profile.cloudNotConfigured);

        const appleIdentity = await signInWithNativeAppleId();
        const session = await verifyVelaAppleIdentityToken({
          idToken: appleIdentity.idToken,
          nonce: appleIdentity.nonce,
          email: appleIdentity.email,
          fullName: appleIdentity.fullName,
        });
        await finishCloudSignIn(
          session,
          language === 'th'
            ? 'เชื่อมต่อ Apple ID แล้ว และดึงข้อมูลล่าสุดแล้ว'
            : 'Apple ID connected and latest data loaded.',
          appleIdentity.fullName,
        );
      } catch (error) {
        setCloudSession(null);
        clearVelaCloudSession();
        setCloudBootstrapped(true);
        setCloudFeedback(error instanceof Error ? error.message : copy.profile.appleLoginNativeOnly, true);
      } finally {
        setCloudBusy(false);
      }
    }, [
      cloudStatus.configured,
      copy.profile.appleLoginNativeOnly,
      copy.profile.cloudNotConfigured,
      finishCloudSignIn,
      language,
      setCloudFeedback,
    ]);

  useEffect(() => {
    if (!appState || !cloudSessionLoaded) return;

    let cancelled = false;
    let nativeLinkHandle: { remove(): Promise<void> } | null = null;

    const handleUrl = (url: string) => {
      if (cancelled || !url) return;
      void completeCloudAuthFromUrl(url);
    };

    handleUrl(window.location.href);

    const handleHashChange = () => handleUrl(window.location.href);
    window.addEventListener('hashchange', handleHashChange);

    void getInitialVelaDeepLink().then(handleUrl);
    void listenForVelaDeepLinks(handleUrl).then((handle) => {
      nativeLinkHandle = handle;
    });

    return () => {
      cancelled = true;
      window.removeEventListener('hashchange', handleHashChange);
      void nativeLinkHandle?.remove();
    };
  }, [appState, cloudSessionLoaded, completeCloudAuthFromUrl]);

  useEffect(() => {
    if (!cloudSessionLoaded || !appState || cloudBootstrapRef.current) return;
    if (!cloudSession) {
      setCloudBootstrapped(true);
      return;
    }

    cloudBootstrapRef.current = true;
    setCloudBusy(true);
    void finishCloudSignIn(
      cloudSession,
      language === 'th'
        ? 'เชื่อมต่อบัญชีแล้ว และดึงข้อมูลล่าสุดแล้ว'
        : 'Account connected and latest data loaded.',
    )
      .catch((error) => {
        const message = error instanceof Error ? error.message : language === 'th' ? 'โหลดบัญชีไม่สำเร็จ' : 'Could not load your account.';
        if (shouldForgetCloudSession(error)) {
          clearVelaCloudSession();
          setCloudSession(null);
          setGuestMode(true);
          rememberVelaAuthChoice('guest');
          cloudBootstrapRef.current = false;
          setCloudFeedback(message, true);
        } else {
          setCloudFeedback(
            language === 'th'
              ? `ยังใช้ข้อมูลที่เก็บในเครื่องอยู่ ซิงก์บัญชีรอบนี้ไม่สำเร็จ: ${message}`
              : `Using the saved device data. Account sync did not finish this time: ${message}`,
            true,
          );
        }
        setCloudBootstrapped(true);
      })
      .finally(() => setCloudBusy(false));
  }, [appState, cloudSession, cloudSessionLoaded, finishCloudSignIn, language, setCloudFeedback]);

  useEffect(() => {
    if (!appState || !cloudSession || !cloudSessionLoaded || !cloudBootstrapped || !cloudStatus.configured) return;
    const nextSignature = getCloudStateSignature(appState, localLevelBonus);
    if (nextSignature === cloudLastSavedSignatureRef.current) return;

    if (cloudAutoSaveTimerRef.current) {
      window.clearTimeout(cloudAutoSaveTimerRef.current);
    }

    cloudAutoSaveTimerRef.current = window.setTimeout(() => {
      void (async () => {
        const session = await getValidVelaCloudSession(cloudSession);
        setCloudSession(session);
        saveVelaCloudSession(session);
        if (nextSignature === cloudLastSavedSignatureRef.current) return;
        await persistStateToCloud(session, appState);
        setCloudLastSync(new Date().toISOString());
      })().catch((error) => {
        setCloudFeedback(error instanceof Error ? error.message : language === 'th' ? 'ซิงก์บัญชีไม่สำเร็จ' : 'Could not sync account data.', true);
      });
    }, 10_000);

    return () => {
      if (cloudAutoSaveTimerRef.current) {
        window.clearTimeout(cloudAutoSaveTimerRef.current);
      }
    };
  }, [
    appState,
    cloudBootstrapped,
    cloudSession,
    cloudSessionLoaded,
    cloudStatus.configured,
    language,
    localLevelBonus,
    persistStateToCloud,
    setCloudFeedback,
  ]);

  useEffect(() => {
    if (!appState?.setupComplete || !cloudSession || !cloudSessionLoaded || !cloudBootstrapped || !cloudStatus.configured) {
      setServerLeaderboard([]);
      setServerLeaderboardBusy(false);
      return;
    }

    let cancelled = false;
    setServerLeaderboardBusy(true);

    void (async () => {
      const session = await getValidVelaCloudSession(cloudSession);
      setCloudSession(session);
      saveVelaCloudSession(session);
      const cards = await fetchVelaGlobalLeaderboard(session, 50);
      if (!cancelled) setServerLeaderboard(cards);
    })()
      .catch(() => {
        if (!cancelled) setServerLeaderboard([]);
      })
      .finally(() => {
        if (!cancelled) setServerLeaderboardBusy(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    appState?.setupComplete,
    cloudBootstrapped,
    cloudLastSync,
    cloudSession,
    cloudSessionLoaded,
    cloudStatus.configured,
  ]);

  const syncCloudNow = useCallback(async () => {
    setCloudBusy(true);
    try {
      await saveCurrentStateToCloud();
    } catch (error) {
      setCloudFeedback(error instanceof Error ? error.message : language === 'th' ? 'บันทึกออนไลน์ไม่สำเร็จ' : 'Could not save online right now.', true);
    } finally {
      setCloudBusy(false);
    }
  }, [language, saveCurrentStateToCloud, setCloudFeedback]);

  const pullCloudData = useCallback(async () => {
    setCloudBusy(true);
    try {
      if (!cloudStatus.configured) throw new Error(copy.profile.cloudNotConfigured);
      if (!cloudSession) throw new Error(language === 'th' ? 'กรุณาล็อกอินก่อนดึงข้อมูล' : 'Sign in before getting latest data.');

      const session = await getValidVelaCloudSession(cloudSession);
      setCloudSession(session);
      saveVelaCloudSession(session);

      const [profileRow, cloudFriends, serverSubscription] = await Promise.all([
        fetchVelaCloudProfile(session),
        fetchVelaCloudFriends(session).catch(() => []),
        fetchVelaCloudSubscription(session).catch(() => null),
      ]);

      if (!profileRow?.app_state) {
        await saveCurrentStateToCloud(session);
        return;
      }

      const cloudState = sanitizeState({
        ...profileRow.app_state,
        subscription: serverSubscription ?? profileRow.app_state.subscription,
      }, REAL_TODAY);
      const mergedState = mergeCloudStateWithLocalDeviceData(appState ?? null, cloudState, session, cloudFriends, REAL_TODAY);

      skipNextSaveRef.current = false;
      setAppState(mergedState);
      setCloudEmail(session.email);
      const syncedAt = new Date().toISOString();
      setCloudLastSync(syncedAt);
      setCloudFeedback(language === 'th' ? 'ดึงข้อมูลล่าสุดแล้ว' : 'Loaded latest data.');
    } catch (error) {
      setCloudFeedback(error instanceof Error ? error.message : language === 'th' ? 'ดึงข้อมูลล่าสุดไม่สำเร็จ' : 'Could not get latest data right now.', true);
    } finally {
      setCloudBusy(false);
    }
  }, [
    REAL_TODAY,
    appState,
    cloudSession,
    cloudStatus.configured,
    copy.profile.cloudNotConfigured,
    language,
    saveCurrentStateToCloud,
    setCloudFeedback,
  ]);

  const logoutCloud = useCallback(() => {
    clearVelaCloudSession();
    rememberVelaAuthChoice('guest');
    setCloudSession(null);
    setGuestMode(true);
    setCloudPassword('');
    setCloudPasswordConfirm('');
    setCloudLastSync('');
    cloudLastSavedSignatureRef.current = '';
    patchState((current) => ({
      ...current,
      user: {
        ...current.user,
        mode: 'local',
      },
    }));
    setCloudFeedback(language === 'th' ? 'ออกจากระบบแล้ว ข้อมูลในเครื่องยังอยู่' : 'Logged out. Data stays on this device.');
  }, [language, patchState, setCloudFeedback]);

  const upsertFriendFromCard = useCallback((card: PublicFriendCard) => {
    patchState((current) => {
      const nextFriend = {
        code: card.code,
        name: card.name,
        level: card.level,
        exp: card.exp,
        mood: card.mood,
        profilePhoto: card.profilePhoto ?? null,
        sharedAt: card.sharedAt,
      };

      const existingIndex = current.friends.findIndex((friend) => friend.code === card.code);
      if (existingIndex === -1) {
        return {
          ...current,
          setupComplete: true,
          friends: [...current.friends, nextFriend],
        };
      }

      return {
        ...current,
        setupComplete: true,
        friends: current.friends.map((friend, index) => (index === existingIndex ? nextFriend : friend)),
      };
    });
  }, [patchState]);

  // ── Add Friend ──
  const addFriend = async () => {
    const code = friendInput.toUpperCase().trim();
    if (code.length !== 6) { setFriendMsg(language === 'th' ? 'รหัสต้องมี 6 ตัวอักษร' : 'Code must be exactly 6 characters.'); return; }
    if (code === myCode) { setFriendMsg(language === 'th' ? 'นี่คือรหัสของคุณเอง' : "That's your own code."); return; }
    if (friends.find(f => f.code === code)) { setFriendMsg(language === 'th' ? 'เพิ่มไว้แล้ว' : 'Already added.'); return; }

    if (cloudCanAuth && cloudSession) {
      setCloudBusy(true);
      try {
        const session = await getValidVelaCloudSession(cloudSession);
        setCloudSession(session);
        saveVelaCloudSession(session);

        if (appState) {
          await persistStateToCloud(session, appState);
          setCloudLastSync(new Date().toISOString());
        }

        const cloudFriend = await findVelaCloudFriendByCode(session, code);

        if (!cloudFriend) {
          setFriendMsg(language === 'th' ? 'ไม่พบรหัสนี้' : 'That code was not found.');
          return;
        }

        await addVelaCloudFriend(session, cloudFriend.ownerId);
        const friendCard = cloudFriend.card;
        upsertFriendCard(friendCard);
        upsertFriendFromCard(friendCard);
        setFriendInput('');
        setFriendMsg(
          language === 'th'
            ? `เพิ่ม ${friendCard.name} แล้ว`
            : `${friendCard.name} added.`,
        );
        const cloudFriends = await fetchVelaCloudFriends(session).catch(() => []);
        patchState((current) => ({
          ...current,
          friends: mergeFriendProfiles(current.friends, cloudFriends),
        }));
        setTimeout(() => setFriendMsg(''), 2500);
        return;
      } catch (error) {
        setFriendMsg(error instanceof Error ? error.message : language === 'th' ? 'เพิ่มเพื่อนไม่สำเร็จ' : 'Could not add that friend.');
        return;
      } finally {
        setCloudBusy(false);
      }
    }

    const friendCard = findFriendCardByCode(code);
    if (!friendCard) {
      setFriendMsg(
        language === 'th'
          ? 'เพิ่มด้วยรหัสออนไลน์ต้องล็อกอินก่อน หรือให้เพื่อนส่งไฟล์เพื่อนมาก่อน'
          : 'Sign in to add by online code, or ask your friend to share their friend file first.',
      );
      return;
    }
    upsertFriendFromCard(friendCard);
    setFriendInput('');
    setFriendMsg(language === 'th' ? `เพิ่ม ${friendCard.name} แล้ว` : `${friendCard.name} added.`);
    setTimeout(() => setFriendMsg(''), 2500);
  };

  const removeFriend = async (index: number) => {
    const targetFriend = friends[index];
    if (!targetFriend) return;

    patchState((current) => ({
      ...current,
      friends: current.friends.filter((friend) => friend.code !== targetFriend.code),
    }));

    if (!cloudCanAuth || !cloudSession) {
      setFriendMsg(language === 'th' ? 'ลบเพื่อนในเครื่องนี้แล้ว' : 'Friend removed on this device.');
      setTimeout(() => setFriendMsg(''), 2500);
      return;
    }

    setCloudBusy(true);
    try {
      const session = await getValidVelaCloudSession(cloudSession);
      setCloudSession(session);
      saveVelaCloudSession(session);
      const cloudFriend = await findVelaCloudFriendByCode(session, targetFriend.code);

      if (cloudFriend) {
        await removeVelaCloudFriend(session, cloudFriend.ownerId);
      }

      setFriendMsg(language === 'th' ? 'ลบเพื่อนแล้ว' : 'Friend removed.');
    } catch (error) {
      setFriendMsg(
        error instanceof Error
          ? error.message
          : language === 'th'
            ? 'ลบในเครื่องแล้ว'
            : 'Removed on this device.',
      );
    } finally {
      setCloudBusy(false);
      setTimeout(() => setFriendMsg(''), 3000);
    }
  };

  const copyMyCode = async () => {
    navigator.clipboard.writeText(myCode).catch(() => {});
    setCopyLabel(language === 'th' ? 'คัดลอกแล้ว' : 'Copied!');
    setTimeout(() => setCopyLabel(copy.profile.copy), 2000);

    if (!cloudCanAuth || !cloudSession || !appState) return;

    setCloudBusy(true);
    try {
      const session = await getValidVelaCloudSession(cloudSession);
      setCloudSession(session);
      saveVelaCloudSession(session);
      await persistStateToCloud(session, appState);
      setCloudLastSync(new Date().toISOString());
      setFriendShareMsg(language === 'th' ? 'รหัสนี้พร้อมให้เพื่อนเพิ่มออนไลน์แล้ว' : 'This code is ready for online friend requests.');
    } catch {
      setFriendShareMsg(language === 'th' ? 'คัดลอกแล้ว แต่ยังซิงก์รหัสออนไลน์ไม่สำเร็จ' : 'Copied, but the online code did not sync yet.');
    } finally {
      setCloudBusy(false);
      setTimeout(() => setFriendShareMsg(''), 3000);
    }
  };

  const setSupportFeedback = useCallback((message: string, isError = false) => {
    setSupportMsg(message);
    setSupportMsgIsError(isError);
    if (supportMsgTimeoutRef.current) {
      window.clearTimeout(supportMsgTimeoutRef.current);
    }
    supportMsgTimeoutRef.current = window.setTimeout(() => setSupportMsg(''), 4500);
  }, []);

  const refreshSupportReplies = useCallback(async (showFeedback = false) => {
    if (!appState || myCode === '------') return;
    if (!cloudSession) {
      if (showFeedback) {
        setSupportFeedback(
          language === 'th'
            ? 'ล็อกอินก่อนเปิดห้องแชตแอดมิน'
            : 'Sign in before opening the admin chat.',
          true,
        );
      }
      return;
    }

    try {
      const endpoint = getSupportApiUrl();
      const session = await getValidVelaCloudSession(cloudSession);
      setCloudSession(session);
      saveVelaCloudSession(session);
      const email = appState.user.email || session.email || '';
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          intent: 'replies',
          playerCode: myCode,
          email,
        }),
      });
      if (!response.ok) throw new Error('reply_fetch_failed');
      const payload = (await response.json()) as { replies?: SupportReply[]; messages?: unknown[] };
      const replies = Array.isArray(payload.replies)
        ? payload.replies.filter((reply): reply is SupportReply => Boolean(
            reply &&
            typeof reply.id === 'string' &&
            typeof reply.reply === 'string' &&
            typeof reply.createdAt === 'string',
          ))
        : [];
      const messages = Array.isArray(payload.messages)
        ? payload.messages
            .map((message) => normalizeSupportThread(message))
            .filter((message): message is SupportThread => message !== null)
        : [];
      setSupportReplies(replies);
      setSupportThreads(buildSupportThreads(messages, replies));
      if (showFeedback) {
        setSupportFeedback(
          language === 'th'
            ? messages.length > 0 || replies.length > 0 ? `เจอห้องแชท ${Math.max(messages.length, replies.length)} รายการ` : copy.settings.contactNoReplies
            : messages.length > 0 || replies.length > 0 ? `${Math.max(messages.length, replies.length)} chat threads found.` : copy.settings.contactNoReplies,
        );
      }
    } catch {
      if (showFeedback) setSupportFeedback(copy.settings.contactFailed, true);
    }
  }, [appState, cloudSession, copy.settings.contactFailed, copy.settings.contactNoReplies, language, myCode, setSupportFeedback]);

  const submitSupportMessage = async () => {
    if (!appState || supportBusy) return;

    const message = supportMessage.trim();
    if (message.length < 10) {
      setSupportFeedback(copy.settings.contactShort, true);
      return;
    }

    setSupportBusy(true);
    try {
      const endpoint = getSupportApiUrl();
      const sessionForSupport = cloudSession ? await getValidVelaCloudSession(cloudSession) : null;
      if (sessionForSupport) {
        setCloudSession(sessionForSupport);
        saveVelaCloudSession(sessionForSupport);
      }
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          ...(sessionForSupport ? { Authorization: `Bearer ${sessionForSupport.accessToken}` } : {}),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          category: supportCategory,
          message,
          userId: appState.user.id,
          email: appState.user.email || sessionForSupport?.email || '',
          displayName: profileName,
          playerCode: myCode,
          appVersion: appState.version,
          language,
          device: {
            platform: healthRuntime.available ? 'ios' : 'web',
            userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          },
          page: typeof window !== 'undefined' ? window.location.href : '',
        }),
      });

      if (!response.ok) throw new Error('support_failed');
      const payload = (await response.json().catch(() => ({}))) as { message?: unknown };
      const sentThread = normalizeSupportThread(payload.message) ?? {
        id: `local-${Date.now()}`,
        category: supportCategory,
        message,
        status: 'open' as const,
        createdAt: new Date().toISOString(),
        replies: [],
      };
      setSupportThreads((current) => buildSupportThreads([sentThread, ...current], supportReplies));
      setSupportMessage('');
      setSupportChatOpen(true);
      setSupportFeedback(copy.settings.contactSent);
      void refreshSupportReplies(false);
      showReminderToast(
        language === 'th' ? 'ส่งถึงแอดมินแล้ว' : 'Sent to admin',
        language === 'th' ? 'ข้อความจะไปอยู่ใน Inbox หลังบ้าน' : 'Your message is now in the admin inbox.',
      );
    } catch {
      setSupportFeedback(copy.settings.contactFailed, true);
    } finally {
      setSupportBusy(false);
    }
  };

  useEffect(() => {
    if (!appState || myCode === '------') return;
    void refreshSupportReplies(false);
    const intervalId = window.setInterval(() => {
      void refreshSupportReplies(false);
    }, 5 * 60 * 1000);
    return () => window.clearInterval(intervalId);
  }, [appState, myCode, refreshSupportReplies]);

  const exportFriendCard = () => {
    const payload: PublicFriendCard = {
      version: FRIEND_CARD_VERSION,
      code: myCode,
      name: profileName,
      level: L,
      exp: T,
      mood: todayMood,
      profilePhoto,
      sharedAt: new Date().toISOString(),
    };

    upsertFriendCard(payload);

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `vela-friend-card-${myCode}.json`;
    anchor.click();
    URL.revokeObjectURL(url);

    setFriendShareMsg(language === 'th' ? 'บันทึกไฟล์เพื่อนแล้ว ส่งไฟล์นี้ให้เพื่อนเพื่อเชื่อมต่อ' : 'Friend file saved. Share it to connect.');
    setTimeout(() => setFriendShareMsg(''), 3000);
  };

  const importFriendCard = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw);
      const friendCard = sanitizePublicFriendCard(parsed);

      if (!friendCard) {
        setFriendMsg(language === 'th' ? 'ไฟล์นี้ใช้เพิ่มเพื่อนไม่ได้' : 'That file cannot be used to add a friend.');
        return;
      }

      if (friendCard.code === myCode) {
        setFriendMsg(language === 'th' ? 'นี่คือไฟล์ของคุณเอง' : "That's your own file.");
        return;
      }

      upsertFriendCard(friendCard);
      upsertFriendFromCard(friendCard);
      setFriendMsg(language === 'th' ? `เพิ่ม ${friendCard.name} แล้ว` : `${friendCard.name} added.`);
    } catch {
      setFriendMsg(language === 'th' ? 'อ่านไฟล์นี้ไม่ได้' : 'Could not read that file.');
    } finally {
      event.target.value = '';
      setTimeout(() => setFriendMsg(''), 3000);
    }
  };

  const exportBackup = () => {
    if (!appState) return;
    const payload: BackupPayload = {
      ...appState,
      exportedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `vela-health-${REAL_TODAY}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    setBackupMsg(language === 'th' ? 'สำรองข้อมูลแล้ว' : 'Backup saved.');
    setTimeout(() => setBackupMsg(''), 2500);
  };

  const importBackup = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw);

      if (!window.confirm(language === 'th' ? 'กู้คืนข้อมูลนี้แทนข้อมูลปัจจุบันใช่ไหม?' : 'Restore this backup over current data?')) {
        event.target.value = '';
        return;
      }

      const nextState = sanitizeState(parsed, REAL_TODAY);
      healthAutoSyncRef.current = false;
      setAppState({
        ...nextState,
        setupComplete: true,
      });
      setCurrentDate(REAL_TODAY);
      setActiveTab(nextState.preferences.startTab);
      setBackupMsg(language === 'th' ? 'กู้คืนข้อมูลแล้ว' : 'Backup restored.');
    } catch {
      setBackupMsg(language === 'th' ? 'กู้คืนข้อมูลไม่สำเร็จ' : 'Could not restore that backup.');
    } finally {
      event.target.value = '';
      setTimeout(() => setBackupMsg(''), 3000);
    }
  };

  const updateProfileName = (value: string) => {
    patchState((current) => ({
      ...current,
      setupComplete: true,
      profile: {
        ...current.profile,
        name: value,
      },
    }));
  };

  const updateProfilePhoto = useCallback(async (file: File | undefined | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setProfilePhotoFeedback(copy.profile.profilePhotoInvalid);
      return;
    }

    try {
      const photo = await buildProgressPhoto(file);
      patchState((current) => ({
        ...current,
        setupComplete: true,
        profile: {
          ...current.profile,
          profilePhoto: photo,
        },
      }));
      setProfilePhotoFeedback(copy.profile.profilePhotoSaved);
    } catch {
      setProfilePhotoFeedback(copy.profile.profilePhotoFailed);
    }
  }, [
    copy.profile.profilePhotoFailed,
    copy.profile.profilePhotoInvalid,
    copy.profile.profilePhotoSaved,
    patchState,
    setProfilePhotoFeedback,
  ]);

  const handleProfilePhotoInput = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    void updateProfilePhoto(file);
  };

  const removeProfilePhoto = () => {
    patchState((current) => ({
      ...current,
      setupComplete: true,
      profile: {
        ...current.profile,
        profilePhoto: null,
      },
    }));
    setProfilePhotoFeedback(copy.profile.profilePhotoRemoved);
  };

  const updateUsername = (value: string) => {
    patchState((current) => ({
      ...current,
      setupComplete: true,
      user: {
        ...current.user,
        username: value,
      },
    }));
  };

  const updateEmail = (value: string) => {
    patchState((current) => ({
      ...current,
      setupComplete: true,
      user: {
        ...current.user,
        email: value,
      },
    }));
  };

  const finishOnboarding = () => {
    const selectedPlan = STARTER_PLANS.find((plan) => plan.id === starterPlan) ?? STARTER_PLANS[0];
    patchState((current) => ({
      ...current,
      setupComplete: true,
      profile: {
        ...current.profile,
        name: onboardingName.trim() || current.profile.name || 'Vela',
        goals: selectedPlan.goals,
        energy: normalizedOnboardingEnergy,
      },
    }));
    setActiveTab('home');
    setCurrentDate(REAL_TODAY);
  };

  const updateOnboardingEnergyProfile = <K extends keyof EnergyProfile>(key: K, value: EnergyProfile[K]) => {
    setOnboardingEnergyProfile((current) => normalizeEnergyProfile({
      ...current,
      [key]: value,
    }));
  };

  const updateGoal = (metric: keyof Goals, value: number) => {
    patchState((current) => ({
      ...current,
      setupComplete: true,
      profile: {
        ...current.profile,
        goals: {
          ...current.profile.goals,
          [metric]: sanitizeGoalValue(metric, Number(value) || 0),
        },
      },
    }));
  };

  const updateEnergyProfile = <K extends keyof typeof energyProfile>(key: K, value: (typeof energyProfile)[K]) => {
    patchState((current) => ({
      ...current,
      setupComplete: true,
      profile: {
        ...current.profile,
        energy: normalizeEnergyProfile({
          ...current.profile.energy,
          [key]: value,
        }),
      },
    }));
  };

  const updatePreference = <K extends keyof typeof preferences>(key: K, value: (typeof preferences)[K]) => {
    patchState((current) => ({
      ...current,
      preferences: {
        ...current.preferences,
        [key]: value,
      },
    }));
  };

  const pushNotificationEvent = useCallback((title: string, body: string, kind: AppNotificationKind = 'system') => {
    setNotificationEvents((current) => {
      const next = [
        {
          id: `notice_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          title,
          body,
          kind,
          createdAt: new Date().toISOString(),
        },
        ...current,
      ].slice(0, 30);
      persistNotificationEvents(next);
      return next;
    });
  }, []);

  const showReminderToast = useCallback((title: string, body: string, record = true) => {
    if (record) {
      pushNotificationEvent(title, body, 'system');
    }
    setReminderToast({ title, body });
    if (reminderToastTimeoutRef.current) {
      window.clearTimeout(reminderToastTimeoutRef.current);
    }
    reminderToastTimeoutRef.current = window.setTimeout(() => setReminderToast(null), 4200);
  }, [pushNotificationEvent]);

  const getReminderCopy = useCallback((reminderId: ReminderId) => {
    if (reminderId === 'food') {
      const title = language === 'th' ? 'เช็กมื้ออาหาร' : 'Meal check';
      return !todayHasLoggedFood
        ? {
            title,
            body: language === 'th'
              ? 'ยังไม่มีอาหารวันนี้ เพิ่มมื้อเร็ว ๆ เพื่อให้สมดุล TDEE ใช้งานได้'
              : 'No food logged yet. Add a quick meal so today’s TDEE balance is useful.',
          }
        : {
            title,
            body: language === 'th'
              ? `บันทึกแล้ว ${todayEnergy.loggedCaloriesIn.toLocaleString()} kcal ถ้ามีมื้อที่ตกหล่นเติมก่อนจบวันได้เลย`
              : `${todayEnergy.loggedCaloriesIn.toLocaleString()} kcal logged so far. Add anything missing before the day closes.`,
          };
    }

    if (reminderId === 'catchup') {
      const gaps = [
        todayEntry.water < goals.water ? `${metricLabels.water} ${Math.ceil(goals.water - todayEntry.water)} ${metricUnits.water}` : '',
        todayEntry.steps < goals.steps ? `${metricLabels.steps} ${(goals.steps - todayEntry.steps).toLocaleString()} ${metricUnits.steps}` : '',
        todayEntry.workout < goals.workout ? `${metricLabels.workout} ${Math.ceil(goals.workout - todayEntry.workout)} ${metricUnits.workout}` : '',
        todayEntry.sleep < goals.sleep ? `${metricLabels.sleep} ${(goals.sleep - todayEntry.sleep).toFixed(1)} ${metricUnits.sleep}` : '',
        !todayHasLoggedFood ? copy.home.foodPlaceholder : '',
      ].filter(Boolean);

      return gaps.length > 0
        ? {
            title: language === 'th' ? 'เก็บเป้าที่ยังเหลือ' : 'Goal catch-up',
            body: language === 'th' ? `ยังเหลือ: ${gaps.slice(0, 3).join(', ')}` : `Still open: ${gaps.slice(0, 3).join(', ')}.`,
          }
        : {
            title: language === 'th' ? 'เก็บเป้าที่ยังเหลือ' : 'Goal catch-up',
            body: language === 'th' ? 'วันนี้ดูสมดุลแล้ว เพิ่มโน้ตหรือค่อย ๆ ผ่อนก่อนนอนได้เลย' : 'Today is looking balanced. Add a note or wind down for tomorrow.',
          };
    }

    return REMINDER_COPY_BY_LANGUAGE[language][reminderId];
  }, [copy.home.foodPlaceholder, goals, language, metricLabels, metricUnits, todayEnergy.loggedCaloriesIn, todayEntry.sleep, todayEntry.steps, todayEntry.water, todayEntry.workout, todayHasLoggedFood]);

  const buildNativeReminderConfigs = useCallback(() => {
    const settings = appState?.profile.reminders ?? DEFAULT_REMINDERS;
    let freeEnabledCount = 0;
    return REMINDER_ORDER.map((reminderId) => {
      const copy = getReminderCopy(reminderId);
      const enabled = settings[reminderId].enabled && (
        subscriptionIsPremium || ++freeEnabledCount <= FREE_REMINDER_LIMIT
      );
      return {
        id: reminderId,
        enabled,
        time: settings[reminderId].time,
        title: copy.title,
        body: copy.body,
      };
    });
  }, [appState?.profile.reminders, getReminderCopy, subscriptionIsPremium]);

  const triggerReminder = useCallback((reminderId: ReminderId) => {
    const copy = getReminderCopy(reminderId);
    pushNotificationEvent(copy.title, copy.body, 'reminder');
    if (preferences.reminderBanners) {
      showReminderToast(copy.title, copy.body, false);
    }

    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification(copy.title, {
          body: copy.body,
          tag: `vela-${reminderId}`,
        });
      } catch {
        // Ignore Notification constructor failures and keep the in-app toast.
      }
    }
  }, [getReminderCopy, preferences.reminderBanners, pushNotificationEvent, showReminderToast]);

  const requestNotificationPermission = async () => {
    if (nativeReminderStatus.available) {
      try {
        const permission = await requestNativeReminderPermission();
        setNativeReminderStatus(permission);

        if (canScheduleNativeReminders(permission.status)) {
          await syncNativeDailyReminders(buildNativeReminderConfigs());
          showReminderToast('iPhone alerts enabled', 'Vela can now schedule daily local reminders on this iPhone.');
        } else if (permission.status === 'denied') {
          showReminderToast('Alerts blocked', 'iPhone notifications are blocked in system settings.');
        }
      } catch {
        showReminderToast('Alerts unavailable', 'The iPhone reminder bridge could not start right now.');
      }
      return;
    }

    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotificationState('unsupported');
      showReminderToast('In-app reminders ready', 'Vela can remind you while the app is open.');
      return;
    }

    try {
      const permission = await Notification.requestPermission();
      setNotificationState(permission);

      if (permission === 'granted') {
        showReminderToast('Alerts enabled', 'Vela can now remind you at your chosen times.');
      } else if (permission === 'denied') {
        showReminderToast('Alerts blocked', 'System alerts are blocked, but in-app reminders still work while open.');
      }
    } catch {
      showReminderToast('Alerts unavailable', 'Vela could not enable reminders right now.');
    }
  };

  const previewNotification = useCallback((reminderId: ReminderId) => {
    const reminderCopy = getReminderCopy(reminderId);
    pushNotificationEvent(reminderCopy.title, reminderCopy.body, 'reminder');
    showReminderToast(reminderCopy.title, reminderCopy.body, false);
  }, [getReminderCopy, pushNotificationEvent, showReminderToast]);

  const updateReminder = (reminderId: ReminderId, patch: Partial<ReminderSetting>) => {
    const currentReminders = appState?.profile.reminders;
    const currentReminderSnapshot = currentReminders?.[reminderId];
    if (patch.enabled === true && currentReminders && !currentReminderSnapshot?.enabled && !subscriptionIsPremium) {
      const activeCount = REMINDER_ORDER.filter((id) => currentReminders[id].enabled).length;
      if (activeCount >= FREE_REMINDER_LIMIT) {
        showReminderToast(
          language === 'th' ? 'ฟรีเปิดได้ 2 รายการ' : 'Free includes 2 reminders',
          language === 'th'
            ? 'ปิดรายการอื่นก่อน หรือใช้ Premium เพื่อเปิด Smart Reminders ได้ทุกอัน'
            : 'Turn one off first, or use Premium to enable every Smart Reminder.',
        );
        return;
      }
    }

    patchState((current) => {
      const currentReminder = current.profile.reminders[reminderId];
      const nextTime =
        typeof patch.time === 'string' && /^\d{2}:\d{2}$/.test(patch.time)
          ? patch.time
          : currentReminder.time;

      return {
        ...current,
        setupComplete: true,
        profile: {
          ...current.profile,
          reminders: {
            ...current.profile.reminders,
            [reminderId]: {
              ...currentReminder,
              ...patch,
              time: nextTime,
            },
          },
        },
      };
    });

    if (patch.enabled === true) {
      void requestNotificationPermission();
    }
  };

  useEffect(() => {
    if (!appState) return;
    if (!nativeReminderStatus.available || !canScheduleNativeReminders(nativeReminderStatus.status)) return;

    void syncNativeDailyReminders(buildNativeReminderConfigs()).catch(() => {
      // Keep browser/in-app reminders alive even if native scheduling fails.
    });
  }, [appState, buildNativeReminderConfigs, nativeReminderStatus.available, nativeReminderStatus.status]);

  useEffect(() => {
    if (!appState) return;

    const runReminderCheck = () => {
      const now = new Date();
      const minuteKey = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const todayKey = getDateKey(now);

      REMINDER_ORDER.forEach((reminderId) => {
        const config = appState.profile.reminders[reminderId];
        if (!config.enabled || config.time !== minuteKey) return;

        const logKey = `${reminderId}:${todayKey}:${minuteKey}`;
        if (reminderLogRef.current[logKey]) return;

        reminderLogRef.current = {
          ...reminderLogRef.current,
          [logKey]: new Date().toISOString(),
        };
        persistReminderLog(reminderLogRef.current);
        triggerReminder(reminderId);
      });
    };

    runReminderCheck();
    const intervalId = window.setInterval(runReminderCheck, 30000);
    return () => window.clearInterval(intervalId);
  }, [appState, triggerReminder]);

  useEffect(() => {
    if (!appState || !preferences.reminderBanners) return;

    const timeoutId = window.setTimeout(() => {
      const now = new Date();
      const todayKey = getDateKey(now);
      const hour = now.getHours();
      const candidates: Array<{ id: string; title: string; body: string }> = [];

      if (hour >= 6 && hour < 11 && todayEntry.water === 0 && !todayHasLoggedFood) {
        candidates.push({
          id: 'morning-plan',
          title: language === 'th' ? 'เริ่มวันนี้เบา ๆ' : 'Start gently',
          body: language === 'th'
            ? 'น้ำ 1 แก้วกับมื้อแรก จะทำให้คะแนนวันนี้เริ่มเดินทันที'
            : 'A glass of water and your first meal will get today moving.',
        });
      }

      if (hour >= 11 && hour < 16 && !todayHasLoggedFood) {
        candidates.push({
          id: 'meal-check',
          title: language === 'th' ? 'ยังไม่มีมื้อวันนี้' : 'No meal yet',
          body: language === 'th'
            ? 'เพิ่มอาหารสั้น ๆ เพื่อให้แคลและ TDEE วันนี้ตรงขึ้น'
            : 'Add a quick meal so today’s calories and TDEE stay useful.',
        });
      }

      if (todayEntry.water >= goals.water && goals.water > 0) {
        candidates.push({
          id: 'water-win',
          title: language === 'th' ? 'น้ำครบเป้าแล้ว' : 'Water goal done',
          body: language === 'th'
            ? 'ดีมาก วันนี้เหลือเก็บเป้าอื่นต่อแบบไม่ต้องเร่ง'
            : 'Nice. Keep the rest of the day steady.',
        });
      }

      if (hour >= 18) {
        const gapCount = [
          todayEntry.steps < goals.steps,
          todayEntry.water < goals.water,
          todayEntry.sleep < goals.sleep,
          todayEntry.workout < goals.workout,
          !todayHasLoggedFood,
        ].filter(Boolean).length;
        if (gapCount >= 2) {
          candidates.push({
            id: 'evening-catchup',
            title: language === 'th' ? 'เก็บวันนี้อีกนิด' : 'Small catch-up',
            body: language === 'th'
              ? 'เลือกทำแค่ 1 อย่างตอนนี้ คะแนนวันนี้จะไม่หลุดไกล'
              : 'Pick one tiny action now and today stays on track.',
          });
        }
      }

      if (hour >= 21 && todayEntry.sleep < goals.sleep) {
        candidates.push({
          id: 'sleep-countdown',
          title: language === 'th' ? 'เตรียมพักผ่อน' : 'Wind down',
          body: language === 'th'
            ? 'ใกล้เวลาสรุปวันแล้ว ปิดจอไวขึ้นนิดเดียวก็ช่วยเป้าการนอน'
            : 'Day wrap-up is close. A slightly earlier wind-down helps sleep.',
        });
      }

      const selected = candidates.find((candidate) => !tinyNudgeLogRef.current[`${todayKey}:${candidate.id}`]);
      if (!selected) return;

      const lastAny = tinyNudgeLogRef.current[`last:${todayKey}`];
      if (lastAny && now.getTime() - new Date(lastAny).getTime() < 90 * 60 * 1000) return;

      tinyNudgeLogRef.current = {
        ...tinyNudgeLogRef.current,
        [`${todayKey}:${selected.id}`]: now.toISOString(),
        [`last:${todayKey}`]: now.toISOString(),
      };
      persistTinyNudgeLog(tinyNudgeLogRef.current);
      showReminderToast(selected.title, selected.body);
    }, 1400);

    return () => window.clearTimeout(timeoutId);
  }, [
    appState,
    goals.sleep,
    goals.steps,
    goals.water,
    goals.workout,
    language,
    preferences.reminderBanners,
    showReminderToast,
    todayEntry.sleep,
    todayEntry.steps,
    todayEntry.water,
    todayEntry.workout,
    todayHasLoggedFood,
  ]);

  useEffect(() => {
    if (!appState || subscriptionIsPremium) return;
    const enabledIds = REMINDER_ORDER.filter((reminderId) => appState.profile.reminders[reminderId].enabled);
    if (enabledIds.length <= FREE_REMINDER_LIMIT) return;
    const allowedIds = new Set(enabledIds.slice(0, FREE_REMINDER_LIMIT));

    patchState((current) => ({
      ...current,
      profile: {
        ...current.profile,
        reminders: {
          water: { ...current.profile.reminders.water, enabled: allowedIds.has('water') },
          food: { ...current.profile.reminders.food, enabled: allowedIds.has('food') },
          move: { ...current.profile.reminders.move, enabled: allowedIds.has('move') },
          catchup: { ...current.profile.reminders.catchup, enabled: allowedIds.has('catchup') },
          sleep: { ...current.profile.reminders.sleep, enabled: allowedIds.has('sleep') },
        },
      },
    }));
  }, [appState, patchState, subscriptionIsPremium]);

  const resetAllData = () => {
    if (!window.confirm('Delete all health data saved on this device and start over?')) return;
    clearStoredState();
    clearVelaCloudSession();
    clearVelaAuthChoice();
    localStorage.removeItem(FRIEND_CARD_REGISTRY_KEY);
    localStorage.removeItem(REMINDER_LOG_KEY);
    localStorage.removeItem(NOTIFICATION_EVENTS_KEY);
    localStorage.removeItem(TINY_NUDGE_LOG_KEY);
    reminderLogRef.current = {};
    tinyNudgeLogRef.current = {};
    const freshState = createDefaultState(REAL_TODAY);
    healthAutoSyncRef.current = false;
    setAppState(freshState);
    setCurrentDate(REAL_TODAY);
    setActiveTab('home');
    setFriendInput('');
    setFriendMsg('');
    setFriendShareMsg('');
    setCloudSession(null);
    setGuestMode(false);
    setCloudEmail('');
    setCloudPassword('');
    setCloudPasswordConfirm('');
    setCloudLastSync('');
    setCloudMsg('');
    cloudLastSavedSignatureRef.current = '';
    setHealthMsg('');
    setBillingMsg('');
    setBillingRuntime(null);
    setNotificationEvents([]);
    setLocalLevelBonus(0);
    setProfilePhotoMsg('');
    setFoodMsg('');
    setBackupMsg('Data reset.');
    setTimeout(() => setBackupMsg(''), 2500);
  };

  // Don't render until hydrated (avoids localStorage SSR mismatch)
  if (!appState) {
    return (
      <div id="app" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ color: 'var(--text-g)', fontSize: '0.9rem' }}>Loading…</div>
      </div>
    );
  }

  if (!cloudSessionLoaded || (cloudSession && !cloudBootstrapped)) {
    return (
      <div id="app" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ color: 'var(--text-g)', fontSize: '0.9rem' }}>
          {language === 'th' ? 'กำลังโหลดบัญชี...' : 'Loading account...'}
        </div>
      </div>
    );
  }

  if (!cloudSession && !guestMode) {
    const isSignup = cloudAuthMode === 'signup';
    const authTitle = language === 'th'
      ? isSignup ? 'สมัครสมาชิก Vela' : 'ล็อกอินเข้า Vela'
      : isSignup ? 'Create your Vela account' : 'Sign in to Vela';
    const authBody = language === 'th'
      ? 'ใช้อีเมลกับรหัสผ่านที่ตั้งเอง เพื่อเก็บข้อมูลไว้กับบัญชี และกลับมาใช้ต่อบนเครื่องอื่นได้'
      : 'Use email and your own password so your data stays with your account and follows you to another device.';
    const authFoot = !cloudStatus.configured
      ? copy.profile.cloudNotConfigured
      : cloudAuthChecked && !cloudAuthReady
      ? language === 'th'
        ? `ระบบบัญชีออนไลน์ยังไม่พร้อม: ${cloudAuthProblem}`
        : `Online account setup is not ready: ${cloudAuthProblem}`
      : cloudMsg || (language === 'th'
        ? 'ใส่อีเมลและรหัสผ่านของตัวเอง แล้วกดเข้าแอปได้เลย'
        : 'Enter your email and password, then continue.');

    return (
      <div id="app" className={preferences.reduceMotion ? 'reduce-motion' : undefined}>
        <div className="vela-onboarding-backdrop vela-auth-backdrop">
          <div className="vela-onboarding-card vela-auth-card">
            <img className="vela-brand-logo" src="/brand/vela-logo.svg" alt="Vela logo" />
            <div className="vela-onboarding-kicker">{isSignup ? (language === 'th' ? 'สมัครสมาชิก' : 'Create account') : (language === 'th' ? 'ล็อกอิน' : 'Sign in')}</div>
            <h2>{authTitle}</h2>
            <p>{authBody}</p>

            <div className="choice-row vela-auth-mode-row">
              <button
                type="button"
                className={`choice-chip${cloudAuthMode === 'signin' ? ' active' : ''}`}
                onClick={() => setCloudAuthMode('signin')}
              >
                {language === 'th' ? 'มีบัญชีแล้ว' : 'I have an account'}
              </button>
              <button
                type="button"
                className={`choice-chip${cloudAuthMode === 'signup' ? ' active' : ''}`}
                onClick={() => setCloudAuthMode('signup')}
              >
                {language === 'th' ? 'สมัครใหม่' : 'Sign up'}
              </button>
              <button
                type="button"
                className="choice-chip guest-chip"
                onClick={() => {
                  rememberVelaAuthChoice('guest');
                  setGuestMode(true);
                  setCloudMsg('');
                }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: 4, verticalAlign: 'middle' }}>
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                  <circle cx="12" cy="7" r="4"></circle>
                </svg>
                {language === 'th' ? 'ใช้แบบไม่ล็อกอิน (Guest)' : 'Continue as Guest'}
              </button>
            </div>

            {isSignup && (
              <label className="vela-onboarding-field">
                <span>{copy.onboarding.name}</span>
                <input
                  type="text"
                  placeholder={copy.onboarding.namePlaceholder}
                  value={cloudAuthName}
                  onChange={(event) => setCloudAuthName(event.target.value)}
                />
              </label>
            )}

            <label className="vela-onboarding-field">
              <span>{copy.profile.cloudEmail}</span>
              <input
                type="email"
                placeholder="name@example.com"
                value={cloudEmail}
                onChange={(event) => setCloudEmail(event.target.value)}
              />
            </label>

            <label className="vela-onboarding-field">
              <span>{copy.profile.cloudPassword}</span>
              <input
                type="password"
                autoComplete={isSignup ? 'new-password' : 'current-password'}
                placeholder={language === 'th' ? 'อย่างน้อย 8 ตัวอักษร' : 'At least 8 characters'}
                value={cloudPassword}
                onChange={(event) => setCloudPassword(event.target.value)}
              />
            </label>

            {isSignup && (
              <label className="vela-onboarding-field">
                <span>{copy.profile.cloudPasswordConfirm}</span>
                <input
                  type="password"
                  autoComplete="new-password"
                  placeholder={language === 'th' ? 'พิมพ์รหัสผ่านอีกครั้ง' : 'Type it again'}
                  value={cloudPasswordConfirm}
                  onChange={(event) => setCloudPasswordConfirm(event.target.value)}
                />
              </label>
            )}

            <div className="cloud-actions vela-auth-actions">
              <button type="button" onClick={signInWithApple} disabled={!cloudCanAuth || cloudBusy}>
                {copy.profile.signInWithApple}
              </button>
            </div>

            <button type="button" className="vela-onboarding-cta" onClick={submitCloudPasswordAuth} disabled={!cloudCanAuth || cloudBusy}>
              {isSignup ? (language === 'th' ? 'สมัครและเข้าแอป' : 'Create account') : (language === 'th' ? 'ล็อกอินเข้าแอป' : 'Sign in')}
            </button>

            <div className="settings-foot vela-auth-foot" style={{ color: cloudMsgIsError || (cloudAuthChecked && !cloudAuthReady) ? 'var(--orn)' : cloudMsg ? '#4ade80' : 'var(--text-g)' }}>
              {authFoot}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const reminderSettings = appState.profile.reminders;
  const enabledReminderCount = REMINDER_ORDER.filter((reminderId) => reminderSettings[reminderId].enabled).length;
  const reminderOverviewRows = REMINDER_ORDER.map((reminderId) => ({
    id: reminderId,
    config: reminderSettings[reminderId],
    meta: REMINDER_META_BY_LANGUAGE[language][reminderId],
    copy: getReminderCopy(reminderId),
  }));

  /* ════════════════════════════════════
     RENDER
     ════════════════════════════════════ */
  return (
    <div id="app" className={preferences.reduceMotion ? 'reduce-motion' : undefined}>
      {reminderToast && (
        <div className="reminder-toast">
          <div className="reminder-toast-label">Vela Reminder</div>
          <strong>{reminderToast.title}</strong>
          <span>{reminderToast.body}</span>
        </div>
      )}

      {appState && (
        <FloatingDevTools
          appState={appState}
          currentDate={currentDate}
          goals={goals}
          language={language}
          monthlyBaseExp={monthlyBaseExp}
          onPreviewNotification={previewNotification}
          onLevelBonusChange={setLocalLevelBonus}
          patchState={patchState}
          realToday={REAL_TODAY}
          reminderRows={reminderOverviewRows}
          setActiveTab={setActiveTab}
          setCurrentDate={setCurrentDate}
        />
      )}

      {/* ── HOME TAB ── */}
      <div className={`scroll-area tab-view${activeTab === 'home' ? '' : ' hidden-tab'}`} id="view-home" style={{ display: activeTab === 'home' ? 'block' : 'none' }}>

        {/* Header */}
        <div className="header">
          <div>
            <div className="greeting">
              {copy.home.greeting},{' '}
              <button type="button" className="level-pill-button" onClick={() => setRankSheetOpen(true)}>
                Lv.<span>{L}</span>
              </button>
            </div>
            <div className="user-name">
              {profileName}{' '}
              <span style={{ fontSize: '0.9rem', fontWeight: 500, color: 'var(--text-g)' }}>{rankTitle}</span>
              <button type="button" className="rank-mini-button" onClick={() => setRankSheetOpen(true)} style={{ color: playerRank.accent, borderColor: `${playerRank.accent}55` }}>
                <RankEmblem rank={playerRank} size={20} />
                <span>{playerRank.label}</span>
              </button>
            </div>
          </div>
          <div className="home-header-actions">
            <button
              type="button"
              className="home-action-button"
              onClick={() => setNotificationCenterOpen(true)}
              aria-label={copy.home.notifications}
            >
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
                <path d="M10 21h4" />
              </svg>
              <span>{notificationEvents.length}</span>
            </button>
            <button
              type="button"
              className="home-action-button smart"
              onClick={() => setSmartReminderOpen(true)}
              aria-label={copy.home.smartReminders}
            >
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="8" />
                <path d="M12 7v5l3 2" />
              </svg>
              <span>{enabledReminderCount}</span>
            </button>
            <div className="avatar" onClick={() => setActiveTab('profile')} style={{ cursor: 'pointer' }}>
              {profilePhoto ? (
                <img className="avatar-photo" src={profilePhoto.dataUrl} alt={profileName} />
              ) : (
                <div className="avatar-img">{profileName.slice(0, 1).toUpperCase()}</div>
              )}
            </div>
          </div>
        </div>

        {/* Calendar Strip */}
        <div className="calendar-strip">
          {calStripDays.map(({ dStr, dayName, dateNum, netCalories, hasEnergy }) => (
            <div
              key={dStr}
              className={`cal-day${dStr === currentDate ? ' active' : ''}`}
              onClick={() => setCurrentDate(dStr)}
            >
              <span>{dayName}</span>
              <strong>{dateNum}</strong>
              <em className={`cal-kcal${hasEnergy ? ' on' : ''}${hasEnergy ? netCalories >= 0 ? ' good' : ' bad' : ''}`}>
                {hasEnergy ? `${Math.abs(netCalories).toLocaleString()}kcal` : '—'}
              </em>
            </div>
          ))}
        </div>

        <div className="home-kcal-summary" aria-label={language === 'th' ? 'สรุปแคลอรีวันนี้' : 'Daily calorie summary'}>
          <div className="home-kcal-card exercise">
            <span>{copy.home.caloriesExercise}</span>
            <strong>{selectedExerciseCaloriesLabel}</strong>
            <small>{language === 'th' ? 'จากเดิน + ออกกำลัง' : 'Steps + workouts'}</small>
          </div>
          <div className={`home-kcal-card eaten${selectedEnergy.caloriesInEstimated ? ' estimated' : ''}`}>
            <span>{selectedEnergy.caloriesInEstimated ? copy.home.caloriesInEstimated : copy.home.caloriesIn}</span>
            <strong>{selectedCaloriesLabel}</strong>
            <small>
              {selectedEnergy.caloriesInEstimated
                ? copy.home.foodEstimateShort
                : selectedFoodTotals.protein > 0
                ? `${copy.home.protein} ${selectedFoodTotals.protein.toLocaleString()}g`
                : copy.home.foodEnergy}
            </small>
          </div>
          <div className={`home-kcal-card remaining${selectedCaloriesRemaining >= 0 ? ' calm' : ' hot'}`}>
            <span>{copy.home.caloriesRemaining}</span>
            <strong>{selectedCaloriesRemainingLabel}</strong>
            <small>{selectedRemainingTdeeCompactHelper}</small>
          </div>
        </div>
        {selectedEnergy.caloriesInEstimated && (
          <div className="food-estimate-warning">{selectedFoodEstimateWarning}</div>
        )}

        {/* Active Ad Rewards Summary */}
        {/* AdRewardSummary moved to NotificationCenter */}

        {/* Pet Core Hub */}
        <div className="pet-hub-card">
          <div className="ph-header">
            <h2 className="ph-title">
              Vela Core{' '}
              <span id="ph-pet-status" style={petStatusStyle}>{petStatus}</span>
            </h2>
            <div className="ph-exp">
              {copy.home.monthExp}: <span>{T.toLocaleString()}</span>
              <small>{copy.home.pendingExp}: +{todayPendingExp.toLocaleString()} EXP</small>
            </div>
          </div>

          <div className="ph-center" style={{ marginTop: 10 }}>
            <div style={{ position: 'relative', width: 180, height: 180, margin: '0 auto' }}>
              <div
                className={petAnimClass}
                style={{ zIndex: 2, position: 'absolute', top: '50%', left: '50%', width: 160, height: 160, marginTop: -80, marginLeft: -80, cursor: 'pointer' }}
                onClick={(e) => {
                  const el = e.currentTarget as HTMLDivElement;
                  el.style.transform = 'scale(0.85) translate(-3px,-3px)';
                  setTimeout(() => { el.style.transform = 'scale(1)'; setShowDecorationModal(true); }, 150);
                }}
              >
                <svg width="100%" height="100%" viewBox="0 0 100 100" className="pet-heart" style={{ overflow: 'visible' }}>
                  <defs>
                    <linearGradient id="heartGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      {activeHeartStops.map((stop) => (
                        <stop key={`${stop.offset}-${stop.color}`} offset={stop.offset} stopColor={stop.color} stopOpacity={stop.opacity} />
                      ))}
                    </linearGradient>
                    <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
                      <feDropShadow dx="0" dy="0" stdDeviation="5" floodColor={activeHeartGlow} floodOpacity="0.68"/>
                    </filter>
                    <filter id="glowBg" x="-50%" y="-50%" width="200%" height="200%">
                      <feDropShadow dx="0" dy="0" stdDeviation="3" floodColor={activeHeartGlow} floodOpacity="0.26"/>
                    </filter>
                    <clipPath id="progress-clip">
                      <rect id="heart-fill-rect" x="-10" y={heartFillY} width="120" height="110" style={{ transition: 'y 1.2s cubic-bezier(0.175, 0.885, 0.32, 1.275)' }}/>
                    </clipPath>
                    <clipPath id="heart-shape-clip">
                      <path d={HEART_PATH} />
                    </clipPath>
                  </defs>
                  <path d={HEART_PATH} fill="rgba(255,255,255,0.06)" stroke={activeHeartStroke} strokeWidth="2" filter="url(#glowBg)"/>
                  <g filter="url(#glow)">
                    <path clipPath="url(#progress-clip)" d={HEART_PATH} fill="url(#heartGrad)"/>
                  </g>
                  {equippedDecoration?.heartOverlay && (
                    <g className="pet-decoration pet-skin-overlay" clipPath="url(#heart-shape-clip)" dangerouslySetInnerHTML={{ __html: equippedDecoration.heartOverlay }} />
                  )}
                  <path d={HEART_PATH} fill="none" stroke={activeHeartStroke} strokeWidth="1.2" opacity="0.62"/>
                  <g className="pet-face" dangerouslySetInnerHTML={{ __html: FACES[D.mood || 'happy'] || FACES.happy }}/>
                </svg>
              </div>
            </div>
          </div>

          {/* Mood Bar */}
          <div className="ph-mood-bar">
            <span>{petStatusCopy.question}</span>
            <div className="mood-btns mood-btns--icons" style={moodSkinStyle}>
              {(['happy','sad','angry','sleepy'] as const).map(mood => {
                const moodGradientId = `mood-heart-grad-${mood}`;
                const moodClipId = `mood-heart-clip-${mood}`;
                const moodGlowId = `mood-heart-glow-${mood}`;
                return (
                  <button
                    key={mood}
                    className={`mood-btn mood-icon-choice${(D.mood || 'happy') === mood ? ' active' : ''}`}
                    id={`mood-${mood}`}
                    onClick={() => setMood(mood)}
                    aria-label={`${moodCopy[mood].label}: ${moodCopy[mood].helper}`}
                    title={`${moodCopy[mood].label}: ${moodCopy[mood].helper}`}
                  >
                    <span className="mood-icon-orb" aria-hidden="true">
                      <svg viewBox="0 0 100 100">
                        <defs>
                          <linearGradient id={moodGradientId} x1="0%" y1="0%" x2="100%" y2="100%">
                            {activeHeartStops.map((stop) => (
                              <stop key={`${mood}-${stop.offset}-${stop.color}`} offset={stop.offset} stopColor={stop.color} stopOpacity={stop.opacity} />
                            ))}
                          </linearGradient>
                          <filter id={moodGlowId} x="-50%" y="-50%" width="200%" height="200%">
                            <feDropShadow dx="0" dy="0" stdDeviation="3" floodColor={activeHeartGlow} floodOpacity="0.5"/>
                          </filter>
                          <clipPath id={moodClipId}>
                            <path d={HEART_PATH} />
                          </clipPath>
                        </defs>
                        <path d={HEART_PATH} fill={`url(#${moodGradientId})`} stroke={activeHeartStroke} strokeWidth="2" filter={`url(#${moodGlowId})`}/>
                        {equippedDecoration?.heartOverlay && (
                          <g clipPath={`url(#${moodClipId})`} opacity="0.72" dangerouslySetInnerHTML={{ __html: equippedDecoration.heartOverlay }} />
                        )}
                        <g dangerouslySetInnerHTML={{ __html: FACES[mood] || FACES.happy }}/>
                      </svg>
                    </span>
                    <span className="mood-choice-label">{moodCopy[mood].label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="ph-footer">
            <div className="ph-stat">
              <span className="ph-lbl">{copy.home.dailyTarget}</span>
              <strong className="ph-val">{D_TOTAL}</strong>
            </div>
            <div className="ph-divider"/>
            <div className="ph-stat">
              <span className="ph-lbl">{copy.home.nextLevelIn}</span>
              <strong className="ph-val"><span>{expNeed}</span> EXP</strong>
            </div>
          </div>
        </div>

        {/* Date notice */}
        {(isPast || isFuture) && (
          <div style={{ textAlign: 'center', padding: 12, margin: '0 20px 10px', background: 'rgba(255,255,255,0.05)', borderRadius: 8, color: '#FFF', fontSize: '0.8rem' }}>
            {isFuture ? copy.home.futureLocked : `${copy.home.editingSaved} ${selectedDateLabel}.`}
          </div>
        )}

        {/* Metric Grid */}
        <div className="metrics-grid">
          {/* Steps */}
          <div className={`m-card${isFitnessMetricLocked('steps') ? ' health-locked' : ''}`}>
            <div className="mc-title-row">
              <h3 className="mc-title">{metricLabels.steps}</h3>
              <button
                type="button"
                onClick={() => setStepRecordOpen(true)}
                style={{
                  border: '1px solid rgba(0,194,255,0.22)',
                  background: 'rgba(0,194,255,0.08)',
                  color: '#7DD3FC',
                  borderRadius: 999,
                  padding: '5px 8px',
                  fontSize: '0.68rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {language === 'th' ? 'สถิติ' : 'Record'}
              </button>
              {renderMetricDetailButton('steps', '#00C2FF')}
              {isFitnessMetricLocked('steps') && <span className="health-lock-chip">{fitnessLockedMetricLabel}</span>}
            </div>
            <div className="mc-icon-row" style={{ color: '#00C2FF' }}>
              <svg width="16" height="16" fill="currentColor" viewBox="0 0 24 24"><path d="M6 10c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm12 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm-6 4c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z"/></svg>
              <input
                className="metric-input"
                type="number"
                inputMode="numeric"
                min={0}
                step={100}
                value={D.steps}
                disabled={isFuture || isFitnessMetricLocked('steps')}
                onChange={(event) => setMetricValue('steps', Number(event.target.value))}
              />
            </div>
            <p className="mc-sub">{copy.home.goal} {goals.steps.toLocaleString()} {metricUnits.steps}</p>
            <p className="mc-sub" style={{ color: selectedStepRecordBonus ? '#FFB347' : 'var(--text-g)', marginTop: 4 }}>
              {selectedStepRecordBonus
                ? language === 'th'
                  ? `ทำลายสถิติ +${selectedStepRecordBonus.bonusExp} EXP`
                  : `New record +${selectedStepRecordBonus.bonusExp} EXP`
                : selectedBestBefore.steps > 0
                ? language === 'th'
                  ? `สถิติเดิม ${selectedBestBefore.steps.toLocaleString()} ก้าว`
                  : `Best ${selectedBestBefore.steps.toLocaleString()} steps`
                : language === 'th' ? 'เริ่มสร้างสถิติก้าวแรก' : 'Start your first step record'}
            </p>
            <div className="mc-bar-bg" style={{ marginTop: 12 }}>
              <div className="mc-bar-fill" style={{ background: '#00C2FF', width: `${Math.min(100, (D.steps / goals.steps) * 100)}%` }}/>
            </div>
            {!isFuture && !isFitnessMetricLocked('steps') && (
              <div className="mc-act-row">
                <button className="act-btn" onClick={() => act('steps', -1000)}>-</button>
                <button className="act-btn" onClick={() => act('steps', 1000)}>+</button>
              </div>
            )}
          </div>

          {/* Water */}
          <div className="m-card">
            <div className="mc-title-row">
              <h3 className="mc-title">{metricLabels.water}</h3>
              {renderMetricDetailButton('water', '#0D9488')}
            </div>
            <div className="mc-icon-row" style={{ color: '#0D9488' }}>
              <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/></svg>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                <input
                  className="metric-input"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step={1}
                  value={D.water}
                  disabled={isFuture}
                  onChange={(event) => setMetricValue('water', Number(event.target.value))}
                />
                <span style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.65)' }}>{Math.round(D.water * 250)} ml</span>
              </div>
            </div>
            <p className="mc-sub">{copy.home.glasses} ({copy.home.goal} {goals.water}) - {copy.home.oneGlass}</p>
            <div className="mc-bar-bg" style={{ marginTop: 12 }}>
              <div className="mc-bar-fill" style={{ background: '#0D9488', width: `${Math.min(100, (D.water / goals.water) * 100)}%` }}/>
            </div>
            {!isFuture && (
              <div className="mc-act-row">
                <button className="act-btn" onClick={() => act('water', -1)}>-</button>
                <button className="act-btn" onClick={() => act('water', 1)}>+</button>
              </div>
            )}
          </div>

          {/* Sleep */}
          <div className="m-card">
            <div className="mc-title-row">
              <h3 className="mc-title">{metricLabels.sleep}</h3>
              {renderMetricDetailButton('sleep', '#AF52DE')}
            </div>
            <div className="mc-icon-row" style={{ color: '#AF52DE' }}>
              <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
              <input
                className="metric-input"
                type="number"
                inputMode="decimal"
                min={0}
                step={0.5}
                value={D.sleep}
                disabled={isFuture}
                onChange={(event) => setMetricValue('sleep', Number(event.target.value))}
              />
            </div>
            <p className="mc-sub">{copy.home.hours} ({copy.home.goal} {goals.sleep})</p>
            <div className="mc-bar-bg" style={{ marginTop: 12 }}>
              <div className="mc-bar-fill" style={{ background: '#AF52DE', width: `${Math.min(100, (D.sleep / goals.sleep) * 100)}%` }}/>
            </div>
            {!isFuture && (
              <div className="mc-act-row">
                <button className="act-btn" onClick={() => act('sleep', -1)}>-</button>
                <button className="act-btn" onClick={() => act('sleep', 1)}>+</button>
              </div>
            )}
          </div>

          {/* Weight */}
          <div className="m-card weight-card">
            <div className="mc-title-row">
              <h3 className="mc-title">{copy.home.weight}</h3>
              {renderMetricDetailButton('weight', '#F472B6')}
            </div>
            <div className="mc-icon-row" style={{ color: '#F472B6' }}>
              <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M4 19V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v11"/><path d="M8 10a4 4 0 0 1 8 0"/><path d="M12 10l2-2"/><path d="M3 19h18"/></svg>
              <input
                className="metric-input"
                type="number"
                inputMode="decimal"
                min={20}
                max={400}
                step={0.1}
                value={D.weightKg ?? ''}
                placeholder={selectedWeightKg.toLocaleString()}
                disabled={isFuture}
                onChange={(event) => setWeightValue(Number(event.target.value))}
              />
              <span style={{ fontSize: '0.9rem', color: '#888' }}>{copy.home.kg}</span>
            </div>
            <p className="mc-sub">{copy.home.weightHelper}</p>
            <p className="mc-sub" style={{ color: 'var(--text-g)', marginTop: 4 }}>
              {latestLoggedWeightEntry?.weightKg
                ? `${copy.home.latestWeight} ${latestLoggedWeightEntry.weightKg.toLocaleString()} ${copy.home.kg}`
                : `${copy.profile.weight} ${energyProfile.weightKg.toLocaleString()} ${copy.home.kg}`}
            </p>
          </div>

          {/* Workout */}
          <div className={`m-card${isFitnessMetricLocked('workout') ? ' health-locked' : ''}`}>
            <div className="mc-title-row">
              <h3 className="mc-title">{metricLabels.workout}</h3>
              {renderMetricDetailButton('workout', '#D4ED31')}
              {isFitnessMetricLocked('workout') && <span className="health-lock-chip">{fitnessLockedMetricLabel}</span>}
            </div>
            <div className="mc-icon-row" style={{ color: '#D4ED31', fontSize: '1.6rem', margin: '10px 0' }}>
              <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
              <input
                className="metric-input"
                type="number"
                inputMode="numeric"
                min={0}
                step={5}
                value={D.workout}
                disabled={isFuture || isFitnessMetricLocked('workout')}
                onChange={(event) => setMetricValue('workout', Number(event.target.value))}
              />
              <span style={{ fontSize: '0.9rem', color: '#888' }}>{metricUnits.workout}</span>
            </div>
            <p className="mc-sub">{copy.home.goal} {goals.workout} {copy.home.minutesShort}</p>
            {!isFuture && !isFitnessMetricLocked('workout') && (
              <div className="mc-act-row" style={{ marginTop: 16 }}>
                <button className="act-btn wide" onClick={() => act('workout', -15)}>-15m</button>
                <button className="act-btn wide" onClick={() => act('workout', 15)}>+15m</button>
              </div>
            )}
          </div>
        </div>

        {/* AdPlacementSlot home removed */}

        <div className="progress-photo-card">
          <div className="progress-photo-head">
            <div>
              <div className="mc-title" style={{ marginBottom: 2 }}>{copy.home.progressPhotoTitle}</div>
              <div className="mc-sub" style={{ marginTop: 0 }}>{copy.home.progressPhotoHelper}</div>
            </div>
            {D.progressPhoto && (
              <span className="progress-photo-size">{Math.max(1, Math.round(D.progressPhoto.sizeBytes / 1024)).toLocaleString()} KB</span>
            )}
          </div>

          <AdGatedOverlay
            feature="progress_photo_daily"
            isPremium={subscriptionIsPremium}
            adState={adState}
            language={language}
            placement="home"
            compact
            onRewardClaimed={handleAdRewardClaimed}
          >
          <div className="progress-photo-grid single">
            <div className="progress-photo-slot">
              <span>{copy.home.todayPhoto}</span>
              {D.progressPhoto ? (
                <img src={D.progressPhoto.dataUrl} alt={`${copy.home.todayPhoto} ${selectedDateLabel}`} />
              ) : (
                <div className="progress-photo-empty">{copy.home.noPhoto}</div>
              )}
              {D.progressPhoto && (
                <small>
                  {new Date(D.progressPhoto.capturedAt).toLocaleDateString(language === 'th' ? 'th-TH' : 'en-US', {
                    day: 'numeric',
                    month: 'short',
                  })}
                </small>
              )}
            </div>
          </div>

          {!isFuture && (
            <div className="progress-photo-actions">
              <label className="progress-photo-trigger" htmlFor="vela-progress-camera-input">
                {D.progressPhoto ? copy.home.replacePhoto : copy.home.takePhoto}
              </label>
              <label className="progress-photo-trigger secondary" htmlFor="vela-progress-library-input">{copy.home.choosePhoto}</label>
              {D.progressPhoto && (
                <button type="button" className="danger" onClick={removeProgressPhoto}>{copy.home.removePhoto}</button>
              )}
              <input
                id="vela-progress-camera-input"
                ref={cameraInputRef}
                className="visually-hidden-file"
                type="file"
                accept="image/*"
                capture="user"
                onChange={handleProgressPhotoInput}
                aria-label={copy.home.takePhoto}
              />
              <input
                id="vela-progress-library-input"
                ref={photoLibraryInputRef}
                className="visually-hidden-file"
                type="file"
                accept="image/*"
                onChange={handleProgressPhotoInput}
                aria-label={copy.home.choosePhoto}
              />
            </div>
          )}
          </AdGatedOverlay>
          <div className="progress-photo-feedback">{photoMsg || '\u00A0'}</div>
        </div>

        <div className="energy-card">
          <div className="energy-head">
            <div>
              <div className="mc-title" style={{ marginBottom: 2 }}>{copy.home.foodEnergy}</div>
              <div className="mc-sub" style={{ marginTop: 0 }}>
                {selectedEnergySourceLabel} • {copy.profile.tdeeMetric} {selectedEnergy.tdee.toLocaleString()} kcal
              </div>
            </div>
            <div className={`energy-chip${Math.abs(selectedEnergy.balance) <= 150 ? ' on' : ''}`}>
              {calorieDeltaLabel}
            </div>
          </div>

          <div className="energy-meter">
            <div
              className="energy-meter-fill"
              style={{ width: `${Math.min(100, (selectedEnergy.caloriesIn / Math.max(1, selectedEnergy.targetCalories)) * 100)}%` }}
            />
          </div>

          <div className="energy-grid">
            <div>
              <span>{copy.home.caloriesExercise}</span>
              <strong>{selectedEnergy.activeEnergyKcal.toLocaleString()}</strong>
              <small>kcal</small>
            </div>
            <div>
              <span>{selectedEnergy.caloriesInEstimated ? copy.home.caloriesInEstimated : copy.home.caloriesIn}</span>
              <strong>{selectedEnergy.caloriesIn.toLocaleString()}</strong>
              <small>{selectedEnergy.caloriesInEstimated ? copy.home.foodEstimateShort : 'kcal'}</small>
            </div>
            <div>
              <span>{copy.home.caloriesRemaining}</span>
              <strong>{Math.abs(selectedCaloriesRemaining).toLocaleString()}</strong>
              <small>{selectedRemainingTdeeHelper}</small>
            </div>
          </div>
          {selectedEnergy.caloriesInEstimated && (
            <div className="food-estimate-warning compact">{selectedFoodEstimateWarning}</div>
          )}

          {!isFuture && (
            <>
              <div className="food-favorite-section">
                <div className="food-section-label">{copy.home.favoriteFoods}
                  {!subscriptionIsPremium && !isFeatureUnlocked('food_favorites', false, adState) && (
                    <span style={{ fontSize: '0.68rem', color: '#77777f', fontWeight: 600, marginLeft: 8 }}>({foodFavorites.length}/{FREE_FOOD_FAVORITES_LIMIT})</span>
                  )}
                </div>
                {foodFavorites.length > 0 ? (
                  <div className="food-favorite-row">
                    {(subscriptionIsPremium || isFeatureUnlocked('food_favorites', false, adState) ? foodFavorites : foodFavorites.slice(0, FREE_FOOD_FAVORITES_LIMIT)).map((favorite) => (
                      <div key={favorite.id} className="food-favorite-chip">
                        <button type="button" className="food-favorite-main" onClick={() => applyFoodFavorite(favorite)}>
                          <strong>{favorite.name}</strong>
                          <span>{mealLabels[favorite.meal]} • {favorite.calories.toLocaleString()} kcal</span>
                        </button>
                        <button
                          type="button"
                          className="food-favorite-remove"
                          onClick={() => removeFoodFavorite(favorite.id)}
                          aria-label={`${copy.home.remove} ${favorite.name}`}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="food-favorite-empty">{copy.home.noFavoriteFoods}</div>
                )}
                {!subscriptionIsPremium && !isFeatureUnlocked('food_favorites', false, adState) && (
                  <div style={{ marginTop: 14 }}>
                    {getAvailableCampaigns('home', false, adState)
                      .filter((c) => c.gatedFeature === 'food_favorites')
                      .slice(0, 1)
                      .map((campaign) => (
                        <RewardedAdButton
                          key={campaign.id}
                          campaign={campaign}
                          adState={adState}
                          language={language}
                          isPremium={subscriptionIsPremium}
                          onRewardClaimed={handleAdRewardClaimed}
                        />
                      ))}
                  </div>
                )}
              </div>

              <div className="food-preset-row">
                {FOOD_PRESETS.map((preset) => (
                  <button key={preset.id} type="button" className="food-preset-chip" onClick={() => applyFoodPreset(preset.id)}>
                    <strong>{foodPresetCopy[preset.id]}</strong>
                    <span>{preset.calories} kcal</span>
                  </button>
                ))}
              </div>

              <div className="food-form">
                <select value={foodMeal} onChange={(event) => setFoodMeal(event.target.value as MealType)} aria-label="Meal type">
                  {(['breakfast', 'lunch', 'dinner', 'snack'] as MealType[]).map((meal) => (
                    <option key={meal} value={meal}>{mealLabels[meal]}</option>
                  ))}
                </select>
                <input
                  type="text"
                  value={foodName}
                  placeholder={copy.home.foodPlaceholder}
                  onChange={(event) => setFoodName(event.target.value)}
                />
                <input
                  type="number"
                  value={foodCalories}
                  min={0}
                  inputMode="numeric"
                  placeholder="kcal"
                  onChange={(event) => setFoodCalories(event.target.value)}
                />
                <input
                  type="number"
                  value={foodProtein}
                  min={0}
                  inputMode="numeric"
                  placeholder="protein"
                  onChange={(event) => setFoodProtein(event.target.value)}
                />
                <button type="button" onClick={addFoodFromForm}>{copy.home.add}</button>
                <button type="button" className="food-form-secondary" onClick={saveFoodFavoriteFromForm}>{copy.home.saveFavorite}</button>
              </div>
            </>
          )}

          <div className="food-log">
            {D.meals.length === 0 ? (
              <div className="food-empty">
                {isFuture
                  ? copy.home.foodLocked
                  : selectedHasLoggedFood
                  ? copy.home.noFoodLogged
                  : `${copy.home.noFoodLogged} · ${copy.home.foodEstimateShort}`}
              </div>
            ) : (
              D.meals.slice().reverse().map((meal) => (
                <div key={meal.id} className="food-row">
                  <div>
                    <strong>{meal.name}</strong>
                    <span>{mealLabels[meal.meal]} - {meal.protein}g {copy.home.protein}</span>
                  </div>
                  <div>
                    <strong>{meal.calories.toLocaleString()}</strong>
                    <span>kcal</span>
                  </div>
                  {!isFuture && (
                    <div className="food-row-actions">
                      <button type="button" onClick={() => saveFoodFavoriteFromMeal(meal)} aria-label={`${copy.home.saveFavorite} ${meal.name}`}>★</button>
                      <button type="button" onClick={() => removeFoodItem(meal.id)} aria-label={`${copy.home.remove} ${meal.name}`}>×</button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
          <div className="food-feedback">{foodMsg || '\u00A0'}</div>
        </div>

        <button className="journal-strip" type="button" onClick={() => setNoteEditorOpen(true)}>
          <div className="journal-copy">
            <div className="mc-title" style={{ marginBottom: 2 }}>{copy.home.dailyNotes}</div>
            <div className="mc-sub" style={{ marginTop: 0 }}>{copy.home.savedFor} {selectedDateLabel}</div>
          </div>
          <div className="journal-preview">
            {D.notes.trim() ? D.notes.trim() : isFuture ? copy.home.futureLocked : copy.home.tapNote}
          </div>
        </button>

        <div className="preset-strip">
          <div className="preset-head">
            <div className="mc-title" style={{ marginBottom: 2 }}>{copy.home.quickPresets}</div>
            <div className="mc-sub" style={{ marginTop: 0 }}>
              {presetMsg || (isFuture ? copy.home.futureLocked : `${copy.home.oneTapFill} ${selectedDateLabel}`)}
            </div>
          </div>
          <div className="preset-row">
            {QUICK_PRESET_META.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="preset-chip"
                disabled={isFuture}
                onClick={() => applyQuickPreset(preset.id)}
              >
                <strong style={{ color: preset.accent }}>{quickPresetCopy[preset.id].label}</strong>
                <span>{quickPresetCopy[preset.id].helper}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── SCORE / RANK TAB ── */}
      <div className="scroll-area tab-view padded-tab" id="view-rank" style={{ display: activeTab === 'rank' ? 'block' : 'none' }}>
        <h2 style={{ fontSize: '1.8rem', fontWeight: 800, marginBottom: 20, textTransform: 'uppercase' }}>{copy.score.title}</h2>

        <button
          type="button"
          className="score-hero-card"
          onClick={() => setRankSheetOpen(true)}
          style={{
            '--rank-glow': playerRank.accent,
            '--rank-glow-soft': `${playerRank.accent}38`,
          } as CSSProperties}
        >
          <div className="score-hero-top">
            <div className="score-hero-emblem">
              <RankEmblem rank={playerRank} size={72} />
            </div>
            <div className="score-hero-info">
              <div className="score-hero-level">Lv. {L}</div>
              <div className="score-hero-rank" style={{ color: playerRank.accent }}>{playerRank.label}</div>
              <div className="score-hero-title">{rankTitle}</div>
            </div>
          </div>
          <div className="score-hero-stats">
            <div className="score-hero-stat">
              <span>{copy.home.monthExp}</span>
              <strong>{T.toLocaleString()}</strong>
            </div>
            <div className="score-hero-divider" />
            <div className="score-hero-stat">
              <span>{copy.home.pendingExp}</span>
              <strong style={{ color: '#FFB347' }}>+{todayPendingExp.toLocaleString()}</strong>
            </div>
            <div className="score-hero-divider" />
            <div className="score-hero-stat">
              <span>{copy.score.progressTo} Lv.{L + 1}</span>
              <strong>{expNeed} EXP</strong>
            </div>
          </div>
          <div className="score-hero-bar">
            <div className="score-hero-bar-fill" style={{ width: `${rankPct}%`, background: playerRank.accent }} />
          </div>
          <div className="score-hero-hint">{copy.home.finalExpHelper}</div>
        </button>

        {serverLeaderboardSection}
        {leaderboardSection}

        <div className="summary-grid">
          <div className="summary-box">
            <span className="sb-title">{copy.score.currentStreak}</span>
            <span className="sb-val" style={{ color: 'var(--orn)' }}>{currentStreak}</span>
            <span className="sb-unit">{copy.score.days}</span>
          </div>
          <div className="summary-box">
            <span className="sb-title">{copy.score.bestStreak}</span>
            <span className="sb-val">{bestStreak}</span>
            <span className="sb-unit">{copy.score.days}</span>
          </div>
          <div className="summary-box">
            <span className="sb-title">{copy.score.goalRate}</span>
            <span className="sb-val">{completionRate}%</span>
            <span className="sb-unit">{copy.score.strongDays}</span>
          </div>
        </div>

        {/* Today's Goals */}
        <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: 12, color: '#FFF', marginTop: 24 }}>{copy.score.todaysGoals}</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 24 }}>
          {GOALS.map(g => {
            const val = Number(normalizeEntry(history[REAL_TODAY])[g.key]) || 0;
            const pct = Math.min(100, (val / g.goal) * 100);
            const done = val >= g.goal;
            const remaining = done ? 0 : g.goal - val;
            return (
              <div key={g.key} style={{ background: 'var(--bg-card)', borderRadius: 12, padding: '14px 16px', border: `1px solid ${done ? 'rgba(74,222,128,0.2)' : 'rgba(255,255,255,0.04)'}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: g.color }}>{g.icon}<strong style={{ color: '#FFF', fontSize: '0.9rem' }}>{g.label}</strong></div>
                  <div style={{ textAlign: 'right' }}>
                    <span style={{ fontSize: '0.85rem', color: '#FFF', fontWeight: 700 }}>{val.toLocaleString()}</span>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-g)' }}> / {g.goal.toLocaleString()} {g.unit}</span>
                  </div>
                </div>
                <div className="mc-bar-bg" style={{ height: 6, borderRadius: 3 }}>
                  <div className="mc-bar-fill" style={{ background: g.color, width: `${pct}%`, borderRadius: 3, transition: 'width 0.8s ease' }}/>
                </div>
                <div style={{ marginTop: 6, textAlign: 'right' }}>
                  {done
                    ? <span style={{ fontSize: '0.75rem', color: '#4ade80', fontWeight: 700 }}>{copy.score.done}</span>
                    : <span style={{ fontSize: '0.75rem', color: 'var(--text-g)' }}>{remaining.toLocaleString()} {g.unit} {copy.score.toGo}</span>
                  }
                </div>
              </div>
            );
          })}
          <div style={{ background: 'var(--bg-card)', borderRadius: 12, padding: '14px 16px', border: `1px solid ${todayEnergyDone ? 'rgba(74,222,128,0.2)' : 'rgba(255,255,255,0.04)'}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#FFB347' }}>
                <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M13 2L4 14h7l-1 8 10-13h-7l0-7z"/></svg>
                <strong style={{ color: '#FFF', fontSize: '0.9rem' }}>{copy.score.energy}</strong>
              </div>
              <div style={{ textAlign: 'right' }}>
                <span style={{ fontSize: '0.85rem', color: '#FFF', fontWeight: 700 }}>{todayEnergy.caloriesIn.toLocaleString()}</span>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-g)' }}> / {todayEnergy.targetCalories.toLocaleString()} kcal</span>
              </div>
            </div>
            <div className="mc-bar-bg" style={{ height: 6, borderRadius: 3 }}>
              <div className="mc-bar-fill" style={{ background: '#FFB347', width: `${todayEnergyProgress}%`, borderRadius: 3, transition: 'width 0.8s ease' }}/>
            </div>
            <div style={{ marginTop: 6, textAlign: 'right' }}>
              {todayEnergy.caloriesInEstimated
                ? <span style={{ fontSize: '0.75rem', color: 'var(--text-g)' }}>{copy.home.foodEstimateShort}</span>
                : todayEnergyDone
                ? <span style={{ fontSize: '0.75rem', color: '#4ade80', fontWeight: 700 }}>{copy.score.balanced}</span>
                : <span style={{ fontSize: '0.75rem', color: 'var(--text-g)' }}>{todayEnergy.balance > 0 ? `${todayEnergy.balance.toLocaleString()} ${copy.score.kcalOver}` : `${Math.abs(todayEnergy.balance).toLocaleString()} ${copy.score.kcalRemaining}`}</span>
              }
            </div>
          </div>
        </div>

        {/* Quests */}
        <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: 12, color: '#FFF' }}>{copy.score.achievements}</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {achievements.map((achievement, index) => {
            const accents = ['#00C2FF', '#0D9488', '#AF52DE', '#FFB347', '#D4ED31', '#FF6B00'];
            const accent = accents[index % accents.length];
            const ratio = Math.min(100, (achievement.progress / achievement.goal) * 100);

            return (
              <div key={achievement.id} className="quest-card">
                <div className="qc-icon" style={{ background: `${accent}1A`, color: accent }}>
                  <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.1" viewBox="0 0 24 24">
                    <path d="m12 3 2.8 5.6 6.2.9-4.5 4.3 1 6.1L12 17l-5.5 2.9 1-6.1L3 9.5l6.2-.9Z" />
                  </svg>
                </div>
                <div className="qc-desc">
                  <strong style={{ color: '#FFF', display: 'block', fontSize: '0.9rem' }}>{achievement.title}</strong>
                  <span style={{ color: 'var(--text-g)', fontSize: '0.75rem' }}>{achievement.description}</span>
                  <div style={{ marginTop: 6, color: achievement.done ? '#4ade80' : '#FFF', fontSize: '0.72rem', fontWeight: 700 }}>
                    {achievement.done
                      ? copy.score.completed
                      : `${achievement.progress.toLocaleString()}/${achievement.goal.toLocaleString()} ${achievement.unit}`}
                  </div>
                  <div className="mc-bar-bg" style={{ marginTop: 6, height: 4 }}>
                    <div className="mc-bar-fill" style={{ background: accent, width: `${ratio}%` }}/>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ── STATS TAB ── */}
      <div className="scroll-area tab-view padded-tab" id="view-stats" style={{ display: activeTab === 'stats' ? 'block' : 'none' }}>
        <h2 style={{ fontSize: '1.8rem', fontWeight: 800, marginBottom: 20, textTransform: 'uppercase' }}>{copy.stats.title}</h2>

        {/* Full Month Calendar */}
        <div className="chart-card" style={{ marginBottom: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <button onClick={() => calNavMonth(-1)} style={{ background: 'rgba(255,255,255,0.06)', border: 'none', color: '#FFF', width: 32, height: 32, borderRadius: '50%', cursor: 'pointer', fontSize: '1.1rem' }}>‹</button>
            <h3 style={{ fontSize: '1rem', color: '#FFF', fontWeight: 700 }}>
              {new Intl.DateTimeFormat(language === 'th' ? 'th-TH' : 'en-US', { month: 'long', year: 'numeric' }).format(new Date(calYear, calMonth, 1))}
            </h3>
            <button onClick={() => calNavMonth(1)} style={{ background: 'rgba(255,255,255,0.06)', border: 'none', color: '#FFF', width: 32, height: 32, borderRadius: '50%', cursor: 'pointer', fontSize: '1.1rem' }}>›</button>
          </div>
          <div className="full-cal-header">
            {calendarDayLabels.map(d => <span key={d}>{d}</span>)}
          </div>
          <div className="full-cal-grid">
            {Array.from({ length: firstDay }, (_, i) => <div key={`blank-${i}`} className="fc-day empty"/>)}
            {Array.from({ length: daysInMonth }, (_, i) => {
              const d = i + 1;
              const mm = String(calMonth + 1).padStart(2, '0');
              const dd = String(d).padStart(2, '0');
              const dateStr = `${calYear}-${mm}-${dd}`;
              const dayData = history[dateStr];
              const score = dayData ? calcTotal(dayData, goals) : 0;
              const mood = dayData ? getPetMood(dayData.mood) : 'none';
              const dayEntry = normalizeEntry(dayData);
              const dayEnergy = getEnergySummary(dayEntry, energyProfile, goals);
              const hasDayEnergy = hasEntryContent(dayEntry);
              const netCalories = dayEnergy.tdee - dayEnergy.caloriesIn;
              const isToday = dateStr === REAL_TODAY;
              return (
                <div
                  key={dateStr}
                  className={`fc-day${isToday ? ' today' : ''}${dayData ? ' has-data' : ''}`}
                  onClick={() => {
                    setCurrentDate(dateStr);
                    setActiveTab('home');
                  }}
                >
                  <span className="fc-num">{d}</span>
                      <span
                        className={`fc-kcal${hasDayEnergy ? ' on' : ''}${hasDayEnergy ? netCalories >= 0 ? ' good' : ' bad' : ''}`}
                        title={hasDayEnergy
                          ? language === 'th'
                            ? `${netCalories >= 0 ? 'เหลือ' : 'เกิน'} ${Math.abs(netCalories).toLocaleString()} kcal`
                            : `${Math.abs(netCalories).toLocaleString()} kcal ${netCalories >= 0 ? 'remaining' : 'over'}`
                          : language === 'th' ? 'ยังไม่มีข้อมูลแคลอรี' : 'No calorie data yet'}
                      >
                        {hasDayEnergy ? `${Math.abs(netCalories).toLocaleString()}kcal` : '—'}
                      </span>
                  <span className="fc-heart" dangerouslySetInnerHTML={{ __html: heartSVGForCalendar(mood, score) }} />
                </div>
              );
            })}
          </div>
          <div style={{ display: 'flex', gap: 12, marginTop: 12, flexWrap: 'wrap', opacity: 0.7 }}>
            {[
              { bg: 'rgba(255,255,255,0.07)', label: copy.stats.noData },
              { bg: '#FF6B00', op: 0.4, label: copy.stats.low },
              { bg: '#FF6B00', op: 0.7, label: copy.stats.medium },
              { bg: '#FF6B00', label: copy.stats.goal },
            ].map(item => (
              <div key={item.label} style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.7rem', color: 'var(--text-g)' }}>
                <span style={{ width: 10, height: 10, borderRadius: '50%', background: item.bg, opacity: (item as {op?:number}).op, display: 'inline-block' }}/>
                {item.label}
              </div>
            ))}
          </div>
        </div>

        {/* AdPlacementSlot stats removed */}

        {/* 7-Day Trend */}
        <AdGatedOverlay
          feature="detailed_stats"
          isPremium={subscriptionIsPremium}
          adState={adState}
          language={language}
          placement="stats"
          onRewardClaimed={handleAdRewardClaimed}
        >
        <div className="chart-card">
          <div className="chart-card-head">
            <div>
              <h3>{copy.stats.trendTitle}</h3>
              <p>{chartRangeHelper}</p>
            </div>
            <div className="chart-control-row">
              <select
                value={chartMetric}
                onChange={e => setChartMetric(e.target.value as Metric)}
              >
                <option value="overall">{copy.stats.overallScore}</option>
                <option value="steps">{metricLabels.steps}</option>
                <option value="water">{metricLabels.water}</option>
                <option value="sleep">{metricLabels.sleep}</option>
                <option value="workout">{metricLabels.workout}</option>
                <option value="energy">{copy.stats.energy}</option>
                <option value="weight">{copy.home.weight}</option>
              </select>
              <select
                value={chartRange}
                onChange={e => setChartRange(e.target.value as ChartRange)}
              >
                {chartRangeOptions.map((option) => (
                  <option key={option.id} value={option.id}>{option.label}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="chart-container">
            {chartPoints.map(dt => {
              const pct = Math.max(2, (dt.val / maxVal) * 100);
              let lblVal: string | number = dt.val;
              if (dt.val >= 1000) lblVal = (dt.val / 1000).toFixed(1).replace('.0', '') + 'k';
              return (
                <div key={dt.key} className="chart-col" title={dt.helper}>
                  <span style={{ fontSize: '0.65rem', color: '#888', marginBottom: 4, fontWeight: 600 }}>{dt.val > 0 ? lblVal : ''}</span>
                  <div className="chart-bar" style={{ height: `${pct}%`, background: `linear-gradient(180deg, ${cTheme} 0%, rgba(0,0,0,0) 100%)`, boxShadow: `0 -4px 10px ${cTheme}40` }}/>
                  <span className="chart-lbl">{dt.name}</span>
                </div>
              );
            })}
          </div>
        </div>
        </AdGatedOverlay>

        <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: 12, color: '#FFF', marginTop: 24 }}>{copy.stats.weekMonth}</h3>
        <div className="snapshot-grid">
          {[
            { label: copy.stats.thisWeek, helper: `${preferences.weekStartsOn === 'mon' ? copy.stats.monStart : copy.stats.sunStart} - ${formatAppShortDateLabel(thisWeekStart, language)}`, data: weekSummary, accent: 'var(--orn)' },
            { label: copy.stats.thisMonth, helper: new Intl.DateTimeFormat(language === 'th' ? 'th-TH' : 'en-US', { month: 'long' }).format(todayDate), data: monthSummary, accent: '#FFB347' },
          ].map(({ label, helper, data, accent }) => (
            <div key={label} className="snapshot-card">
              <div className="snapshot-head">
                <div>
                  <span className="sb-title">{label}</span>
                  <div className="snapshot-score" style={{ color: accent }}>
                    {data.averageScore}
                    <span>/100</span>
                  </div>
                  <div className="sb-unit">{helper} - {data.activeDays} {copy.stats.activeDays}</div>
                </div>
                <div className="snapshot-pill">{data.goalDays} {copy.stats.strong}</div>
              </div>

              <div className="snapshot-row">
                <span>{copy.stats.bestDay}</span>
                <strong>
                  {data.bestDayDate ? `${formatAppShortDateLabel(data.bestDayDate, language)} - ${data.bestDayScore}` : copy.stats.noDataYet}
                </strong>
              </div>
              <div className="snapshot-row">
                <span>{copy.stats.focusNext}</span>
                <strong>
                  {data.activeDays ? `${metricLabels[data.weakestMetric]} ${data.weakestMetricRate}%` : copy.stats.startTracking}
                </strong>
              </div>
            </div>
          ))}
        </div>

        {preferences.coachEnabled && (
          <div className="coach-card">
            <div className="coach-badge">Vela Coach</div>
            <div className="coach-title">{coachNote.title}</div>
            <div className="coach-copy">{coachNote.body}</div>
          </div>
        )}

        <div className="energy-stat-card">
          <div className="energy-stat-head">
            <div>
              <div className="weekly-review-kicker">Food &amp; TDEE</div>
              <div className="weekly-review-title" style={{ color: '#FFB347' }}>
                {foodLoggedDays ? `${foodLoggedDays} ${copy.stats.foodLogDays}` : copy.stats.startFoodLogging}
              </div>
            </div>
            <div className="weekly-review-pill">
              {averageCaloriesIn.toLocaleString()}
              <span> {copy.stats.kcalAvg}</span>
            </div>
          </div>
          <div className="weekly-review-grid">
            <div className="weekly-review-stat">
              <span>{copy.stats.todayTarget}</span>
              <strong>{todayEnergy.targetCalories.toLocaleString()} kcal</strong>
              <small>{todayEnergy.source}</small>
            </div>
            <div className="weekly-review-stat">
              <span>{copy.stats.avgBalance}</span>
              <strong>{averageEnergyBalance > 0 ? '+' : ''}{averageEnergyBalance.toLocaleString()} kcal</strong>
              <small>{averageProteinIn.toLocaleString()}g {copy.stats.proteinAvg}</small>
            </div>
          </div>
          <p className="weekly-review-copy">
            Vela uses your food log plus TDEE to show whether the day is roughly under, over, or close to target. Apple Health energy data will replace the estimate when it is available.
          </p>
        </div>

        <div className="chart-card progress-compare-card">
          <div className="progress-photo-head">
            <div>
              <h3>{copy.stats.progressCompareTitle}</h3>
              <p>{copy.stats.progressCompareHelper}</p>
            </div>
          </div>

          <AdGatedOverlay
            feature="progress_photo_compare"
            isPremium={subscriptionIsPremium}
            adState={adState}
            language={language}
            placement="stats"
            compact
            onRewardClaimed={handleAdRewardClaimed}
          >
            <div className="progress-photo-grid">
              <div className="progress-photo-slot">
                <span>{copy.home.todayPhoto}</span>
                {D.progressPhoto ? (
                  <img src={D.progressPhoto.dataUrl} alt={`${copy.home.todayPhoto} ${selectedDateLabel}`} />
                ) : (
                  <div className="progress-photo-empty">{copy.home.noPhoto}</div>
                )}
                {D.progressPhoto && (
                  <small>
                    {new Date(D.progressPhoto.capturedAt).toLocaleDateString(language === 'th' ? 'th-TH' : 'en-US', {
                      day: 'numeric',
                      month: 'short',
                    })}
                  </small>
                )}
              </div>

              <div className="progress-photo-slot">
                <span>{copy.home.previousPhoto}</span>
                {previousProgressPhoto ? (
                  <img src={previousProgressPhoto.dataUrl} alt={`${copy.home.previousPhoto} ${previousPhotoLabel}`} />
                ) : (
                  <div className="progress-photo-empty">{copy.home.noPreviousPhoto}</div>
                )}
                {previousProgressPhoto && <small>{previousPhotoLabel}</small>}
              </div>
            </div>
          </AdGatedOverlay>
        </div>

        <div className="insight-grid">
          {insightCards.map((card) => (
            <div key={card.label} className="insight-card">
              <span className="sb-title">{card.label}</span>
              <strong>{card.value}</strong>
              <span>{card.helper}</span>
            </div>
          ))}
        </div>

        <AdGatedOverlay
          feature="weekly_review"
          isPremium={subscriptionIsPremium}
          adState={adState}
          language={language}
          placement="stats"
          onRewardClaimed={handleAdRewardClaimed}
        >
        <div className="weekly-review-card">
          <div className="weekly-review-head">
            <div>
              <div className="weekly-review-kicker">{weeklyReview.title}</div>
              <div className="weekly-review-title" style={{ color: weeklyReview.accent }}>{weeklyReview.headline}</div>
            </div>
            <div className="weekly-review-pill">
              {weekSummary.averageScore}
              <span> {copy.stats.now}</span>
            </div>
          </div>

          <div className="weekly-review-grid">
            <div className="weekly-review-stat">
              <span>{copy.stats.thisWeek}</span>
              <strong>{weekSummary.averageScore}/100</strong>
              <small>{weekSummary.goalDays} {copy.score.strongDays}</small>
            </div>
            <div className="weekly-review-stat">
              <span>{copy.stats.lastWeek}</span>
              <strong>{lastWeekSummary.averageScore}/100</strong>
              <small>{lastWeekSummary.goalDays} {copy.score.strongDays}</small>
            </div>
          </div>

          <p className="weekly-review-copy">{weeklyReview.body}</p>
          <div className="weekly-review-note">{weeklyReview.action}</div>
        </div>
        </AdGatedOverlay>

        <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: 12, color: '#FFF', marginTop: 24 }}>{copy.stats.lifetimeAverages}</h3>
        <div className="stat-grid">
          <div className="stat-box"><span className="sb-title">{copy.stats.dailySteps}</span><span className="sb-val" style={{ color: '#00C2FF' }}>{Math.floor(sSt / totalDays).toLocaleString()}</span><span className="sb-unit">{metricUnits.steps}/{copy.stats.perDay}</span></div>
          <div className="stat-box"><span className="sb-title">{copy.stats.dailyWater}</span><span className="sb-val" style={{ color: '#0D9488' }}>{(sWa / totalDays).toFixed(1)}</span><span className="sb-unit">{metricUnits.water}/{copy.stats.perDay}</span></div>
          <div className="stat-box"><span className="sb-title">{copy.stats.dailySleep}</span><span className="sb-val" style={{ color: '#AF52DE' }}>{(sSl / totalDays).toFixed(1)}</span><span className="sb-unit">{metricUnits.sleep}/{copy.stats.perDay}</span></div>
          <div className="stat-box"><span className="sb-title">{copy.stats.dailyWorkout}</span><span className="sb-val" style={{ color: '#D4ED31' }}>{Math.floor(sWo / totalDays)}</span><span className="sb-unit">{metricUnits.workout}/{copy.stats.perDay}</span></div>
          <div className="stat-box"><span className="sb-title">{copy.stats.loggedCalories}</span><span className="sb-val" style={{ color: '#FFB347' }}>{averageCaloriesIn.toLocaleString()}</span><span className="sb-unit">kcal/{copy.stats.foodDay}</span></div>
          <div className="stat-box"><span className="sb-title">{copy.stats.loggedProtein}</span><span className="sb-val" style={{ color: '#FFB347' }}>{averageProteinIn.toLocaleString()}</span><span className="sb-unit">{copy.home.grams}/{copy.stats.foodDay}</span></div>
        </div>
        <div className="stat-box" style={{ marginTop: 16, alignItems: 'center', textAlign: 'center' }}>
          <span className="sb-title">{copy.stats.totalActiveDays}</span>
          <span className="sb-val" style={{ color: 'var(--orn)', fontSize: '2rem' }}>{lifetimeStats.activeDays}</span>
          <span className="sb-unit">{copy.stats.activeDays}</span>
        </div>
      </div>

      {/* ── PROFILE TAB ── */}
      <div className="scroll-area tab-view padded-tab" id="view-profile" style={{ display: activeTab === 'profile' ? 'block' : 'none' }}>
        <h2 style={{ fontSize: '1.8rem', fontWeight: 800, marginBottom: 20, textTransform: 'uppercase' }}>{copy.profile.title}</h2>

        {/* Player Code */}
        <div style={{ background: 'linear-gradient(135deg,#FF6B00,#B04B00)', borderRadius: 16, padding: 20, marginBottom: 20, position: 'relative', overflow: 'hidden' }}>
          <div style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.7)', textTransform: 'uppercase', fontWeight: 700, marginBottom: 4 }}>{copy.profile.playerCode}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ fontSize: '1.8rem', fontWeight: 900, color: '#FFF', letterSpacing: 4 }}>{myCode}</span>
            <button onClick={copyMyCode} style={{ background: 'rgba(255,255,255,0.15)', border: 'none', color: '#FFF', padding: '6px 14px', borderRadius: 20, fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}>{copyLabel === 'Copy' ? copy.profile.copy : copyLabel}</button>
          </div>
          <div style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.6)', marginTop: 8 }}>{copy.profile.shareCode}</div>
          <svg viewBox="0 0 100 100" style={{ position: 'absolute', right: -10, bottom: -20, width: 90, opacity: 0.15, pointerEvents: 'none' }}>
            <path d={HEART_PATH} fill="#FFF"/>
          </svg>
        </div>

        <CollapsibleSettingsCard
          language={language}
          title={copy.settings.billingTitle}
          helper={copy.settings.billingDesc}
          badge={<span className={`status-chip${subscriptionIsPremium ? ' on' : ''}`}>{subscriptionBadge}</span>}
          className="billing-card"
        >
          <div className="billing-hero">
            <div>
              <div className="billing-eyebrow">{copy.settings.billingFreeTrial}</div>
              <strong>{copy.settings.billingStartTrial}</strong>
              <span>{copy.settings.billingComplianceDesc}</span>
            </div>
            <div className="billing-price">
              <span>{copy.settings.billingPrice}</span>
              <strong>{subscriptionPriceLabel}</strong>
            </div>
          </div>

          <div className="identity-grid">
            <div className="identity-stat">
              <span>{copy.settings.billingStatus}</span>
              <strong>{subscriptionStatusLabel}</strong>
            </div>
            <div className="identity-stat">
              <span>{copy.settings.billingTrialEnds}</span>
              <strong>{subscriptionTrialEndsLabel}</strong>
            </div>
            <div className="identity-stat">
              <span>{copy.settings.billingRenews}</span>
              <strong>{subscriptionRenewsLabel}</strong>
            </div>
          </div>

          <div className="billing-actions">
            <button type="button" onClick={startMonthlySubscription} disabled={billingBusy}>
              {billingBusy ? copy.settings.healthSyncing : copy.settings.billingStartTrial}
            </button>
            <button type="button" onClick={restoreSubscription} disabled={billingBusy}>
              {copy.settings.billingRestore}
            </button>
            <button type="button" onClick={() => void refreshBillingStatus(copy.settings.billingRestored)} disabled={billingBusy}>
              {copy.settings.billingCheck}
            </button>
          </div>

          <div className="settings-foot">
            {billingMsg || copy.settings.billingNativeOnly}
          </div>
        </CollapsibleSettingsCard>

        <CollapsibleSettingsCard
          language={language}
          title={copy.profile.account}
          helper={copy.profile.accountHelper}
          badge={<span className={`status-chip${cloudCanAuth && cloudSession ? ' on' : ''}`}>{cloudBadgeLabel}</span>}
        >
          <div className="profile-photo-panel">
            <button
              type="button"
              className="profile-photo-preview"
              onClick={() => profilePhotoInputRef.current?.click()}
              aria-label={profilePhoto ? copy.profile.replaceProfilePhoto : copy.profile.chooseProfilePhoto}
            >
              {profilePhoto ? (
                <img src={profilePhoto.dataUrl} alt={profileName} />
              ) : (
                <span>{profileName.slice(0, 1).toUpperCase()}</span>
              )}
            </button>

            <div className="profile-photo-copy">
              <strong>{copy.profile.profilePhoto}</strong>
              <span>{copy.profile.profilePhotoHelper}</span>
              <div className="profile-photo-actions">
                <button type="button" onClick={() => profilePhotoInputRef.current?.click()}>
                  {profilePhoto ? copy.profile.replaceProfilePhoto : copy.profile.chooseProfilePhoto}
                </button>
                {profilePhoto && (
                  <button type="button" className="danger" onClick={removeProfilePhoto}>
                    {copy.profile.removeProfilePhoto}
                  </button>
                )}
              </div>
              <div className="profile-photo-feedback">{profilePhotoMsg || '\u00A0'}</div>
            </div>

            <input
              ref={profilePhotoInputRef}
              type="file"
              accept="image/*"
              onChange={handleProfilePhotoInput}
              hidden
            />
          </div>

          <div className="identity-grid">
            <div className="identity-stat">
              <span>{copy.profile.memberSince}</span>
              <strong>{memberSinceLabel}</strong>
            </div>
            <div className="identity-stat">
              <span>{copy.profile.cloudLastSync}</span>
              <strong>{cloudLastSyncLabel}</strong>
            </div>
          </div>

          <div className="identity-fields">
            <label className="settings-field">
              {copy.profile.displayName}
              <input
                type="text"
                placeholder="Your display name"
                value={appState.profile.name}
                onChange={(event) => updateProfileName(event.target.value)}
              />
            </label>
            <label className="settings-field">
              {copy.profile.username}
              <input
                type="text"
                placeholder="vela-local"
                value={appState.user.username}
                onChange={(event) => updateUsername(event.target.value)}
              />
            </label>
            <label className="settings-field" style={{ gridColumn: '1 / -1' }}>
              {copy.profile.email}
              <input
                type="email"
                placeholder="name@example.com"
                value={appState.user.email}
                onChange={(event) => updateEmail(event.target.value)}
              />
            </label>
          </div>

          <div className="cloud-panel">
            <div className="settings-label-row">
              <strong>{copy.profile.cloudLoginTitle}</strong>
              <span>
                {cloudStatus.configured
                  ? copy.profile.cloudLoginHelper
                  : copy.profile.cloudNotConfigured}
              </span>
            </div>

            <div className="identity-fields">
              <label className="settings-field">
                {copy.profile.cloudEmail}
                <input
                  type="email"
                  placeholder="name@example.com"
                  value={cloudEmail}
                  onChange={(event) => setCloudEmail(event.target.value)}
                />
              </label>
              <label className="settings-field">
                {copy.profile.cloudPassword}
                <input
                  type="password"
                  autoComplete="current-password"
                  placeholder={language === 'th' ? 'รหัสผ่านบัญชี' : 'Account password'}
                  value={cloudPassword}
                  onChange={(event) => setCloudPassword(event.target.value)}
                />
              </label>
              </div>

              <div className="cloud-actions">
                <button type="button" onClick={signInWithApple} disabled={!cloudCanAuth || cloudBusy}>
                  {copy.profile.signInWithApple}
                </button>
              <button type="button" onClick={submitCloudPasswordAuth} disabled={!cloudCanAuth || cloudBusy}>
                {copy.profile.verifyLogin}
              </button>
              <button type="button" onClick={syncCloudNow} disabled={!cloudCanAuth || !cloudSession || cloudBusy}>
                {copy.profile.syncNow}
              </button>
              <button type="button" onClick={pullCloudData} disabled={!cloudCanAuth || !cloudSession || cloudBusy}>
                {copy.profile.pullCloud}
              </button>
              <button type="button" className="cloud-secondary-action" onClick={logoutCloud} disabled={!cloudSession || cloudBusy}>
                {copy.profile.logoutCloud}
              </button>
            </div>

            <div className="settings-foot" style={{ color: cloudMsgIsError || (cloudAuthChecked && !cloudAuthReady) ? 'var(--orn)' : cloudMsg ? '#4ade80' : 'var(--text-g)' }}>
              {cloudBusy ? copy.settings.healthSyncing : cloudMsg || (cloudAuthChecked && !cloudAuthReady ? cloudAuthProblem : cloudSession ? cloudSession.email : copy.profile.cloudDisconnected)}
            </div>
          </div>
        </CollapsibleSettingsCard>

        <CollapsibleSettingsCard
          language={language}
          title={copy.profile.dailyGoals}
          helper={`${goals.steps.toLocaleString()} ${metricUnits.steps} - ${goals.water} ${metricUnits.water} - ${goals.sleep} ${metricUnits.sleep} - ${goals.workout} ${metricUnits.workout}`}
        >
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label style={{ fontSize: '0.75rem', color: 'var(--text-g)' }}>
              Steps
              <input
                type="number"
                inputMode="numeric"
                min={1000}
                max={50000}
                step={500}
                value={appState.profile.goals.steps}
                onChange={(event) => updateGoal('steps', Number(event.target.value))}
                style={{ width: '100%', marginTop: 6, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: '#FFF', padding: '10px 12px', borderRadius: 10, fontSize: '0.9rem', fontFamily: 'inherit', outline: 'none' }}
              />
            </label>
            <label style={{ fontSize: '0.75rem', color: 'var(--text-g)' }}>
              Water
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={20}
                step={1}
                value={appState.profile.goals.water}
                onChange={(event) => updateGoal('water', Number(event.target.value))}
                style={{ width: '100%', marginTop: 6, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: '#FFF', padding: '10px 12px', borderRadius: 10, fontSize: '0.9rem', fontFamily: 'inherit', outline: 'none' }}
              />
            </label>
            <label style={{ fontSize: '0.75rem', color: 'var(--text-g)' }}>
              Sleep
              <input
                type="number"
                inputMode="decimal"
                min={1}
                max={16}
                step={0.5}
                value={appState.profile.goals.sleep}
                onChange={(event) => updateGoal('sleep', Number(event.target.value))}
                style={{ width: '100%', marginTop: 6, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: '#FFF', padding: '10px 12px', borderRadius: 10, fontSize: '0.9rem', fontFamily: 'inherit', outline: 'none' }}
              />
            </label>
            <label style={{ fontSize: '0.75rem', color: 'var(--text-g)' }}>
              Workout
              <input
                type="number"
                inputMode="numeric"
                min={5}
                max={300}
                step={5}
                value={appState.profile.goals.workout}
                onChange={(event) => updateGoal('workout', Number(event.target.value))}
                style={{ width: '100%', marginTop: 6, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: '#FFF', padding: '10px 12px', borderRadius: 10, fontSize: '0.9rem', fontFamily: 'inherit', outline: 'none' }}
              />
            </label>
          </div>
        </CollapsibleSettingsCard>

        <CollapsibleSettingsCard
          language={language}
          title={copy.profile.tdeeTitle}
          helper={copy.profile.tdeeHelper}
          badge={<span className="status-chip on">{selectedEnergy.targetCalories.toLocaleString()} kcal</span>}
        >
          <div className="identity-grid">
            <div className="identity-stat">
              <span>BMR</span>
              <strong>{selectedEnergy.bmr.toLocaleString()} kcal</strong>
            </div>
            <div className="identity-stat">
              <span>{copy.profile.tdeeMetric}</span>
              <strong>{selectedEnergy.tdee.toLocaleString()} kcal</strong>
            </div>
          </div>

          <div className="identity-fields">
            <label className="settings-field" style={{ gridColumn: '1 / -1' }}>
              {copy.profile.knownTdee}
              <input
                type="number"
                inputMode="numeric"
                min={800}
                max={8000}
                step={50}
                value={energyProfile.manualTdee ?? ''}
                placeholder={copy.profile.knownTdeePlaceholder}
                onChange={(event) => updateEnergyProfile('manualTdee', event.target.value ? Number(event.target.value) : null)}
              />
            </label>
            <label className="settings-field">
              {copy.profile.age}
              <input
                type="number"
                inputMode="numeric"
                min={13}
                max={100}
                value={energyProfile.age}
                onChange={(event) => updateEnergyProfile('age', Number(event.target.value))}
              />
            </label>
            <label className="settings-field">
              {copy.profile.height}
              <input
                type="number"
                inputMode="numeric"
                min={100}
                max={230}
                value={energyProfile.heightCm}
                onChange={(event) => updateEnergyProfile('heightCm', Number(event.target.value))}
              />
            </label>
            <label className="settings-field">
              {copy.profile.weight}
              <input
                type="number"
                inputMode="decimal"
                min={30}
                max={250}
                value={energyProfile.weightKg}
                onChange={(event) => updateEnergyProfile('weightKg', Number(event.target.value))}
              />
            </label>
            <label className="settings-field">
              {copy.profile.bodyFat}
              <input
                type="number"
                inputMode="decimal"
                min={3}
                max={70}
                step={0.1}
                value={energyProfile.bodyFatPercent ?? ''}
                placeholder={copy.profile.optional}
                onChange={(event) => updateEnergyProfile('bodyFatPercent', event.target.value ? Number(event.target.value) : null)}
              />
            </label>
            <label className="settings-field">
              {copy.profile.sex}
              <select
                value={energyProfile.sex}
                onChange={(event) => updateEnergyProfile('sex', event.target.value as EnergySex)}
              >
                {(Object.keys(sexLabels) as EnergySex[]).map((sex) => (
                  <option key={sex} value={sex}>{sexLabels[sex]}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="settings-group" style={{ marginTop: 16 }}>
            <div className="settings-label-row">
              <strong>{copy.profile.dailyActivity}</strong>
              <span>{copy.profile.dailyActivityHelper}</span>
            </div>
            <div className="choice-row">
              {(Object.keys(activityLabels) as ActivityLevel[]).map((level) => (
                <button
                  key={level}
                  type="button"
                  className={`choice-chip${energyProfile.activityLevel === level ? ' active' : ''}`}
                  onClick={() => updateEnergyProfile('activityLevel', level)}
                >
                  {activityLabels[level]}
                </button>
              ))}
            </div>
          </div>

          <div className="settings-group" style={{ marginBottom: 0 }}>
            <div className="settings-label-row">
              <strong>{copy.profile.energyGoal}</strong>
              <span>{copy.profile.energyGoalHelper}</span>
            </div>
            <div className="choice-row">
              {(Object.keys(energyGoalLabels) as EnergyGoalMode[]).map((goalMode) => (
                <button
                  key={goalMode}
                  type="button"
                  className={`choice-chip${energyProfile.goalMode === goalMode ? ' active' : ''}`}
                  onClick={() => updateEnergyProfile('goalMode', goalMode)}
                >
                  {energyGoalLabels[goalMode]}
                </button>
              ))}
            </div>
          </div>
        </CollapsibleSettingsCard>

        <CollapsibleSettingsCard
          language={language}
          title={copy.profile.appSettings}
          helper={copy.profile.appSettingsHelper}
          badge={<span className="status-chip">{language === 'th' ? 'ไทย' : 'EN'}</span>}
        >
          <div className="settings-group">
            <div className="settings-label-row">
              <strong>{copy.profile.language}</strong>
              <span>{copy.profile.languageHelper}</span>
            </div>
            <div className="choice-row">
              {[
                { id: 'th', label: 'ไทย' },
                { id: 'en', label: 'English' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`choice-chip${language === item.id ? ' active' : ''}`}
                  onClick={() => updatePreference('language', item.id as typeof preferences.language)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="settings-group">
            <div className="settings-label-row">
              <strong>{copy.profile.startScreen}</strong>
              <span>{copy.profile.startScreenHelper}</span>
            </div>
            <div className="choice-row">
              {[
                { id: 'home', label: copy.nav.home },
                { id: 'rank', label: copy.nav.rank },
                { id: 'stats', label: copy.nav.stats },
                { id: 'profile', label: copy.nav.profile },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`choice-chip${preferences.startTab === item.id ? ' active' : ''}`}
                  onClick={() => updatePreference('startTab', item.id as typeof preferences.startTab)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="settings-group">
            <div className="settings-label-row">
              <strong>{copy.profile.weekStartsOn}</strong>
              <span>{copy.profile.weekStartsHelper}</span>
            </div>
            <div className="choice-row">
              {[
                { id: 'sun', label: copy.profile.sunday },
                { id: 'mon', label: copy.profile.monday },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`choice-chip${preferences.weekStartsOn === item.id ? ' active' : ''}`}
                  onClick={() => updatePreference('weekStartsOn', item.id as typeof preferences.weekStartsOn)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="settings-toggle-list">
            <div className="settings-toggle-row">
              <div>
                <div className="settings-row-title">{copy.profile.reduceMotion}</div>
                <div className="settings-row-copy">{copy.profile.reduceMotionHelper}</div>
              </div>
              <button
                type="button"
                className={`toggle-chip${preferences.reduceMotion ? ' on' : ''}`}
                onClick={() => updatePreference('reduceMotion', !preferences.reduceMotion)}
              >
                {preferences.reduceMotion ? copy.profile.on : copy.profile.off}
              </button>
            </div>

            <div className="settings-toggle-row">
              <div>
                <div className="settings-row-title">{copy.profile.coach}</div>
                <div className="settings-row-copy">{copy.profile.coachHelper}</div>
              </div>
              <button
                type="button"
                className={`toggle-chip${preferences.coachEnabled ? ' on' : ''}`}
                onClick={() => updatePreference('coachEnabled', !preferences.coachEnabled)}
              >
                {preferences.coachEnabled ? copy.profile.on : copy.profile.off}
              </button>
            </div>

            <div className="settings-toggle-row">
              <div>
                <div className="settings-row-title">{copy.profile.reminders}</div>
                <div className="settings-row-copy">{copy.profile.remindersHelper}</div>
              </div>
              <button
                type="button"
                className={`toggle-chip${preferences.reminderBanners ? ' on' : ''}`}
                onClick={() => updatePreference('reminderBanners', !preferences.reminderBanners)}
              >
                {preferences.reminderBanners ? copy.profile.on : copy.profile.off}
              </button>
            </div>
          </div>
        </CollapsibleSettingsCard>

        <CollapsibleSettingsCard
          language={language}
          title={copy.settings.healthTitle}
          helper={healthHelper}
          badge={<span className={`status-chip${healthRuntime.available && Boolean(healthPreviewSnapshot) ? ' on' : ''}`}>{healthStatusLabel}</span>}
        >
          <div className="identity-grid">
            <div className="identity-stat">
              <span>{copy.settings.healthPlatform}</span>
              <strong>{healthRuntime.available ? copy.settings.healthIPhone : copy.settings.healthBrowser}</strong>
            </div>
            <div className="identity-stat">
              <span>{copy.settings.healthAsked}</span>
              <strong>{healthRequestedLabel}</strong>
            </div>
            <div className="identity-stat">
              <span>{copy.settings.healthLastSync}</span>
              <strong>{healthLastSyncLabel}</strong>
            </div>
          </div>

          <div className="settings-group">
            <div className="settings-label-row">
              <strong>{copy.settings.healthLatestImport}</strong>
              <span>
                {copy.settings.healthImportDesc}
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              {[
                { label: 'Steps', value: healthPreviewSnapshot ? healthPreviewSnapshot.steps.toLocaleString() : '—', unit: 'steps' },
                { label: 'Sleep', value: healthPreviewSnapshot ? healthPreviewSnapshot.sleepHours.toFixed(1) : '—', unit: 'hrs' },
                { label: 'Workout', value: healthPreviewSnapshot ? healthPreviewSnapshot.workoutMinutes.toLocaleString() : '—', unit: 'min' },
                { label: 'Active Energy', value: healthPreviewSnapshot ? healthPreviewSnapshot.activeEnergyKcal.toLocaleString() : '—', unit: 'kcal' },
                { label: 'Resting Energy', value: healthPreviewSnapshot ? healthPreviewSnapshot.basalEnergyKcal.toLocaleString() : '—', unit: 'kcal' },
                { label: 'Weight', value: healthPreviewSnapshot?.bodyMassKg ? healthPreviewSnapshot.bodyMassKg.toLocaleString() : '—', unit: 'kg' },
                {
                  label: 'Heart Rate',
                  value: healthPreviewSnapshot?.averageHeartRate !== null && healthPreviewSnapshot?.averageHeartRate !== undefined
                    ? healthPreviewSnapshot.averageHeartRate.toLocaleString()
                    : '—',
                  unit: 'bpm avg',
                },
              ].map((item) => (
                <div
                  key={item.label}
                  style={{
                    background: 'rgba(255,255,255,0.04)',
                    border: '1px solid rgba(255,255,255,0.05)',
                    borderRadius: 14,
                    padding: 12,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  <span style={{ fontSize: '0.68rem', color: 'var(--text-g)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>{item.label}</span>
                  <strong style={{ fontSize: '1rem', color: '#FFF' }}>{item.value}</strong>
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-g)' }}>{item.unit}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="settings-toggle-list">
            <div className="settings-toggle-row">
              <div>
                <div className="settings-row-title">{copy.settings.healthAutoSync}</div>
                <div className="settings-row-copy">{copy.settings.healthAutoSyncDesc}</div>
              </div>
              <button
                type="button"
                className={`toggle-chip${healthSyncState.autoSyncOnOpen ? ' on' : ''}`}
                onClick={() => updateHealthSyncSetting('autoSyncOnOpen', !healthSyncState.autoSyncOnOpen)}
                disabled={!healthRuntime.available}
              >
                {healthSyncState.autoSyncOnOpen ? 'On' : 'Off'}
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 16 }}>
            <button
              type="button"
              onClick={connectAppleHealth}
              disabled={!healthRuntime.available || healthBusy}
              style={{
                background: healthRuntime.available ? 'var(--orn)' : 'rgba(255,255,255,0.06)',
                border: healthRuntime.available ? 'none' : '1px solid rgba(255,255,255,0.1)',
                color: '#FFF',
                padding: '10px 16px',
                borderRadius: 10,
                fontWeight: 700,
                fontSize: '0.85rem',
                cursor: !healthRuntime.available || healthBusy ? 'not-allowed' : 'pointer',
                opacity: !healthRuntime.available || healthBusy ? 0.55 : 1,
              }}
            >
              {healthSyncState.lastRequestedAt ? copy.settings.healthReconnect : copy.settings.healthConnect}
            </button>
            <button
              type="button"
              onClick={syncAppleHealthToday}
              disabled={!healthRuntime.available || healthBusy}
              style={{
                background: 'rgba(255,255,255,0.06)',
                border: '1px solid rgba(255,255,255,0.1)',
                color: '#FFF',
                padding: '10px 16px',
                borderRadius: 10,
                fontWeight: 700,
                fontSize: '0.85rem',
                cursor: !healthRuntime.available || healthBusy ? 'not-allowed' : 'pointer',
                opacity: !healthRuntime.available || healthBusy ? 0.55 : 1,
              }}
            >
              {healthBusy ? copy.settings.healthSyncing : copy.settings.healthSyncToday}
            </button>
            <button
              type="button"
              onClick={() => void refreshHealthStatus()}
              style={{
                background: 'transparent',
                border: '1px solid rgba(255,255,255,0.12)',
                color: '#FFF',
                padding: '10px 16px',
                borderRadius: 10,
                fontWeight: 700,
                fontSize: '0.85rem',
                cursor: 'pointer',
              }}
            >
              {copy.settings.healthRefresh}
            </button>
          </div>

          <div
            style={{
              fontSize: '0.75rem',
              marginTop: 10,
              minHeight: 16,
              color: healthMsg ? '#4ade80' : healthSyncState.lastError ? 'var(--orn)' : 'transparent',
            }}
          >
            {healthMsg || healthSyncState.lastError || '\u00A0'}
          </div>
        </CollapsibleSettingsCard>

        <CollapsibleSettingsCard
          language={language}
          title={copy.settings.privacyTitle}
          helper={copy.settings.privacyDesc}
        >
          <div className="profile-link-grid">
            <Link href="/privacy" className="profile-link-card">
              <span>{copy.settings.privacyPolicy}</span>
              <strong>{copy.settings.privacyPolicyDesc}</strong>
            </Link>
            <Link href="/support" className="profile-link-card">
              <span>{copy.settings.support}</span>
              <strong>{copy.settings.supportDesc}</strong>
            </Link>
          </div>

          <div className="support-contact-panel">
            <div className="settings-label-row">
              <strong>{copy.settings.contactAdminTitle}</strong>
              <span>{copy.settings.contactAdminDesc}</span>
            </div>

            <div className="identity-fields">
              <label className="settings-field">
                {copy.settings.contactCategory}
                <select
                  value={supportCategory}
                  onChange={(event) => setSupportCategory(event.target.value as SupportCategory)}
                >
                  {SUPPORT_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {copy.settings.contactCategories[category]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="settings-field" style={{ gridColumn: '1 / -1' }}>
                {copy.settings.contactMessage}
                <textarea
                  className="support-message-textarea"
                  value={supportMessage}
                  placeholder={copy.settings.contactPlaceholder}
                  rows={4}
                  onChange={(event) => setSupportMessage(event.target.value)}
                />
              </label>
            </div>

            <div className="cloud-actions">
              <button type="button" onClick={submitSupportMessage} disabled={supportBusy}>
                {supportBusy ? copy.settings.contactSending : copy.settings.contactSend}
              </button>
              <button type="button" className="cloud-secondary-action" onClick={() => void refreshSupportReplies(true)} disabled={supportBusy}>
                {copy.settings.contactRefreshReplies}
              </button>
              <button type="button" className="cloud-secondary-action" onClick={() => setSupportChatOpen(true)}>
                {language === 'th' ? `เปิดห้องแชท (${supportThreads.length})` : `Open chat (${supportThreads.length})`}
              </button>
            </div>
            <div className="support-reply-list">
              <div className="support-reply-title">{language === 'th' ? 'ห้องแชทแอดมิน' : 'Admin chat room'}</div>
              <button
                type="button"
                className="support-chat-preview"
                onClick={() => setSupportChatOpen(true)}
              >
                <strong>
                  {supportThreads.length > 0
                    ? language === 'th' ? 'มีประวัติการติดต่อแล้ว' : 'Support history is ready'
                    : language === 'th' ? 'ยังไม่มีห้องแชท' : 'No chat rooms yet'}
                </strong>
                <span>
                  {supportThreads.length > 0
                    ? language === 'th'
                      ? `${supportThreads.length} ห้อง · คำตอบแอดมิน ${supportReplies.length} ข้อความ`
                      : `${supportThreads.length} rooms · ${supportReplies.length} admin replies`
                    : copy.settings.contactNoReplies}
                </span>
              </button>
            </div>
            <div className="settings-foot" style={{ color: supportMsgIsError ? 'var(--orn)' : supportMsg ? '#4ade80' : 'var(--text-g)' }}>
              {supportMsg || (language === 'th' ? `รหัสผู้ใช้: ${myCode}` : `User code: ${myCode}`)}
            </div>
          </div>
        </CollapsibleSettingsCard>

        {/* Add Friend */}
        <CollapsibleSettingsCard
          language={language}
          title={copy.settings.friendsTitle}
          helper={copy.settings.friendsDesc}
          badge={<span className="status-chip">{friends.length}</span>}
        >
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
            <button
              onClick={exportFriendCard}
              style={{ background: 'var(--orn)', border: 'none', color: '#FFF', padding: '10px 16px', borderRadius: 10, fontWeight: 700, fontSize: '0.85rem', cursor: 'pointer' }}
            >
              {copy.settings.exportFriend}
            </button>
            <button
              onClick={() => friendCardInputRef.current?.click()}
              style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: '#FFF', padding: '10px 16px', borderRadius: 10, fontWeight: 700, fontSize: '0.85rem', cursor: 'pointer' }}
            >
              {copy.settings.importFriend}
            </button>
            <input
              ref={friendCardInputRef}
              type="file"
              accept="application/json"
              onChange={importFriendCard}
              style={{ display: 'none' }}
            />
          </div>
          <div style={{ fontSize: '0.75rem', marginBottom: 14, minHeight: 16, color: friendShareMsg ? '#4ade80' : 'transparent' }}>{friendShareMsg || '\u00A0'}</div>

          <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#FFF', marginBottom: 12 }}>{copy.settings.addByCode}</div>
          <div style={{ display: 'flex', gap: 10 }}>
            <input
              type="text"
              maxLength={6}
              placeholder={copy.settings.friendPlaceholder}
              value={friendInput}
              onChange={e => setFriendInput(e.target.value.toUpperCase())}
              style={{ flex: 1, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: '#FFF', padding: '10px 14px', borderRadius: 10, fontSize: '0.9rem', fontFamily: 'inherit', outline: 'none', textTransform: 'uppercase', letterSpacing: 2 }}
            />
            <button onClick={addFriend} style={{ background: 'var(--orn)', border: 'none', color: '#FFF', padding: '10px 18px', borderRadius: 10, fontWeight: 700, fontSize: '0.9rem', cursor: 'pointer' }}>{copy.settings.addFriend}</button>
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-g)', lineHeight: 1.5, marginTop: 8 }}>
            {copy.settings.addByCodeDesc}
          </div>
          <div style={{ fontSize: '0.75rem', marginTop: 8, minHeight: 16, color: friendMsgIsError ? 'var(--orn)' : '#4ade80' }}>{friendMsg}</div>
        </CollapsibleSettingsCard>

        {/* Friends List */}
        <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#FFF', marginBottom: 12 }}>{copy.settings.friendsListTitle} <span style={{ color: 'var(--text-g)', fontWeight: 500 }}>({friends.length})</span></div>
        {friends.length === 0 ? (
          <div style={{ color: 'var(--text-g)', fontSize: '0.85rem', textAlign: 'center', padding: '32px 0' }}>
            {copy.settings.noFriendsYet}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {friends.map((f, i) => {
              const friendMood = moodCopy[f.mood as PetMood] ?? moodCopy.happy;
              return (
                <div key={f.code} style={{ background: 'var(--bg-card)', borderRadius: 14, padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 14, border: '1px solid rgba(255,255,255,0.04)' }}>
                  {f.profilePhoto ? (
                    <img
                      src={f.profilePhoto.dataUrl}
                      alt={f.name}
                      style={{ width: 48, height: 48, borderRadius: '50%', objectFit: 'cover', flexShrink: 0, border: '2px solid rgba(255,107,0,0.72)', boxShadow: '0 0 18px rgba(255,107,0,0.24)' }}
                    />
                  ) : (
                    <DefaultPersonAvatar size={48} />
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, color: '#FFF', fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                      {f.name}
                      <span style={{ fontSize: '0.65rem', background: 'rgba(255,107,0,0.15)', color: 'var(--orn)', padding: '2px 7px', borderRadius: 20 }}>Lv.{f.level}</span>
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-g)', marginTop: 2 }}>{copy.settings.code} <span style={{ letterSpacing: 2, color: 'var(--text-m)' }}>{f.code}</span></div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-g)', marginTop: 2 }}>{copy.settings.mood} {friendMood.label} - {friendMood.helper} - {f.exp.toLocaleString()} EXP</div>
                  </div>
                  <button onClick={() => removeFriend(i)} style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)', color: 'var(--text-g)', minWidth: 58, height: 30, borderRadius: 999, cursor: 'pointer', flexShrink: 0, fontSize: '0.72rem', fontWeight: 700 }}>{language === 'th' ? 'ลบ' : 'Remove'}</button>
                </div>
              );
            })}
          </div>
        )}

        {/* Backup & Restore */}
        <CollapsibleSettingsCard
          language={language}
          title={copy.settings.backupTitle}
          helper={copy.settings.backupDesc}
        >
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              onClick={async () => {
                if (backupAdWatching) return;
                if (subscriptionIsPremium || isFeatureUnlocked('export_backup', false, adState)) {
                  exportBackup();
                } else {
                  // Free user: ต้องดู rewarded ad สำเร็จก่อน export
                  const available = getAvailableCampaigns('profile', false, adState);
                  const campaign = available.find((c) => c.gatedFeature === 'export_backup') ?? DEMO_CAMPAIGNS.find((c) => c.gatedFeature === 'export_backup');
                  const watchStatus = canWatchRewardedAd(adState);

                  if (!campaign) {
                    setBackupMsg(language === 'th' ? 'ยังไม่มีโฆษณาสำหรับสำรองข้อมูล' : 'No backup ad is available right now.');
                    return;
                  }

                  if (!watchStatus.allowed) {
                    setBackupMsg(watchStatus.reason || (language === 'th' ? 'ยังดูโฆษณาไม่ได้ตอนนี้' : 'You cannot watch an ad right now.'));
                    return;
                  }

                  setBackupAdWatching(true);
                  try {
                    const success = await showRewardedAd();
                    if (!success) {
                      setBackupMsg(language === 'th' ? 'ดูโฆษณาไม่สำเร็จ ลองใหม่อีกครั้ง' : 'Ad was not completed. Please try again.');
                      return;
                    }

                    const result = claimAdReward(adState, campaign);
                    saveAdState(result.nextState);
                    handleAdRewardClaimed(result.reward, result.nextState);
                    exportBackup();
                  } finally {
                    setBackupAdWatching(false);
                  }
                }
              }}
              disabled={backupAdWatching}
              style={{ background: 'var(--orn)', border: 'none', color: '#FFF', padding: '10px 16px', borderRadius: 10, fontWeight: 700, fontSize: '0.85rem', cursor: backupAdWatching ? 'wait' : 'pointer', position: 'relative', opacity: backupAdWatching ? 0.72 : 1 }}
            >
              {backupAdWatching ? (language === 'th' ? 'กำลังโหลดโฆษณา...' : 'Loading ad...') : copy.settings.exportBackup}
              {!subscriptionIsPremium && !isFeatureUnlocked('export_backup', false, adState) && (
                <span style={{ marginLeft: 6, fontSize: '0.72rem', opacity: 0.8 }}>▶ Ad</span>
              )}
            </button>
            <button
              onClick={() => backupInputRef.current?.click()}
              style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: '#FFF', padding: '10px 16px', borderRadius: 10, fontWeight: 700, fontSize: '0.85rem', cursor: 'pointer' }}
            >
              {copy.settings.importBackup}
            </button>
            <button
              onClick={resetAllData}
              style={{ background: 'transparent', border: '1px solid rgba(255,107,0,0.35)', color: 'var(--orn)', padding: '10px 16px', borderRadius: 10, fontWeight: 700, fontSize: '0.85rem', cursor: 'pointer' }}
            >
              {copy.settings.deleteLocalData}
            </button>
            <input
              ref={backupInputRef}
              type="file"
              accept="application/json"
              onChange={importBackup}
              style={{ display: 'none' }}
            />
          </div>
          <div style={{ fontSize: '0.75rem', marginTop: 10, minHeight: 16, color: backupMsg.includes('Could not') ? 'var(--orn)' : '#4ade80' }}>
            {backupMsg}
          </div>
        </CollapsibleSettingsCard>

      </div>

      {rankSheetOpen && (
        <div className="sheet-backdrop" onClick={() => setRankSheetOpen(false)}>
          <div
            className="sheet-card rank-detail-sheet"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="sheet-header">
              <div>
                <div className="mc-title" style={{ marginBottom: 2 }}>
                  {language === 'th' ? 'รายละเอียดแรงค์' : 'Rank Details'}
                </div>
                <div className="mc-sub" style={{ marginTop: 0 }}>
                  {language === 'th'
                    ? `มีทั้งหมด ${PLAYER_RANK_TIERS.length} แรงค์ อัปตามเลเวลผู้เล่น`
                    : `${PLAYER_RANK_TIERS.length} ranks based on player level.`}
                </div>
              </div>
              <button className="sheet-close" type="button" onClick={() => setRankSheetOpen(false)}>
                {copy.home.done}
              </button>
            </div>

            <div className="rank-detail-hero">
              <RankEmblem rank={playerRank} size={82} />
              <div>
                <span>{language === 'th' ? 'แรงค์ปัจจุบัน' : 'Current rank'}</span>
                <strong>{playerRank.label}</strong>
                <p>
                  Lv.{L} · {T.toLocaleString()} EXP
                  {playerRank.next
                    ? language === 'th'
                      ? ` · แรงค์ถัดไป Lv.${playerRank.next.minLevel}`
                      : ` · next at Lv.${playerRank.next.minLevel}`
                    : language === 'th'
                      ? ' · แรงค์สูงสุดแล้ว'
                      : ' · max rank'}
                </p>
              </div>
            </div>

            <div className="rank-detail-progress">
              <div>
                <span>{copy.score.progressTo} Lv. {L + 1}</span>
                <strong>{expNeed} EXP</strong>
              </div>
              <div className="mc-bar-bg">
                <div className="mc-bar-fill" style={{ width: `${rankPct}%` }} />
              </div>
            </div>

            <div className="rank-tier-list">
              {PLAYER_RANK_TIERS.map((tier) => {
                const tierRank = getPlayerRankTierDisplay(tier, language);
                const unlocked = L >= tier.minLevel;
                const active = playerRank.id === tier.id;
                return (
                  <div key={tier.id} className={`rank-tier-row${active ? ' active' : ''}${unlocked ? ' unlocked' : ''}`}>
                    <RankEmblem rank={tierRank} size={42} />
                    <div>
                      <strong>{tierRank.label}</strong>
                      <span>
                        {language === 'th'
                          ? `ปลดล็อกที่ Lv.${tier.minLevel}`
                          : `Unlocks at Lv.${tier.minLevel}`}
                      </span>
                    </div>
                    <em>{unlocked ? (language === 'th' ? 'ได้แล้ว' : 'Unlocked') : `Lv.${tier.minLevel}`}</em>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {metricDetail && metricDetailData && (
        <div className="sheet-backdrop" onClick={() => setMetricDetail(null)}>
          <div
            className="sheet-card metric-detail-sheet"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="sheet-header">
              <div>
                <div className="mc-title" style={{ marginBottom: 2 }}>
                  {metricDetailData.title}
                </div>
                <div className="mc-sub" style={{ marginTop: 0 }}>
                  {language === 'th' ? 'รายละเอียดและแนวโน้มของวันที่เลือก' : 'Details and trend for the selected day'}
                </div>
              </div>
              <button className="sheet-close" type="button" onClick={() => setMetricDetail(null)}>
                {copy.home.done}
              </button>
            </div>
            <AdGatedOverlay
              feature="metric_detail"
              isPremium={subscriptionIsPremium}
              adState={adState}
              language={language}
              placement="home"
              onRewardClaimed={handleAdRewardClaimed}
            >
              <div
                className="metric-detail-body"
                style={{
                  '--metric-accent': metricDetailData.accent,
                  '--metric-progress': `${Math.min(100, Math.max(0, metricDetailData.progressPct))}%`,
                } as CSSProperties}
              >
                <div className="metric-detail-hero">
                  <div>
                    <span>{selectedDateLabel}</span>
                    <strong>{metricDetailData.value} <small>{metricDetailData.unit}</small></strong>
                    <p>{metricDetailData.subtitle}</p>
                  </div>
                  <div className="metric-detail-ring">
                    <span>{Math.round(metricDetailData.progressPct)}%</span>
                  </div>
                </div>
                <div className="metric-detail-progress">
                  <div style={{ width: `${metricDetailData.progressPct}%` }} />
                </div>
                <div className="metric-detail-stat-grid">
                  {metricDetailData.stats.map((stat) => (
                    <div key={stat.label}>
                      <span>{stat.label}</span>
                      <strong>{stat.value}</strong>
                    </div>
                  ))}
                </div>
                <div className="metric-detail-trend">
                  {metricDetailData.trend.map((point) => (
                    <div key={point.dateKey}>
                      <div>
                        <span style={{ height: `${point.pct}%` }} />
                      </div>
                      <small>{point.label}</small>
                    </div>
                  ))}
                </div>
                <p className="metric-detail-note">{metricDetailData.note}</p>
              </div>
            </AdGatedOverlay>
          </div>
        </div>
      )}

      {leaderboardSheet && (
        <div className="sheet-backdrop" onClick={() => setLeaderboardSheet(null)}>
          <div
            className="sheet-card leaderboard-sheet"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="sheet-header">
              <div>
                <div className="mc-title" style={{ marginBottom: 2 }}>
                  {leaderboardSheet === 'server'
                    ? language === 'th' ? 'อันดับทั้งเซิร์ฟ' : 'Server Leaderboard'
                    : copy.score.friends}
                </div>
                <div className="mc-sub" style={{ marginTop: 0 }}>
                  {leaderboardSheet === 'server'
                    ? language === 'th' ? 'แสดง 50 อันดับแรกของผู้เล่นที่ซิงก์ออนไลน์' : 'Top 50 synced players.'
                    : language === 'th' ? 'อันดับเพื่อนทั้งหมดที่เพิ่มไว้' : 'All friends you added.'}
                </div>
              </div>
              <button className="sheet-close" type="button" onClick={() => setLeaderboardSheet(null)}>
                {copy.home.done}
              </button>
            </div>
            <div className="leaderboard-sheet-list">
              {renderLeaderboardRows(
                leaderboardSheet === 'server' ? serverEntries : lbEntries,
                leaderboardSheet === 'server'
                  ? serverLeaderboardBusy
                    ? language === 'th' ? 'กำลังโหลดอันดับ...' : 'Loading leaderboard...'
                    : language === 'th' ? 'ซิงก์ออนไลน์เพื่อขึ้นอันดับทั้งเซิร์ฟ' : 'Sync online to join the server leaderboard.'
                  : copy.score.noFriends,
              )}
            </div>
          </div>
        </div>
      )}

      {supportChatOpen && (
        <div className="sheet-backdrop" onClick={() => setSupportChatOpen(false)}>
          <div
            className="sheet-card support-chat-sheet"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="sheet-header">
              <div>
                <div className="mc-title" style={{ marginBottom: 2 }}>
                  {language === 'th' ? 'ห้องแชทแอดมิน' : 'Admin Chat'}
                </div>
                <div className="mc-sub" style={{ marginTop: 0 }}>
                  {language === 'th' ? `รหัสผู้ใช้ ${myCode}` : `User code ${myCode}`}
                </div>
              </div>
              <button className="sheet-close" type="button" onClick={() => setSupportChatOpen(false)}>
                {copy.home.done}
              </button>
            </div>

            <div className="support-chat-list">
              {supportThreads.length === 0 ? (
                <div className="support-reply-empty" style={{ margin: '0 20px 20px' }}>
                  {language === 'th'
                    ? 'ส่งข้อความหาแอดมินก่อน แล้วห้องแชทจะขึ้นตรงนี้'
                    : 'Send a message first, then the chat room will show here.'}
                </div>
              ) : (
                supportThreads.map((thread) => (
                  <div key={thread.id} className="support-thread-card">
                    <div className="support-thread-head">
                      <span>{copy.settings.contactCategories[thread.category]}</span>
                      <small>
                        {new Date(thread.createdAt).toLocaleString(language === 'th' ? 'th-TH' : 'en-US', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </small>
                    </div>
                    {thread.message ? (
                      <div className="support-bubble user">
                        <strong>{language === 'th' ? 'คุณ' : 'You'}</strong>
                        <span>{thread.message}</span>
                      </div>
                    ) : null}
                    {thread.replies.length === 0 ? (
                      <div className="support-bubble waiting">
                        {language === 'th' ? 'รอแอดมินตอบกลับ' : 'Waiting for an admin reply.'}
                      </div>
                    ) : (
                      thread.replies.map((reply) => (
                        <div key={reply.id} className="support-bubble admin">
                          <strong>{copy.settings.contactReplyFrom} {reply.adminName}</strong>
                          <span>{reply.reply}</span>
                          <small>
                            {new Date(reply.createdAt).toLocaleString(language === 'th' ? 'th-TH' : 'en-US', {
                              day: 'numeric',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </small>
                        </div>
                      ))
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {stepRecordOpen && (
        <div className="sheet-backdrop" onClick={() => setStepRecordOpen(false)}>
          <div
            className="sheet-card"
            style={{ maxWidth: 440, padding: 24 }}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="sheet-header">
              <div>
                <div className="mc-title" style={{ marginBottom: 2 }}>
                  {language === 'th' ? 'สถิติก้าวเดิน' : 'Step Records'}
                </div>
                <div className="mc-sub" style={{ marginTop: 0 }}>
                  {language === 'th'
                    ? 'ทำลายสถิติก้าวของตัวเองเพื่อรับ EXP เพิ่ม'
                    : 'Break your own step best to earn bonus EXP.'}
                </div>
              </div>
              <button className="sheet-close" type="button" onClick={() => setStepRecordOpen(false)}>
                {copy.home.done}
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, padding: '0 20px 16px' }}>
              <div className="weekly-review-stat">
                <span>{language === 'th' ? 'วันนี้' : 'Today'}</span>
                <strong>{D.steps.toLocaleString()}</strong>
                <small>{metricUnits.steps}</small>
              </div>
              <div className="weekly-review-stat">
                <span>{language === 'th' ? 'สถิติเดิม' : 'Best before'}</span>
                <strong>{selectedBestBefore.steps.toLocaleString()}</strong>
                <small>{selectedBestBefore.dateKey ? formatAppShortDateLabel(selectedBestBefore.dateKey, language) : '-'}</small>
              </div>
            </div>

            <div style={{
              margin: '0 20px 16px',
              border: `1px solid ${selectedStepRecordBonus ? 'rgba(255,179,71,0.28)' : 'rgba(255,255,255,0.08)'}`,
              background: selectedStepRecordBonus ? 'rgba(255,179,71,0.1)' : 'rgba(255,255,255,0.04)',
              borderRadius: 16,
              padding: 16,
            }}>
              <div style={{ color: selectedStepRecordBonus ? '#FFB347' : '#fff', fontWeight: 950, marginBottom: 6 }}>
                {selectedStepRecordBonus
                  ? language === 'th' ? 'ทำลายสถิติแล้ว' : 'Record broken'
                  : stepsUntilRecord > 0
                  ? language === 'th' ? 'อีกนิดเดียวก็ทำลายสถิติ' : 'A little more to break it'
                  : language === 'th' ? 'พร้อมสร้างสถิติใหม่' : 'Ready for a new record'}
              </div>
              <div style={{ color: 'var(--text-g)', fontSize: '0.86rem', lineHeight: 1.55 }}>
                {selectedStepRecordBonus
                  ? language === 'th'
                    ? `วันนี้ได้โบนัส ${selectedStepRecordBonus.bonusExp} EXP จาก ${selectedStepRecordBonus.previousBest.toLocaleString()} เป็น ${selectedStepRecordBonus.newBest.toLocaleString()} ก้าว`
                    : `Bonus ${selectedStepRecordBonus.bonusExp} EXP for improving from ${selectedStepRecordBonus.previousBest.toLocaleString()} to ${selectedStepRecordBonus.newBest.toLocaleString()} steps.`
                  : selectedBestBefore.steps > 0
                  ? language === 'th'
                    ? `เดินอีก ${stepsUntilRecord.toLocaleString()} ก้าวเพื่อทำลายสถิติเดิม และรับ EXP เพิ่มตอนจบวัน`
                    : `Walk ${stepsUntilRecord.toLocaleString()} more steps to beat your record and earn bonus EXP at day end.`
                  : language === 'th'
                    ? 'วันนี้จะเป็นฐานสถิติแรก หลังจากนี้ถ้าทำได้มากกว่าเดิมจะได้โบนัส'
                    : 'Today starts your baseline; future improvements earn a bonus.'}
              </div>
            </div>

            <div style={{ padding: '0 20px' }}>
              <div style={{ color: '#FFB347', fontWeight: 900, fontSize: '0.8rem', marginBottom: 8 }}>
                {language === 'th' ? 'โบนัสล่าสุด' : 'Recent bonuses'}
              </div>
              <div style={{ display: 'grid', gap: 8 }}>
                {Object.values(performanceRecords.stepBonuses)
                  .sort((a, b) => b.dateKey.localeCompare(a.dateKey))
                  .slice(0, 4)
                  .map((bonus) => (
                    <div key={bonus.dateKey} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '10px 12px', background: 'rgba(255,255,255,0.04)', borderRadius: 12 }}>
                      <span style={{ color: '#fff', fontSize: '0.8rem', fontWeight: 800 }}>{formatAppShortDateLabel(bonus.dateKey, language)}</span>
                      <span style={{ color: '#FFB347', fontSize: '0.8rem', fontWeight: 900 }}>+{bonus.bonusExp} EXP</span>
                    </div>
                  ))}
                {Object.keys(performanceRecords.stepBonuses).length === 0 && (
                  <div style={{ color: 'var(--text-g)', fontSize: '0.82rem', padding: 12, background: 'rgba(255,255,255,0.04)', borderRadius: 12 }}>
                    {language === 'th' ? 'ยังไม่มีโบนัสสถิติ' : 'No record bonuses yet.'}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {dailyExpSummary && (
        <div
          className="sheet-backdrop"
          style={{ zIndex: 998 }}
          onClick={() => setDailyExpSummary(null)}
        >
          <div
            className="sheet-card"
            style={{ maxWidth: 420, textAlign: 'center', padding: 28 }}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="vela-onboarding-kicker" style={{ textAlign: 'center', marginBottom: 8 }}>
              {language === 'th' ? 'สรุปหลังจบวัน' : 'End-of-day summary'}
            </div>
            <h2 style={{ marginBottom: 8 }}>
              {language === 'th' ? 'EXP เมื่อวานถูกสรุปแล้ว' : 'Yesterday EXP is finalized'}
            </h2>
            <p style={{ color: 'var(--text-g)', marginBottom: 22 }}>
              {formatAppDateLabel(dailyExpSummary.dateKey, language)}
            </p>

            <div style={{
              background: 'rgba(255,107,0,0.12)',
              border: '1px solid rgba(255,107,0,0.25)',
              borderRadius: 18,
              padding: '18px 16px',
              marginBottom: 16,
            }}>
              <div style={{ color: '#FFB347', fontSize: '0.8rem', fontWeight: 800, marginBottom: 4 }}>
                {language === 'th' ? 'EXP ที่ได้รับ' : 'EXP gained'}
              </div>
              <div style={{ color: '#FFF', fontSize: '2.35rem', fontWeight: 950, lineHeight: 1 }}>
                +{dailyExpSummary.exp.toLocaleString()}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: 12, alignItems: 'center', marginBottom: 18 }}>
              <div className="weekly-review-stat" style={{ minHeight: 86 }}>
                <span>{language === 'th' ? 'ก่อนสรุป' : 'Before'}</span>
                <strong>Lv. {dailyExpSummary.levelBefore}</strong>
                <small>{language === 'th' ? 'ข้อมูลก่อนวันนี้' : 'Before yesterday'}</small>
              </div>
              <div style={{ color: '#FFB347', fontWeight: 950 }}>→</div>
              <div className="weekly-review-stat" style={{ minHeight: 86 }}>
                <span>{language === 'th' ? 'หลังสรุป' : 'After'}</span>
                <strong>Lv. {dailyExpSummary.levelAfter}</strong>
                <small>{dailyExpSummary.rank}</small>
              </div>
            </div>

            <div style={{ color: dailyExpSummary.levelAfter > dailyExpSummary.levelBefore ? '#4ade80' : 'var(--text-g)', fontSize: '0.86rem', fontWeight: 800, marginBottom: 20 }}>
              {dailyExpSummary.levelAfter > dailyExpSummary.levelBefore
                ? language === 'th' ? 'เลเวลอัปหลังจบวันแล้ว' : 'Level up applied after the day ended.'
                : language === 'th' ? 'วันนี้ยังเก็บ EXP ต่อได้ แต่จะเข้าเลเวลหลังจบวัน' : 'Today can still earn pending EXP; it finalizes after the day ends.'}
            </div>

            <button
              type="button"
              className="vela-onboarding-cta"
              onClick={() => setDailyExpSummary(null)}
              style={{ marginTop: 0 }}
            >
              {language === 'th' ? 'เข้าใจแล้ว' : 'Got it'}
            </button>
          </div>
        </div>
      )}

      {/* ── LEVEL UP OVERLAY ── */}
      {levelUpVisible && (
        <div style={{ display: 'flex', position: 'absolute', inset: 0, zIndex: 999, background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(8px)', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
          <div style={{ transform: levelUpCardVisible ? 'scale(1)' : 'scale(0.6)', opacity: levelUpCardVisible ? 1 : 0, transition: 'transform 0.5s cubic-bezier(0.175,0.885,0.32,1.275), opacity 0.4s ease' }}>
            <div style={{ width: 120, height: 120, margin: '0 auto 16px' }}>
              <svg viewBox="0 0 100 100" style={{ width: '100%', height: '100%', overflow: 'visible', animation: 'lvlHeartPop 0.6s 0.3s both' }}>
                <defs>
                  <filter id="lvlGlow" x="-60%" y="-60%" width="220%" height="220%">
                    <feDropShadow dx="0" dy="0" stdDeviation="8" floodColor="#FF6B00" floodOpacity="1"/>
                  </filter>
                </defs>
                <path d={HEART_PATH} fill="url(#heartGrad)" filter="url(#lvlGlow)"/>
                <circle cx="34" cy="38" r="5" fill="#FFF"/>
                <circle cx="66" cy="38" r="5" fill="#FFF"/>
                <path d="M 42 50 Q 50 58 58 50" fill="none" stroke="#FFF" strokeWidth="4" strokeLinecap="round"/>
              </svg>
            </div>
            <div style={{ background: 'linear-gradient(135deg,#FF6B00,#B04B00)', borderRadius: 50, padding: '10px 32px', display: 'inline-block', marginBottom: 16, boxShadow: '0 0 30px rgba(255,107,0,0.6)' }}>
              <span style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.8)', textTransform: 'uppercase', fontWeight: 700, display: 'block' }}>Level Up!</span>
              <span style={{ fontSize: '2.5rem', fontWeight: 900, color: '#FFF', lineHeight: 1.1 }}>Lv. {levelUpData.level}</span>
            </div>
            <div style={{ fontSize: '1rem', color: '#FFB347', fontWeight: 700, marginBottom: 8 }}>{levelUpData.rank}</div>
            <div style={{ fontSize: '0.85rem', color: 'rgba(255,255,255,0.5)', marginBottom: 28 }}>Vela Core is getting stronger!</div>
            <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }}>
              {confettiItems.map((style, i) => <div key={i} style={style}/>)}
            </div>
            <button onClick={closeLevelUp} style={{ background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.2)', color: '#FFF', padding: '12px 40px', borderRadius: 50, fontSize: '1rem', fontWeight: 700, cursor: 'pointer', backdropFilter: 'blur(4px)' }}>Continue →</button>
          </div>
        </div>
      )}

      {noteEditorOpen && (
        <div className="sheet-backdrop" onClick={() => setNoteEditorOpen(false)}>
          <div className="sheet-card" onClick={(event) => event.stopPropagation()}>
            <div className="sheet-header">
              <div>
                <div className="mc-title" style={{ marginBottom: 2 }}>Daily Notes</div>
                <div className="mc-sub" style={{ marginTop: 0 }}>Saved for {selectedDateLabel}</div>
              </div>
              <button className="sheet-close" type="button" onClick={() => setNoteEditorOpen(false)}>Done</button>
            </div>

            <textarea
              className="note-textarea"
              placeholder={isFuture ? 'This day is locked for now.' : 'Short note, symptoms, meals, or anything you want to remember.'}
              value={D.notes}
              disabled={isFuture}
              onChange={(event) => updateDailyNotes(event.target.value)}
            />

            <div className="sheet-actions">
              <button
                className="subtle-btn"
                type="button"
                onClick={copyPreviousDay}
                disabled={!canCopyPreviousDay}
              >
                Copy Yesterday
              </button>
            </div>
          </div>
        </div>
      )}

      {notificationCenterOpen && (
        <div className="sheet-backdrop" onClick={() => setNotificationCenterOpen(false)}>
          <div className="sheet-card notification-sheet" onClick={(event) => event.stopPropagation()}>
            <div className="sheet-header">
              <div>
                <div className="mc-title" style={{ marginBottom: 2 }}>{copy.home.notificationCenter}</div>
                <div className="mc-sub" style={{ marginTop: 0 }}>{copy.home.notificationHelper}</div>
              </div>
              <button className="sheet-close" type="button" onClick={() => setNotificationCenterOpen(false)}>
                {copy.home.done}
              </button>
            </div>

            <div style={{ padding: '0 20px', marginBottom: 12 }}>
              <AdRewardSummary adState={adState} language={language} isPremium={subscriptionIsPremium} />
            </div>

            <div className="notice-list">
              {notificationEvents.length === 0 ? (
                <div className="notice-empty">{copy.home.noNotifications}</div>
              ) : (
                notificationEvents.map((notice) => (
                  <div key={notice.id} className="notice-row">
                    <div className={`notice-dot ${notice.kind}`} />
                    <div>
                      <strong>{notice.title}</strong>
                      <span>{notice.body}</span>
                      <small>
                        {new Date(notice.createdAt).toLocaleString(language === 'th' ? 'th-TH' : 'en-US', {
                          hour: '2-digit',
                          minute: '2-digit',
                          day: 'numeric',
                          month: 'short',
                        })}
                      </small>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {smartReminderOpen && (
        <div className="sheet-backdrop" onClick={() => setSmartReminderOpen(false)}>
          <div className="sheet-card smart-reminder-sheet" onClick={(event) => event.stopPropagation()}>
            <div className="sheet-header">
              <div>
                <div className="mc-title" style={{ marginBottom: 2 }}>{copy.home.smartReminders}</div>
                <div className="mc-sub" style={{ marginTop: 0 }}>{copy.home.smartReminderHelper}</div>
              </div>
              <button className="sheet-close" type="button" onClick={() => setSmartReminderOpen(false)}>
                {copy.home.done}
              </button>
            </div>

            <button
              type="button"
              className={`reminder-enable-button${nativeRemindersReady || notificationState === 'granted' ? ' on' : ''}`}
              onClick={requestNotificationPermission}
              disabled={reminderButtonDisabled}
            >
              {reminderButtonLabel}
            </button>
            <div className="settings-foot">
              {reminderHelperText}
              {!subscriptionIsPremium && (
                <span className="reminder-plan-note">
                  {language === 'th'
                    ? ` ฟรีเปิดได้ ${Math.min(enabledReminderCount, FREE_REMINDER_LIMIT)}/${FREE_REMINDER_LIMIT} รายการ`
                    : ` Free: ${Math.min(enabledReminderCount, FREE_REMINDER_LIMIT)}/${FREE_REMINDER_LIMIT} enabled`}
                </span>
              )}
            </div>

            <div className="home-reminder-list">
              {reminderOverviewRows.map(({ id, config, meta, copy: reminderCopy }) => {
                const lockedByFree = !subscriptionIsPremium && !config.enabled && enabledReminderCount >= FREE_REMINDER_LIMIT;
                return (
                  <div key={id} className={`home-reminder-row${lockedByFree ? ' locked' : ''}`}>
                    <div className="home-reminder-copy">
                      <strong style={{ color: meta.accent }}>{meta.label}</strong>
                      <span>{reminderCopy.body}</span>
                    </div>
                    <div className="home-reminder-controls">
                      <input
                        className="reminder-time"
                        type="time"
                        value={config.time}
                        disabled={!config.enabled}
                        onChange={(event) => updateReminder(id, { time: event.target.value })}
                      />
                      <button
                        type="button"
                        className={`toggle-chip${config.enabled ? ' on' : ''}${lockedByFree ? ' locked' : ''}`}
                        onClick={() => updateReminder(id, { enabled: !config.enabled })}
                      >
                        {lockedByFree ? (language === 'th' ? 'ล็อก' : 'Pro') : config.enabled ? copy.profile.on : copy.profile.off}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="settings-foot">
              {copy.settings.remindersFoot}
            </div>
          </div>
        </div>
      )}

      {!appState.setupComplete && (
        <div className="vela-onboarding-backdrop">
          <div className="vela-onboarding-card">
            <img className="vela-brand-logo" src="/brand/vela-logo.svg" alt="Vela logo" />
            <div className="vela-onboarding-kicker">{copy.onboarding.welcome}</div>
            <h2>{copy.onboarding.setRhythm}</h2>
            <p>{copy.onboarding.description}</p>

            <label className="vela-onboarding-field">
              <span>{copy.onboarding.name}</span>
              <input
                type="text"
                placeholder={copy.onboarding.namePlaceholder}
                value={onboardingName}
                onChange={(event) => setOnboardingName(event.target.value)}
              />
            </label>

            
            <div className="vela-onboarding-section">
              <div className="vela-onboarding-label">{copy.onboarding.languagePrompt}</div>
              <div className="choice-row">
                <button
                  type="button"
                  className={`choice-chip${preferences.language === 'th' ? ' active' : ''}`}
                  onClick={() => updatePreference('language', 'th')}
                >
                  ไทย
                </button>
                <button
                  type="button"
                  className={`choice-chip${preferences.language === 'en' ? ' active' : ''}`}
                  onClick={() => updatePreference('language', 'en')}
                >
                  English
                </button>
              </div>
            </div>

            <div className="vela-onboarding-section">
              <div className="settings-label-row onboarding-choice-label">
                <strong>{copy.onboarding.sexPrompt}</strong>
                <span>{copy.onboarding.sexHelper}</span>
              </div>
              <div className="choice-row onboarding-sex-row">
                {(['female', 'male', 'unspecified'] as EnergySex[]).map((sex) => (
                  <button
                    key={sex}
                    type="button"
                    className={`choice-chip${normalizedOnboardingEnergy.sex === sex ? ' active' : ''}`}
                    onClick={() => updateOnboardingEnergyProfile('sex', sex)}
                  >
                    {sexLabels[sex]}
                  </button>
                ))}
              </div>
            </div>

            <div className="vela-onboarding-section">
              <div className="vela-onboarding-label">{copy.onboarding.energyTitle}</div>
              <div className="vela-onboarding-helper">{copy.onboarding.energyHelper}</div>
              <label className="vela-onboarding-field tdee-direct">
                <span>{copy.onboarding.knownTdee}</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={800}
                  max={8000}
                  step={50}
                  value={normalizedOnboardingEnergy.manualTdee ?? ''}
                  placeholder={copy.onboarding.knownTdeePlaceholder}
                  onChange={(event) => updateOnboardingEnergyProfile('manualTdee', event.target.value ? Number(event.target.value) : null)}
                />
              </label>
              <div className="vela-tdee-preview">
                <div>
                  <span>BMR</span>
                  <strong>{onboardingEnergySummary.bmr.toLocaleString()} kcal</strong>
                </div>
                <div>
                  <span>{copy.profile.tdeeMetric}</span>
                  <strong>{onboardingEnergySummary.tdee.toLocaleString()} kcal</strong>
                </div>
                <div>
                  <span>{copy.profile.energyGoal}</span>
                  <strong>{onboardingEnergySummary.targetCalories.toLocaleString()} kcal</strong>
                </div>
              </div>
              <details className="vela-tdee-calculator">
                <summary>{copy.onboarding.calculateTdee}</summary>
                <div className="vela-onboarding-helper">{copy.onboarding.calculatorHelper}</div>
                <div className="vela-onboarding-grid">
                <label className="vela-onboarding-field compact">
                  <span>{copy.profile.age}</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={13}
                    max={100}
                    value={normalizedOnboardingEnergy.age}
                    onChange={(event) => updateOnboardingEnergyProfile('age', Number(event.target.value))}
                  />
                </label>
                <label className="vela-onboarding-field compact">
                  <span>{copy.profile.height}</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={100}
                    max={230}
                    value={normalizedOnboardingEnergy.heightCm}
                    onChange={(event) => updateOnboardingEnergyProfile('heightCm', Number(event.target.value))}
                  />
                </label>
                <label className="vela-onboarding-field compact">
                  <span>{copy.profile.weight}</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={30}
                    max={250}
                    value={normalizedOnboardingEnergy.weightKg}
                    onChange={(event) => updateOnboardingEnergyProfile('weightKg', Number(event.target.value))}
                  />
                </label>
                <label className="vela-onboarding-field compact">
                  <span>{copy.profile.bodyFat}</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={3}
                    max={70}
                    step={0.1}
                    value={normalizedOnboardingEnergy.bodyFatPercent ?? ''}
                    placeholder={copy.profile.optional}
                    onChange={(event) => updateOnboardingEnergyProfile('bodyFatPercent', event.target.value ? Number(event.target.value) : null)}
                  />
                </label>
                </div>
                <div className="settings-label-row onboarding-choice-label">
                  <strong>{copy.profile.dailyActivity}</strong>
                  <span>{copy.profile.dailyActivityHelper}</span>
                </div>
                <div className="choice-row">
                  {(Object.keys(activityLabels) as ActivityLevel[]).map((level) => (
                    <button
                      key={level}
                      type="button"
                      className={`choice-chip${normalizedOnboardingEnergy.activityLevel === level ? ' active' : ''}`}
                      onClick={() => updateOnboardingEnergyProfile('activityLevel', level)}
                    >
                      {activityLabels[level]}
                    </button>
                  ))}
                </div>
              </details>
              <div className="settings-label-row onboarding-choice-label">
                <strong>{copy.profile.energyGoal}</strong>
                <span>{copy.profile.energyGoalHelper}</span>
              </div>
              <div className="choice-row">
                {(Object.keys(energyGoalLabels) as EnergyGoalMode[]).map((goalMode) => (
                  <button
                    key={goalMode}
                    type="button"
                    className={`choice-chip${normalizedOnboardingEnergy.goalMode === goalMode ? ' active' : ''}`}
                    onClick={() => updateOnboardingEnergyProfile('goalMode', goalMode)}
                  >
                    {energyGoalLabels[goalMode]}
                  </button>
                ))}
              </div>
            </div>

            <div className="vela-onboarding-section">
              <div className="vela-onboarding-label">{copy.onboarding.starterPlan}</div>
              <div className="vela-plan-grid">
                {STARTER_PLANS.map((plan) => (
                  <button
                    key={plan.id}
                    type="button"
                    className={`vela-plan-card${starterPlan === plan.id ? ' active' : ''}`}
                    onClick={() => setStarterPlan(plan.id)}
                  >
                    <strong style={{ color: plan.accent }}>{plan.label}</strong>
                    <span>{plan.helper}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="vela-plan-preview">
              {(['steps', 'water', 'sleep', 'workout'] as const).map((metric) => {
                return (
                  <div key={metric} className="vela-plan-preview-item">
                    <span>{metricLabels[metric]}</span>
                    <strong>
                      {onboardingSelectedPlan.goals[metric].toLocaleString()} {metricUnits[metric]}
                    </strong>
                  </div>
                );
              })}
            </div>

            <button type="button" className="vela-onboarding-cta" onClick={finishOnboarding}>
              {copy.onboarding.startVela}
            </button>
          </div>
        </div>
      )}

      
      {/* ── CORE AURA MODAL ── */}
      {showDecorationModal && appState && (
        <div className="vela-onboarding-backdrop" onClick={() => setShowDecorationModal(false)}>
          <div className="vela-onboarding-card" onClick={(e) => e.stopPropagation()} style={{ paddingBottom: 28, animation: 'slideUp 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275)' }}>
            <div className="vela-onboarding-kicker" style={{ textAlign: 'center' }}>Core Skin</div>
            <h2 style={{ textAlign: 'center', marginBottom: 6 }}>{copy.decorations.title}</h2>
            <div style={{ color: 'var(--text-m)', fontSize: '0.9rem', marginBottom: 24, textAlign: 'center', fontWeight: 600 }}>
              Lv. {L}
            </div>
            
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 28, maxHeight: '55vh', overflowY: 'auto', paddingRight: 4 }}>
              {HEART_DECORATIONS.map((dec) => {
                const unlocked = L >= dec.unlockLevel;
                const isEquipped = appState.profile.equippedDecoration === dec.id;
                const label = language === 'th' ? dec.labelTh : dec.labelEn;
                const description = language === 'th' ? dec.descriptionTh : dec.descriptionEn;
                const previewGradientId = `preview-heart-grad-${dec.id}`;
                const previewClipId = `preview-heart-clip-${dec.id}`;
                const previewStops = dec.heartStops ?? DEFAULT_HEART_SKIN_STOPS;
                return (
                  <div key={dec.id} data-skin-id={dec.id} style={{ 
                    background: isEquipped ? 'rgba(255,107,0,0.12)' : 'rgba(255,255,255,0.03)', 
                    borderRadius: 20, 
                    padding: '16px 10px 12px', 
                    border: isEquipped ? `2px solid ${dec.accent}` : '2px solid rgba(255,255,255,0.05)', 
                    opacity: unlocked ? 1 : 0.4,
                    display: 'flex', flexDirection: 'column', alignItems: 'center',
                    boxShadow: isEquipped ? `0 8px 24px ${dec.accent}33` : 'none',
                    transition: 'all 0.2s'
                  }}>
                    <div style={{ fontSize: '0.62rem', color: dec.accent, fontWeight: 900, lineHeight: 1.2, minHeight: 15, textAlign: 'center', marginBottom: 8 }}>
                      {HEART_SKIN_LABEL[language]}
                    </div>
                    <div style={{ width: 76, height: 76, margin: '0 auto 10px', background: 'radial-gradient(circle at 50% 45%, rgba(255,255,255,0.09), rgba(0,0,0,0.28))', borderRadius: 38, position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'visible' }}>
                      <svg viewBox="0 0 100 100" style={{ width: '85%', height: '85%', overflow: 'visible' }}>
                        <defs>
                          <linearGradient id={previewGradientId} x1="0%" y1="0%" x2="100%" y2="100%">
                            {previewStops.map((stop) => (
                              <stop key={`${dec.id}-${stop.offset}-${stop.color}`} offset={stop.offset} stopColor={stop.color} stopOpacity={stop.opacity} />
                            ))}
                          </linearGradient>
                          <clipPath id={previewClipId}>
                            <path d={HEART_PATH} />
                          </clipPath>
                        </defs>
                        <path d={HEART_PATH} fill={`url(#${previewGradientId})`} stroke={dec.heartStroke ?? 'rgba(255,255,255,0.16)'} strokeWidth="2" />
                        {dec.heartOverlay && <g clipPath={`url(#${previewClipId})`} dangerouslySetInnerHTML={{ __html: dec.heartOverlay }} />}
                        <g dangerouslySetInnerHTML={{ __html: FACES.happy }} />
                      </svg>
                    </div>
                    <div style={{ fontSize: '0.86rem', color: '#FFF', fontWeight: 800, marginBottom: 4, minHeight: 16, textAlign: 'center' }}>{label}</div>
                    <div style={{ fontSize: '0.68rem', color: 'var(--text-g)', lineHeight: 1.25, minHeight: 34, textAlign: 'center', padding: '0 2px', marginBottom: 10 }}>{description}</div>
                    {!unlocked ? (
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-m)', fontWeight: 600, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.2)', borderRadius: 12, width: '100%' }}>
                        {copy.decorations.locked.replace('%s', String(dec.unlockLevel))}
                      </div>
                    ) : isEquipped ? (
                      <button onClick={() => patchState(s => ({ ...s, profile: { ...s.profile, equippedDecoration: null } }))} style={{ background: 'transparent', color: 'var(--text-w)', border: '1px solid rgba(255,255,255,0.15)', height: 32, width: '100%', borderRadius: 12, fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer' }}>
                        {copy.decorations.unequip}
                      </button>
                    ) : (
                      <button onClick={() => patchState(s => ({ ...s, profile: { ...s.profile, equippedDecoration: dec.id } }))} style={{ background: dec.accent, color: '#111', border: 'none', height: 32, width: '100%', borderRadius: 12, fontSize: '0.8rem', fontWeight: 900, cursor: 'pointer', boxShadow: `0 4px 12px ${dec.accent}40` }}>
                        {copy.decorations.equip}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            
            <button className="vela-onboarding-cta" onClick={() => setShowDecorationModal(false)}>
              {language === 'th' ? 'ปิดหน้านี้' : 'Close'}
            </button>
          </div>
        </div>
      )}

      {/* ── BOTTOM NAV ── */}
      <div className="bottom-nav">
        <button className={`nav-ico${activeTab === 'home' ? ' on' : ''}`} onClick={() => setActiveTab('home')} id="nav-btn-home">
          <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
          <div>{copy.nav.home}</div>
        </button>
        <button className={`nav-ico${activeTab === 'rank' ? ' on' : ''}`} onClick={() => setActiveTab('rank')} id="nav-btn-rank">
          <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
          <div>{copy.nav.rank}</div>
        </button>
        <button className={`nav-ico${activeTab === 'stats' ? ' on' : ''}`} onClick={() => setActiveTab('stats')} id="nav-btn-stats">
          <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
          <div>{copy.nav.stats}</div>
        </button>
        <button className={`nav-ico${activeTab === 'profile' ? ' on' : ''}`} onClick={() => setActiveTab('profile')} id="nav-btn-profile">
          <svg width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M20 21a8 8 0 0 0-16 0"/><circle cx="12" cy="7" r="4"/></svg>
          <div>{copy.nav.profile}</div>
        </button>
      </div>
    </div>
  );
}
