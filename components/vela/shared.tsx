"use client";

import type { ReactNode } from "react";

import { METRIC_META, NAV_ITEMS } from "@/lib/health/constants";
import type { HealthEntry, MetricId, TabId } from "@/types/health";

type IconProps = {
  size?: number;
};

function HomeIcon({ size = 22 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5.5 9.5V20h13V9.5" />
      <path d="M10 20v-5h4v5" />
    </svg>
  );
}

function ProgressIcon({ size = 22 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M4 13a8 8 0 1 1 16 0" />
      <path d="M12 13 16.5 8.5" />
      <circle cx="12" cy="13" r="1.5" fill="currentColor" stroke="none" />
    </svg>
  );
}

function InsightsIcon({ size = 22 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M4 19h16" />
      <path d="M7 16V9" />
      <path d="M12 16V5" />
      <path d="M17 16v-3" />
    </svg>
  );
}

function ProfileIcon({ size = 22 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20c1.8-3.7 5-5.5 8-5.5S18.2 16.3 20 20" />
    </svg>
  );
}

function StepsIcon({ size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <path d="M6.5 11a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Zm9-4a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5ZM12 14.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z" />
    </svg>
  );
}

function WaterIcon({ size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M12 3c2 3.2 6 6.8 6 10.2A6 6 0 0 1 6 13.2C6 9.8 10 6.2 12 3Z" />
    </svg>
  );
}

function SleepIcon({ size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M19 14.5A7.5 7.5 0 0 1 9.5 5 8 8 0 1 0 19 14.5Z" />
    </svg>
  );
}

function WorkoutIcon({ size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M7 7h10" />
      <path d="M7 17h10" />
      <path d="M5 9v6" />
      <path d="M19 9v6" />
      <path d="M9 7v10" />
      <path d="M15 7v10" />
    </svg>
  );
}

function iconForMetric(metric: MetricId) {
  if (metric === "steps") return <StepsIcon />;
  if (metric === "water") return <WaterIcon />;
  if (metric === "sleep") return <SleepIcon />;
  return <WorkoutIcon />;
}

function iconForTab(tabId: TabId) {
  if (tabId === "home") return <HomeIcon />;
  if (tabId === "progress") return <ProgressIcon />;
  if (tabId === "insights") return <InsightsIcon />;
  return <ProfileIcon />;
}

const HEART_PATH =
  "M50 85 l-4-4 C 18 53, 10 40, 10 28 C 10 16, 18 8, 30 8 C 38 8, 45 13, 50 20 C 55 13, 62 8, 70 8 C 82 8, 90 16, 90 28 C 90 40, 82 53, 54 81 l-4 4 z";

const HEART_FACES: Record<HealthEntry["mood"], string> = {
  great:
    '<circle cx="34" cy="38" r="4.5" fill="#FFF" class="pet-eye"/><circle cx="66" cy="38" r="4.5" fill="#FFF" class="pet-eye"/><path d="M 45 47 Q 50 54 55 47" fill="none" stroke="#FFF" stroke-width="3.5" stroke-linecap="round"/>',
  calm:
    '<circle cx="34" cy="38" r="4.5" fill="#FFF" class="pet-eye"/><circle cx="66" cy="38" r="4.5" fill="#FFF" class="pet-eye"/><path d="M 44 49 Q 50 52 56 49" fill="none" stroke="#FFF" stroke-width="3.5" stroke-linecap="round"/>',
  tired:
    '<path d="M 30 38 Q 34 35 38 38" fill="none" stroke="#FFF" stroke-width="3" stroke-linecap="round"/><path d="M 62 38 Q 66 35 70 38" fill="none" stroke="#FFF" stroke-width="3" stroke-linecap="round"/><circle cx="50" cy="48" r="2.5" fill="#FFF"/>',
  stressed:
    '<path d="M 28 32 L 38 36" stroke="#FFF" stroke-width="3" stroke-linecap="round"/><path d="M 72 32 L 62 36" stroke="#FFF" stroke-width="3" stroke-linecap="round"/><circle cx="34" cy="40" r="4" fill="#FFF"/><circle cx="66" cy="40" r="4" fill="#FFF"/><path d="M 45 49 L 55 49" stroke="#FFF" stroke-width="3.5" stroke-linecap="round"/>',
  sad:
    '<circle cx="34" cy="38" r="4.5" fill="#FFF"/><circle cx="66" cy="38" r="4.5" fill="#FFF"/><path d="M 45 52 Q 50 46 55 52" fill="none" stroke="#FFF" stroke-width="3.5" stroke-linecap="round"/>',
};

export function SectionCard({
  title,
  subtitle,
  action,
  children,
  className = "",
}: {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`section-card ${className}`.trim()}>
      {(title || subtitle || action) && (
        <div className="section-header">
          <div>
            {title ? <h3 className="section-title">{title}</h3> : null}
            {subtitle ? <p className="section-subtitle">{subtitle}</p> : null}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function ProgressBar({
  value,
  accent,
}: {
  value: number;
  accent: string;
}) {
  return (
    <div className="progress-track">
      <div
        className="progress-fill"
        style={{
          width: `${Math.max(4, Math.min(100, value * 100))}%`,
          background: accent,
          boxShadow: `0 0 20px ${accent}30`,
        }}
      />
    </div>
  );
}

export function ScoreRing({
  score,
  label,
  helper,
}: {
  score: number;
  label: string;
  helper: string;
}) {
  return (
    <div className="score-ring-wrap">
      <div
        className="score-ring"
        style={{
          background: `conic-gradient(var(--orange) ${score * 3.6}deg, rgba(255,255,255,0.08) 0deg)`,
        }}
      >
        <div className="score-ring-inner">
          <strong>{score}</strong>
          <span>/100</span>
        </div>
      </div>
      <div>
        <div className="eyebrow">{label}</div>
        <div className="hero-value">{helper}</div>
      </div>
    </div>
  );
}

export function HeartHero({
  score,
  mood,
  label,
}: {
  score: number;
  mood: HealthEntry["mood"];
  label: string;
}) {
  const fillPct = Math.min(score / 100, 1);
  const heartFillY = 86 - 86 * fillPct;

  return (
    <div className="heart-hero">
      <div className="pet-heart-container pulse-heart">
        <svg width="170" height="170" viewBox="0 0 100 100" style={{ overflow: "visible" }}>
          <defs>
            <linearGradient id="heartGradMain" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFB347" />
              <stop offset="100%" stopColor="#FF4B00" />
            </linearGradient>
            <filter id="heartGlow" x="-50%" y="-50%" width="200%" height="200%">
              <feDropShadow dx="0" dy="0" stdDeviation="5" floodColor="#FF5722" floodOpacity="0.9" />
            </filter>
            <filter id="heartGlowBg" x="-50%" y="-50%" width="200%" height="200%">
              <feDropShadow dx="0" dy="0" stdDeviation="3" floodColor="#FF5722" floodOpacity="0.3" />
            </filter>
            <clipPath id="progress-clip-main">
              <rect x="-10" y={heartFillY} width="120" height="110" />
            </clipPath>
          </defs>
          <path
            d={HEART_PATH}
            fill="rgba(255,255,255,0.06)"
            stroke="rgba(255,107,0,0.15)"
            strokeWidth="2"
            filter="url(#heartGlowBg)"
          />
          <g filter="url(#heartGlow)">
            <path clipPath="url(#progress-clip-main)" d={HEART_PATH} fill="url(#heartGradMain)" />
          </g>
          <g className="pet-face" dangerouslySetInnerHTML={{ __html: HEART_FACES[mood] }} />
        </svg>
      </div>
      <div className="heart-label">
        <strong>{score}/100</strong>
        <span>{label}</span>
      </div>
    </div>
  );
}

export function StatPill({
  label,
  value,
  accent = "var(--orange)",
}: {
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div className="stat-pill">
      <span>{label}</span>
      <strong style={{ color: accent }}>{value}</strong>
    </div>
  );
}

export function MetricEditor({
  metric,
  value,
  goalValue,
  onChange,
  onAdjust,
}: {
  metric: MetricId;
  value: number;
  goalValue: number;
  onChange: (value: number) => void;
  onAdjust: (delta: number) => void;
}) {
  const meta = METRIC_META[metric];
  const progress = Math.min(1, goalValue ? value / goalValue : 0);
  const waterMl = metric === "water" ? Math.round(value * 250) : null;

  return (
    <div className="m-card">
      <h3 className="mc-title">{meta.label}</h3>
      <div className="mc-icon-row" style={{ color: meta.accent }}>
        {iconForMetric(metric)}
        <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
          <strong style={{ color: "#FFF" }}>{Number.isFinite(value) ? value.toLocaleString() : 0}</strong>
          {waterMl !== null ? (
            <span style={{ color: "rgba(255,255,255,0.65)", fontSize: "0.82rem" }}>({waterMl} ml)</span>
          ) : null}
        </div>
      </div>
      <p className="mc-sub">
        เป้าหมาย {goalValue.toLocaleString()} {meta.unit}
        {metric === "water" ? (
          <>
            <br />
            <span style={{ color: "rgba(255,255,255,0.65)", fontSize: "0.8rem" }}>1 แก้ว = 250 ml</span>
          </>
        ) : null}
      </p>

      <div className="metric-input-wrap">
        <input
          className="metric-inline-input"
          type="number"
          inputMode={metric === "sleep" ? "decimal" : "numeric"}
          min={0}
          step={meta.inputStep}
          value={Number.isFinite(value) ? value : 0}
          onChange={(event) => onChange(Number(event.target.value))}
        />
        <span>{meta.unit}</span>
      </div>

      <div className="mc-bar-bg" style={{ marginTop: 12 }}>
        <div
          className="mc-bar-fill"
          style={{
            background: meta.accent,
            width: `${Math.max(4, Math.min(100, progress * 100))}%`,
          }}
        />
      </div>

      <div className="mc-act-row">
        {meta.quickActions.map((delta) => (
          <button
            key={`${metric}-${delta}`}
            className="act-btn"
            type="button"
            onClick={() => onAdjust(delta)}
          >
            {delta > 0 ? `+${delta}` : delta}
          </button>
        ))}
      </div>
    </div>
  );
}

export function BottomNav({
  activeTab,
  onChange,
}: {
  activeTab: TabId;
  onChange: (tabId: TabId) => void;
}) {
  return (
    <div className="bottom-nav">
      {NAV_ITEMS.map((item) => (
        <button
          key={item.id}
          type="button"
          className={`nav-ico${activeTab === item.id ? " on" : ""}`}
          onClick={() => onChange(item.id)}
        >
          {iconForTab(item.id)}
          <span>{item.label}</span>
        </button>
      ))}
    </div>
  );
}
