"use client";

import type { Goals } from "@/types/health";

export function OnboardingScreen({
  name,
  goals,
  onNameChange,
  onGoalChange,
  onContinue,
}: {
  name: string;
  goals: Goals;
  onNameChange: (value: string) => void;
  onGoalChange: (metric: keyof Goals, value: number) => void;
  onContinue: () => void;
}) {
  return (
    <div className="onboarding-shell">
      <div className="onboarding-card">
        <div className="eyebrow">ตั้งต้นให้พร้อมใช้งาน</div>
        <h1 className="onboarding-title">ทำให้ Vela กลายเป็นแอปสุขภาพของคุณ</h1>
        <p className="onboarding-subtitle">
          กำหนดชื่อและเป้าหมายก่อน แล้วแอปจะคำนวณคะแนน สรุปผล และ insight ให้ตามพฤติกรรมจริงของคุณ
        </p>

        <label className="field-label">
          ชื่อในแอป
          <input
            className="text-input"
            type="text"
            value={name}
            placeholder="เช่น แพรว"
            onChange={(event) => onNameChange(event.target.value)}
          />
        </label>

        <div className="goal-grid">
          <label className="field-label">
            เป้าก้าว
            <input
              className="text-input"
              type="number"
              inputMode="numeric"
              step={500}
              value={goals.steps}
              onChange={(event) => onGoalChange("steps", Number(event.target.value))}
            />
          </label>
          <label className="field-label">
            เป้าน้ำ
            <input
              className="text-input"
              type="number"
              inputMode="numeric"
              step={1}
              value={goals.water}
              onChange={(event) => onGoalChange("water", Number(event.target.value))}
            />
          </label>
          <label className="field-label">
            เป้านอน
            <input
              className="text-input"
              type="number"
              inputMode="decimal"
              step={0.5}
              value={goals.sleep}
              onChange={(event) => onGoalChange("sleep", Number(event.target.value))}
            />
          </label>
          <label className="field-label">
            เป้าออกกำลัง
            <input
              className="text-input"
              type="number"
              inputMode="numeric"
              step={5}
              value={goals.workout}
              onChange={(event) => onGoalChange("workout", Number(event.target.value))}
            />
          </label>
        </div>

        <div className="bullet-list bullet-list--soft">
          <div>บันทึกย้อนหลังได้</div>
          <div>คะแนนกับ level อิงจากเป้าจริงของคุณ</div>
          <div>มี backup / restore กันข้อมูลหาย</div>
        </div>

        <button type="button" className="primary-btn primary-btn--block" onClick={onContinue}>
          เริ่มใช้งานแอป
        </button>
      </div>
    </div>
  );
}
