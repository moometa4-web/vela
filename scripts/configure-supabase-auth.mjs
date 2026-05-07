import { readFileSync, existsSync } from "node:fs";

const envPath = ".env.local";
const env = {};

if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, "utf8").split(/\n/)) {
    const match = line.match(/^([^#=\s]+)=(.*)$/);
    if (match) env[match[1]] = match[2].trim().replace(/^['"]|['"]$/g, "");
  }
}

const required = (name) => {
  const value = process.env[name] || env[name] || "";
  if (!value) throw new Error(`Missing ${name}`);
  return value;
};

const optional = (name) => process.env[name] || env[name] || "";

const supabaseUrl = required("NEXT_PUBLIC_VELA_SUPABASE_URL").replace(/\/+$/, "");
const projectRef = optional("SUPABASE_PROJECT_REF") || supabaseUrl.match(/^https:\/\/([a-z0-9-]+)\.supabase\.co/i)?.[1];
const accessToken = required("SUPABASE_ACCESS_TOKEN");
const nativeRedirect = optional("NEXT_PUBLIC_VELA_AUTH_REDIRECT_URL") || "com.vela.health://auth/callback";
const siteUrl = optional("NEXT_PUBLIC_SITE_URL") || nativeRedirect;

if (!projectRef) throw new Error("Could not derive Supabase project ref from NEXT_PUBLIC_VELA_SUPABASE_URL.");

const redirectUrls = [
  nativeRedirect,
  "http://localhost:3000/**",
  "http://localhost:3001/**",
  "http://localhost:3002/**",
  optional("NEXT_PUBLIC_SITE_URL"),
]
  .filter(Boolean)
  .filter((value, index, values) => values.indexOf(value) === index);

const payload = {
  site_url: siteUrl,
  uri_allow_list: redirectUrls.join(","),
  disable_signup: false,
  external_email_enabled: true,
  mailer_autoconfirm: true,
  password_min_length: 8,
};

const smtpFields = {
  smtp_admin_email: optional("VELA_SMTP_ADMIN_EMAIL"),
  smtp_host: optional("VELA_SMTP_HOST"),
  smtp_port: optional("VELA_SMTP_PORT"),
  smtp_user: optional("VELA_SMTP_USER"),
  smtp_pass: optional("VELA_SMTP_PASS"),
  smtp_sender_name: optional("VELA_SMTP_SENDER_NAME") || "Vela",
};

const hasAnySmtp = Object.entries(smtpFields)
  .filter(([key]) => key !== "smtp_sender_name")
  .some(([, value]) => Boolean(value));
const hasAllSmtp = ["smtp_admin_email", "smtp_host", "smtp_port", "smtp_user", "smtp_pass"]
  .every((key) => Boolean(smtpFields[key]));

if (hasAnySmtp && !hasAllSmtp) {
  throw new Error("SMTP env is incomplete. Set VELA_SMTP_ADMIN_EMAIL, VELA_SMTP_HOST, VELA_SMTP_PORT, VELA_SMTP_USER, and VELA_SMTP_PASS.");
}

if (hasAllSmtp) {
  Object.assign(payload, smtpFields, {
    smtp_max_frequency: Number(optional("VELA_SMTP_MAX_FREQUENCY") || 60),
  });
}

const response = await fetch(`https://api.supabase.com/v1/projects/${projectRef}/config/auth`, {
  method: "PATCH",
  headers: {
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify(payload),
});

const body = await response.text();
if (!response.ok) {
  let message = body;
  try {
    const parsed = JSON.parse(body);
    message = parsed.message || parsed.error || parsed.msg || body;
  } catch {}
  throw new Error(`Supabase auth config update failed (${response.status}): ${message}`);
}

console.log(JSON.stringify({
  ok: true,
  projectRef,
  redirectUrls,
  passwordLoginEnabled: true,
  emailAutoConfirmEnabled: true,
  smtpConfigured: hasAllSmtp,
}, null, 2));
