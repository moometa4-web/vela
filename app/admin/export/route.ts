import { NextResponse, type NextRequest } from "next/server";
import { getAdminRequestAccess, isAdminSignedIn } from "../adminAuth";
import { writeAdminAuditLog } from "../adminAudit";
import {
  fetchAdminDashboardData,
  type AdminDashboardFilters,
  type AdminUserRow,
} from "../adminData";

const STATUS_VALUES = ["all", "premium", "trial", "free", "attention"] as const;
const SYNC_VALUES = ["all", "today", "recent", "stale", "never"] as const;

function pickParam<T extends string>(value: string | null, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function csvCell(value: string | number | null | undefined): string {
  const text = String(value ?? "");
  return `"${text.replace(/"/g, '""')}"`;
}

function userToCsvRow(user: AdminUserRow): string {
  return [
    user.id,
    user.displayName,
    user.email,
    user.username,
    user.playerCode,
    user.riskLevel,
    user.riskReasons.join(" | "),
    user.syncStatus,
    user.lastSeenLabel,
    user.setupComplete ? "yes" : "no",
    user.subscriptionStatus,
    user.subscriptionEntitlement,
    user.subscriptionSource,
    user.subscriptionEndsAt,
    user.activeDays,
    user.totalMeals,
    user.friendsCount,
    user.level,
    user.exp,
    user.createdAt,
    user.updatedAt,
  ].map(csvCell).join(",");
}

export async function POST(request: NextRequest) {
  if (process.env.BUILD_TARGET === "ios") {
    return new NextResponse("Admin export is web-only.", { status: 404 });
  }

  const access = getAdminRequestAccess(request.headers);
  if (!access.allowed) {
    await writeAdminAuditLog({
      action: "admin.blocked",
      outcome: "blocked",
      request,
      metadata: { reason: access.reason, route: "/admin/export" },
    });
    return new NextResponse("Forbidden", { status: 403 });
  }

  const signedIn = await isAdminSignedIn();
  if (!signedIn) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const formData = await request.formData();
  const filters: AdminDashboardFilters = {
    status: pickParam(String(formData.get("status") ?? searchParams.get("status") ?? "all"), STATUS_VALUES, "all"),
    sync: pickParam(String(formData.get("sync") ?? searchParams.get("sync") ?? "all"), SYNC_VALUES, "all"),
  };
  const data = await fetchAdminDashboardData(String(formData.get("q") ?? searchParams.get("q") ?? ""), filters);

  await writeAdminAuditLog({
    action: "admin.export",
    outcome: "success",
    request,
    metadata: {
      rows: data.users.length,
      status: filters.status,
      sync: filters.sync,
      hasQuery: Boolean(String(formData.get("q") ?? searchParams.get("q") ?? "").trim()),
    },
  });

  const header = [
    "user_id",
    "display_name",
    "email",
    "username",
    "player_code",
    "risk_level",
    "risk_reasons",
    "sync_status",
    "last_seen",
    "setup_complete",
    "subscription_status",
    "subscription_entitlement",
    "subscription_source",
    "subscription_ends_at",
    "active_days",
    "total_meals",
    "friends_count",
    "level",
    "exp",
    "created_at",
    "updated_at",
  ].map(csvCell).join(",");

  const csv = [header, ...data.users.map(userToCsvRow)].join("\n");
  const today = new Date().toISOString().slice(0, 10);

  return new NextResponse(`\uFEFF${csv}`, {
    headers: {
      "Cache-Control": "no-store",
      "Content-Disposition": `attachment; filename="vela-admin-users-${today}.csv"`,
      "Content-Type": "text/csv; charset=utf-8",
    },
  });
}
