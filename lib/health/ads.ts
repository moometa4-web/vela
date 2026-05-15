/**
 * Vela Health — Rewarded Ads & Ad-Gated Features
 *
 * Self-served ad system that integrates with the existing subscription model:
 * - Free users see ads and can watch rewarded ads for bonuses
 * - Premium users see no ads at all
 * - Some features can be temporarily unlocked by watching an ad
 */

/* ═══════════════════════════════════════
   Types
   ═══════════════════════════════════════ */

export type AdType = "rewarded" | "native_card";

export type AdPlacement = "home" | "score" | "stats" | "profile";

export type AdRewardType =
  | "temp_skin"       // ปลดล็อกสกินชั่วคราว (24h)
  | "feature_unlock"; // ปลดล็อกฟีเจอร์ชั่วคราว

export type AdGatedFeature =
  | "detailed_stats"       // ดูสถิติละเอียด (แนวโน้ม, กราฟ)
  | "weekly_review"        // สรุปรายสัปดาห์แบบเต็ม
  | "food_favorites"       // เมนูโปรดไม่จำกัด (free = 3 เมนู)
  | "export_backup"        // export ข้อมูลสำรอง
  | "metric_detail"        // ดูรายละเอียดแต่ละฟังก์ชันบนหน้าแรก
  | "progress_photo_daily"  // ถ่าย/บันทึกรูปประจำวัน
  | "progress_photo_compare"; // เทียบรูปก่อน-หลัง

export interface AdCampaign {
  id: string;
  name: string;
  advertiser: string;
  adType: AdType;

  // เนื้อหา
  titleTh: string;
  titleEn: string;
  bodyTh: string;
  bodyEn: string;
  imageUrl: string;
  ctaLabelTh: string;
  ctaLabelEn: string;
  ctaUrl: string;

  // รางวัล (สำหรับ rewarded)
  rewardType: AdRewardType;
  rewardValue: number;
  rewardDurationHours: number; // 0 = ถาวร (เช่น EXP)

  // ฟีเจอร์ที่ปลดล็อก (สำหรับ feature_unlock)
  gatedFeature: AdGatedFeature | null;

  // ตำแหน่ง
  placement: AdPlacement[];
  priority: number;
}

export interface AdRewardGrant {
  id: string;
  campaignId: string;
  rewardType: AdRewardType;
  rewardValue: number;
  grantedAt: string;
  expiresAt: string | null; // null = ถาวร
  gatedFeature: AdGatedFeature | null;
}

export interface AdWatchState {
  /** จำนวนที่ดูในวันนี้ */
  todayCount: number;
  /** dateKey ของวันที่นับ */
  countDate: string;
  /** เวลาที่ดูล่าสุด */
  lastWatchedAt: string;
  /** รางวัลที่ยัง active */
  activeRewards: AdRewardGrant[];
  /** cooldown ถึงเวลาไหน (ISO) */
  cooldownUntil: string;
}

/* ═══════════════════════════════════════
   Constants
   ═══════════════════════════════════════ */

const AD_STATE_KEY = "vela_ad_state_v1";

/** สูงสุดต่อวัน */
export const MAX_REWARDED_ADS_PER_DAY = 5;

/** cooldown ระหว่าง ad แต่ละตัว (วินาที) */
export const AD_COOLDOWN_SECONDS = 300; // 5 นาที

/** จำนวน food favorites ที่ free user ใช้ได้ */
export const FREE_FOOD_FAVORITES_LIMIT = 3;

/** ชื่อฟีเจอร์ภาษาไทย */
export const GATED_FEATURE_LABELS_TH: Record<AdGatedFeature, string> = {
  detailed_stats: "สถิติแบบละเอียด",
  weekly_review: "สรุปรายสัปดาห์แบบเต็ม",
  food_favorites: "เมนูโปรดไม่จำกัด",
  export_backup: "สำรองข้อมูล",
  metric_detail: "รายละเอียดสุขภาพ",
  progress_photo_daily: "ถ่ายรูปประจำวัน",
  progress_photo_compare: "เทียบรูปก่อน-หลัง",
};

/** ชื่อฟีเจอร์ภาษาอังกฤษ */
export const GATED_FEATURE_LABELS_EN: Record<AdGatedFeature, string> = {
  detailed_stats: "Detailed Stats",
  weekly_review: "Full Weekly Review",
  food_favorites: "Unlimited Favorites",
  export_backup: "Export Backup",
  metric_detail: "Health Details",
  progress_photo_daily: "Daily Photo",
  progress_photo_compare: "Photo Compare",
};

/** reward label ภาษาไทย */
export const REWARD_LABELS_TH: Record<AdRewardType, string> = {
  temp_skin: "สกินชั่วคราว",
  feature_unlock: "ปลดล็อกฟีเจอร์",
};

/** reward label ภาษาอังกฤษ */
export const REWARD_LABELS_EN: Record<AdRewardType, string> = {
  temp_skin: "Temp Skin",
  feature_unlock: "Feature Unlock",
};

/* ═══════════════════════════════════════
   Demo Campaigns (self-served)
   ═══════════════════════════════════════ */

export const DEMO_CAMPAIGNS: AdCampaign[] = [
  {
    id: "demo-unlock-stats",
    name: "Unlock Detailed Stats",
    advertiser: "Vela",
    adType: "rewarded",
    titleTh: "ดูโฆษณาเพื่อเปิดสถิติละเอียด",
    titleEn: "Watch to unlock detailed stats",
    bodyTh: "ดูวิดีโอสั้นเพื่อเข้าถึงกราฟและแนวโน้มแบบเต็ม 24 ชม.",
    bodyEn: "Watch a short video to access full charts and trends for 24h.",
    imageUrl: "",
    ctaLabelTh: "ปลดล็อก",
    ctaLabelEn: "Unlock",
    ctaUrl: "",
    rewardType: "feature_unlock",
    rewardValue: 1,
    rewardDurationHours: 24,
    gatedFeature: "detailed_stats",
    placement: ["stats"],
    priority: 80,
  },
  {
    id: "demo-unlock-daily-photo",
    name: "Unlock Daily Progress Photo",
    advertiser: "Vela",
    adType: "rewarded",
    titleTh: "ดูโฆษณาเพื่อบันทึกรูปวันนี้",
    titleEn: "Watch to save today's photo",
    bodyTh: "ดูวิดีโอสั้นเพื่อถ่ายหรือเลือกรูปประจำวันนี้ 24 ชม.",
    bodyEn: "Watch a short video to take or choose today's progress photo for 24h.",
    imageUrl: "",
    ctaLabelTh: "ปลดล็อก",
    ctaLabelEn: "Unlock",
    ctaUrl: "",
    rewardType: "feature_unlock",
    rewardValue: 1,
    rewardDurationHours: 24,
    gatedFeature: "progress_photo_daily",
    placement: ["home"],
    priority: 72,
  },
  {
    id: "demo-unlock-compare",
    name: "Unlock Photo Compare",
    advertiser: "Vela",
    adType: "rewarded",
    titleTh: "ดูโฆษณาเพื่อเทียบรูปก่อน-หลัง",
    titleEn: "Watch to compare progress photos",
    bodyTh: "ดูวิดีโอสั้นเพื่อเปิดฟังก์ชันเทียบรูปแบบเต็ม 24 ชม.",
    bodyEn: "Watch a short video to access full photo comparison for 24h.",
    imageUrl: "",
    ctaLabelTh: "ปลดล็อก",
    ctaLabelEn: "Unlock",
    ctaUrl: "",
    rewardType: "feature_unlock",
    rewardValue: 1,
    rewardDurationHours: 24,
    gatedFeature: "progress_photo_compare",
    placement: ["stats"],
    priority: 70,
  },
  {
    id: "demo-unlock-favorites",
    name: "Unlock Unlimited Favorites",
    advertiser: "Vela",
    adType: "rewarded",
    titleTh: "ดูโฆษณาเพื่อเพิ่มเมนูโปรดไม่จำกัด",
    titleEn: "Watch for unlimited food favorites",
    bodyTh: "ดูวิดีโอสั้นเพื่อบันทึกเมนูโปรดได้ไม่จำกัด 24 ชม.",
    bodyEn: "Watch a short video for unlimited food favorites for 24h.",
    imageUrl: "",
    ctaLabelTh: "ปลดล็อก",
    ctaLabelEn: "Unlock",
    ctaUrl: "",
    rewardType: "feature_unlock",
    rewardValue: 1,
    rewardDurationHours: 24,
    gatedFeature: "food_favorites",
    placement: ["home"],
    priority: 60,
  },
  {
    id: "demo-unlock-metric-detail",
    name: "Unlock Health Details",
    advertiser: "Vela",
    adType: "rewarded",
    titleTh: "ดูโฆษณาเพื่อเปิดรายละเอียดสุขภาพ",
    titleEn: "Watch to unlock health details",
    bodyTh: "ดูวิดีโอสั้นเพื่อเปิดรายละเอียดก้าว น้ำ การนอน ออกกำลัง และน้ำหนัก 24 ชม.",
    bodyEn: "Watch a short video to unlock steps, water, sleep, workout, and weight details for 24h.",
    imageUrl: "",
    ctaLabelTh: "ปลดล็อก",
    ctaLabelEn: "Unlock",
    ctaUrl: "",
    rewardType: "feature_unlock",
    rewardValue: 1,
    rewardDurationHours: 24,
    gatedFeature: "metric_detail",
    placement: ["home", "score"],
    priority: 58,
  },
  {
    id: "demo-unlock-backup",
    name: "Unlock Export Backup",
    advertiser: "Vela",
    adType: "rewarded",
    titleTh: "ดูโฆษณาเพื่อสำรองข้อมูล",
    titleEn: "Watch to export your backup",
    bodyTh: "ดูวิดีโอสั้นเพื่อ export ข้อมูลสำรองได้ 1 ครั้ง",
    bodyEn: "Watch a short video to export your backup once.",
    imageUrl: "",
    ctaLabelTh: "ปลดล็อก",
    ctaLabelEn: "Unlock",
    ctaUrl: "",
    rewardType: "feature_unlock",
    rewardValue: 1,
    rewardDurationHours: 24,
    gatedFeature: "export_backup",
    placement: ["profile"],
    priority: 50,
  },
  {
    id: "demo-unlock-weekly",
    name: "Unlock Full Weekly Review",
    advertiser: "Vela",
    adType: "rewarded",
    titleTh: "ดูโฆษณาเพื่อเปิดสรุปรายสัปดาห์แบบเต็ม",
    titleEn: "Watch for full weekly review",
    bodyTh: "ดูวิดีโอสั้นเพื่อเปิดสรุปรายสัปดาห์แบบละเอียด 24 ชม.",
    bodyEn: "Watch a short video for the full weekly review for 24h.",
    imageUrl: "",
    ctaLabelTh: "ปลดล็อก",
    ctaLabelEn: "Unlock",
    ctaUrl: "",
    rewardType: "feature_unlock",
    rewardValue: 1,
    rewardDurationHours: 24,
    gatedFeature: "weekly_review",
    placement: ["stats"],
    priority: 55,
  },

];

/* ═══════════════════════════════════════
   Persistence
   ═══════════════════════════════════════ */

function defaultAdState(dateKey: string): AdWatchState {
  return {
    todayCount: 0,
    countDate: dateKey,
    lastWatchedAt: "",
    activeRewards: [],
    cooldownUntil: "",
  };
}

export function loadAdState(dateKey: string): AdWatchState {
  if (typeof window === "undefined") return defaultAdState(dateKey);

  try {
    const raw = localStorage.getItem(AD_STATE_KEY);
    if (!raw) return defaultAdState(dateKey);

    const parsed = JSON.parse(raw) as Partial<AdWatchState>;
    const state: AdWatchState = {
      todayCount: typeof parsed.todayCount === "number" ? parsed.todayCount : 0,
      countDate: typeof parsed.countDate === "string" ? parsed.countDate : dateKey,
      lastWatchedAt: typeof parsed.lastWatchedAt === "string" ? parsed.lastWatchedAt : "",
      activeRewards: Array.isArray(parsed.activeRewards) ? parsed.activeRewards : [],
      cooldownUntil: typeof parsed.cooldownUntil === "string" ? parsed.cooldownUntil : "",
    };

    // รีเซ็ตถ้าวันเปลี่ยน
    if (state.countDate !== dateKey) {
      state.todayCount = 0;
      state.countDate = dateKey;
    }

    // ลบ rewards ที่หมดอายุ
    const now = Date.now();
    state.activeRewards = state.activeRewards.filter((reward) => {
      if (!reward.expiresAt) return true;
      return new Date(reward.expiresAt).getTime() > now;
    });

    return state;
  } catch {
    return defaultAdState(dateKey);
  }
}

export function saveAdState(state: AdWatchState): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(AD_STATE_KEY, JSON.stringify(state));
}

/* ═══════════════════════════════════════
   Core Logic
   ═══════════════════════════════════════ */

/** ตรวจว่ายังดู rewarded ad ได้อีกไหม */
export function canWatchRewardedAd(state: AdWatchState): { allowed: boolean; reason: string } {
  // เช็คจำนวนต่อวัน
  if (state.todayCount >= MAX_REWARDED_ADS_PER_DAY) {
    return { allowed: false, reason: "ถึงจำนวนสูงสุดแล้ววันนี้" };
  }

  // เช็ค cooldown
  if (state.cooldownUntil) {
    const cooldownTime = new Date(state.cooldownUntil).getTime();
    if (Date.now() < cooldownTime) {
      const remainingSeconds = Math.ceil((cooldownTime - Date.now()) / 1000);
      const minutes = Math.floor(remainingSeconds / 60);
      const seconds = remainingSeconds % 60;
      return {
        allowed: false,
        reason: `รอ ${minutes}:${String(seconds).padStart(2, "0")} นาที`,
      };
    }
  }

  return { allowed: true, reason: "" };
}

/** สร้าง reward grant จากการดูโฆษณาสำเร็จ */
export function claimAdReward(
  state: AdWatchState,
  campaign: AdCampaign,
): { nextState: AdWatchState; reward: AdRewardGrant } {
  const now = new Date();
  const rewardId = `reward_${campaign.id}_${now.getTime()}`;

  const expiresAt =
    campaign.rewardDurationHours > 0
      ? new Date(now.getTime() + campaign.rewardDurationHours * 60 * 60 * 1000).toISOString()
      : null;

  const reward: AdRewardGrant = {
    id: rewardId,
    campaignId: campaign.id,
    rewardType: campaign.rewardType,
    rewardValue: campaign.rewardValue,
    grantedAt: now.toISOString(),
    expiresAt,
    gatedFeature: campaign.gatedFeature,
  };

  const cooldownUntil = new Date(now.getTime() + AD_COOLDOWN_SECONDS * 1000).toISOString();

  const nextState: AdWatchState = {
    ...state,
    todayCount: state.todayCount + 1,
    lastWatchedAt: now.toISOString(),
    cooldownUntil,
    activeRewards: [...state.activeRewards, reward],
  };

  return { nextState, reward };
}

/** ตรวจว่าฟีเจอร์นี้ปลดล็อกอยู่ไหม (จาก reward หรือ premium) */
export function isFeatureUnlocked(
  feature: AdGatedFeature,
  isPremium: boolean,
  adState: AdWatchState,
): boolean {
  // Premium ได้ทุกอย่าง
  if (isPremium) return true;

  // เช็ค active rewards
  const now = Date.now();
  return adState.activeRewards.some((reward) => {
    if (reward.gatedFeature !== feature) return false;
    if (!reward.expiresAt) return true;
    return new Date(reward.expiresAt).getTime() > now;
  });
}



/** หา campaign ที่เหมาะกับ placement */
export function getAvailableCampaigns(
  placement: AdPlacement,
  isPremium: boolean,
  adState: AdWatchState,
): AdCampaign[] {
  if (isPremium) return [];

  return DEMO_CAMPAIGNS
    .filter((campaign) => campaign.placement.includes(placement))
    .filter((campaign) => {
      // ถ้าเป็น feature_unlock และปลดล็อกอยู่แล้ว ไม่ต้องแสดง
      if (campaign.gatedFeature) {
        if (isFeatureUnlocked(campaign.gatedFeature, false, adState)) return false;
      }
      return true;
    })
    .sort((a, b) => b.priority - a.priority);
}

/** หาเวลาที่ feature จะหมดอายุ */
export function getFeatureExpiresAt(
  feature: AdGatedFeature,
  adState: AdWatchState,
): string | null {
  const now = Date.now();
  const reward = adState.activeRewards.find((r) => {
    if (r.gatedFeature !== feature) return false;
    if (!r.expiresAt) return true;
    return new Date(r.expiresAt).getTime() > now;
  });

  return reward?.expiresAt ?? null;
}

/** ฟอร์แมตเวลาที่เหลือก่อนหมดอายุ */
export function formatTimeRemaining(expiresAt: string): string {
  const remaining = new Date(expiresAt).getTime() - Date.now();
  if (remaining <= 0) return "หมดอายุแล้ว";

  const hours = Math.floor(remaining / (60 * 60 * 1000));
  const minutes = Math.floor((remaining % (60 * 60 * 1000)) / (60 * 1000));

  if (hours > 0) return `เหลือ ${hours} ชม. ${minutes} น.`;
  return `เหลือ ${minutes} นาที`;
}
