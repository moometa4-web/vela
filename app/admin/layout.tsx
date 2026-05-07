import type { ReactNode } from "react";

export const metadata = {
  title: "Vela Admin",
  description: "Secure user dashboard for Vela Health",
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div style={{
      width: "100vw",
      height: "100dvh",
      backgroundColor: "#0d0d0f",
      color: "#ffffff",
      fontFamily: "'Inter', -apple-system, sans-serif",
      display: "flex",
      flexDirection: "column",
      overflow: "hidden",
    }}>
      <header style={{
        padding: "20px 32px",
        borderBottom: "1px solid rgba(255,255,255,0.08)",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        backgroundColor: "#121214"
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <div style={{
            width: "32px", height: "32px", borderRadius: "8px",
            background: "linear-gradient(135deg, #FF6B00, #FFB347)",
            display: "flex", alignItems: "center", justifyContent: "center"
          }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5">
              <path d="M4 19h16" />
              <path d="M7 16V9" />
              <path d="M12 16V5" />
              <path d="M17 16v-3" />
            </svg>
          </div>
          <h1 style={{ fontSize: "1.2rem", fontWeight: 800, margin: 0, letterSpacing: "0.02em" }}>
            Vela Admin
          </h1>
        </div>
        <div style={{ fontSize: "0.85rem", color: "#888", fontWeight: 500 }}>
          Online User Dashboard
        </div>
      </header>
      <main style={{
        flex: 1,
        minHeight: 0,
        padding: "32px",
        overflowY: "auto",
        WebkitOverflowScrolling: "touch",
        overscrollBehaviorY: "contain",
      }}>
        <div style={{ maxWidth: "1200px", margin: "0 auto" }}>
          {children}
        </div>
      </main>
    </div>
  );
}
