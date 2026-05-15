import "server-only";

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export const ADMIN_COOKIE_NAME = "vela_admin_session";
const SESSION_TTL_SECONDS = 60 * 60 * 8;

interface AdminSessionPayload {
  sub: "vela-admin";
  actor: string;
  amr: string[];
  iat: number;
  exp: number;
}

export interface AdminConfig {
  supabaseUrl: string;
  serviceRoleKey: string;
  adminPassword: string;
  sessionSecret: string;
  adminActor: string;
  allowedIps: string[];
  auditSalt: string;
}

function csv(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeSupabaseUrl(value: string | undefined): string {
  return (value ?? "")
    .trim()
    .replace(/\/+(rest|auth)\/v1\/?$/i, "")
    .replace(/\/+$/, "");
}

export function getAdminConfig(): { config: AdminConfig | null; missing: string[] } {
  const supabaseUrl = normalizeSupabaseUrl(process.env.NEXT_PUBLIC_VELA_SUPABASE_URL);
  const serviceRoleKey = process.env.VELA_SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
  const adminPassword = process.env.VELA_ADMIN_PASSWORD?.trim() ?? "";
  const explicitSessionSecret = process.env.VELA_ADMIN_SESSION_SECRET?.trim() ?? "";
  const sessionSecret =
    explicitSessionSecret ||
    serviceRoleKey ||
    adminPassword;
  const explicitAdminActor = process.env.VELA_ADMIN_EMAIL?.trim() ?? "";
  const adminActor = explicitAdminActor || "owner";
  const allowedIps = csv(process.env.VELA_ADMIN_ALLOWED_IPS);
  const auditSalt = process.env.VELA_ADMIN_AUDIT_SALT?.trim() || sessionSecret;

  const missing = [
    ["NEXT_PUBLIC_VELA_SUPABASE_URL", supabaseUrl],
    [
      "VELA_SUPABASE_SERVICE_ROLE_KEY",
      serviceRoleKey && serviceRoleKey !== "your_service_role_key_here" ? serviceRoleKey : "",
    ],
    ["VELA_ADMIN_EMAIL", process.env.NODE_ENV === "production" ? explicitAdminActor : adminActor],
    ["VELA_ADMIN_PASSWORD", adminPassword],
    ["VELA_ADMIN_SESSION_SECRET", process.env.NODE_ENV === "production" ? explicitSessionSecret : sessionSecret],
    ["VELA_ADMIN_AUDIT_SALT", process.env.NODE_ENV === "production" ? process.env.VELA_ADMIN_AUDIT_SALT?.trim() ?? "" : auditSalt],
  ]
    .filter(([, value]) => !value)
    .map(([key]) => key);

  if (missing.length > 0 || !sessionSecret) {
    return { config: null, missing };
  }

  return {
    config: {
      supabaseUrl,
      serviceRoleKey,
      adminPassword,
      sessionSecret,
      adminActor,
      allowedIps,
      auditSalt,
    },
    missing,
  };
}

function base64UrlEncode(value: string): string {
  return Buffer.from(value, "utf8").toString("base64url");
}

function base64UrlDecode(value: string): string {
  return Buffer.from(value, "base64url").toString("utf8");
}

function signPayload(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

function safeEqual(left: string, right: string): boolean {
  const leftHash = createHash("sha256").update(left).digest();
  const rightHash = createHash("sha256").update(right).digest();
  return timingSafeEqual(leftHash, rightHash);
}

export function verifyAdminPassword(password: string): boolean {
  const { config } = getAdminConfig();
  if (!config) return false;
  return safeEqual(password, config.adminPassword);
}

export function verifyAdminActor(actor: string): boolean {
  const { config } = getAdminConfig();
  if (!config) return false;
  return safeEqual(actor.trim().toLowerCase(), config.adminActor.toLowerCase());
}

export function createAdminSessionValue(): string {
  const { config } = getAdminConfig();
  if (!config) throw new Error("Admin is not configured.");

  const now = Math.floor(Date.now() / 1000);
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: "vela-admin",
      actor: config.adminActor,
      amr: ["password"],
      iat: now,
      exp: now + SESSION_TTL_SECONDS,
    } satisfies AdminSessionPayload),
  );
  return `${payload}.${signPayload(payload, config.sessionSecret)}`;
}

export function verifyAdminSessionValue(value: string | undefined): boolean {
  const { config } = getAdminConfig();
  if (!config || !value) return false;

  const [payload, signature] = value.split(".");
  if (!payload || !signature) return false;

  const expectedSignature = signPayload(payload, config.sessionSecret);
  if (!safeEqual(signature, expectedSignature)) return false;

  try {
    const parsed = JSON.parse(base64UrlDecode(payload)) as Partial<AdminSessionPayload>;
    const now = Math.floor(Date.now() / 1000);
    return parsed.sub === "vela-admin" && typeof parsed.exp === "number" && parsed.exp > now;
  } catch {
    return false;
  }
}

export async function isAdminSignedIn(): Promise<boolean> {
  const cookieStore = await cookies();
  return verifyAdminSessionValue(cookieStore.get(ADMIN_COOKIE_NAME)?.value);
}

function normalizeIp(value: string): string {
  return value.trim().replace(/^::ffff:/, "");
}

function ipv4ToNumber(value: string): number | null {
  const parts = value.split(".");
  if (parts.length !== 4) return null;
  const nums = parts.map((part) => Number(part));
  if (nums.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return null;
  return (((nums[0] * 256 + nums[1]) * 256 + nums[2]) * 256 + nums[3]) >>> 0;
}

function matchesIpRule(ip: string, rule: string): boolean {
  const normalizedIp = normalizeIp(ip);
  const normalizedRule = normalizeIp(rule);

  if (normalizedRule.endsWith("*")) {
    return normalizedIp.startsWith(normalizedRule.slice(0, -1));
  }

  if (normalizedRule.includes("/")) {
    const [base, prefixText] = normalizedRule.split("/");
    const prefix = Number(prefixText);
    const baseNumber = ipv4ToNumber(base);
    const ipNumber = ipv4ToNumber(normalizedIp);
    if (baseNumber === null || ipNumber === null || !Number.isInteger(prefix) || prefix < 0 || prefix > 32) {
      return false;
    }
    const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    return (baseNumber & mask) === (ipNumber & mask);
  }

  return normalizedIp === normalizedRule;
}

export function getRequestIp(headers: Headers): string {
  const forwarded = headers.get("x-vercel-forwarded-for") || headers.get("x-forwarded-for") || "";
  const firstForwarded = forwarded.split(",")[0]?.trim();
  return normalizeIp(firstForwarded || headers.get("x-real-ip") || "");
}

export function getAdminRequestAccess(headers: Headers): { allowed: boolean; ip: string; reason: string } {
  const { config } = getAdminConfig();
  const ip = getRequestIp(headers);
  if (!config) {
    return { allowed: process.env.NODE_ENV !== "production", ip, reason: "Admin config is missing" };
  }
  if (config.allowedIps.length === 0) {
    if (process.env.NODE_ENV === "production") {
      return { allowed: false, ip, reason: "Admin IP allowlist is not configured" };
    }
    return { allowed: true, ip, reason: "" };
  }

  const allowed = config.allowedIps.some((rule) => matchesIpRule(ip, rule));
  return {
    allowed,
    ip,
    reason: allowed ? "" : "IP นี้ไม่ได้อยู่ใน allowlist ของแอดมิน",
  };
}
