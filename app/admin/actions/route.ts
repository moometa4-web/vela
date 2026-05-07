import { NextResponse, type NextRequest } from "next/server";
import { getAdminRequestAccess, isAdminSignedIn } from "../adminAuth";
import { writeAdminAuditLog } from "../adminAudit";
import { runAdminUserAction, type AdminUserAction } from "../adminMutations";

const ACTIONS = [
  "grant_premium_30",
  "grant_premium_365",
  "grant_trial_31",
  "set_free",
  "delete_account",
] as const;

function pickAction(value: FormDataEntryValue | null): AdminUserAction | null {
  const text = String(value ?? "");
  return ACTIONS.includes(text as AdminUserAction) ? (text as AdminUserAction) : null;
}

function redirectBack(request: NextRequest, formData: FormData, params: Record<string, string>): NextResponse {
  const redirectUrl = new URL("/admin", request.url);
  for (const key of ["q", "status", "sync"]) {
    const value = String(formData.get(key) ?? "").trim();
    if (value && value !== "all") redirectUrl.searchParams.set(key, value);
  }
  for (const [key, value] of Object.entries(params)) {
    redirectUrl.searchParams.set(key, value);
  }
  return NextResponse.redirect(redirectUrl, { status: 303 });
}

export async function POST(request: NextRequest) {
  if (process.env.BUILD_TARGET === "ios") {
    return new NextResponse("Admin actions are web-only.", { status: 404 });
  }

  const access = getAdminRequestAccess(request.headers);
  if (!access.allowed) {
    await writeAdminAuditLog({
      action: "admin.blocked",
      outcome: "blocked",
      request,
      metadata: { reason: access.reason, route: "/admin/actions" },
    });
    return new NextResponse("Forbidden", { status: 403 });
  }

  const signedIn = await isAdminSignedIn();
  if (!signedIn) return new NextResponse("Unauthorized", { status: 401 });

  const formData = await request.formData();
  const userId = String(formData.get("userId") ?? "").trim();
  const action = pickAction(formData.get("action"));
  if (!action) {
    return redirectBack(request, formData, { actionError: "คำสั่งแอดมินไม่ถูกต้อง" });
  }

  if (action === "delete_account" && String(formData.get("confirm") ?? "").trim() !== "DELETE") {
    return redirectBack(request, formData, { actionError: "ต้องพิมพ์ DELETE ก่อนลบบัญชี" });
  }

  try {
    const result = await runAdminUserAction(action, userId);
    await writeAdminAuditLog({
      action: result.auditAction,
      outcome: "success",
      request,
      targetUserId: userId,
      metadata: result.metadata,
    });
    return redirectBack(request, formData, { notice: result.notice });
  } catch (error) {
    const message = error instanceof Error ? error.message : "ทำคำสั่งแอดมินไม่สำเร็จ";
    await writeAdminAuditLog({
      action:
        action === "delete_account"
          ? "admin.user.delete"
          : action === "set_free"
            ? "admin.user.free"
            : action === "grant_trial_31"
              ? "admin.user.trial"
              : "admin.user.premium",
      outcome: "failure",
      request,
      targetUserId: userId || undefined,
      metadata: { action, error: message.slice(0, 240) },
    });
    return redirectBack(request, formData, { actionError: message.slice(0, 180) });
  }
}

