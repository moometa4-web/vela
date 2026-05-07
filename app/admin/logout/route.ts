import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_COOKIE_NAME } from "../adminAuth";
import { writeAdminAuditLog } from "../adminAudit";

export async function POST(request: NextRequest) {
  await writeAdminAuditLog({
    action: "admin.logout",
    outcome: "success",
    request,
  });

  const response = NextResponse.redirect(new URL("/admin", request.url), { status: 303 });
  response.cookies.set(ADMIN_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/admin",
    maxAge: 0,
  });
  return response;
}
