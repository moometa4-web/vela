import { headers } from "next/headers";
import { getAdminConfig, getAdminRequestAccess, isAdminSignedIn } from "./adminAuth";
import {
  fetchAdminDashboardData,
  type AdminActivityItem,
  type AdminDashboardFilters,
  type AdminRiskLevel,
  type AdminSyncStatus,
  type AdminSupportMessage,
  type AdminUserRow,
} from "./adminData";

export const revalidate = 0;

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
type PillTone = "orange" | "green" | "muted" | "red" | "blue";
type AdminSection = "overview" | "support" | "users" | "premium" | "activity";

const STATUS_OPTIONS: Array<{ value: NonNullable<AdminDashboardFilters["status"]>; label: string }> = [
  { value: "all", label: "ทุกสถานะ" },
  { value: "premium", label: "Premium" },
  { value: "trial", label: "Trial" },
  { value: "free", label: "Free" },
  { value: "attention", label: "ต้องตรวจ" },
];

const SYNC_OPTIONS: Array<{ value: NonNullable<AdminDashboardFilters["sync"]>; label: string }> = [
  { value: "all", label: "ทุกการซิงก์" },
  { value: "today", label: "ซิงก์วันนี้" },
  { value: "recent", label: "ซิงก์ใน 7 วัน" },
  { value: "stale", label: "ไม่ได้ซิงก์เกิน 7 วัน" },
  { value: "never", label: "ไม่เคยซิงก์" },
];
const ADMIN_SECTIONS: Array<{ value: AdminSection; label: string; helper: string }> = [
  { value: "overview", label: "ภาพรวม", helper: "ตัวเลขหลักและความเสี่ยง" },
  { value: "support", label: "Inbox", helper: "แชทและคำตอบผู้ใช้" },
  { value: "users", label: "ผู้ใช้", helper: "ค้นหา จัดการบัญชี" },
  { value: "premium", label: "Premium", helper: "สมาชิกและสิทธิ์" },
  { value: "activity", label: "Activity", helper: "เหตุการณ์ล่าสุด" },
];

function textParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

function enumParam<T extends string>(
  value: string | string[] | undefined,
  allowed: readonly T[],
  fallback: T,
): T {
  const text = textParam(value);
  return allowed.includes(text as T) ? (text as T) : fallback;
}

function formatDateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "ยังไม่มี";
  return date.toLocaleString("th-TH", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function riskLabel(level: AdminRiskLevel): string {
  if (level === "attention") return "ต้องตรวจ";
  if (level === "watch") return "เฝ้าดู";
  return "ปกติ";
}

function riskTone(level: AdminRiskLevel): PillTone {
  if (level === "attention") return "red";
  if (level === "watch") return "orange";
  return "green";
}

function syncLabel(status: AdminSyncStatus): string {
  if (status === "today") return "ซิงก์วันนี้";
  if (status === "recent") return "ซิงก์ล่าสุด";
  if (status === "stale") return "ซิงก์เก่า";
  return "ยังไม่ซิงก์";
}

function syncTone(status: AdminSyncStatus): PillTone {
  if (status === "today") return "green";
  if (status === "recent") return "blue";
  if (status === "stale") return "orange";
  return "red";
}

function Card({
  label,
  value,
  helper,
  tone = "orange",
}: {
  label: string;
  value: string | number;
  helper: string;
  tone?: PillTone;
}) {
  const glow =
    tone === "red"
      ? "rgba(255,70,70,0.14)"
      : tone === "green"
        ? "rgba(74,222,128,0.11)"
        : tone === "blue"
          ? "rgba(56,189,248,0.11)"
          : "rgba(255,107,0,0.08)";

  return (
    <div style={{
      background: `linear-gradient(180deg, ${glow}, rgba(255,255,255,0.035))`,
      border: "1px solid rgba(255,255,255,0.07)",
      borderRadius: "18px",
      padding: "20px",
    }}>
      <div style={{ color: "#8c8c92", fontSize: "0.74rem", fontWeight: 800, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 8 }}>
        {label}
      </div>
      <div style={{ color: "#fff", fontSize: "2rem", fontWeight: 950, lineHeight: 1 }}>
        {value}
      </div>
      <div style={{ color: "#8c8c92", fontSize: "0.78rem", lineHeight: 1.5, marginTop: 10 }}>
        {helper}
      </div>
    </div>
  );
}

function Pill({ value, tone = "muted" }: { value: string; tone?: PillTone }) {
  const palette: Record<PillTone, { color: string; background: string; border: string }> = {
    green: { color: "#4ade80", background: "rgba(74,222,128,0.11)", border: "rgba(74,222,128,0.2)" },
    orange: { color: "#FFB347", background: "rgba(255,107,0,0.12)", border: "rgba(255,107,0,0.18)" },
    red: { color: "#ff8585", background: "rgba(255,70,70,0.13)", border: "rgba(255,70,70,0.22)" },
    blue: { color: "#7dd3fc", background: "rgba(56,189,248,0.11)", border: "rgba(56,189,248,0.18)" },
    muted: { color: "#a1a1aa", background: "rgba(255,255,255,0.06)", border: "rgba(255,255,255,0.07)" },
  };
  const color = palette[tone];

  return (
    <span style={{
      display: "inline-flex",
      width: "fit-content",
      color: color.color,
      background: color.background,
      border: `1px solid ${color.border}`,
      borderRadius: 999,
      padding: "5px 9px",
      fontSize: "0.72rem",
      fontWeight: 850,
      whiteSpace: "nowrap",
    }}>
      {value}
    </span>
  );
}

function MiniStat({ label, value }: { label: string; value: string | number }) {
  return (
    <div style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.06)", borderRadius: 14, padding: 12 }}>
      <div style={{ color: "#77777f", fontSize: "0.68rem", fontWeight: 850, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 5 }}>
        {label}
      </div>
      <div style={{ color: "#fff", fontSize: "0.82rem", lineHeight: 1.5, fontWeight: 750 }}>
        {value}
      </div>
    </div>
  );
}

function ExportForm({
  query,
  status,
  sync,
}: {
  query: string;
  status: NonNullable<AdminDashboardFilters["status"]>;
  sync: NonNullable<AdminDashboardFilters["sync"]>;
}) {
  return (
    <form method="post" action="/admin/export">
      <input type="hidden" name="q" value={query} />
      <input type="hidden" name="status" value={status} />
      <input type="hidden" name="sync" value={sync} />
      <button
        type="submit"
        style={{
          border: "1px solid rgba(255,107,0,0.32)",
          background: "rgba(255,107,0,0.12)",
          color: "#FFB347",
          borderRadius: 999,
          padding: "10px 14px",
          fontWeight: 900,
          cursor: "pointer",
          whiteSpace: "nowrap",
        }}
      >
        Export CSV
      </button>
    </form>
  );
}

function LoginPanel({ hasError }: { hasError: boolean }) {
  return (
    <section style={{
      maxWidth: 460,
      margin: "56px auto",
      background: "linear-gradient(180deg, rgba(255,107,0,0.12), rgba(26,26,28,1) 38%)",
      border: "1px solid rgba(255,107,0,0.16)",
      borderRadius: 26,
      padding: 28,
      boxShadow: "0 24px 80px rgba(0,0,0,0.32)",
    }}>
      <div style={{ color: "#FFB347", fontSize: "0.74rem", fontWeight: 900, letterSpacing: "0.12em", textTransform: "uppercase", marginBottom: 10 }}>
        Admin Login
      </div>
      <h2 style={{ fontSize: "1.9rem", margin: "0 0 10px", fontWeight: 950 }}>เข้าสู่หลังบ้าน Vela</h2>
      <p style={{ color: "#a1a1aa", lineHeight: 1.7, margin: "0 0 22px", fontSize: "0.92rem" }}>
        พื้นที่นี้ใช้ดูข้อมูลผู้ใช้งานที่ซิงก์ออนไลน์ ต้องใส่บัญชีแอดมินและรหัสผ่านก่อนเข้าใช้งาน
      </p>
      <form method="post" action="/admin/login" style={{ display: "grid", gap: 12 }}>
        <input
          name="actor"
          type="text"
          required
          autoComplete="username"
          placeholder="บัญชีแอดมิน"
          style={{
            width: "100%",
            border: "1px solid rgba(255,255,255,0.1)",
            background: "rgba(255,255,255,0.06)",
            borderRadius: 14,
            color: "#fff",
            padding: "14px 15px",
            font: "inherit",
            outline: "none",
          }}
        />
        <input
          name="password"
          type="password"
          required
          autoComplete="current-password"
          placeholder="รหัสแอดมิน"
          style={{
            width: "100%",
            border: "1px solid rgba(255,255,255,0.1)",
            background: "rgba(255,255,255,0.06)",
            borderRadius: 14,
            color: "#fff",
            padding: "14px 15px",
            font: "inherit",
            outline: "none",
          }}
        />
        {hasError ? (
          <div style={{ color: "#ff7a7a", fontSize: "0.82rem", fontWeight: 700 }}>
            บัญชีหรือรหัสแอดมินไม่ถูกต้อง ลองใหม่อีกครั้ง
          </div>
        ) : null}
        <button
          type="submit"
          style={{
            border: 0,
            borderRadius: 999,
            background: "linear-gradient(135deg, #FF6B00, #FFB347)",
            color: "#fff",
            padding: "13px 18px",
            fontWeight: 900,
            cursor: "pointer",
          }}
        >
          เข้าดูแดชบอร์ด
        </button>
      </form>
    </section>
  );
}

function AccessDeniedPanel({ reason }: { reason: string }) {
  return (
    <section style={{
      background: "rgba(255,60,60,0.09)",
      border: "1px solid rgba(255,60,60,0.24)",
      borderRadius: 20,
      padding: 22,
      color: "#ffb4b4",
    }}>
      <Pill value="Access denied" tone="red" />
      <h2 style={{ margin: "12px 0 8px", color: "#fff" }}>เครื่องนี้ยังไม่ได้รับสิทธิ์เข้าแอดมิน</h2>
      <p style={{ margin: 0, lineHeight: 1.7 }}>
        {reason || "IP นี้ไม่ได้อยู่ในรายการที่อนุญาตให้เข้าแอดมิน"}
      </p>
    </section>
  );
}

function SetupPanel({ missing }: { missing: string[] }) {
  return (
    <section style={{
      background: "rgba(255,60,60,0.09)",
      border: "1px solid rgba(255,60,60,0.24)",
      borderRadius: 20,
      padding: 22,
      color: "#ff9a9a",
    }}>
      <h2 style={{ margin: "0 0 8px", color: "#fff" }}>ยังตั้งค่าหลังบ้านไม่ครบ</h2>
      <p style={{ margin: "0 0 12px", lineHeight: 1.6 }}>
        เพิ่มค่าต่อไปนี้ใน <code>.env.local</code> แล้ว restart server ก่อนใช้งานแอดมิน
      </p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {missing.map((item) => <Pill key={item} value={item} tone="orange" />)}
      </div>
    </section>
  );
}

function SelectControl({
  label,
  name,
  defaultValue,
  options,
}: {
  label: string;
  name: string;
  defaultValue: string;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <label style={{ display: "grid", gap: 6, minWidth: 150 }}>
      <span style={{ color: "#77777f", fontSize: "0.68rem", fontWeight: 850, letterSpacing: "0.07em", textTransform: "uppercase" }}>
        {label}
      </span>
      <select
        name={name}
        defaultValue={defaultValue}
        style={{
          border: "1px solid rgba(255,255,255,0.08)",
          background: "#141416",
          color: "#fff",
          borderRadius: 13,
          padding: "11px 12px",
          font: "inherit",
          outline: "none",
        }}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </label>
  );
}

function FilterBar({
  query,
  status,
  sync,
  section,
}: {
  query: string;
  status: NonNullable<AdminDashboardFilters["status"]>;
  sync: NonNullable<AdminDashboardFilters["sync"]>;
  section: AdminSection;
}) {
  return (
    <form method="get" action="/admin" style={{
      display: "grid",
      gridTemplateColumns: "minmax(220px, 1fr) repeat(2, minmax(150px, 190px)) auto auto",
      gap: 10,
      marginBottom: 18,
      background: "rgba(255,255,255,0.035)",
      border: "1px solid rgba(255,255,255,0.06)",
      borderRadius: 18,
      padding: 12,
      overflowX: "auto",
    }}>
      <input type="hidden" name="section" value={section} />
      <label style={{ display: "grid", gap: 6, minWidth: 220 }}>
        <span style={{ color: "#77777f", fontSize: "0.68rem", fontWeight: 850, letterSpacing: "0.07em", textTransform: "uppercase" }}>
          Search
        </span>
        <input
          name="q"
          defaultValue={query}
          placeholder="ค้นหาชื่อ อีเมล รหัส Vela หรือ user id"
          style={{
            width: "100%",
            minWidth: 0,
            border: "1px solid rgba(255,255,255,0.08)",
            background: "#141416",
            borderRadius: 13,
            color: "#fff",
            padding: "11px 12px",
            font: "inherit",
            outline: "none",
          }}
        />
      </label>
      <SelectControl label="Status" name="status" defaultValue={status} options={STATUS_OPTIONS} />
      <SelectControl label="Sync" name="sync" defaultValue={sync} options={SYNC_OPTIONS} />
      <button type="submit" style={{
        alignSelf: "end",
        border: 0,
        background: "#FF6B00",
        color: "#fff",
        borderRadius: 999,
        padding: "12px 16px",
        fontWeight: 900,
        cursor: "pointer",
        whiteSpace: "nowrap",
      }}>
        กรองข้อมูล
      </button>
      <a href={adminSectionHref(section, "", "all", "all")} style={{
        alignSelf: "end",
        border: "1px solid rgba(255,255,255,0.1)",
        background: "rgba(255,255,255,0.04)",
        color: "#d4d4d8",
        borderRadius: 999,
        padding: "11px 14px",
        fontWeight: 850,
        textDecoration: "none",
        whiteSpace: "nowrap",
      }}>
        ล้าง
      </a>
    </form>
  );
}

function adminSectionHref(section: AdminSection, query: string, status: string, sync: string): string {
  const params = new URLSearchParams();
  params.set("section", section);
  if (query) params.set("q", query);
  if (status && status !== "all") params.set("status", status);
  if (sync && sync !== "all") params.set("sync", sync);
  const qs = params.toString();
  return qs ? `/admin?${qs}` : "/admin";
}

function SectionNav({
  active,
  query,
  status,
  sync,
  supportOpen,
}: {
  active: AdminSection;
  query: string;
  status: NonNullable<AdminDashboardFilters["status"]>;
  sync: NonNullable<AdminDashboardFilters["sync"]>;
  supportOpen: number;
}) {
  return (
    <nav style={{
      display: "grid",
      gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
      gap: 10,
      marginBottom: 18,
    }}>
      {ADMIN_SECTIONS.map((item) => {
        const selected = item.value === active;
        return (
          <a
            key={item.value}
            href={adminSectionHref(item.value, query, status, sync)}
            style={{
              textDecoration: "none",
              border: selected ? "1px solid rgba(255,107,0,0.42)" : "1px solid rgba(255,255,255,0.07)",
              background: selected ? "rgba(255,107,0,0.14)" : "rgba(255,255,255,0.035)",
              borderRadius: 16,
              padding: "13px 14px",
              color: selected ? "#fff" : "#d4d4d8",
              display: "grid",
              gap: 4,
            }}
          >
            <span style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontWeight: 950, fontSize: "0.9rem" }}>
              {item.label}
              {item.value === "support" && supportOpen > 0 ? <Pill value={String(supportOpen)} tone="orange" /> : null}
            </span>
            <small style={{ color: "#8c8c92", fontSize: "0.72rem", lineHeight: 1.35 }}>{item.helper}</small>
          </a>
        );
      })}
    </nav>
  );
}

function SecurityPanel() {
  return (
    <section style={{
      display: "grid",
      gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
      gap: 12,
      marginBottom: 18,
    }}>
      <div style={{ background: "rgba(74,222,128,0.08)", border: "1px solid rgba(74,222,128,0.14)", borderRadius: 18, padding: 16 }}>
        <Pill value="Owner access" tone="green" />
        <h3 style={{ margin: "10px 0 6px", fontSize: "1rem" }}>สิทธิ์แอดมินแบบจำกัดจุดเข้า</h3>
        <p style={{ margin: 0, color: "#a1a1aa", lineHeight: 1.6, fontSize: "0.82rem" }}>
          ต้องล็อกอินก่อนเข้าหลังบ้าน และ session หมดอายุอัตโนมัติใน 8 ชั่วโมง
        </p>
      </div>
      <div style={{ background: "rgba(56,189,248,0.07)", border: "1px solid rgba(56,189,248,0.13)", borderRadius: 18, padding: 16 }}>
        <Pill value="Server only" tone="blue" />
        <h3 style={{ margin: "10px 0 6px", fontSize: "1rem" }}>Service key ไม่ติดไปกับแอป</h3>
        <p style={{ margin: 0, color: "#a1a1aa", lineHeight: 1.6, fontSize: "0.82rem" }}>
          หน้านี้ทำงานบนเว็บเซิร์ฟเวอร์เท่านั้น ไม่ export เข้า iPhone/iPad bundle
        </p>
      </div>
      <div style={{ background: "rgba(255,107,0,0.08)", border: "1px solid rgba(255,107,0,0.16)", borderRadius: 18, padding: 16 }}>
        <Pill value="Safe mode" tone="orange" />
        <h3 style={{ margin: "10px 0 6px", fontSize: "1rem" }}>ยังไม่เปิดลบ/แก้ข้อมูลตรง</h3>
        <p style={{ margin: 0, color: "#a1a1aa", lineHeight: 1.6, fontSize: "0.82rem" }}>
          ดูข้อมูลและ export ได้ก่อน ส่วนปุ่มแก้ไขผู้ใช้ควรเพิ่มหลังมี audit การกระทำของแอดมิน
        </p>
      </div>
    </section>
  );
}

function ActivityFeed({ items }: { items: AdminActivityItem[] }) {
  return (
    <section style={{
      background: "#1a1a1c",
      border: "1px solid rgba(255,255,255,0.06)",
      borderRadius: 20,
      padding: 18,
      marginBottom: 18,
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "baseline", marginBottom: 14 }}>
        <div>
          <div style={{ color: "#FFB347", fontSize: "0.72rem", fontWeight: 900, letterSpacing: "0.11em", textTransform: "uppercase" }}>
            Activity
          </div>
          <h3 style={{ margin: "4px 0 0", fontSize: "1.16rem" }}>เหตุการณ์ล่าสุดจากระบบ</h3>
        </div>
        <Pill value={`${items.length} รายการ`} tone="muted" />
      </div>
      <div style={{ display: "grid", gap: 10 }}>
        {items.slice(0, 12).map((item) => (
          <div key={item.id} style={{
            display: "grid",
            gridTemplateColumns: "auto 1fr auto",
            alignItems: "center",
            gap: 10,
            background: "rgba(255,255,255,0.035)",
            border: "1px solid rgba(255,255,255,0.05)",
            borderRadius: 14,
            padding: 11,
          }}>
            <Pill value={item.type} tone={item.tone} />
            <div style={{ minWidth: 0 }}>
              <div style={{ color: "#fff", fontSize: "0.84rem", fontWeight: 850, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {item.userLabel}
              </div>
              <div style={{ color: "#9ca3af", fontSize: "0.78rem", lineHeight: 1.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {item.description}
              </div>
            </div>
            <div style={{ color: "#77777f", fontSize: "0.72rem", whiteSpace: "nowrap" }}>
              {formatDateTime(item.createdAt)}
            </div>
          </div>
        ))}
        {items.length === 0 ? (
          <div style={{ color: "#77777f", textAlign: "center", padding: 20 }}>
            ยังไม่มี activity จากตารางที่รองรับ
          </div>
        ) : null}
      </div>
    </section>
  );
}

function SupportInbox({ messages }: { messages: AdminSupportMessage[] }) {
  const latest = messages;
  const categoryCounts = messages.reduce<Record<string, number>>((acc, message) => {
    acc[message.category] = (acc[message.category] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <section style={{
      background: "#1a1a1c",
      border: "1px solid rgba(255,107,0,0.14)",
      borderRadius: 20,
      padding: 18,
      marginBottom: 18,
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "baseline", marginBottom: 14 }}>
        <div>
          <div style={{ color: "#FFB347", fontSize: "0.72rem", fontWeight: 900, letterSpacing: "0.11em", textTransform: "uppercase" }}>
            Inbox
          </div>
          <h3 style={{ margin: "4px 0 0", fontSize: "1.16rem" }}>ข้อความจากผู้ใช้</h3>
        </div>
        <Pill value={`${messages.filter((message) => message.status === "open").length} เปิดอยู่`} tone={messages.length ? "orange" : "muted"} />
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
        {Object.entries(categoryCounts).map(([category, count]) => (
          <Pill key={category} value={`${category} ${count}`} tone={category === "billing" ? "green" : category === "login" ? "blue" : "muted"} />
        ))}
      </div>

      {latest.length === 0 ? (
        <div style={{ color: "#77777f", padding: 18, textAlign: "center", border: "1px dashed rgba(255,255,255,0.09)", borderRadius: 16 }}>
          ยังไม่มีข้อความติดต่อแอดมิน
        </div>
      ) : (
        <div style={{ display: "grid", gap: 10 }}>
          {latest.map((message) => (
            <div key={message.id} style={{
              background: "rgba(255,255,255,0.035)",
              border: "1px solid rgba(255,255,255,0.05)",
              borderRadius: 14,
              padding: 13,
              display: "grid",
              gap: 8,
            }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <Pill value={message.category} tone="orange" />
                  <strong style={{ color: "#fff", fontSize: "0.9rem" }}>
                    {message.displayName || message.email || message.playerCode || "ผู้ใช้"}
                  </strong>
                  {message.playerCode ? <span style={{ color: "#77777f", fontSize: "0.74rem" }}>{message.playerCode}</span> : null}
                </div>
                <span style={{ color: "#77777f", fontSize: "0.72rem" }}>{formatDateTime(message.createdAt)}</span>
              </div>
              <p style={{ color: "#d4d4d8", margin: 0, lineHeight: 1.65, fontSize: "0.84rem", whiteSpace: "pre-wrap" }}>
                {message.message}
              </p>
              {message.replies.length > 0 ? (
                <div style={{ display: "grid", gap: 6 }}>
                  {message.replies.slice(0, 3).map((reply) => (
                    <div key={reply.id} style={{
                      background: "rgba(74,222,128,0.07)",
                      border: "1px solid rgba(74,222,128,0.14)",
                      borderRadius: 12,
                      padding: 10,
                    }}>
                      <div style={{ color: "#4ade80", fontSize: "0.72rem", fontWeight: 850, marginBottom: 4 }}>
                        ตอบแล้ว · {formatDateTime(reply.createdAt)}
                      </div>
                      <div style={{ color: "#d4d4d8", fontSize: "0.8rem", lineHeight: 1.6, whiteSpace: "pre-wrap" }}>
                        {reply.reply}
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
              <form method="post" action="/admin/support/reply" style={{ display: "grid", gap: 8 }}>
                <input type="hidden" name="supportId" value={message.id} />
                <input type="hidden" name="userId" value={message.userId} />
                <input type="hidden" name="playerCode" value={message.playerCode} />
                <input type="hidden" name="email" value={message.email} />
                <input type="hidden" name="displayName" value={message.displayName} />
                <input type="hidden" name="message" value={message.message} />
                <textarea
                  name="reply"
                  rows={2}
                  placeholder="ตอบกลับผู้ใช้นี้..."
                  style={{
                    width: "100%",
                    minHeight: 72,
                    resize: "vertical",
                    background: "rgba(0,0,0,0.22)",
                    border: "1px solid rgba(255,255,255,0.1)",
                    borderRadius: 12,
                    color: "#fff",
                    padding: 10,
                    font: "inherit",
                    fontSize: "0.82rem",
                    outline: "none",
                  }}
                />
                <button type="submit" style={{
                  justifySelf: "start",
                  border: "none",
                  background: "#FF6B00",
                  color: "#fff",
                  borderRadius: 999,
                  padding: "9px 13px",
                  fontWeight: 900,
                  cursor: "pointer",
                }}>
                  ตอบกลับ
                </button>
              </form>
              <div style={{ color: "#77777f", fontSize: "0.72rem", display: "flex", gap: 10, flexWrap: "wrap" }}>
                {message.email ? <span>{message.email}</span> : null}
                <span>{message.source === "audit_fallback" ? "audit fallback" : "support table"}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function UserDetails({ user }: { user: AdminUserRow }) {
  return (
    <details style={{ marginTop: 12 }}>
      <summary style={{ cursor: "pointer", color: "#FFB347", fontSize: "0.78rem", fontWeight: 850 }}>
        ดูข้อมูลละเอียด
      </summary>
      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
        gap: 10,
        marginTop: 12,
      }}>
        <MiniStat label="User ID" value={user.id} />
        <MiniStat label="เป้าหมายรายวัน" value={user.goals} />
        <MiniStat label="TDEE" value={user.knownTdee} />
        <MiniStat label="Health Sync" value={user.healthSync} />
        <MiniStat label="วันล่าสุดที่มีบันทึก" value={user.latestEntryDate || "ยังไม่มี"} />
        <MiniStat label="แหล่งสมาชิก" value={user.subscriptionSource} />
      </div>
      <pre style={{
        marginTop: 12,
        maxHeight: 220,
        overflow: "auto",
        whiteSpace: "pre-wrap",
        wordBreak: "break-word",
        background: "rgba(0,0,0,0.24)",
        border: "1px solid rgba(255,255,255,0.06)",
        borderRadius: 14,
        padding: 12,
        color: "#c7c7ce",
        fontSize: "0.72rem",
        lineHeight: 1.55,
      }}>
        {JSON.stringify(user.rawSummary, null, 2)}
      </pre>
    </details>
  );
}

function ActionBanner({ notice, error }: { notice: string; error: string }) {
  if (!notice && !error) return null;

  return (
    <div style={{
      background: error ? "rgba(255,70,70,0.1)" : "rgba(74,222,128,0.1)",
      border: error ? "1px solid rgba(255,70,70,0.22)" : "1px solid rgba(74,222,128,0.2)",
      color: error ? "#ff9a9a" : "#86efac",
      borderRadius: 16,
      padding: "12px 14px",
      marginBottom: 18,
      fontSize: "0.84rem",
      fontWeight: 850,
    }}>
      {error || notice}
    </div>
  );
}

function AdminActionForm({
  user,
  action,
  label,
  tone,
  query,
  status,
  sync,
  confirm,
}: {
  user: AdminUserRow;
  action: string;
  label: string;
  tone: PillTone;
  query: string;
  status: NonNullable<AdminDashboardFilters["status"]>;
  sync: NonNullable<AdminDashboardFilters["sync"]>;
  confirm?: boolean;
}) {
  const palette: Record<PillTone, { background: string; border: string; color: string }> = {
    green: { background: "rgba(74,222,128,0.12)", border: "rgba(74,222,128,0.24)", color: "#86efac" },
    orange: { background: "rgba(255,107,0,0.12)", border: "rgba(255,107,0,0.28)", color: "#FFB347" },
    red: { background: "rgba(255,70,70,0.12)", border: "rgba(255,70,70,0.26)", color: "#ff9a9a" },
    blue: { background: "rgba(56,189,248,0.1)", border: "rgba(56,189,248,0.22)", color: "#7dd3fc" },
    muted: { background: "rgba(255,255,255,0.05)", border: "rgba(255,255,255,0.1)", color: "#d4d4d8" },
  };
  const color = palette[tone];

  return (
    <form method="post" action="/admin/actions" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
      <input type="hidden" name="userId" value={user.id} />
      <input type="hidden" name="action" value={action} />
      <input type="hidden" name="q" value={query} />
      <input type="hidden" name="status" value={status} />
      <input type="hidden" name="sync" value={sync} />
      {confirm ? (
        <input
          name="confirm"
          type="text"
          placeholder="พิมพ์ DELETE"
          style={{
            width: 122,
            border: "1px solid rgba(255,70,70,0.22)",
            background: "rgba(0,0,0,0.22)",
            borderRadius: 999,
            color: "#fff",
            padding: "8px 10px",
            fontSize: "0.74rem",
            outline: "none",
          }}
        />
      ) : null}
      <button
        type="submit"
        style={{
          border: `1px solid ${color.border}`,
          background: color.background,
          color: color.color,
          borderRadius: 999,
          padding: "8px 11px",
          fontSize: "0.74rem",
          fontWeight: 900,
          cursor: "pointer",
          whiteSpace: "nowrap",
        }}
      >
        {label}
      </button>
    </form>
  );
}

function UserAdminActions({
  user,
  query,
  status,
  sync,
}: {
  user: AdminUserRow;
  query: string;
  status: NonNullable<AdminDashboardFilters["status"]>;
  sync: NonNullable<AdminDashboardFilters["sync"]>;
}) {
  return (
    <details style={{
      marginTop: 12,
      background: "rgba(255,255,255,0.035)",
      border: "1px solid rgba(255,255,255,0.06)",
      borderRadius: 16,
      padding: "10px 12px",
    }}>
      <summary style={{ cursor: "pointer", color: "#d4d4d8", fontSize: "0.78rem", fontWeight: 900 }}>
        คำสั่งแอดมิน
      </summary>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
        <AdminActionForm user={user} action="grant_premium_30" label="Premium 30 วัน" tone="green" query={query} status={status} sync={sync} />
        <AdminActionForm user={user} action="grant_premium_365" label="Premium 1 ปี" tone="green" query={query} status={status} sync={sync} />
        <AdminActionForm user={user} action="grant_trial_31" label="Trial 31 วัน" tone="orange" query={query} status={status} sync={sync} />
        <AdminActionForm user={user} action="set_free" label="ปรับเป็น Free" tone="muted" query={query} status={status} sync={sync} />
      </div>
      <div style={{
        marginTop: 12,
        paddingTop: 12,
        borderTop: "1px solid rgba(255,255,255,0.06)",
        display: "flex",
        gap: 10,
        flexWrap: "wrap",
        alignItems: "center",
      }}>
        <div style={{ color: "#ff9a9a", fontSize: "0.72rem", fontWeight: 850, lineHeight: 1.45, maxWidth: 360 }}>
          ลบบัญชีจะลบ Auth user และข้อมูลออนไลน์หลักของผู้ใช้นี้ พิมพ์ DELETE เพื่อยืนยัน
        </div>
        <AdminActionForm user={user} action="delete_account" label="ลบบัญชี" tone="red" query={query} status={status} sync={sync} confirm />
      </div>
    </details>
  );
}

function UserCard({
  user,
  query,
  status,
  sync,
}: {
  user: AdminUserRow;
  query: string;
  status: NonNullable<AdminDashboardFilters["status"]>;
  sync: NonNullable<AdminDashboardFilters["sync"]>;
}) {
  const isPremium = user.subscriptionEntitlement === "premium" || user.subscriptionStatus === "active";
  return (
    <article style={{
      background: "#1a1a1c",
      border: `1px solid ${user.riskLevel === "attention" ? "rgba(255,70,70,0.24)" : "rgba(255,255,255,0.06)"}`,
      borderRadius: 20,
      padding: 18,
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 14, marginBottom: 14 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 9 }}>
            <Pill value={user.playerCode || "NO CODE"} tone="orange" />
            <Pill value={riskLabel(user.riskLevel)} tone={riskTone(user.riskLevel)} />
            <Pill value={syncLabel(user.syncStatus)} tone={syncTone(user.syncStatus)} />
            <Pill value={user.setupComplete ? "ตั้งค่าแล้ว" : "ยังไม่จบ onboarding"} tone={user.setupComplete ? "green" : "red"} />
            <Pill value={isPremium ? "Premium" : user.subscriptionStatus} tone={isPremium ? "green" : user.subscriptionStatus.includes("trial") ? "orange" : "muted"} />
          </div>
          <h3 style={{ color: "#fff", margin: "0 0 4px", fontSize: "1.08rem" }}>{user.displayName}</h3>
          <div style={{ color: "#a1a1aa", fontSize: "0.82rem", lineHeight: 1.5 }}>
            {user.email || "ไม่มีอีเมล"} · @{user.username || "no-username"}
          </div>
        </div>
        <div style={{ textAlign: "right", color: "#FFB347", fontWeight: 950, flexShrink: 0 }}>
          Lv.{user.level}
          <div style={{ color: "#77777f", fontSize: "0.7rem", fontWeight: 800, marginTop: 3 }}>
            {user.exp.toLocaleString()} EXP
          </div>
        </div>
      </div>

      {user.riskReasons.length > 0 ? (
        <div style={{
          background: user.riskLevel === "attention" ? "rgba(255,70,70,0.09)" : "rgba(255,107,0,0.08)",
          border: user.riskLevel === "attention" ? "1px solid rgba(255,70,70,0.18)" : "1px solid rgba(255,107,0,0.15)",
          color: "#f4f4f5",
          borderRadius: 14,
          padding: "10px 12px",
          marginBottom: 12,
          fontSize: "0.8rem",
          lineHeight: 1.55,
        }}>
          ต้องดู: {user.riskReasons.join(" · ")}
        </div>
      ) : null}

      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
        gap: 10,
      }}>
        <MiniStat label="วันที่มีข้อมูล" value={user.activeDays} />
        <MiniStat label="เมนูอาหาร" value={user.totalMeals} />
        <MiniStat label="เพื่อน" value={user.friendsCount} />
        <MiniStat label="สมาชิกถึง" value={user.subscriptionEndsAt} />
        <MiniStat label="ซิงก์ล่าสุด" value={user.lastSeenLabel} />
        <MiniStat label="สมัครเมื่อ" value={formatDateTime(user.createdAt)} />
      </div>

      <UserAdminActions user={user} query={query} status={status} sync={sync} />
      <UserDetails user={user} />
    </article>
  );
}

export default async function AdminPage({ searchParams }: { searchParams?: SearchParams }) {
  const params = searchParams ? await searchParams : {};
  const query = textParam(params.q);
  const status = enumParam(
    params.status,
    STATUS_OPTIONS.map((option) => option.value),
    "all",
  );
  const sync = enumParam(
    params.sync,
    SYNC_OPTIONS.map((option) => option.value),
    "all",
  );
  const section = enumParam(
    params.section,
    ADMIN_SECTIONS.map((option) => option.value),
    "overview",
  );
  const notice = textParam(params.notice);
  const actionError = textParam(params.actionError);

  if (process.env.BUILD_TARGET === "ios") {
    return (
      <section style={{
        background: "rgba(255,255,255,0.04)",
        border: "1px solid rgba(255,255,255,0.08)",
        borderRadius: 20,
        padding: 22,
        color: "#d4d4d8",
      }}>
        <h2 style={{ margin: "0 0 8px", color: "#fff" }}>Admin ใช้บนเว็บเซิร์ฟเวอร์</h2>
        <p style={{ margin: 0, lineHeight: 1.7 }}>
          หน้านี้ไม่ถูกฝังเป็นหลังบ้านในแอป iPhone/iPad เพื่อไม่ให้ข้อมูลผู้ใช้และระบบแอดมินติดไปกับตัวแอป
        </p>
      </section>
    );
  }

  const { config, missing } = getAdminConfig();

  if (!config) {
    return <SetupPanel missing={missing} />;
  }

  const requestHeaders = await headers();
  const access = getAdminRequestAccess(requestHeaders);
  if (!access.allowed) {
    return <AccessDeniedPanel reason={access.reason} />;
  }

  const signedIn = await isAdminSignedIn();
  if (!signedIn) {
    return <LoginPanel hasError={textParam(params.error) === "1"} />;
  }

  const data = await fetchAdminDashboardData(query, { status, sync });
  const visibleUsers = section === "premium"
    ? data.users.filter((user) =>
        user.subscriptionEntitlement === "premium" ||
        user.subscriptionStatus === "active" ||
        user.subscriptionStatus === "trial",
      )
    : data.users;

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 16, alignItems: "flex-start", marginBottom: 28, flexWrap: "wrap" }}>
        <div>
          <div style={{ color: "#FFB347", fontSize: "0.74rem", fontWeight: 900, letterSpacing: "0.12em", textTransform: "uppercase", marginBottom: 8 }}>
            Admin Command Center
          </div>
          <h2 style={{ fontSize: "2rem", fontWeight: 950, margin: "0 0 8px" }}>ศูนย์จัดการผู้ใช้งาน Vela</h2>
          <p style={{ color: "#9ca3af", margin: 0, lineHeight: 1.65, fontSize: "0.94rem", maxWidth: 760 }}>
            ดูผู้ใช้ที่เก็บออนไลน์ สถานะสมาชิก การซิงก์ Activity และเคสที่ควรตรวจ เหมาะสำหรับดูแลลูกค้าแบบเร็วและปลอดภัย
          </p>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "flex-end" }}>
          <ExportForm query={query} status={status} sync={sync} />
          <form method="post" action="/admin/logout">
            <button type="submit" style={{
              border: "1px solid rgba(255,255,255,0.1)",
              background: "rgba(255,255,255,0.05)",
              color: "#fff",
              borderRadius: 999,
              padding: "10px 14px",
              fontWeight: 850,
              cursor: "pointer",
            }}>
              ออกจากระบบ
            </button>
          </form>
        </div>
      </div>

      <ActionBanner notice={notice} error={actionError} />
      <SectionNav active={section} query={query} status={status} sync={sync} supportOpen={data.totals.supportOpen} />

      {section === "overview" ? (
        <>
          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
            gap: 14,
            marginBottom: 18,
          }}>
            <Card label="Users" value={data.totals.users} helper="ผู้ใช้ทั้งหมดในระบบ" />
            <Card label="Visible" value={data.totals.visibleUsers} helper="จำนวนที่ตรงกับตัวกรอง" tone="blue" />
            <Card label="Premium" value={data.totals.premium} helper="บัญชีที่มีสิทธิ์พรีเมียม" tone="green" />
            <Card label="Trial" value={data.totals.trial} helper="กำลังใช้ฟรีช่วงทดลอง" />
            <Card label="Free" value={data.totals.free} helper="ผู้ใช้ฟรี/ยังไม่ซื้อ" tone="muted" />
            <Card label="Needs Review" value={data.totals.attention} helper="บัญชีที่ควรตรวจเร็ว" tone="red" />
            <Card label="Support" value={data.totals.supportOpen} helper="ข้อความผู้ใช้ที่ยังเปิดอยู่" tone="orange" />
            <Card label="Stale Sync" value={data.totals.staleSync} helper="ไม่ซิงก์นานหรือไม่เคยซิงก์" tone="orange" />
            <Card label="Entries" value={data.totals.entries} helper="จำนวนบันทึกสุขภาพออนไลน์" tone="blue" />
          </div>
          <SecurityPanel />
          <ActivityFeed items={data.activity.slice(0, 8)} />
        </>
      ) : null}

      {section === "support" ? <SupportInbox messages={data.supportMessages} /> : null}
      {section === "activity" ? <ActivityFeed items={data.activity} /> : null}

      {section === "users" || section === "premium" ? (
        <>
          <FilterBar query={query} status={status} sync={sync} section={section} />
          <div style={{ display: "grid", gap: 14 }}>
            {visibleUsers.map((user) => (
              <UserCard key={user.id} user={user} query={query} status={status} sync={sync} />
            ))}
            {visibleUsers.length === 0 ? (
              <div style={{ padding: 30, textAlign: "center", color: "#77777f", background: "#1a1a1c", borderRadius: 18 }}>
                ไม่พบผู้ใช้ตามตัวกรองนี้
              </div>
            ) : null}
          </div>
        </>
      ) : null}

      <div style={{ color: "#77777f", fontSize: "0.76rem", marginTop: 18 }}>
        อัปเดตล่าสุด {formatDateTime(data.generatedAt)}
      </div>
    </div>
  );
}
