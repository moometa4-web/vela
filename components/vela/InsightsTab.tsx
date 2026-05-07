"use client";

import { SectionCard } from "@/components/vela/shared";
import { METRIC_META } from "@/lib/health/constants";
import type { ChartMetric, LifetimeStats, WeeklyPoint } from "@/types/health";

function getChartValue(point: WeeklyPoint, chartMetric: ChartMetric) {
  if (chartMetric === "score") return point.score;
  return point.entry[chartMetric];
}

function getChartAccent(chartMetric: ChartMetric) {
  if (chartMetric === "score") return "var(--orange)";
  return METRIC_META[chartMetric].accent;
}

function getChartLabel(chartMetric: ChartMetric) {
  if (chartMetric === "score") return "คะแนน";
  return METRIC_META[chartMetric].label;
}

export function InsightsTab({
  chartMetric,
  onChartMetricChange,
  weeklyPoints,
  highlights,
  lifetimeStats,
}: {
  chartMetric: ChartMetric;
  onChartMetricChange: (value: ChartMetric) => void;
  weeklyPoints: WeeklyPoint[];
  highlights: Array<{ label: string; value: string; helper: string }>;
  lifetimeStats: LifetimeStats;
}) {
  const chartAccent = getChartAccent(chartMetric);
  const chartValues = weeklyPoints.map((point) => getChartValue(point, chartMetric));
  const chartMax = Math.max(1, ...chartValues);

  return (
    <div className="screen-stack">
      <header className="screen-header">
        <div>
          <div className="eyebrow">มองภาพรวมให้เห็น</div>
          <h1 className="screen-title">สรุปผลและ insight</h1>
          <p className="screen-subtitle">ยิ่งบันทึกต่อเนื่อง แอปจะยิ่งบอกแนวโน้มของคุณได้ชัด</p>
        </div>
      </header>

      <SectionCard
        title="แนวโน้ม 7 วัน"
        subtitle="สลับดูได้ทั้งคะแนนและค่าหลักที่บันทึก"
        action={
          <select
            className="select-input"
            value={chartMetric}
            onChange={(event) => onChartMetricChange(event.target.value as ChartMetric)}
          >
            <option value="score">คะแนนรวม</option>
            <option value="steps">ก้าวเดิน</option>
            <option value="water">น้ำ</option>
            <option value="sleep">การนอน</option>
            <option value="workout">ออกกำลัง</option>
          </select>
        }
      >
        <div className="trend-chart">
          {weeklyPoints.map((point) => {
            const value = getChartValue(point, chartMetric);
            const height = Math.max(8, (value / chartMax) * 100);
            return (
              <div key={point.date} className="trend-col">
                <span>{value > 0 ? value : ""}</span>
                <div
                  className="trend-bar"
                  style={{
                    height: `${height}%`,
                    background: `linear-gradient(180deg, ${chartAccent} 0%, rgba(255,255,255,0.08) 100%)`,
                  }}
                />
                <small>{point.label}</small>
              </div>
            );
          })}
        </div>

        <div className="note-line">
          ตอนนี้กำลังดู <strong>{getChartLabel(chartMetric)}</strong> ในช่วง 7 วันล่าสุด
        </div>
      </SectionCard>

      <SectionCard
        title="สรุปที่อ่านแล้วได้เรื่อง"
        subtitle="เน้นตัวเลขที่ช่วยตัดสินใจว่าจะปรับอะไรต่อ"
      >
        <div className="highlight-grid">
          {highlights.map((item) => (
            <div key={item.label} className="highlight-card">
              <span>{item.label}</span>
              <strong>{item.value}</strong>
              <p>{item.helper}</p>
            </div>
          ))}
        </div>
      </SectionCard>

      <SectionCard
        title="ค่าเฉลี่ยสะสม"
        subtitle="ใช้เป็นภาพรวมระยะยาว ไม่ใช่ตัดสินตัวเองจากวันเดียว"
      >
        <div className="average-grid">
          <div className="average-card">
            <span>ก้าวต่อวัน</span>
            <strong>{lifetimeStats.averageSteps.toLocaleString()}</strong>
            <small>ก้าว</small>
          </div>
          <div className="average-card">
            <span>น้ำต่อวัน</span>
            <strong>{lifetimeStats.averageWater.toFixed(1)}</strong>
            <small>แก้ว</small>
          </div>
          <div className="average-card">
            <span>นอนต่อวัน</span>
            <strong>{lifetimeStats.averageSleep.toFixed(1)}</strong>
            <small>ชั่วโมง</small>
          </div>
          <div className="average-card">
            <span>ออกกำลังต่อวัน</span>
            <strong>{lifetimeStats.averageWorkout}</strong>
            <small>นาที</small>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
