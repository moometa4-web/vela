'use client';

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

import styles from './FloatingDevTools.module.css';
import { DEFAULT_ENTRY } from '@/lib/health/constants';
import { shiftDateKey } from '@/lib/health/date';
import { getDailyScore, getLevel, normalizeEntry } from '@/lib/health/logic';
import type { AppLanguage, AppState, FoodItem, Goals, HealthEntry, ReminderId, ReminderSetting } from '@/types/health';

type VelaTabId = 'home' | 'rank' | 'stats' | 'profile';

interface FloatingDevPosition {
  x: number;
  y: number;
}

interface FloatingDevToolsProps {
  appState: AppState;
  currentDate: string;
  goals: Goals;
  language: AppLanguage;
  monthlyBaseExp: number;
  onLevelBonusChange: (points: number) => void;
  onPreviewNotification: (reminderId: ReminderId) => void;
  patchState: (updater: (current: AppState) => AppState) => void;
  realToday: string;
  reminderRows: DevReminderRow[];
  setActiveTab: (tab: VelaTabId) => void;
  setCurrentDate: (dateKey: string) => void;
}

interface DevReminderRow {
  id: ReminderId;
  config: ReminderSetting;
  meta: { label: string; accent: string };
  copy: { title: string; body: string };
}

const DEV_LEVEL_BONUS_KEY = 'vela_dev_level_bonus_v1';
const DEV_FLOAT_POSITION_KEY = 'vela_dev_float_position_v1';
const DEV_LEVEL_STEP_POINTS = 120;
const DEV_LEVEL_BOOST_POINTS = DEV_LEVEL_STEP_POINTS * 10;

const DEV_COPY: Record<AppLanguage, {
  title: string;
  desc: string;
  currentDate: string;
  score: string;
  monthExp: string;
  level: string;
  prevDay: string;
  nextDay: string;
  today: string;
  openHome: string;
  openStats: string;
  fillLight: string;
  fillFull: string;
  fillWeek: string;
  addLevel: string;
  resetLevelBoost: string;
  copyPrevious: string;
  clearDay: string;
  foot: string;
  selected: string;
  todayLabel: string;
  futureSelected: string;
  futureBlocked: string;
  lightDone: string;
  fullDone: string;
  weekDone: string;
  levelAdded: string;
  levelBoostReset: string;
  copied: string;
  noPrevious: string;
  clearConfirm: string;
  cleared: string;
  note: string;
  balancedFood: string;
  snackFood: string;
  notificationLabTitle: string;
  notificationLabDesc: string;
  iphoneTitle: string;
  iphoneHelper: string;
  watchTitle: string;
  watchHelper: string;
  watchSupportTitle: string;
  watchSupportHelper: string;
  previewButton: string;
  watchScore: string;
  watchNext: string;
  compact: string;
  regular: string;
  ultra: string;
  sync: string;
  alerts: string;
  glance: string;
  metricSteps: string;
  metricWater: string;
  metricSleep: string;
}> = {
  en: {
    title: 'Developer Tools',
    desc: 'Quick controls for testing dates, sample data, graphs, reminders, and locked future days.',
    currentDate: 'Selected date',
    score: 'Selected score',
    monthExp: 'Month EXP',
    level: 'Level',
    prevDay: 'Previous day',
    nextDay: 'Next day',
    today: 'Today',
    openHome: 'Open Home',
    openStats: 'Open Stats',
    fillLight: 'Fill Light Day',
    fillFull: 'Fill Goal Day',
    fillWeek: 'Fill 7-Day Sample',
    addLevel: '+10 Levels',
    resetLevelBoost: 'Reset Boost',
    copyPrevious: 'Copy Previous Day',
    clearDay: 'Clear Selected Day',
    foot: 'Only visible in development builds. Sample tools write local test data only.',
    selected: 'Selected',
    todayLabel: 'today',
    futureSelected: 'Future day selected. Regular editing stays locked so you can test the locked state.',
    futureBlocked: 'Future days are locked. Move back to today or a past day before filling sample data.',
    lightDone: 'Light sample day added.',
    fullDone: 'Goal sample day added.',
    weekDone: '7-day sample added. Stats is ready to inspect.',
    levelAdded: 'Developer boost added 10 levels. Current level: %s.',
    levelBoostReset: 'Developer level boost reset.',
    copied: 'Previous day copied.',
    noPrevious: 'No previous day data to copy.',
    clearConfirm: 'Clear only the selected day from this device?',
    cleared: 'Selected day cleared.',
    note: 'DEV sample data',
    balancedFood: 'Balanced plate',
    snackFood: 'Smart snack',
    notificationLabTitle: 'Notification Preview Lab',
    notificationLabDesc: 'Developer-only preview for iPhone local notifications and Apple Watch layout.',
    iphoneTitle: 'iPhone Preview',
    iphoneHelper: 'Approximate look when Vela sends a reminder.',
    watchTitle: 'Apple Watch Sizes',
    watchHelper: 'Preview compact, regular, and Ultra layouts so score, goals, and next reminder stay readable.',
    watchSupportTitle: 'Watch Usage',
    watchSupportHelper: 'Designed for quick use: today score, key goals, and next reminder, with data flowing from iPhone/Apple Health.',
    previewButton: 'Preview',
    watchScore: 'Today Score',
    watchNext: 'Next Reminder',
    compact: 'Compact',
    regular: 'Regular',
    ultra: 'Large',
    sync: 'iPhone sync',
    alerts: 'Short alerts',
    glance: '3-sec glance',
    metricSteps: 'Steps',
    metricWater: 'Water',
    metricSleep: 'Sleep',
  },
  th: {
    title: 'เครื่องมือผู้พัฒนา',
    desc: 'ปุ่มลัดสำหรับทดสอบวัน ข้อมูลตัวอย่าง กราฟ แจ้งเตือน และสถานะวันอนาคตที่ถูกล็อก',
    currentDate: 'วันที่เลือก',
    score: 'คะแนนวันที่เลือก',
    monthExp: 'EXP เดือนนี้',
    level: 'เลเวล',
    prevDay: 'วันก่อนหน้า',
    nextDay: 'วันถัดไป',
    today: 'วันนี้',
    openHome: 'เปิดหน้า วันนี้',
    openStats: 'เปิดหน้า สรุป',
    fillLight: 'เติมวันเบา',
    fillFull: 'เติมวันเต็มเป้า',
    fillWeek: 'เติมตัวอย่าง 7 วัน',
    addLevel: '+10 เลเวล',
    resetLevelBoost: 'รีเซ็ตบูสต์',
    copyPrevious: 'คัดลอกวันก่อน',
    clearDay: 'ล้างวันที่เลือก',
    foot: 'เห็นเฉพาะ build สำหรับพัฒนาเท่านั้น เครื่องมือทดสอบจะเขียนข้อมูลตัวอย่างในเครื่องนี้เท่านั้น',
    selected: 'เลือกวันที่',
    todayLabel: 'วันนี้',
    futureSelected: 'เลือกวันอนาคตแล้ว การแก้ไขปกติยังล็อกไว้เพื่อทดสอบสถานะล็อก',
    futureBlocked: 'วันอนาคตยังล็อกอยู่ ย้อนกลับมาวันนี้หรือวันก่อนหน้าเพื่อเติมข้อมูลทดสอบ',
    lightDone: 'เติมข้อมูลวันเบาแล้ว',
    fullDone: 'เติมข้อมูลวันเต็มเป้าแล้ว',
    weekDone: 'เติมตัวอย่าง 7 วันแล้ว เปิดหน้าสรุปให้ตรวจได้เลย',
    levelAdded: 'เพิ่มบูสต์ทดสอบ 10 เลเวลแล้ว ตอนนี้เลเวล %s',
    levelBoostReset: 'รีเซ็ตบูสต์เลเวลทดสอบแล้ว',
    copied: 'คัดลอกข้อมูลวันก่อนแล้ว',
    noPrevious: 'ยังไม่มีข้อมูลวันก่อนให้คัดลอก',
    clearConfirm: 'ล้างเฉพาะข้อมูลวันที่เลือกจากเครื่องนี้ใช่ไหม?',
    cleared: 'ล้างข้อมูลวันที่เลือกแล้ว',
    note: 'ข้อมูลทดสอบจากแผง DEV',
    balancedFood: 'จานสมดุล',
    snackFood: 'ของว่างสุขภาพ',
    notificationLabTitle: 'แล็บทดสอบแจ้งเตือน',
    notificationLabDesc: 'ตัวอย่าง iPhone Local Notification และเลเอ้าท์ Apple Watch สำหรับผู้พัฒนาเท่านั้น',
    iphoneTitle: 'ตัวอย่างบน iPhone',
    iphoneHelper: 'หน้าตาโดยประมาณเมื่อ Vela ส่งแจ้งเตือน',
    watchTitle: 'Apple Watch หลายขนาด',
    watchHelper: 'ดูจอเล็ก กลาง และ Ultra เพื่อกันข้อความล้น',
    watchSupportTitle: 'การใช้งานบน Watch',
    watchSupportHelper: 'ทดสอบแนวคิดเหลือบดูคะแนนวันนี้ เป้าหมายหลัก และ Reminder ถัดไป จาก iPhone/Apple Health',
    previewButton: 'ดูตัวอย่าง',
    watchScore: 'คะแนนวันนี้',
    watchNext: 'เตือนถัดไป',
    compact: 'จอเล็ก',
    regular: 'จอปกติ',
    ultra: 'จอใหญ่',
    sync: 'ซิงก์จาก iPhone',
    alerts: 'แจ้งเตือนสั้น',
    glance: 'ดูเร็วใน 3 วิ',
    metricSteps: 'ก้าวเดิน',
    metricWater: 'น้ำ',
    metricSleep: 'การนอน',
  },
};

function readDevLevelBonus(monthKey: string): number {
  if (typeof window === 'undefined') return 0;

  try {
    const raw = localStorage.getItem(DEV_LEVEL_BONUS_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.monthKey !== monthKey) return 0;
    return Math.max(0, Number(parsed.points) || 0);
  } catch {
    return 0;
  }
}

function persistDevLevelBonus(monthKey: string, points: number) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(DEV_LEVEL_BONUS_KEY, JSON.stringify({
    monthKey,
    points: Math.max(0, Math.round(points)),
  }));
}

function readDevFloatPosition(): FloatingDevPosition {
  if (typeof window === 'undefined') return { x: 18, y: 620 };
  const defaultY = Math.max(96, window.innerHeight - 220);
  const clampToViewport = (position: FloatingDevPosition): FloatingDevPosition => ({
    x: Math.min(Math.max(8, position.x), Math.max(8, window.innerWidth - 76)),
    y: Math.min(Math.max(8, position.y), defaultY),
  });

  try {
    const raw = localStorage.getItem(DEV_FLOAT_POSITION_KEY);
    if (!raw) return clampToViewport({ x: 18, y: defaultY });
    const parsed = JSON.parse(raw);
    return clampToViewport({
      x: Number(parsed.x) || 18,
      y: Number(parsed.y) || defaultY,
    });
  } catch {
    return clampToViewport({ x: 18, y: defaultY });
  }
}

function persistDevFloatPosition(position: FloatingDevPosition) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(DEV_FLOAT_POSITION_KEY, JSON.stringify(position));
}

function formatDevDateLabel(dateKey: string, language: AppLanguage): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Intl.DateTimeFormat(language === 'th' ? 'th-TH' : 'en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(year, month - 1, day));
}

function hasEntryContent(value: Partial<HealthEntry> | undefined): boolean {
  return Boolean(value && (
    (value.steps ?? 0) > 0 ||
    (value.water ?? 0) > 0 ||
    (value.sleep ?? 0) > 0 ||
    (value.workout ?? 0) > 0 ||
    (value.meals?.length ?? 0) > 0 ||
    value.notes
  ));
}

function roundUpToStep(value: number, step: number): number {
  return Math.ceil(value / step) * step;
}

export default function FloatingDevTools({
  appState,
  currentDate,
  goals,
  language,
  monthlyBaseExp,
  onLevelBonusChange,
  onPreviewNotification,
  patchState,
  realToday,
  reminderRows,
  setActiveTab,
  setCurrentDate,
}: FloatingDevToolsProps) {
  const copy = DEV_COPY[language];
  const realMonthKey = realToday.slice(0, 7);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<FloatingDevPosition>(() => readDevFloatPosition());
  const [levelBonus, setLevelBonus] = useState(0);
  const [message, setMessage] = useState('');
  const messageTimeoutRef = useRef<number | null>(null);
  const positionRef = useRef(position);
  const dragRef = useRef({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    originX: 18,
    originY: 620,
  });

  useEffect(() => {
    const storedBonus = readDevLevelBonus(realMonthKey);
    setLevelBonus(storedBonus);
    onLevelBonusChange(storedBonus);
  }, [onLevelBonusChange, realMonthKey]);

  useEffect(() => {
    positionRef.current = position;
  }, [position]);

  useEffect(() => {
    return () => {
      if (messageTimeoutRef.current) {
        window.clearTimeout(messageTimeoutRef.current);
      }
    };
  }, []);

  const selectedEntry = normalizeEntry(appState.entries[currentDate]);
  const selectedScore = getDailyScore(selectedEntry, goals);
  const totalExp = monthlyBaseExp + levelBonus;
  const level = getLevel(totalExp);
  const selectedDateLabel = currentDate === realToday ? copy.todayLabel : formatDevDateLabel(currentDate, language);
  const previousDateKey = shiftDateKey(currentDate, -1);
  const previousEntry = normalizeEntry(appState.entries[previousDateKey]);
  const canCopyPreviousDay = currentDate <= realToday && hasEntryContent(previousEntry);
  const nextReminder = reminderRows.find((row) => row.config.enabled) ?? reminderRows[0];
  const watchMetrics = [
    { label: copy.metricSteps, value: selectedEntry.steps.toLocaleString(), goal: goals.steps.toLocaleString(), accent: '#00C2FF' },
    { label: copy.metricWater, value: `${selectedEntry.water}`, goal: `${goals.water}`, accent: '#0D9488' },
    { label: copy.metricSleep, value: selectedEntry.sleep.toFixed(1), goal: goals.sleep.toFixed(1), accent: '#AF52DE' },
  ];
  const watchModels = [
    { id: 'compact', label: '40 / 41 / 42 mm', className: 'compact', helper: copy.compact },
    { id: 'regular', label: '44 / 45 / 46 mm', className: 'regular', helper: copy.regular },
    { id: 'ultra', label: '49 mm', className: 'ultra', helper: copy.ultra },
  ];
  const watchUsageItems = [copy.sync, copy.alerts, copy.glance];

  const setFeedback = (nextMessage: string) => {
    setMessage(nextMessage);
    if (messageTimeoutRef.current) {
      window.clearTimeout(messageTimeoutRef.current);
    }
    if (!nextMessage) return;
    messageTimeoutRef.current = window.setTimeout(() => setMessage(''), 3600);
  };

  const selectDate = (offsetDays: number) => {
    const nextDate = shiftDateKey(currentDate, offsetDays);
    setCurrentDate(nextDate);
    setActiveTab('home');
    setFeedback(
      nextDate > realToday
        ? copy.futureSelected
        : `${copy.selected} ${nextDate === realToday ? copy.todayLabel : formatDevDateLabel(nextDate, language)}`,
    );
  };

  const selectToday = () => {
    setCurrentDate(realToday);
    setActiveTab('home');
    setFeedback(`${copy.selected} ${copy.todayLabel}`);
  };

  const fillSelectedDay = (mode: 'light' | 'full') => {
    if (currentDate > realToday) {
      setFeedback(copy.futureBlocked);
      return;
    }

    const isFull = mode === 'full';
    const sampleMeal: FoodItem = {
      id: `dev_food_${Date.now()}_${mode}`,
      meal: 'lunch',
      name: isFull ? copy.balancedFood : copy.snackFood,
      calories: isFull ? 620 : 280,
      protein: isFull ? 38 : 14,
      carbs: isFull ? 64 : 28,
      fat: isFull ? 18 : 9,
      createdAt: new Date().toISOString(),
    };

    patchState((current) => {
      const entry = normalizeEntry(current.entries[currentDate] ?? DEFAULT_ENTRY);
      return {
        ...current,
        setupComplete: true,
        entries: {
          ...current.entries,
          [currentDate]: normalizeEntry({
            ...entry,
            steps: isFull ? Math.max(entry.steps, goals.steps) : Math.max(entry.steps, roundUpToStep(goals.steps * 0.58, 500)),
            water: isFull ? Math.max(entry.water, goals.water) : Math.max(entry.water, Math.max(3, Math.round(goals.water * 0.55))),
            sleep: isFull ? Math.max(entry.sleep, goals.sleep) : Math.max(entry.sleep, Math.max(5.5, Math.round(goals.sleep * 0.72 * 2) / 2)),
            workout: isFull ? Math.max(entry.workout, goals.workout) : Math.max(entry.workout, roundUpToStep(goals.workout * 0.42, 5)),
            meals: entry.meals.length ? entry.meals : [sampleMeal],
            mood: isFull ? 'great' : 'calm',
            notes: entry.notes || copy.note,
          }),
        },
      };
    });

    setActiveTab('home');
    setFeedback(isFull ? copy.fullDone : copy.lightDone);
  };

  const fillWeek = () => {
    const factors = [0.52, 0.76, 0.9, 1, 0.62, 0.84, 1];

    patchState((current) => {
      const entries = { ...current.entries };
      factors.forEach((factor, index) => {
        const dateKey = shiftDateKey(realToday, index - (factors.length - 1));
        const entry = normalizeEntry(entries[dateKey] ?? DEFAULT_ENTRY);
        const fullDay = factor >= 0.95;
        const meal: FoodItem = {
          id: `dev_week_food_${dateKey}`,
          meal: index % 3 === 0 ? 'dinner' : 'lunch',
          name: fullDay ? copy.balancedFood : copy.snackFood,
          calories: fullDay ? 620 : 340,
          protein: fullDay ? 38 : 18,
          carbs: fullDay ? 64 : 34,
          fat: fullDay ? 18 : 10,
          createdAt: new Date().toISOString(),
        };

        entries[dateKey] = normalizeEntry({
          ...entry,
          steps: Math.max(entry.steps, roundUpToStep(goals.steps * factor, 500)),
          water: Math.max(entry.water, Math.max(2, Math.round(goals.water * Math.min(1, factor + 0.08)))),
          sleep: Math.max(entry.sleep, Math.round(Math.max(5.5, goals.sleep * Math.min(1, factor + 0.1)) * 2) / 2),
          workout: Math.max(entry.workout, roundUpToStep(goals.workout * Math.min(1, factor), 5)),
          meals: entry.meals.length ? entry.meals : [meal],
          mood: fullDay ? 'great' : factor < 0.65 ? 'tired' : 'calm',
          notes: entry.notes || `${copy.note} ${index + 1}/7`,
        });
      });

      return {
        ...current,
        setupComplete: true,
        entries,
      };
    });

    setCurrentDate(realToday);
    setActiveTab('stats');
    setFeedback(copy.weekDone);
  };

  const addLevels = () => {
    const nextBonus = levelBonus + DEV_LEVEL_BOOST_POINTS;
    const nextLevel = getLevel(monthlyBaseExp + nextBonus);
    persistDevLevelBonus(realMonthKey, nextBonus);
    setLevelBonus(nextBonus);
    onLevelBonusChange(nextBonus);
    setActiveTab('home');
    setFeedback(copy.levelAdded.replace('%s', String(nextLevel)));
  };

  const resetLevelBoost = () => {
    persistDevLevelBonus(realMonthKey, 0);
    setLevelBonus(0);
    onLevelBonusChange(0);
    setFeedback(copy.levelBoostReset);
  };

  const openHome = () => {
    setActiveTab('home');
    setOpen(false);
  };

  const openStats = () => {
    setActiveTab('stats');
    setOpen(false);
  };

  const startDrag = (event: ReactPointerEvent<HTMLElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      active: true,
      moved: false,
      startX: event.clientX,
      startY: event.clientY,
      originX: position.x,
      originY: position.y,
    };
  };

  const moveDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag.active || typeof window === 'undefined') return;

    const nextPosition = {
      x: Math.min(Math.max(8, drag.originX + event.clientX - drag.startX), Math.max(8, window.innerWidth - 74)),
      y: Math.min(Math.max(8, drag.originY + event.clientY - drag.startY), Math.max(8, window.innerHeight - 92)),
    };
    drag.moved = drag.moved || Math.abs(nextPosition.x - drag.originX) > 4 || Math.abs(nextPosition.y - drag.originY) > 4;
    setPosition(nextPosition);
  };

  const stopDrag = () => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    persistDevFloatPosition(positionRef.current);
  };

  const togglePanel = () => {
    if (dragRef.current.moved) {
      dragRef.current.moved = false;
      return;
    }
    setOpen((current) => !current);
  };

  const copyPreviousDay = () => {
    if (!canCopyPreviousDay) {
      setFeedback(copy.noPrevious);
      return;
    }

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
    setActiveTab('home');
    setFeedback(copy.copied);
  };

  const clearSelectedDay = () => {
    if (!hasEntryContent(selectedEntry)) {
      setFeedback(copy.cleared);
      return;
    }
    if (!window.confirm(copy.clearConfirm)) return;

    patchState((current) => {
      const entries = { ...current.entries };
      delete entries[currentDate];
      return {
        ...current,
        entries,
      };
    });
    setActiveTab('home');
    setFeedback(copy.cleared);
  };

  return (
    <div
      className={`${styles.widget}${open ? ` ${styles.open}` : ''}${position.x > 160 ? ` ${styles.alignRight}` : ''}`}
      style={{ left: position.x, top: position.y }}
    >
      {open && (
        <div className={styles.card}>
          <div
            className={styles.dragHandle}
            onPointerDown={startDrag}
            onPointerMove={moveDrag}
            onPointerUp={stopDrag}
            onPointerCancel={stopDrag}
          >
            <div>
              <strong>{copy.title}</strong>
              <span>{copy.desc}</span>
            </div>
            <span className={styles.levelBadge}>
              <small>Lv.</small>
              <strong>{level}</strong>
            </span>
          </div>
          <div className={`${styles.stats} ${styles.summaryGrid}`}>
            <div className={styles.stat}>
              <span>{copy.currentDate}</span>
              <strong>{selectedDateLabel}</strong>
            </div>
            <div className={styles.stat}>
              <span>{copy.score}</span>
              <strong>{selectedScore}/100</strong>
            </div>
            <div className={styles.stat}>
              <span>{copy.monthExp}</span>
              <strong>{totalExp.toLocaleString()}</strong>
            </div>
            <div className={styles.stat}>
              <span>{copy.level}</span>
              <strong className={styles.levelValue}>
                <span>Lv.</span>
                <b>{level}</b>
              </strong>
            </div>
          </div>
          <div className={styles.dateStepper}>
            <button type="button" onClick={() => selectDate(-1)}>{copy.prevDay}</button>
            <button type="button" onClick={selectToday}>{copy.today}</button>
            <button type="button" onClick={() => selectDate(1)}>{copy.nextDay}</button>
          </div>
          <div className={styles.actions}>
            <button type="button" onClick={openHome}>{copy.openHome}</button>
            <button type="button" onClick={openStats}>{copy.openStats}</button>
            <button type="button" onClick={() => fillSelectedDay('light')}>{copy.fillLight}</button>
            <button type="button" onClick={() => fillSelectedDay('full')}>{copy.fillFull}</button>
            <button type="button" onClick={fillWeek}>{copy.fillWeek}</button>
            <button type="button" className={styles.boost} onClick={addLevels}>{copy.addLevel}</button>
            <button type="button" onClick={resetLevelBoost}>{copy.resetLevelBoost}</button>
            <button type="button" onClick={copyPreviousDay} disabled={!canCopyPreviousDay}>{copy.copyPrevious}</button>
            <button type="button" className={styles.danger} onClick={clearSelectedDay}>{copy.clearDay}</button>
          </div>
          <section className={styles.notificationLab}>
            <div className={styles.sectionHead}>
              <strong>{copy.notificationLabTitle}</strong>
              <span>{copy.notificationLabDesc}</span>
            </div>

            <div className={styles.devPreviewCard}>
              <div className="preview-section-head">
                <div>
                  <strong>{copy.iphoneTitle}</strong>
                  <span>{copy.iphoneHelper}</span>
                </div>
              </div>
              <div className="iphone-notification-stack">
                {reminderRows.slice(0, 3).map((row) => (
                  <div key={row.id} className="iphone-notification-card">
                    <div className="iphone-notification-top">
                      <span>Vela</span>
                      <small>{row.config.time}</small>
                    </div>
                    <strong>{row.copy.title}</strong>
                    <p>{row.copy.body}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className={styles.devPreviewCard}>
              <div className="preview-section-head">
                <div>
                  <strong>{copy.watchTitle}</strong>
                  <span>{copy.watchHelper}</span>
                </div>
              </div>

              <div className="watch-support-card">
                <strong>{copy.watchSupportTitle}</strong>
                <span>{copy.watchSupportHelper}</span>
                <div>
                  {watchUsageItems.map((item) => (
                    <small key={item}>{item}</small>
                  ))}
                </div>
              </div>

              <div className={styles.watchList}>
                {watchModels.map((model) => (
                  <div key={model.id} className="watch-model-cell">
                    <div className="watch-model-label">
                      <strong>{model.label}</strong>
                      <span>{model.helper}</span>
                    </div>
                    <div className={`watch-device ${model.className}`}>
                      <div className="watch-screen">
                        <div className="watch-topline">Vela</div>
                        <div
                          className="watch-score-ring"
                          style={{
                            background: `conic-gradient(var(--orn) ${Math.min(100, selectedScore)}%, rgba(255,255,255,0.08) 0)`,
                          }}
                        >
                          <div>
                            <strong>{selectedScore}</strong>
                            <span>{copy.watchScore}</span>
                          </div>
                        </div>
                        <div className="watch-metric-list">
                          {watchMetrics.map((metric) => (
                            <div key={metric.label} className="watch-metric-row">
                              <span style={{ color: metric.accent }}>{metric.label}</span>
                              <strong>{metric.value}<small>/{metric.goal}</small></strong>
                            </div>
                          ))}
                        </div>
                        {nextReminder && (
                          <div className="watch-next-alert">
                            <span>{copy.watchNext}</span>
                            <strong>{nextReminder.meta.label} {nextReminder.config.time}</strong>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className={styles.devPreviewCard}>
              <div className="notification-plan-list">
                {reminderRows.map((row) => (
                  <div key={row.id} className="notification-plan-row">
                    <div className="notification-plan-time">{row.config.time}</div>
                    <div className="notification-plan-copy">
                      <strong style={{ color: row.meta.accent }}>{row.copy.title}</strong>
                      <span>{row.copy.body}</span>
                    </div>
                    <button type="button" onClick={() => onPreviewNotification(row.id)}>
                      {copy.previewButton}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </section>
          <div className={styles.foot}>{copy.foot}</div>
          <div className={styles.feedback}>{message || '\u00A0'}</div>
        </div>
      )}
      <button
        type="button"
        className={styles.toggle}
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={stopDrag}
        onPointerCancel={stopDrag}
        onClick={togglePanel}
        aria-label={copy.title}
      >
        <span>DEV</span>
      </button>
    </div>
  );
}
