import {
  DEFAULT_ENTRY,
  DEFAULT_ENERGY_PROFILE,
  LEVEL_TITLES,
  METRIC_META,
  SCORE_TARGET,
  STREAK_SCORE_THRESHOLD,
} from "@/lib/health/constants";
import {
  countDaysBetween,
  formatWeekdayShort,
  getDateKey,
  getLastDateKeys,
  shiftDateKey,
} from "@/lib/health/date";
import type {
  EnergyProfile,
  FoodItem,
  Achievement,
  GoalProgress,
  Goals,
  HealthEntry,
  HealthSyncSnapshot,
  LifetimeStats,
  MetricId,
  PeriodSummary,
  ProgressPhoto,
  WeeklyPoint,
} from "@/types/health";

function normalizeMood(value: unknown): HealthEntry["mood"] {
  if (
    value === "great" ||
    value === "calm" ||
    value === "tired" ||
    value === "stressed" ||
    value === "sad"
  ) {
    return value;
  }

  if (value === "happy") return "great";
  if (value === "sleepy") return "tired";
  if (value === "angry") return "stressed";
  return DEFAULT_ENTRY.mood;
}

export function clampNumber(value: number, min = 0, max = Number.POSITIVE_INFINITY): number {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : 0));
}

export function sanitizeFoodItem(value: unknown): FoodItem | null {
  if (!value || typeof value !== "object") return null;

  const record = value as Partial<FoodItem>;
  const meal =
    record.meal === "breakfast" ||
    record.meal === "lunch" ||
    record.meal === "dinner" ||
    record.meal === "snack"
      ? record.meal
      : "snack";

  return {
    id:
      typeof record.id === "string" && record.id.trim()
        ? record.id.trim()
        : `food_${Math.random().toString(36).slice(2, 10)}`,
    meal,
    name: typeof record.name === "string" && record.name.trim() ? record.name.trim().slice(0, 60) : "Food",
    calories: Math.round(clampNumber(Number(record.calories) || 0, 0, 6000)),
    protein: Math.round(clampNumber(Number(record.protein) || 0, 0, 500)),
    carbs: Math.round(clampNumber(Number(record.carbs) || 0, 0, 800)),
    fat: Math.round(clampNumber(Number(record.fat) || 0, 0, 400)),
    createdAt: typeof record.createdAt === "string" ? record.createdAt : new Date().toISOString(),
  };
}

export function sanitizeHealthSnapshot(value: unknown): HealthSyncSnapshot | null {
  if (!value || typeof value !== "object") return null;

  const record = value as Partial<HealthSyncSnapshot>;
  if (typeof record.dateKey !== "string" || !record.dateKey.trim()) return null;

  const sourceNames = Array.isArray(record.sourceNames)
    ? record.sourceNames
        .filter((entry): entry is string => typeof entry === "string" && entry.trim().length > 0)
        .map((entry) => entry.trim())
        .slice(0, 12)
    : [];

  return {
    dateKey: record.dateKey,
    syncedAt: typeof record.syncedAt === "string" ? record.syncedAt : new Date().toISOString(),
    steps: Math.max(0, Math.round(Number(record.steps) || 0)),
    sleepHours: Number(clampNumber(Number(record.sleepHours) || 0, 0, 24).toFixed(1)),
    workoutMinutes: Math.max(0, Math.round(Number(record.workoutMinutes) || 0)),
    activeEnergyKcal: Math.max(0, Math.round(Number(record.activeEnergyKcal) || 0)),
    basalEnergyKcal: Math.max(0, Math.round(Number(record.basalEnergyKcal) || 0)),
    bodyMassKg:
      record.bodyMassKg === null || record.bodyMassKg === undefined
        ? null
        : Number(clampNumber(Number(record.bodyMassKg) || 0, 0, 400).toFixed(1)),
    averageHeartRate:
      record.averageHeartRate === null || record.averageHeartRate === undefined
        ? null
        : Math.max(0, Math.round(Number(record.averageHeartRate) || 0)),
    restingHeartRate:
      record.restingHeartRate === null || record.restingHeartRate === undefined
        ? null
        : Math.max(0, Math.round(Number(record.restingHeartRate) || 0)),
    sourceNames,
  };
}

export function sanitizeProgressPhoto(value: unknown): ProgressPhoto | null {
  if (!value || typeof value !== "object") return null;

  const record = value as Partial<ProgressPhoto>;
  if (typeof record.dataUrl !== "string" || !record.dataUrl.startsWith("data:image/")) return null;

  return {
    dataUrl: record.dataUrl,
    capturedAt: typeof record.capturedAt === "string" ? record.capturedAt : new Date().toISOString(),
    width: Math.max(1, Math.round(Number(record.width) || 1)),
    height: Math.max(1, Math.round(Number(record.height) || 1)),
    sizeBytes: Math.max(0, Math.round(Number(record.sizeBytes) || 0)),
  };
}

export function sanitizeGoalValue(metric: keyof Goals, value: number): number {
  const ranges: Record<keyof Goals, { min: number; max: number }> = {
    steps: { min: 1000, max: 50000 },
    water: { min: 1, max: 20 },
    sleep: { min: 1, max: 16 },
    workout: { min: 5, max: 300 },
  };
  return clampNumber(Math.round(value * (metric === "sleep" ? 2 : 1)) / (metric === "sleep" ? 2 : 1), ranges[metric].min, ranges[metric].max);
}

export function normalizeEntry(value?: Partial<HealthEntry>): HealthEntry {
  return {
    steps: clampNumber(Number(value?.steps) || 0),
    water: clampNumber(Number(value?.water) || 0),
    sleep: clampNumber(Number(value?.sleep) || 0),
    workout: clampNumber(Number(value?.workout) || 0),
    weightKg:
      value?.weightKg === null || value?.weightKg === undefined
        ? null
        : Number(clampNumber(Number(value.weightKg) || 0, 0, 400).toFixed(1)),
    meals: Array.isArray(value?.meals)
      ? value.meals
          .map((item) => sanitizeFoodItem(item))
          .filter((item): item is FoodItem => item !== null)
      : [],
    health: sanitizeHealthSnapshot(value?.health),
    progressPhoto: sanitizeProgressPhoto(value?.progressPhoto),
    mood: normalizeMood(value?.mood),
    notes: typeof value?.notes === "string" ? value.notes : "",
  };
}

export function hasTrackedActivity(entry: HealthEntry): boolean {
  return entry.steps > 0 || entry.water > 0 || entry.sleep > 0 || entry.workout > 0 || entry.meals.length > 0;
}

export function getProgress(entry: HealthEntry, goals: Goals): GoalProgress {
  const steps = Math.min(1, entry.steps / goals.steps);
  const water = Math.min(1, entry.water / goals.water);
  const sleep = Math.min(1, entry.sleep / goals.sleep);
  const workout = Math.min(1, entry.workout / goals.workout);
  const completedCount = [steps, water, sleep, workout].filter((value) => value >= 1).length;

  return { steps, water, sleep, workout, completedCount };
}

export function getDailyScore(entry: HealthEntry, goals: Goals): number {
  if (!hasTrackedActivity(entry)) return 0;

  const progress = getProgress(entry, goals);
  const moodBonus =
    entry.mood === "great" ? 6 :
    entry.mood === "calm" ? 3 :
    entry.mood === "tired" ? 1 :
    entry.mood === "stressed" ? 0 :
    0;

  const weightedScore = (
    progress.steps * 28 +
    progress.water * 22 +
    progress.sleep * 25 +
    progress.workout * 25
  );

  return Math.round(Math.min(SCORE_TARGET, weightedScore + moodBonus));
}

export function normalizeEnergyProfile(value?: Partial<EnergyProfile>): EnergyProfile {
  const bodyFatPercent = Number(value?.bodyFatPercent);
  const manualTdee = Number(value?.manualTdee);

  return {
    manualTdee:
      Number.isFinite(manualTdee) && manualTdee > 0
        ? Math.round(clampNumber(manualTdee, 800, 8000))
        : null,
    sex: value?.sex === "female" || value?.sex === "male" ? value.sex : DEFAULT_ENERGY_PROFILE.sex,
    age: Math.round(clampNumber(Number(value?.age) || DEFAULT_ENERGY_PROFILE.age, 13, 100)),
    heightCm: Math.round(clampNumber(Number(value?.heightCm) || DEFAULT_ENERGY_PROFILE.heightCm, 100, 230)),
    weightKg: Math.round(clampNumber(Number(value?.weightKg) || DEFAULT_ENERGY_PROFILE.weightKg, 30, 250)),
    bodyFatPercent:
      Number.isFinite(bodyFatPercent) && bodyFatPercent > 0
        ? Number(clampNumber(bodyFatPercent, 3, 70).toFixed(1))
        : null,
    activityLevel:
      value?.activityLevel === "sedentary" ||
      value?.activityLevel === "light" ||
      value?.activityLevel === "moderate" ||
      value?.activityLevel === "active" ||
      value?.activityLevel === "very_active"
        ? value.activityLevel
        : DEFAULT_ENERGY_PROFILE.activityLevel,
    goalMode:
      value?.goalMode === "mild_loss" || value?.goalMode === "gain"
        ? value.goalMode
        : DEFAULT_ENERGY_PROFILE.goalMode,
  };
}

export function getFoodTotals(entry: HealthEntry) {
  return entry.meals.reduce(
    (totals, meal) => ({
      calories: totals.calories + meal.calories,
      protein: totals.protein + meal.protein,
      carbs: totals.carbs + meal.carbs,
      fat: totals.fat + meal.fat,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 },
  );
}

export function getEstimatedDailyFoodCalories(profile: Pick<EnergyProfile, "sex">): number {
  if (profile.sex === "male") return 2000;
  if (profile.sex === "female") return 1600;
  return 1800;
}

export function getBmr(profile: EnergyProfile): number {
  if (profile.bodyFatPercent !== null) {
    const leanMassKg = profile.weightKg * (1 - profile.bodyFatPercent / 100);
    return Math.round(370 + 21.6 * leanMassKg);
  }

  const sexOffset = profile.sex === "male" ? 5 : profile.sex === "female" ? -161 : -78;
  return Math.round(10 * profile.weightKg + 6.25 * profile.heightCm - 5 * profile.age + sexOffset);
}

export function getBmrFormula(profile: EnergyProfile): "Katch-McArdle" | "Mifflin-St Jeor" {
  return profile.bodyFatPercent !== null ? "Katch-McArdle" : "Mifflin-St Jeor";
}

export function getActivityFactor(activityLevel: EnergyProfile["activityLevel"]): number {
  if (activityLevel === "sedentary") return 1.2;
  if (activityLevel === "moderate") return 1.55;
  if (activityLevel === "active") return 1.725;
  if (activityLevel === "very_active") return 1.9;
  return 1.375;
}

export function getMinimumTargetCalories(profile: Pick<EnergyProfile, "sex">): number {
  if (profile.sex === "male") return 1500;
  if (profile.sex === "female") return 1200;
  return 1300;
}

export function getTargetCalories(tdee: number, goalMode: EnergyProfile["goalMode"], profile: Pick<EnergyProfile, "sex">): number {
  if (goalMode === "mild_loss") return Math.max(getMinimumTargetCalories(profile), Math.round(tdee - 300));
  if (goalMode === "gain") return Math.round(tdee + 250);
  return Math.round(tdee);
}

export function getEnergySummary(entry: HealthEntry, profile: EnergyProfile, goals: Goals) {
  const loggedFood = getFoodTotals(entry);
  const hasLoggedFood = entry.meals.length > 0;
  const estimatedFoodCalories = hasLoggedFood ? 0 : getEstimatedDailyFoodCalories(profile);
  const food = hasLoggedFood
    ? loggedFood
    : {
        ...loggedFood,
        calories: estimatedFoodCalories,
      };
  const bmr = getBmr(profile);
  const bmrFormula = getBmrFormula(profile);
  const activityFactor = getActivityFactor(profile.activityLevel);
  const appleHealthTdee =
    entry.health && (entry.health.basalEnergyKcal > 0 || entry.health.activeEnergyKcal > 0)
      ? Math.round((entry.health.basalEnergyKcal || bmr) + entry.health.activeEnergyKcal)
      : 0;
  const stepKcal = Math.round(Math.max(0, entry.steps) * profile.weightKg * 0.0005);
  const workoutKcal = Math.round(Math.max(0, entry.workout) * 5.5);
  const estimatedActivityKcal = stepKcal + workoutKcal;
  const expectedActivityKcal = Math.round(
    Math.max(0, goals.steps) * profile.weightKg * 0.0005 +
    Math.max(0, goals.workout) * 5.5,
  );
  const baselineTdee = Math.round(bmr * activityFactor);
  const dailyActivityAdjustment = Math.round((estimatedActivityKcal - expectedActivityKcal) * 0.5);
  const estimatedTdee = Math.max(getMinimumTargetCalories(profile), baselineTdee + dailyActivityAdjustment);
  const manualTdee = profile.manualTdee ?? 0;
  const tdee = appleHealthTdee || manualTdee || estimatedTdee;
  const targetCalories = getTargetCalories(tdee, profile.goalMode, profile);

  return {
    caloriesIn: food.calories,
    loggedCaloriesIn: loggedFood.calories,
    caloriesInEstimated: !hasLoggedFood,
    estimatedFoodCalories,
    protein: loggedFood.protein,
    carbs: loggedFood.carbs,
    fat: loggedFood.fat,
    bmr,
    bmrFormula,
    activityFactor,
    baselineTdee,
    tdee,
    targetCalories,
    balance: food.calories - targetCalories,
    activeEnergyKcal: entry.health?.activeEnergyKcal ?? estimatedActivityKcal,
    basalEnergyKcal: entry.health?.basalEnergyKcal ?? bmr,
    source: appleHealthTdee ? "Apple Health" : manualTdee ? "Known TDEE" : "Vela estimate",
  };
}

export function getActiveDates(entries: Record<string, HealthEntry>): string[] {
  return Object.keys(entries)
    .filter((dateKey) => hasTrackedActivity(normalizeEntry(entries[dateKey])))
    .sort();
}

export function getLifetimeStats(
  entries: Record<string, HealthEntry>,
  goals: Goals,
): LifetimeStats {
  const dates = getActiveDates(entries);
  const safeDays = dates.length || 1;

  const totals = dates.reduce(
    (acc, dateKey) => {
      const entry = normalizeEntry(entries[dateKey]);
      acc.totalScore += getDailyScore(entry, goals);
      acc.totalSteps += entry.steps;
      acc.totalWater += entry.water;
      acc.totalSleep += entry.sleep;
      acc.totalWorkout += entry.workout;
      return acc;
    },
    {
      totalScore: 0,
      totalSteps: 0,
      totalWater: 0,
      totalSleep: 0,
      totalWorkout: 0,
    },
  );

  return {
    activeDays: dates.length,
    totalScore: totals.totalScore,
    totalSteps: totals.totalSteps,
    totalWater: totals.totalWater,
    totalSleep: totals.totalSleep,
    totalWorkout: totals.totalWorkout,
    averageSteps: Math.round(totals.totalSteps / safeDays),
    averageWater: Number((totals.totalWater / safeDays).toFixed(1)),
    averageSleep: Number((totals.totalSleep / safeDays).toFixed(1)),
    averageWorkout: Math.round(totals.totalWorkout / safeDays),
  };
}

export function getMonthlyTotalScore(
  entries: Record<string, HealthEntry>,
  goals: Goals,
  currentDate = getDateKey(),
): number {
  const monthKey = currentDate.slice(0, 7);

  return Object.entries(entries).reduce((total, [dateKey, entry]) => {
    if (!dateKey.startsWith(monthKey)) return total;
    return total + getDailyScore(normalizeEntry(entry), goals);
  }, 0);
}

export function getLevel(totalScore: number): number {
  return Math.max(1, Math.floor(totalScore / 120) + 1);
}

export function getLevelTitle(level: number): string {
  const index = Math.min(LEVEL_TITLES.length - 1, Math.floor((level - 1) / 3));
  return LEVEL_TITLES[index];
}

export function getNextLevelTarget(level: number): number {
  return level * 120;
}

export function getWeeklyPoints(
  entries: Record<string, HealthEntry>,
  goals: Goals,
  endDateKey = getDateKey(),
): WeeklyPoint[] {
  return getLastDateKeys(7, endDateKey).map((dateKey) => {
    const entry = normalizeEntry(entries[dateKey]);
    const progress = getProgress(entry, goals);
    return {
      date: dateKey,
      label: formatWeekdayShort(dateKey),
      entry,
      score: getDailyScore(entry, goals),
      completedCount: progress.completedCount,
    };
  });
}

export function getCurrentStreak(
  entries: Record<string, HealthEntry>,
  goals: Goals,
  fromDateKey = getDateKey(),
): number {
  let streak = 0;
  let cursor = fromDateKey;

  while (entries[cursor]) {
    const score = getDailyScore(normalizeEntry(entries[cursor]), goals);
    if (score < STREAK_SCORE_THRESHOLD) break;
    streak += 1;
    cursor = shiftDateKey(cursor, -1);
  }

  return streak;
}

export function getBestStreak(entries: Record<string, HealthEntry>, goals: Goals): number {
  const dates = getActiveDates(entries);
  if (dates.length === 0) return 0;

  let best = 0;
  let running = 0;

  for (let index = 0; index < dates.length; index += 1) {
    const dateKey = dates[index];
    const previousDateKey = dates[index - 1];
    const score = getDailyScore(normalizeEntry(entries[dateKey]), goals);

    if (score >= STREAK_SCORE_THRESHOLD) {
      if (
        previousDateKey &&
        countDaysBetween(previousDateKey, dateKey) === 1 &&
        getDailyScore(normalizeEntry(entries[previousDateKey]), goals) >= STREAK_SCORE_THRESHOLD
      ) {
        running += 1;
      } else {
        running = 1;
      }
      best = Math.max(best, running);
    } else {
      running = 0;
    }
  }

  return best;
}

export function getCompletionRate(entries: Record<string, HealthEntry>, goals: Goals): number {
  const dates = getActiveDates(entries);
  if (dates.length === 0) return 0;
  const completedDays = dates.filter((dateKey) => getDailyScore(normalizeEntry(entries[dateKey]), goals) >= STREAK_SCORE_THRESHOLD).length;
  return Math.round((completedDays / dates.length) * 100);
}

export function getPeriodSummary(
  entries: Record<string, HealthEntry>,
  goals: Goals,
  startDateKey: string,
  endDateKey: string,
): PeriodSummary {
  const fromDate = startDateKey <= endDateKey ? startDateKey : endDateKey;
  const toDate = startDateKey <= endDateKey ? endDateKey : startDateKey;
  const totalDays = countDaysBetween(fromDate, toDate) + 1;
  const dateKeys = Array.from({ length: Math.max(0, totalDays) }, (_, index) => shiftDateKey(fromDate, index));

  const trackedDays = dateKeys
    .map((dateKey) => {
      const entry = normalizeEntry(entries[dateKey]);
      return {
        dateKey,
        entry,
        score: getDailyScore(entry, goals),
      };
    })
    .filter(({ entry }) => hasTrackedActivity(entry));

  if (trackedDays.length === 0) {
    return {
      activeDays: 0,
      goalDays: 0,
      averageScore: 0,
      bestDayDate: null,
      bestDayScore: 0,
      weakestMetric: "steps",
      weakestMetricRate: 0,
    };
  }

  const totalScore = trackedDays.reduce((sum, day) => sum + day.score, 0);
  const goalDays = trackedDays.filter((day) => day.score >= STREAK_SCORE_THRESHOLD).length;
  const bestDay = trackedDays.reduce((best, day) => (day.score > best.score ? day : best), trackedDays[0]);

  const metricRates: Record<MetricId, number> = {
    steps:
      trackedDays.reduce((sum, day) => sum + Math.min(1, day.entry.steps / goals.steps), 0) / trackedDays.length,
    water:
      trackedDays.reduce((sum, day) => sum + Math.min(1, day.entry.water / goals.water), 0) / trackedDays.length,
    sleep:
      trackedDays.reduce((sum, day) => sum + Math.min(1, day.entry.sleep / goals.sleep), 0) / trackedDays.length,
    workout:
      trackedDays.reduce((sum, day) => sum + Math.min(1, day.entry.workout / goals.workout), 0) / trackedDays.length,
  };

  const weakestMetric = (Object.entries(metricRates) as Array<[MetricId, number]>).reduce(
    (lowest, current) => (current[1] < lowest[1] ? current : lowest),
    ["steps", metricRates.steps],
  )[0];

  return {
    activeDays: trackedDays.length,
    goalDays,
    averageScore: Math.round(totalScore / trackedDays.length),
    bestDayDate: bestDay.dateKey,
    bestDayScore: bestDay.score,
    weakestMetric,
    weakestMetricRate: Math.round(metricRates[weakestMetric] * 100),
  };
}

export function getAchievements(
  entries: Record<string, HealthEntry>,
  goals: Goals,
  todayKey = getDateKey(),
): Achievement[] {
  const stats = getLifetimeStats(entries, goals);
  const streak = getCurrentStreak(entries, goals, todayKey);
  const bestStreak = getBestStreak(entries, goals);
  const activeDates = getActiveDates(entries);
  const hydratedDays = activeDates.filter((dateKey) => normalizeEntry(entries[dateKey]).water >= goals.water).length;
  const sleepGoalDays = activeDates.filter((dateKey) => normalizeEntry(entries[dateKey]).sleep >= goals.sleep).length;
  const allGoalsDays = activeDates.filter((dateKey) => getProgress(normalizeEntry(entries[dateKey]), goals).completedCount === 4).length;

  let bestPerfectWeek = 0;
  let runningPerfectWeek = 0;

  for (let index = 0; index < activeDates.length; index += 1) {
    const dateKey = activeDates[index];
    const previousDateKey = activeDates[index - 1];
    const isPerfectDay = getDailyScore(normalizeEntry(entries[dateKey]), goals) === SCORE_TARGET;
    const previousWasPerfect =
      previousDateKey !== undefined &&
      getDailyScore(normalizeEntry(entries[previousDateKey]), goals) === SCORE_TARGET;

    if (!isPerfectDay) {
      runningPerfectWeek = 0;
      continue;
    }

    if (previousDateKey && previousWasPerfect && countDaysBetween(previousDateKey, dateKey) === 1) {
      runningPerfectWeek += 1;
    } else {
      runningPerfectWeek = 1;
    }

    bestPerfectWeek = Math.max(bestPerfectWeek, runningPerfectWeek);
  }

  return [
    {
      id: "active-days",
      title: "ออกสตาร์ตดี",
      description: "บันทึกให้ครบ 14 วัน",
      progress: stats.activeDays,
      goal: 14,
      unit: "วัน",
      done: stats.activeDays >= 14,
    },
    {
      id: "steps-master",
      title: "เดินเก็บระยะ",
      description: "สะสมให้ครบ 100,000 ก้าว",
      progress: stats.totalSteps,
      goal: 100000,
      unit: "ก้าว",
      done: stats.totalSteps >= 100000,
    },
    {
      id: "hydration",
      title: "สายดื่มน้ำตรงเป้า",
      description: "ทำเป้าน้ำสำเร็จ 10 วัน",
      progress: hydratedDays,
      goal: 10,
      unit: "วัน",
      done: hydratedDays >= 10,
    },
    {
      id: "perfect-week",
      title: "สัปดาห์เต็มเป้า",
      description: "ทำคะแนนเต็ม 100 ติดต่อกัน 7 วัน",
      progress: bestPerfectWeek,
      goal: 7,
      unit: "วัน",
      done: bestPerfectWeek >= 7,
    },
    {
      id: "workout-warrior",
      title: "นักออกกำลัง",
      description: "สะสมเวลาออกกำลังให้ครบ 300 นาที",
      progress: stats.totalWorkout,
      goal: 300,
      unit: "นาที",
      done: stats.totalWorkout >= 300,
    },
    {
      id: "sleep-master",
      title: "นอนดีต่อเนื่อง",
      description: "ทำเป้าการนอนสำเร็จ 7 วัน",
      progress: sleepGoalDays,
      goal: 7,
      unit: "วัน",
      done: sleepGoalDays >= 7,
    },
    {
      id: "all-rounder",
      title: "บาลานซ์ทั้ง 4 ด้าน",
      description: "ทำครบทุกเป้าในวันเดียวให้ได้ 10 วัน",
      progress: allGoalsDays,
      goal: 10,
      unit: "วัน",
      done: allGoalsDays >= 10,
    },
    {
      id: "streak",
      title: "ทำต่อเนื่อง",
      description: "รักษาสตรีก 7 วัน",
      progress: Math.max(streak, bestStreak),
      goal: 7,
      unit: "วัน",
      done: Math.max(streak, bestStreak) >= 7,
    },
  ];
}

export function getInsightHighlights(
  entries: Record<string, HealthEntry>,
  goals: Goals,
  todayKey = getDateKey(),
): Array<{ label: string; value: string; helper: string }> {
  const weeklyPoints = getWeeklyPoints(entries, goals, todayKey);
  const stats = getLifetimeStats(entries, goals);
  const bestDay = weeklyPoints.reduce((best, point) => (point.score > best.score ? point : best), weeklyPoints[0]);
  const averageWeeklyScore = Math.round(
    weeklyPoints.reduce((sum, point) => sum + point.score, 0) / weeklyPoints.length,
  );
  const weeklyWorkout = weeklyPoints.reduce((sum, point) => sum + point.entry.workout, 0);

  return [
    {
      label: "คะแนนเฉลี่ย 7 วัน",
      value: `${averageWeeklyScore}/100`,
      helper: "เอาไว้ดูว่าอาทิตย์นี้บาลานซ์แค่ไหน",
    },
    {
      label: "วันที่ดีที่สุดล่าสุด",
      value: bestDay ? bestDay.label : "-",
      helper: bestDay ? `ทำได้ ${bestDay.score} คะแนน` : "ยังไม่มีข้อมูลพอ",
    },
    {
      label: "เวลาออกกำลัง 7 วัน",
      value: `${weeklyWorkout} นาที`,
      helper: "รวมการขยับตัวในสัปดาห์นี้",
    },
    {
      label: "วันบันทึกทั้งหมด",
      value: `${stats.activeDays} วัน`,
      helper: "ยิ่งเก็บต่อเนื่อง insight จะยิ่งแม่น",
    },
  ];
}

export function getMetricValue(entry: HealthEntry, metric: keyof Goals): number {
  return entry[metric];
}

export function getMetricGoalLabel(metric: keyof Goals, goals: Goals): string {
  return `เป้าหมาย ${goals[metric].toLocaleString()} ${METRIC_META[metric].unit}`;
}
