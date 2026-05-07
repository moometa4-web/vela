"use client";

import { useEffect, useRef, useState } from "react";

import { BottomNav } from "@/components/vela/shared";
import { HomeTab } from "@/components/vela/HomeTab";
import { InsightsTab } from "@/components/vela/InsightsTab";
import { OnboardingScreen } from "@/components/vela/OnboardingScreen";
import { ProfileTab } from "@/components/vela/ProfileTab";
import { ProgressTab } from "@/components/vela/ProgressTab";
import { DEFAULT_ENTRY } from "@/lib/health/constants";
import { buildMonthGrid, getDateKey, getLastDateKeys, isFutureDate, parseDateKey } from "@/lib/health/date";
import {
  getAchievements,
  getCompletionRate,
  getCurrentStreak,
  getDailyScore,
  getInsightHighlights,
  getLevel,
  getLevelTitle,
  getLifetimeStats,
  getMonthlyTotalScore,
  getNextLevelTarget,
  getWeeklyPoints,
  normalizeEntry,
  normalizeEnergyProfile,
  sanitizeGoalValue,
} from "@/lib/health/logic";
import { clearStoredState, createDefaultState, loadState, sanitizeState, saveState } from "@/lib/health/storage";
import type { AppState, BackupPayload, ChartMetric, EnergyProfile, Goals, HealthEntry, MetricId, TabId } from "@/types/health";

function withUpdatedAt(state: AppState): AppState {
  return {
    ...state,
    updatedAt: new Date().toISOString(),
  };
}

export default function HealthApp() {
  const todayKey = getDateKey();
  const [appState, setAppState] = useState<AppState | null>(null);
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [activeTab, setActiveTab] = useState<TabId>("home");
  const [chartMetric, setChartMetric] = useState<ChartMetric>("score");
  const [calendarDate, setCalendarDate] = useState(() => parseDateKey(todayKey));
  const [copyLabel, setCopyLabel] = useState("คัดลอก");
  const [dataMessage, setDataMessage] = useState("");
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const messageTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const loadedState = loadState(todayKey);
    setAppState(loadedState);
    setSelectedDate((current) => (loadedState.entries[current] ? current : todayKey));
  }, [todayKey]);

  useEffect(() => {
    if (!appState) return;
    saveState(appState);
  }, [appState]);

  const showMessage = (message: string) => {
    setDataMessage(message);
    if (messageTimerRef.current) {
      window.clearTimeout(messageTimerRef.current);
    }
    messageTimerRef.current = window.setTimeout(() => {
      setDataMessage("");
    }, 2800);
  };

  const patchState = (updater: (current: AppState) => AppState) => {
    setAppState((current) => {
      if (!current) return current;
      return withUpdatedAt(updater(current));
    });
  };

  const setEntry = (dateKey: string, patch: Partial<HealthEntry>) => {
    if (isFutureDate(dateKey, todayKey)) return;

    patchState((current) => {
      const nextEntry = normalizeEntry({
        ...(current.entries[dateKey] ?? DEFAULT_ENTRY),
        ...patch,
      });

      return {
        ...current,
        entries: {
          ...current.entries,
          [dateKey]: nextEntry,
        },
      };
    });
  };

  const setMetricValue = (metric: MetricId, value: number) => {
    setEntry(selectedDate, {
      [metric]: Math.max(0, Number.isFinite(value) ? value : 0),
    } as Partial<HealthEntry>);
  };

  const adjustMetricValue = (metric: MetricId, delta: number) => {
    const currentEntry = normalizeEntry(appState?.entries[selectedDate]);
    setMetricValue(metric, currentEntry[metric] + delta);
  };

  const setGoalValue = (metric: keyof Goals, value: number) => {
    patchState((current) => ({
      ...current,
      profile: {
        ...current.profile,
        goals: {
          ...current.profile.goals,
          [metric]: sanitizeGoalValue(metric, value),
        },
      },
    }));
  };

  const setEnergyValue = <K extends keyof EnergyProfile>(key: K, value: EnergyProfile[K]) => {
    patchState((current) => ({
      ...current,
      profile: {
        ...current.profile,
        energy: normalizeEnergyProfile({
          ...current.profile.energy,
          [key]: value,
        }),
      },
    }));
  };

  const completeSetup = () => {
    patchState((current) => ({
      ...current,
      setupComplete: true,
      profile: {
        ...current.profile,
        name: current.profile.name.trim() || "คุณ",
      },
    }));
  };

  const exportBackup = () => {
    if (!appState) return;

    const payload: BackupPayload = {
      ...appState,
      exportedAt: new Date().toISOString(),
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `vela-health-${todayKey}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    showMessage("ดาวน์โหลด backup แล้ว");
  };

  const importBackup = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);

      if (!window.confirm("การ import จะทับข้อมูลปัจจุบันในเครื่องนี้ ต้องการทำต่อไหม")) {
        event.target.value = "";
        return;
      }

      const nextState = sanitizeState(parsed, todayKey);
      setAppState(nextState);
      setSelectedDate(todayKey);
      setActiveTab("home");
      setCalendarDate(parseDateKey(todayKey));
      showMessage(`นำเข้าข้อมูลจาก ${file.name} แล้ว`);
    } catch {
      showMessage("ไฟล์นี้นำเข้าไม่ได้");
    } finally {
      event.target.value = "";
    }
  };

  const resetAllData = () => {
    if (!window.confirm("ต้องการล้างข้อมูลทั้งหมดและเริ่มใหม่จริงไหม")) return;
    clearStoredState();
    const freshState = createDefaultState(todayKey);
    setAppState(freshState);
    setSelectedDate(todayKey);
    setActiveTab("home");
    setCalendarDate(parseDateKey(todayKey));
    showMessage("รีเซ็ตข้อมูลเรียบร้อย");
  };

  const copyPlayerCode = async () => {
    if (!appState) return;
    await navigator.clipboard.writeText(appState.playerCode).catch(() => undefined);
    setCopyLabel("คัดลอกแล้ว");
    window.setTimeout(() => setCopyLabel("คัดลอก"), 1600);
  };

  if (!appState) {
    return (
      <div className="app-shell loading-shell">
        <div className="loading-card">กำลังโหลดข้อมูลแอป...</div>
      </div>
    );
  }

  const selectedEntry = normalizeEntry(appState.entries[selectedDate]);
  const goals = appState.profile.goals;
  const lifetimeStats = getLifetimeStats(appState.entries, goals);
  const totalScore = getMonthlyTotalScore(appState.entries, goals, todayKey);
  const level = getLevel(totalScore);
  const levelTitle = getLevelTitle(level);
  const currentLevelBase = (level - 1) * 120;
  const levelProgress = Math.min(1, (totalScore - currentLevelBase) / 120);
  const nextLevelIn = Math.max(0, getNextLevelTarget(level) - totalScore);
  const currentStreak = getCurrentStreak(appState.entries, goals, todayKey);
  const bestStreak = getAchievements(appState.entries, goals, todayKey).find((item) => item.id === "streak")?.progress ?? 0;
  const completionRate = getCompletionRate(appState.entries, goals);
  const dailyScore = getDailyScore(selectedEntry, goals);
  const weekDates = getLastDateKeys(7, todayKey);
  const weeklyPoints = getWeeklyPoints(appState.entries, goals, todayKey);
  const highlights = getInsightHighlights(appState.entries, goals, todayKey);
  const achievements = getAchievements(appState.entries, goals, todayKey);

  const monthCells = buildMonthGrid(calendarDate.getFullYear(), calendarDate.getMonth()).map((dateKey) => ({
    dateKey,
    dayLabel: dateKey ? String(parseDateKey(dateKey).getDate()) : "",
    score: dateKey ? getDailyScore(normalizeEntry(appState.entries[dateKey]), goals) : 0,
    isToday: dateKey === todayKey,
    isSelected: dateKey === selectedDate,
    isFuture: dateKey ? isFutureDate(dateKey, todayKey) : false,
  }));

  return (
    <div className="app-shell">
      {!appState.setupComplete ? (
        <OnboardingScreen
          name={appState.profile.name}
          goals={appState.profile.goals}
          onNameChange={(value) =>
            patchState((current) => ({
              ...current,
              profile: {
                ...current.profile,
                name: value,
              },
            }))
          }
          onGoalChange={setGoalValue}
          onContinue={completeSetup}
        />
      ) : (
        <>
          <main className="app-scroll">
            {activeTab === "home" ? (
              <HomeTab
                todayKey={todayKey}
                selectedDate={selectedDate}
                weekDates={weekDates}
                profileName={appState.profile.name}
                goals={goals}
                entry={selectedEntry}
                score={dailyScore}
                currentStreak={currentStreak}
                levelTitle={levelTitle}
                nextLevelIn={nextLevelIn}
                onOpenProfile={() => setActiveTab("profile")}
                onSelectDate={(dateKey) => setSelectedDate(dateKey)}
                onMetricChange={setMetricValue}
                onMetricAdjust={adjustMetricValue}
                onMoodChange={(mood) => setEntry(selectedDate, { mood })}
                onNotesChange={(notes) => setEntry(selectedDate, { notes })}
              />
            ) : null}

            {activeTab === "progress" ? (
              <ProgressTab
                monthDate={calendarDate}
                totalScore={totalScore}
                level={level}
                levelTitle={levelTitle}
                levelProgress={levelProgress}
                streak={currentStreak}
                bestStreak={bestStreak}
                activeDays={lifetimeStats.activeDays}
                completionRate={completionRate}
                monthCells={monthCells}
                onPreviousMonth={() =>
                  setCalendarDate((current) => new Date(current.getFullYear(), current.getMonth() - 1, 1))
                }
                onNextMonth={() =>
                  setCalendarDate((current) => new Date(current.getFullYear(), current.getMonth() + 1, 1))
                }
                onSelectDate={(dateKey) => {
                  setSelectedDate(dateKey);
                  setActiveTab("home");
                }}
                achievements={achievements}
              />
            ) : null}

            {activeTab === "insights" ? (
              <InsightsTab
                chartMetric={chartMetric}
                onChartMetricChange={setChartMetric}
                weeklyPoints={weeklyPoints}
                highlights={highlights}
                lifetimeStats={lifetimeStats}
              />
            ) : null}

            {activeTab === "profile" ? (
              <ProfileTab
                profile={appState.profile}
                playerCode={appState.playerCode}
                copyLabel={copyLabel}
                dataMessage={dataMessage}
                importInputRef={importInputRef}
                onNameChange={(value) =>
                  patchState((current) => ({
                    ...current,
                    profile: {
                      ...current.profile,
                      name: value,
                    },
                  }))
                }
                onGoalChange={setGoalValue}
                onEnergyChange={setEnergyValue}
                onCopyCode={copyPlayerCode}
                onExport={exportBackup}
                onImportClick={() => importInputRef.current?.click()}
                onImportFile={importBackup}
                onReset={resetAllData}
              />
            ) : null}
          </main>

          <BottomNav activeTab={activeTab} onChange={setActiveTab} />
        </>
      )}
    </div>
  );
}
