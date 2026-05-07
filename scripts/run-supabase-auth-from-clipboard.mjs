import { spawnSync, execFileSync } from "node:child_process";

function readClipboard() {
  try {
    return execFileSync("pbpaste", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
}

const token = (process.env.SUPABASE_ACCESS_TOKEN || readClipboard()).trim();

if (!/^sbp_[A-Za-z0-9._-]{20,}$/.test(token)) {
  console.error(
    [
      "Missing Supabase Personal Access Token.",
      "Copy a token from https://supabase.com/dashboard/account/tokens and run this command again.",
      "The token is only passed to this setup process and is not printed.",
    ].join("\n"),
  );
  process.exit(1);
}

const result = spawnSync(process.execPath, ["scripts/configure-supabase-auth.mjs"], {
  env: {
    ...process.env,
    SUPABASE_ACCESS_TOKEN: token,
  },
  stdio: "inherit",
});

process.exit(result.status ?? 1);
