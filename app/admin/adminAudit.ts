import "server-only";

import { createHash } from "node:crypto";
import { getAdminConfig, getRequestIp } from "./adminAuth";

export type AdminAuditAction =
  | "admin.login"
  | "admin.logout"
  | "admin.export"
  | "admin.blocked"
  | "admin.user.premium"
  | "admin.user.trial"
  | "admin.user.free"
  | "admin.user.delete"
  | "support.reply";

export interface AdminAuditInput {
  action: AdminAuditAction;
  outcome: "success" | "failure" | "blocked";
  request?: { headers: Headers };
  targetUserId?: string;
  metadata?: Record<string, unknown>;
}

function hashIp(ip: string, salt: string): string {
  if (!ip) return "";
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex");
}

export async function writeAdminAuditLog(input: AdminAuditInput): Promise<void> {
  const { config } = getAdminConfig();
  if (!config) return;

  const ip = input.request ? getRequestIp(input.request.headers) : "";
  const userAgent = input.request?.headers.get("user-agent")?.slice(0, 500) ?? "";

  try {
    await fetch(`${config.supabaseUrl}/rest/v1/vela_admin_audit_logs`, {
      method: "POST",
      headers: {
        apikey: config.serviceRoleKey,
        Authorization: `Bearer ${config.serviceRoleKey}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({
        actor: config.adminActor,
        action: input.action,
        outcome: input.outcome,
        target_user_id: input.targetUserId ?? null,
        metadata: input.metadata ?? {},
        ip_hash: hashIp(ip, config.auditSalt),
        user_agent: userAgent,
      }),
      cache: "no-store",
    });
  } catch {
    // Audit logging must never block admin access if the table has not been migrated yet.
  }
}
