import { readFileSync, existsSync } from "node:fs";

const env = {};
if (existsSync(".env.local")) {
  for (const line of readFileSync(".env.local", "utf8").split(/\n/)) {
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

if (!projectRef) throw new Error("Could not derive Supabase project ref from NEXT_PUBLIC_VELA_SUPABASE_URL.");

const sql = [
  readFileSync("supabase/schema.sql", "utf8"),
  readFileSync("supabase/ads_schema.sql", "utf8"),
].join("\n\n");

const response = await fetch(`https://api.supabase.com/v1/projects/${projectRef}/database/query`, {
  method: "POST",
  headers: {
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    query: sql,
    read_only: false,
  }),
});

const body = await response.text();
if (!response.ok) {
  let message = body;
  try {
    const parsed = JSON.parse(body);
    message = parsed.message || parsed.error || parsed.msg || body;
  } catch {}
  throw new Error(`Supabase schema apply failed (${response.status}): ${message}`);
}

console.log(JSON.stringify({
  ok: true,
  projectRef,
  files: ["supabase/schema.sql", "supabase/ads_schema.sql"],
}, null, 2));
