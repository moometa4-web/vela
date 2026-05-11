import { NextResponse, type NextRequest } from "next/server";
import { getAdminConfig, getAdminRequestAccess, isAdminSignedIn } from "../../adminAuth";
import { writeAdminAuditLog } from "../../adminAudit";

function safeText(value: FormDataEntryValue | null, maxLength: number): string {
  return String(value ?? "").trim().slice(0, maxLength);
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function redirectBack(request: NextRequest, params: Record<string, string>) {
  const url = new URL("/admin", request.url);
  url.searchParams.set("section", "support");
  for (const [key, value] of Object.entries(params)) {
    if (value) url.searchParams.set(key, value);
  }
  return NextResponse.redirect(url, { status: 303 });
}

export async function POST(request: NextRequest) {
  if (process.env.BUILD_TARGET === "ios") {
    return new NextResponse("Support replies are web-only.", { status: 404 });
  }

  const access = getAdminRequestAccess(request.headers);
  if (!access.allowed) {
    await writeAdminAuditLog({
      action: "admin.blocked",
      outcome: "blocked",
      request,
      metadata: { reason: access.reason, route: "/admin/support/reply" },
    });
    return new NextResponse("Forbidden", { status: 403 });
  }

  const signedIn = await isAdminSignedIn();
  if (!signedIn) return new NextResponse("Unauthorized", { status: 401 });

  const formData = await request.formData();
  const supportId = safeText(formData.get("supportId"), 120);
  const rawUserId = safeText(formData.get("userId"), 100);
  const playerCode = safeText(formData.get("playerCode"), 24);
  const email = safeText(formData.get("email"), 180);
  const displayName = safeText(formData.get("displayName"), 120);
  const originalMessage = safeText(formData.get("message"), 500);
  const reply = safeText(formData.get("reply"), 1600);

  if (!supportId || reply.length < 2) {
    return redirectBack(request, { actionError: "พิมพ์คำตอบกลับก่อนส่ง" });
  }

  const { config } = getAdminConfig();
  const targetUserId = isUuid(rawUserId) ? rawUserId : undefined;
  const replyRecord = {
    support_id: supportId,
    target_user_id: targetUserId ?? null,
    player_code: playerCode,
    email,
    display_name: displayName,
    reply,
    admin_actor: config?.adminActor ?? "owner",
  };

  let stored = false;
  if (config) {
    try {
      const response = await fetch(`${config.supabaseUrl}/rest/v1/vela_support_replies`, {
        method: "POST",
        headers: {
          apikey: config.serviceRoleKey,
          Authorization: `Bearer ${config.serviceRoleKey}`,
          "Content-Type": "application/json",
          Prefer: "return=minimal",
        },
        body: JSON.stringify(replyRecord),
        cache: "no-store",
      });
      stored = response.ok;

      if (stored && /^[0-9a-f-]{36}$/i.test(supportId)) {
        await fetch(`${config.supabaseUrl}/rest/v1/vela_support_messages?id=eq.${encodeURIComponent(supportId)}`, {
          method: "PATCH",
          headers: {
            apikey: config.serviceRoleKey,
            Authorization: `Bearer ${config.serviceRoleKey}`,
            "Content-Type": "application/json",
            Prefer: "return=minimal",
          },
          body: JSON.stringify({ status: "read", updated_at: new Date().toISOString() }),
          cache: "no-store",
        }).catch(() => {});
      }
    } catch {
      stored = false;
    }
  }

  if (!stored) {
    await writeAdminAuditLog({
      action: "support.reply",
      outcome: "success",
      request,
      targetUserId,
      metadata: {
        ...replyRecord,
        raw_user_id: rawUserId,
        original_message: originalMessage,
      },
    });
  }

  return redirectBack(request, { notice: stored ? "ตอบกลับแล้ว" : "ตอบกลับแล้วผ่าน fallback" });
}
