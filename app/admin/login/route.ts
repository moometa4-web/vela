import { NextResponse, type NextRequest } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  createAdminSessionValue,
  getAdminRequestAccess,
  verifyAdminActor,
  verifyAdminPassword,
} from "../adminAuth";
import { writeAdminAuditLog } from "../adminAudit";

export async function POST(request: NextRequest) {
  const access = getAdminRequestAccess(request.headers);
  if (!access.allowed) {
    await writeAdminAuditLog({
      action: "admin.blocked",
      outcome: "blocked",
      request,
      metadata: { reason: access.reason },
    });
    return new NextResponse("Forbidden", { status: 403 });
  }

  const formData = await request.formData();
  const actor = String(formData.get("actor") ?? "");
  const password = String(formData.get("password") ?? "");
  const redirectUrl = new URL("/admin", request.url);

  if (!verifyAdminActor(actor) || !verifyAdminPassword(password)) {
    await writeAdminAuditLog({
      action: "admin.login",
      outcome: "failure",
      request,
      metadata: { hasActor: Boolean(actor.trim()) },
    });
    redirectUrl.searchParams.set("error", "1");
    return NextResponse.redirect(redirectUrl, { status: 303 });
  }

  await writeAdminAuditLog({
    action: "admin.login",
    outcome: "success",
    request,
  });

  const response = NextResponse.redirect(redirectUrl, { status: 303 });
  response.cookies.set(ADMIN_COOKIE_NAME, createAdminSessionValue(), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/admin",
    maxAge: 60 * 60 * 8,
  });
  return response;
}
