"use client";

import type { RefObject } from "react";

import { SectionCard, StatPill } from "@/components/vela/shared";
import { getActivityFactor, getBmr, getBmrFormula, normalizeEnergyProfile } from "@/lib/health/logic";
import type { ActivityLevel, EnergyProfile, EnergySex, Goals, ProfileSettings } from "@/types/health";

const SEX_LABELS: Record<EnergySex, string> = {
  unspecified: "ไม่ระบุ",
  female: "หญิง",
  male: "ชาย",
};

const ACTIVITY_LABELS: Record<ActivityLevel, string> = {
  sedentary: "นั่งทำงานเป็นหลัก",
  light: "ขยับเบา ๆ",
  moderate: "ออกกำลังปานกลาง",
  active: "แอคทีฟมาก",
  very_active: "หนักมาก/นักกีฬา",
};

export function ProfileTab({
  profile,
  playerCode,
  copyLabel,
  dataMessage,
  importInputRef,
  onNameChange,
  onGoalChange,
  onEnergyChange,
  onCopyCode,
  onExport,
  onImportClick,
  onImportFile,
  onReset,
}: {
  profile: ProfileSettings;
  playerCode: string;
  copyLabel: string;
  dataMessage: string;
  importInputRef: RefObject<HTMLInputElement | null>;
  onNameChange: (value: string) => void;
  onGoalChange: (metric: keyof Goals, value: number) => void;
  onEnergyChange: <K extends keyof EnergyProfile>(key: K, value: EnergyProfile[K]) => void;
  onCopyCode: () => void;
  onExport: () => void;
  onImportClick: () => void;
  onImportFile: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onReset: () => void;
}) {
  const energyProfile = normalizeEnergyProfile(profile.energy);
  const bmr = getBmr(energyProfile);
  const tdee = Math.round(bmr * getActivityFactor(energyProfile.activityLevel));
  const bmrFormula = getBmrFormula(energyProfile);

  return (
    <div className="screen-stack">
      <header className="screen-header">
        <div>
          <div className="eyebrow">ตั้งค่าหลักของแอป</div>
          <h1 className="screen-title">โปรไฟล์และระบบข้อมูล</h1>
          <p className="screen-subtitle">แก้ชื่อ ปรับเป้าหมาย และดูแลข้อมูลให้พร้อมใช้งานทุกวัน</p>
        </div>
      </header>

      <SectionCard className="hero-card">
        <div className="profile-hero">
          <div>
            <div className="eyebrow">รหัสประจำตัว</div>
            <div className="hero-total hero-total--small">{playerCode}</div>
            <p className="screen-subtitle">เก็บไว้ใช้กับ backup หรือระบบ sync ในอนาคต</p>
          </div>
          <button type="button" className="primary-btn" onClick={onCopyCode}>
            {copyLabel}
          </button>
        </div>
      </SectionCard>

      <SectionCard
        title="ข้อมูลส่วนตัว"
        subtitle="ชื่อที่จะแสดงในหน้าแอป"
      >
        <label className="field-label">
          ชื่อเรียกในแอป
          <input
            className="text-input"
            type="text"
            value={profile.name}
            placeholder="เช่น มายด์"
            onChange={(event) => onNameChange(event.target.value)}
          />
        </label>
      </SectionCard>

      <SectionCard
        title="ตั้งเป้าหมายส่วนตัว"
        subtitle="ตรงนี้สำคัญมาก เพราะคะแนนและ insight จะอิงตามเป้าหมายของคุณ"
      >
        <div className="goal-grid">
          <label className="field-label">
            ก้าวต่อวัน
            <input
              className="text-input"
              type="number"
              inputMode="numeric"
              min={1000}
              max={50000}
              step={500}
              value={profile.goals.steps}
              onChange={(event) => onGoalChange("steps", Number(event.target.value))}
            />
          </label>
          <label className="field-label">
            น้ำต่อวัน
            <input
              className="text-input"
              type="number"
              inputMode="numeric"
              min={1}
              max={20}
              step={1}
              value={profile.goals.water}
              onChange={(event) => onGoalChange("water", Number(event.target.value))}
            />
            <span style={{ color: "rgba(255,255,255,0.65)", fontSize: "0.8rem" }}>1 แก้ว = 250 ml</span>
          </label>
          <label className="field-label">
            นอนต่อวัน
            <input
              className="text-input"
              type="number"
              inputMode="decimal"
              min={1}
              max={16}
              step={0.5}
              value={profile.goals.sleep}
              onChange={(event) => onGoalChange("sleep", Number(event.target.value))}
            />
          </label>
          <label className="field-label">
            ออกกำลังต่อวัน
            <input
              className="text-input"
              type="number"
              inputMode="numeric"
              min={5}
              max={300}
              step={5}
              value={profile.goals.workout}
              onChange={(event) => onGoalChange("workout", Number(event.target.value))}
            />
          </label>
        </div>
      </SectionCard>

      <SectionCard
        title="พลังงาน & TDEE"
        subtitle="กรอกข้อมูลพื้นฐานเพื่อดู BMR และพลังงานที่ใช้ต่อวันแบบประมาณการ"
      >
        <div className="stat-grid stat-grid--compact">
          <StatPill label="BMR" value={`${bmr.toLocaleString()} kcal`} accent="var(--orange)" />
          <StatPill label="TDEE" value={`${tdee.toLocaleString()} kcal`} accent="var(--mint)" />
          <StatPill label="สูตร" value={bmrFormula} accent="var(--sky)" />
        </div>

        <div className="goal-grid" style={{ marginTop: 16 }}>
          <label className="field-label">
            อายุ
            <input
              className="text-input"
              type="number"
              inputMode="numeric"
              min={13}
              max={100}
              step={1}
              value={energyProfile.age}
              onChange={(event) => onEnergyChange("age", Number(event.target.value))}
            />
          </label>
          <label className="field-label">
            น้ำหนัก (กก.)
            <input
              className="text-input"
              type="number"
              inputMode="decimal"
              min={30}
              max={250}
              step={1}
              value={energyProfile.weightKg}
              onChange={(event) => onEnergyChange("weightKg", Number(event.target.value))}
            />
          </label>
          <label className="field-label">
            Body fat % (ถ้ามี)
            <input
              className="text-input"
              type="number"
              inputMode="decimal"
              min={3}
              max={70}
              step={0.1}
              value={energyProfile.bodyFatPercent ?? ""}
              placeholder="ไม่บังคับ"
              onChange={(event) =>
                onEnergyChange("bodyFatPercent", event.target.value ? Number(event.target.value) : null)
              }
            />
          </label>
          <label className="field-label">
            ส่วนสูง (ซม.)
            <input
              className="text-input"
              type="number"
              inputMode="numeric"
              min={100}
              max={230}
              step={1}
              value={energyProfile.heightCm}
              onChange={(event) => onEnergyChange("heightCm", Number(event.target.value))}
            />
          </label>
          <label className="field-label">
            เพศ
            <select
              className="text-input"
              value={energyProfile.sex}
              onChange={(event) => onEnergyChange("sex", event.target.value as EnergySex)}
            >
              {(Object.keys(SEX_LABELS) as EnergySex[]).map((sex) => (
                <option key={sex} value={sex}>
                  {SEX_LABELS[sex]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div style={{ marginTop: 16 }}>
          <div className="field-label" style={{ marginBottom: 10 }}>
            ระดับกิจกรรม
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            {(Object.keys(ACTIVITY_LABELS) as ActivityLevel[]).map((level) => (
              <button
                key={level}
                type="button"
                className={energyProfile.activityLevel === level ? "primary-btn" : "ghost-btn"}
                onClick={() => onEnergyChange("activityLevel", level)}
                style={{ flex: "1 1 180px" }}
              >
                {ACTIVITY_LABELS[level]}
              </button>
            ))}
          </div>
        </div>

        <div className="message-line" style={{ marginTop: 16 }}>
          ค่า TDEE นี้เป็นการประมาณจากข้อมูลโปรไฟล์และระดับกิจกรรม ยังไม่รวมข้อมูลออกกำลังจริงจากอุปกรณ์สุขภาพ
        </div>
      </SectionCard>

      <SectionCard
        title="ดูแลข้อมูล"
        subtitle="สำรองข้อมูลไว้ได้ และล้างข้อมูลเริ่มใหม่เมื่อจำเป็น"
      >
        <div className="action-row">
          <button type="button" className="primary-btn" onClick={onExport}>
            Export Backup
          </button>
          <button type="button" className="ghost-btn ghost-btn--wide" onClick={onImportClick}>
            Import Backup
          </button>
          <button type="button" className="danger-btn" onClick={onReset}>
            รีเซ็ตข้อมูล
          </button>
        </div>

        <input
          ref={importInputRef}
          type="file"
          accept="application/json"
          onChange={onImportFile}
          style={{ display: "none" }}
        />

        <div className="message-line">{dataMessage || "ข้อมูลจะเซฟในเครื่องนี้อัตโนมัติ"}</div>
      </SectionCard>

      <SectionCard
        title="สิ่งที่มีพร้อมสำหรับเป็นแอป"
        subtitle="พื้นฐานที่ทำไว้ตอนนี้เพื่อให้ต่อยอดได้จริง"
      >
        <div className="bullet-list">
          <div>บันทึกย้อนหลังได้ ไม่ล็อกแค่วันนี้</div>
          <div>ตั้งเป้าหมายเองได้</div>
          <div>มี onboarding, backup, import, reset</div>
          <div>มีโครงสร้างแยกส่วน พร้อมต่อ backend/sync ภายหลัง</div>
        </div>
      </SectionCard>
    </div>
  );
}
