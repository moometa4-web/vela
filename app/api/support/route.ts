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
      "Access-Control-Allow-Headers": "Content-Type",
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

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });
}

async function readSupportReplies(payload: Record<string, unknown>) {
  const { config } = getAdminConfig();
  if (!config) {
    return { ok: false, status: 503, body: { ok: false, error: "support_not_configured", replies: [], messages: [] } };
  }

  const playerCode = safeText(payload.playerCode, 24);
  const email = safeText(payload.email, 180).toLowerCase();
  if (!playerCode && !email) {
    return { ok: false, status: 400, body: { ok: false, error: "missing_identity", replies: [], messages: [] } };
  }

  const headers = {
    apikey: config.serviceRoleKey,
    Authorization: `Bearer ${config.serviceRoleKey}`,
    "Content-Type": "application/json",
  };
  const replies: Array<{ id: string; supportId: string; reply: string; adminName: string; createdAt: string }> = [];
  const messages: Array<{ id: string; category: string; message: string; status: string; createdAt: string }> = [];

  if (playerCode) {
    try {
      const response = await fetch(
        `${config.supabaseUrl}/rest/v1/vela_support_replies?select=id,support_id,reply,admin_actor,created_at&player_code=eq.${encodeURIComponent(playerCode)}&order=created_at.desc&limit=20`,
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
      const response = await fetch(
        `${config.supabaseUrl}/rest/v1/vela_support_messages?select=id,category,message,status,created_at&player_code=eq.${encodeURIComponent(playerCode)}&order=created_at.desc&limit=20`,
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
  }

  if (email) {
    try {
      const response = await fetch(
        `${config.supabaseUrl}/rest/v1/vela_support_messages?select=id,category,message,status,created_at&email=eq.${encodeURIComponent(email)}&order=created_at.desc&limit=20`,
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
  }

  try {
    const response = await fetch(
      `${config.supabaseUrl}/rest/v1/vela_admin_audit_logs?select=id,actor,action,metadata,created_at&action=in.(support.reply,support.message)&order=created_at.desc&limit=120`,
      { headers, cache: "no-store" },
    );

    if (response.ok) {
      const rows = (await response.json()) as Array<{
        id?: string;
        actor?: string;
        action?: string;
        metadata?: Record<string, unknown> | null;
        created_at?: string;
      }>;
      const matchingRows = rows.filter((row) => {
          const metadata = row.metadata ?? {};
          const replyPlayerCode = safeText(metadata.player_code, 24);
          const replyEmail = safeText(metadata.email, 180).toLowerCase();
          return Boolean((playerCode && replyPlayerCode === playerCode) || (email && replyEmail === email));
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
    const result = await readSupportReplies(payload);
    return supportJson(result.body, result.status);
  }

  const category = safeText(payload.category, 32);
  const normalizedCategory = SUPPORT_CATEGORIES.has(category) ? category : "other";
  const message = safeText(payload.message, 1200);

  if (message.length < 10) {
    return supportJson({ ok: false, error: "message_too_short" }, 400);
  }

  const rawUserId = safeText(payload.userId, 80);
  const targetUserId = isUuid(rawUserId) ? rawUserId : null;
  const supportMessage = {
    user_id: targetUserId,
    player_code: safeText(payload.playerCode, 24),
    email: safeText(payload.email, 180),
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
