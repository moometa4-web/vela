"use client";

import { METRIC_META, MOOD_META, STREAK_SCORE_THRESHOLD } from "@/lib/health/constants";
import { formatDateLabel, formatShortDate, formatWeekdayShort } from "@/lib/health/date";
import { HeartHero, MetricEditor, SectionCard } from "@/components/vela/shared";
import type { Goals, HealthEntry, MetricId } from "@/types/health";

export function HomeTab({
  todayKey,
  selectedDate,
  weekDates,
  profileName,
  goals,
  entry,
  score,
  currentStreak,
  levelTitle,
  nextLevelIn,
  onOpenProfile,
  onSelectDate,
  onMetricChange,
  onMetricAdjust,
  onMoodChange,
  onNotesChange,
}: {
  todayKey: string;
  selectedDate: string;
  weekDates: string[];
  profileName: string;
  goals: Goals;
  entry: HealthEntry;
  score: number;
  currentStreak: number;
  levelTitle: string;
  nextLevelIn: number;
  onOpenProfile: () => void;
  onSelectDate: (dateKey: string) => void;
  onMetricChange: (metric: MetricId, value: number) => void;
  onMetricAdjust: (metric: MetricId, delta: number) => void;
  onMoodChange: (mood: HealthEntry["mood"]) => void;
  onNotesChange: (notes: string) => void;
}) {
  const completedGoals = (
    Object.keys(METRIC_META) as MetricId[]
  ).filter((metric) => entry[metric] >= goals[metric]).length;

  const isToday = selectedDate === todayKey;

  return (
    <div className="screen-stack">
      <header className="header">
        <div>
          <div className="greeting">
            Good morning, <span style={{ color: "var(--orn)", fontWeight: 700 }}>Lv.{Math.max(1, completedGoals)}</span>
          </div>
          <div className="user-name">
            {profileName || "Vela"} <span>{levelTitle}</span>
          </div>
          <p className="screen-subtitle">{formatDateLabel(selectedDate)}</p>
        </div>
        <button type="button" className="avatar" onClick={onOpenProfile}>
          <div className="avatar-img">{(profileName || "V").slice(0, 1).toUpperCase()}</div>
        </button>
      </header>

      <div className="calendar-strip">
        {weekDates.map((dateKey) => (
          <button
            key={dateKey}
            type="button"
            className={`cal-day${selectedDate === dateKey ? " active" : ""}`}
            onClick={() => onSelectDate(dateKey)}
          >
            <span>{formatWeekdayShort(dateKey)}</span>
            <strong>{formatShortDate(dateKey)}</strong>
          </button>
        ))}
      </div>

      <section className="pet-hub-card">
        <div className="ph-header">
          <h2 className="ph-title">
            Vela Core{" "}
            <span>
              {score >= STREAK_SCORE_THRESHOLD ? "Energized" : score === 0 ? "Resting" : "Awake"}
            </span>
          </h2>
          <div className="ph-exp">
            {isToday ? "Today" : "Selected"} Score: <span>{score}</span>
          </div>
        </div>

        <div className="ph-center">
          <HeartHero
            score={score}
            mood={entry.mood}
            label={score >= STREAK_SCORE_THRESHOLD ? "เข้าโหมดดูแลตัวเองได้ดี" : "ยังเติมเป้าได้อีก"}
          />
        </div>

        <div className="ph-mood-bar">
          <span>How do you feel?</span>
          <div className="mood-btns mood-btns--labeled">
            {MOOD_META.map((mood) => (
              <button
                key={mood.id}
                type="button"
                className={`mood-btn mood-choice${entry.mood === mood.id ? " active" : ""}`}
                onClick={() => onMoodChange(mood.id)}
                title={`${mood.label} ${mood.subtitle}`}
              >
                <strong>{mood.label}</strong>
                <small>{mood.subtitle}</small>
              </button>
            ))}
          </div>
        </div>

        <div className="ph-footer">
          <div className="ph-stat">
            <span className="ph-lbl">Goals Done</span>
            <strong className="ph-val">{completedGoals}/4</strong>
          </div>
          <div className="ph-divider" />
          <div className="ph-stat">
            <span className="ph-lbl">Streak</span>
            <strong className="ph-val">{currentStreak} วัน</strong>
          </div>
          <div className="ph-divider" />
          <div className="ph-stat">
            <span className="ph-lbl">Next Level</span>
            <strong className="ph-val">{nextLevelIn}</strong>
          </div>
        </div>
      </section>

      <SectionCard
        title="บันทึกหลัก"
        subtitle="แก้ไขย้อนหลังได้เลย ข้อมูลจะเซฟอัตโนมัติ"
      >
        <div className="metrics-grid">
          {(Object.keys(METRIC_META) as MetricId[]).map((metric) => (
            <MetricEditor
              key={metric}
              metric={metric}
              value={entry[metric]}
              goalValue={goals[metric]}
              onChange={(value) => onMetricChange(metric, value)}
              onAdjust={(delta) => onMetricAdjust(metric, delta)}
            />
          ))}
        </div>
      </SectionCard>

      <SectionCard
        title="ความรู้สึกวันนี้"
        subtitle="บันทึกอารมณ์ไว้ จะช่วยให้ดูภาพรวมตัวเองชัดขึ้น"
      >
        <div className="mood-detail-grid">
          {MOOD_META.map((mood) => (
            <button
              key={mood.id}
              type="button"
              className={`mood-card${entry.mood === mood.id ? " active" : ""}`}
              onClick={() => onMoodChange(mood.id)}
            >
              <div>
                <strong>{mood.label}</strong>
                <span>{mood.subtitle}</span>
              </div>
            </button>
          ))}
        </div>
      </SectionCard>

      <SectionCard
        title="โน้ตประจำวัน"
        subtitle={isToday ? "บันทึกอาการหรือสิ่งที่อยากจำไว้" : "ข้อมูลย้อนหลังแก้ไขได้เหมือนกัน"}
      >
        <textarea
          className="notes-input"
          rows={4}
          placeholder="เช่น วันนี้นอนช้า รู้สึกเพลียช่วงบ่าย หรือออกกำลังแล้วดีขึ้น"
          value={entry.notes}
          onChange={(event) => onNotesChange(event.target.value)}
        />
      </SectionCard>
    </div>
  );
}
