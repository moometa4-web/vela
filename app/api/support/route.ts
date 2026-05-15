import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getAdminConfig, getRequestIp } from "@/app/admin/adminAuth";

export const runtime = "nodejs";

const SUPPORT_CATEGORIES = new Set(["login", "sync", "ads", "friends", "notifications", "billing", "other"]);

function supportJson(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Vary": "Authorization",
    },
  });
}

function safeText(value: unknown, maxLength: number): string {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function safeNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function hashIp(ip: string, salt: string): string {
  if (!ip) return "";
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex");
}

interface SupportAuthUser {
  id: string;
  email: string;
}

function getBearerToken(request: Request): string {
  const value = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(value.trim());
  return match?.[1]?.trim() ?? "";
}

async function getSupportAuthUser(request: Request): Promise<SupportAuthUser | null> {
  const token = getBearerToken(request);
  if (!token) return null;

  const { config } = getAdminConfig();
  if (!config) return null;

  try {
    const response = await fetch(`${config.supabaseUrl}/auth/v1/user`, {
      headers: {
        apikey: config.serviceRoleKey,
        Authorization: `Bearer ${token}`,
      },
      cache: "no-store",
    });
    if (!response.ok) return null;

    const payload = (await response.json()) as Record<string, unknown>;
    const id = safeText(payload.id, 80);
    if (!isUuid(id)) return null;

    return {
      id,
      email: safeText(payload.email, 180).toLowerCase(),
    };
  } catch {
    return null;
  }
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Vary": "Authorization",
    },
  });
}

async function readSupportReplies(request: Request) {
  const { config } = getAdminConfig();
  if (!config) {
    return { ok: false, status: 503, body: { ok: false, error: "support_not_configured", replies: [], messages: [] } };
  }

  const authUser = await getSupportAuthUser(request);
  if (!authUser) {
    return { ok: false, status: 401, body: { ok: false, error: "auth_required", replies: [], messages: [] } };
  }

  const headers = {
    apikey: config.serviceRoleKey,
    Authorization: `Bearer ${config.serviceRoleKey}`,
    "Content-Type": "application/json",
  };
  const replies: Array<{ id: string; supportId: string; reply: string; adminName: string; createdAt: string }> = [];
  const messages: Array<{ id: string; category: string; message: string; status: string; createdAt: string }> = [];
  const encodedUserId = encodeURIComponent(authUser.id);
  const encodedEmail = authUser.email ? encodeURIComponent(authUser.email) : "";

  try {
    const ownerFilter = encodedEmail
      ? `or=(target_user_id.eq.${encodedUserId},email.eq.${encodedEmail})`
      : `target_user_id=eq.${encodedUserId}`;
    const response = await fetch(
      `${config.supabaseUrl}/rest/v1/vela_support_replies?select=id,support_id,reply,admin_actor,created_at&${ownerFilter}&order=created_at.desc&limit=20`,
      { headers, cache: "no-store" },
    );

    if (response.ok) {
      const rows = (await response.json()) as Array<Record<string, unknown>>;
      replies.push(...rows.map((row) => ({
        id: safeText(row.id, 120),
        supportId: safeText(row.support_id, 120),
        reply: safeText(row.reply, 1600),
        adminName: safeText(row.admin_actor, 120) || "Admin",
        createdAt: safeText(row.created_at, 80),
      })));
    }
  } catch {
    // Audit fallback below keeps replies visible before the reply table exists.
  }

  try {
    const ownerFilter = encodedEmail
      ? `or=(user_id.eq.${encodedUserId},email.eq.${encodedEmail})`
      : `user_id=eq.${encodedUserId}`;
    const response = await fetch(
      `${config.supabaseUrl}/rest/v1/vela_support_messages?select=id,category,message,status,created_at&${ownerFilter}&order=created_at.desc&limit=20`,
      { headers, cache: "no-store" },
    );

    if (response.ok) {
      const rows = (await response.json()) as Array<Record<string, unknown>>;
      messages.push(...rows.map((row) => ({
        id: safeText(row.id, 120),
        category: safeText(row.category, 32) || "other",
        message: safeText(row.message, 1200),
        status: safeText(row.status, 32) || "open",
        createdAt: safeText(row.created_at, 80),
      })));
    }
  } catch {
    // Audit fallback below keeps messages visible before the message table exists.
  }

  try {
    const response = await fetch(
      `${config.supabaseUrl}/rest/v1/vela_admin_audit_logs?select=id,actor,action,target_user_id,metadata,created_at&action=in.(support.reply,support.message)&target_user_id=eq.${encodedUserId}&order=created_at.desc&limit=120`,
      { headers, cache: "no-store" },
    );

    if (response.ok) {
      const rows = (await response.json()) as Array<{
        id?: string;
        actor?: string;
        action?: string;
        metadata?: Record<string, unknown> | null;
        created_at?: string;
        target_user_id?: string | null;
      }>;
      const matchingRows = rows.filter((row) => {
          return row.target_user_id === authUser.id;
        });

      replies.push(...matchingRows
        .filter((row) => row.action === "support.reply")
        .map((row) => {
          const metadata = row.metadata ?? {};
          return {
            id: `audit-${safeText(row.id, 120)}`,
            supportId: safeText(metadata.support_id, 120),
            reply: safeText(metadata.reply, 1600),
            adminName: safeText(row.actor, 120) || safeText(metadata.admin_actor, 120) || "Admin",
            createdAt: safeText(row.created_at, 80),
          };
        }));

      messages.push(...matchingRows
        .filter((row) => row.action === "support.message")
        .map((row) => {
          const metadata = row.metadata ?? {};
          return {
            id: `audit-${safeText(row.id, 120)}`,
            category: safeText(metadata.category, 32) || "other",
            message: safeText(metadata.message, 1200),
            status: "open",
            createdAt: safeText(row.created_at, 80),
          };
        }));
    }
  } catch {
    // Ignore fallback read errors and return what we already found.
  }

  const uniqueReplies = Array.from(new Map(replies.filter((reply) => reply.reply).map((reply) => [reply.id, reply])).values())
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 20);
  const uniqueMessages = Array.from(new Map(messages.filter((message) => message.message).map((message) => [message.id, message])).values())
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 20);

  return { ok: true, status: 200, body: { ok: true, replies: uniqueReplies, messages: uniqueMessages } };
}

export async function POST(request: Request) {
  const { config } = getAdminConfig();
  if (!config) {
    return supportJson({ ok: false, error: "support_not_configured" }, 503);
  }

  let payload: Record<string, unknown>;
  try {
    payload = (await request.json()) as Record<string, unknown>;
  } catch {
    return supportJson({ ok: false, error: "invalid_json" }, 400);
  }

  if (safeText(payload.intent, 32) === "replies") {
    const result = await readSupportReplies(request);
    return supportJson(result.body, result.status);
  }

  const category = safeText(payload.category, 32);
  const normalizedCategory = SUPPORT_CATEGORIES.has(category) ? category : "other";
  const message = safeText(payload.message, 1200);

  if (message.length < 10) {
    return supportJson({ ok: false, error: "message_too_short" }, 400);
  }

  const authUser = await getSupportAuthUser(request);
  const rawUserId = safeText(payload.userId, 80);
  const targetUserId = authUser?.id ?? (isUuid(rawUserId) ? rawUserId : null);
  const supportMessage = {
    user_id: targetUserId,
    player_code: safeText(payload.playerCode, 24),
    email: authUser?.email || safeText(payload.email, 180),
    display_name: safeText(payload.displayName, 120),
    category: normalizedCategory,
    message,
    app_version: safeNumber(payload.appVersion),
    device: typeof payload.device === "object" && payload.device !== null ? payload.device : {},
    status: "open",
  };

  const writeHeaders = {
    apikey: config.serviceRoleKey,
    Authorization: `Bearer ${config.serviceRoleKey}`,
    "Content-Type": "application/json",
    Prefer: "return=representation",
  };

  try {
    const response = await fetch(`${config.supabaseUrl}/rest/v1/vela_support_messages`, {
      method: "POST",
      headers: writeHeaders,
      body: JSON.stringify(supportMessage),
      cache: "no-store",
    });

    if (response.ok) {
      const rows = (await response.json().catch(() => [])) as Array<Record<string, unknown>>;
      const row = rows[0] ?? {};
      return supportJson({
        ok: true,
        stored: "support_messages",
        message: {
          id: safeText(row.id, 120),
          category: normalizedCategory,
          message,
          status: safeText(row.status, 32) || "open",
          createdAt: safeText(row.created_at, 80) || new Date().toISOString(),
        },
      });
    }
  } catch {
    // Fall back to audit logs below; this keeps support usable before the schema is migrated.
  }

  try {
    const ip = getRequestIp(request.headers);
    const response = await fetch(`${config.supabaseUrl}/rest/v1/vela_admin_audit_logs`, {
      method: "POST",
      headers: writeHeaders,
      body: JSON.stringify({
        actor: "support",
        action: "support.message",
        outcome: "success",
        target_user_id: targetUserId,
        metadata: {
          ...supportMessage,
          raw_user_id: rawUserId,
          page: safeText(payload.page, 500),
          language: safeText(payload.language, 12),
        },
        ip_hash: hashIp(ip, config.auditSalt),
        user_agent: request.headers.get("user-agent")?.slice(0, 500) ?? "",
      }),
      cache: "no-store",
    });

    if (response.ok) {
      return supportJson({
        ok: true,
        stored: "admin_audit_logs",
        message: {
          id: `local-${Date.now()}`,
          category: normalizedCategory,
          message,
          status: "open",
          createdAt: new Date().toISOString(),
        },
      });
    }
  } catch {
    // Return the generic error below.
  }

  return supportJson({ ok: false, error: "support_store_failed" }, 503);
}
