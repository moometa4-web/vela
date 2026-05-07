"use client";

import { SectionCard, StatPill } from "@/components/vela/shared";
import { formatMonthYear } from "@/lib/health/date";
import type { Achievement } from "@/types/health";

export function ProgressTab({
  monthDate,
  totalScore,
  level,
  levelTitle,
  levelProgress,
  streak,
  bestStreak,
  activeDays,
  completionRate,
  monthCells,
  onPreviousMonth,
  onNextMonth,
  onSelectDate,
  achievements,
}: {
  monthDate: Date;
  totalScore: number;
  level: number;
  levelTitle: string;
  levelProgress: number;
  streak: number;
  bestStreak: number;
  activeDays: number;
  completionRate: number;
  monthCells: Array<{
    dateKey: string | null;
    dayLabel: string;
    score: number;
    isToday: boolean;
    isSelected: boolean;
    isFuture: boolean;
  }>;
  onPreviousMonth: () => void;
  onNextMonth: () => void;
  onSelectDate: (dateKey: string) => void;
  achievements: Achievement[];
}) {
  return (
    <div className="screen-stack">
      <header className="screen-header">
        <div>
          <div className="eyebrow">แรงส่งของคุณ</div>
          <h1 className="screen-title">ความคืบหน้า</h1>
          <p className="screen-subtitle">ดูสตรีก ระดับ และวันที่เราดูแลตัวเองต่อเนื่อง</p>
        </div>
        <div className="header-chip">Lv.{level}</div>
      </header>

      <SectionCard className="hero-card">
        <div className="progress-hero">
          <div>
            <div className="eyebrow">คะแนนเดือนนี้</div>
            <div className="hero-total">{totalScore.toLocaleString()}</div>
            <p className="screen-subtitle">รีเซ็ตใหม่ทุกเดือน • {levelTitle}</p>
          </div>

          <div className="level-progress">
            <div className="level-progress-label">
              <span>ความคืบหน้าเลเวล</span>
              <strong>{Math.round(levelProgress * 100)}%</strong>
            </div>
            <div className="progress-track">
              <div
                className="progress-fill"
                style={{
                  width: `${Math.max(6, Math.min(100, levelProgress * 100))}%`,
                }}
              />
            </div>
          </div>
        </div>
      </SectionCard>

      <div className="stat-grid stat-grid--compact">
        <StatPill label="สตรีกตอนนี้" value={`${streak} วัน`} />
        <StatPill label="สตรีกดีที่สุด" value={`${bestStreak} วัน`} accent="var(--mint)" />
        <StatPill label="วันบันทึก" value={`${activeDays} วัน`} accent="var(--sky)" />
        <StatPill label="อัตราวันดี" value={`${completionRate}%`} accent="var(--lime)" />
      </div>

      <SectionCard
        title="ปฏิทินติดตาม"
        subtitle="แตะวันที่เพื่อกลับไปแก้หรือเติมข้อมูลของวันนั้น"
        action={
          <div className="calendar-switch">
            <button type="button" className="ghost-btn" onClick={onPreviousMonth}>
              ‹
            </button>
            <span>{formatMonthYear(monthDate)}</span>
            <button type="button" className="ghost-btn" onClick={onNextMonth}>
              ›
            </button>
          </div>
        }
      >
        <div className="calendar-head">
          {["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."].map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>

        <div className="calendar-grid">
          {monthCells.map((cell, index) =>
            cell.dateKey ? (
              <button
                key={cell.dateKey}
                type="button"
                className={`calendar-cell${cell.isToday ? " today" : ""}${cell.isSelected ? " selected" : ""}`}
                disabled={cell.isFuture}
                onClick={() => onSelectDate(cell.dateKey as string)}
              >
                <span>{cell.dayLabel}</span>
                <small>{cell.score > 0 ? cell.score : ""}</small>
              </button>
            ) : (
              <div key={`blank-${index}`} className="calendar-cell calendar-cell--blank" />
            ),
          )}
        </div>
      </SectionCard>

      <SectionCard
        title="หมุดหมายที่ควรมี"
        subtitle="ให้แอปช่วยเห็นความสม่ำเสมอ ไม่ใช่แค่วันไหนทำเก่ง"
      >
        <div className="achievement-list">
          {achievements.map((achievement) => {
            const ratio = Math.min(1, achievement.progress / achievement.goal);
            return (
              <div key={achievement.id} className="achievement-item">
                <div className="achievement-top">
                  <div>
                    <strong>{achievement.title}</strong>
                    <p>{achievement.description}</p>
                  </div>
                  <span className={`achievement-state${achievement.done ? " done" : ""}`}>
                    {achievement.done ? "สำเร็จ" : `${achievement.progress.toLocaleString()}/${achievement.goal.toLocaleString()} ${achievement.unit}`}
                  </span>
                </div>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${Math.max(5, ratio * 100)}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </SectionCard>
    </div>
  );
}
