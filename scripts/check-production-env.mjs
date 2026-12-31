// Checks production settings without printing any secret.
//
// 1. Get the production values into a local file (never commit it; .env* is git-ignored):
//      npx vercel@latest env pull .env.production.check --environment=production
// 2. Run:  node scripts/check-production-env.mjs .env.production.check
// 3. Delete the file:  rm .env.production.check
//
// Prints only yes/no answers, the Neon branch name and the Google provider type.
// Exit code 0 = every check passed.

import { readFileSync, existsSync } from "node:fs";

const file = process.argv[2];
if (!file || !existsSync(file)) {
  console.error("Usage: node scripts/check-production-env.mjs <production env file>");
  process.exit(2);
}

function readEnv(path) {
  const env = {};
  if (!existsSync(path)) return env;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m) env[m[1]] = m[2].replace(/^"(.*)"$/, "$1").replace(/^'(.*)'$/, "$1");
  }
  return env;
}

const prod = readEnv(file);
const dev = readEnv(".env.local");
let failed = 0;
const report = (ok, text, warnOnly = false) => {
  if (!ok && !warnOnly) failed++;
  console.log(`${ok ? "ok  " : warnOnly ? "warn" : "FAIL"} ${text}`);
};

// Neon endpoint id ("ep-...") from a connection string or auth URL host. Never printed.
function endpointId(value) {
  try {
    const host = new URL(value).hostname;
    const first = host.split(".")[0];
    return first.startsWith("ep-") ? first.replace(/-pooler$/, "") : null;
  } catch {
    return null;
  }
}

// 1. Everything needed is set
const required = [
  "DATABASE_URL", "NEON_AUTH_BASE_URL", "NEON_AUTH_COOKIE_SECRET", "NEXT_PUBLIC_APP_URL",
  "CRON_SECRET", "TELEGRAM_BOT_TOKEN", "TELEGRAM_BOT_USERNAME", "TELEGRAM_WEBHOOK_SECRET",
  "NEON_API_KEY", "NEON_PROJECT_ID", "NEON_BRANCH_ID",
];
for (const name of required) report(Boolean(prod[name]), `${name} is set`);
report((prod.NEON_AUTH_COOKIE_SECRET ?? "").length >= 32, "NEON_AUTH_COOKIE_SECRET is at least 32 characters");
report(/^[A-Za-z0-9_-]{1,256}$/.test(prod.TELEGRAM_WEBHOOK_SECRET ?? ""), "TELEGRAM_WEBHOOK_SECRET uses only letters, digits, _ and - (Telegram's rule)");
report((prod.NEXT_PUBLIC_APP_URL ?? "").startsWith("https://"), "NEXT_PUBLIC_APP_URL is https");
report(prod.AI_ENABLED !== "true" || Boolean(prod.ANTHROPIC_API_KEY), "AI is off, or ANTHROPIC_API_KEY is set");

// 2. Production is not the dev branch, and data and sign-in are on the same branch
const prodDb = endpointId(prod.DATABASE_URL);
const prodAuth = endpointId(prod.NEON_AUTH_BASE_URL);
const devDb = endpointId(dev.DATABASE_URL);
report(Boolean(prodDb), "DATABASE_URL is a Neon connection string");
report(Boolean(devDb) && prodDb !== devDb, "production DATABASE_URL is not the dev database in .env.local");
report(Boolean(prodAuth) && prodAuth === prodDb, "sign-in (NEON_AUTH_BASE_URL) and data (DATABASE_URL) use the same Neon branch");

// 3. Secrets are not copied from dev
for (const name of ["NEON_AUTH_COOKIE_SECRET", "TELEGRAM_WEBHOOK_SECRET", "CRON_SECRET", "TELEGRAM_BOT_TOKEN", "RATE_LIMIT_SALT"]) {
  if (prod[name] && dev[name]) report(prod[name] !== dev[name], `${name} differs from dev`);
}

// 4. Ask the Neon API which branch this is, and whether Google uses Neon's shared keys
if (prod.NEON_API_KEY && prod.NEON_PROJECT_ID && prodDb) {
  const api = async (path) => {
    const r = await fetch(`https://console.neon.tech/api/v2/projects/${encodeURIComponent(prod.NEON_PROJECT_ID)}${path}`, {
      headers: { Authorization: `Bearer ${prod.NEON_API_KEY}`, Accept: "application/json" },
    });
    if (!r.ok) throw new Error(`Neon API ${path.split("/")[1]} answered ${r.status}`);
    return r.json();
  };
  try {
    const { endpoint } = await api(`/endpoints/${prodDb}`);
    const { branch } = await api(`/branches/${endpoint.branch_id}`);
    console.log(`info Neon branch of production DATABASE_URL: "${branch.name}" (default: ${branch.default}, protected: ${branch.protected})`);
    report(branch.default === true || branch.primary === true, "it is the project's default (production) branch");
    report(branch.protected === true, "the production branch is protected", true);
    report(endpoint.type === "read_write", "the endpoint can write (not a read replica)");
    report(prod.NEON_BRANCH_ID === endpoint.branch_id, "NEON_BRANCH_ID (used to delete logins) is that same branch");

    const { providers } = await api(`/branches/${endpoint.branch_id}/auth/oauth_providers`);
    const google = (providers ?? []).find((p) => p.id === "google");
    if (!google) {
      console.log("info Google sign-in is not configured on the production branch");
    } else {
      console.log(`info Google sign-in provider type: "${google.type}"`);
      report(google.type === "standard", "Google uses your own keys, not Neon's shared development keys");
    }
  } catch (error) {
    report(false, `Neon API check could not finish: ${error.message}`);
  }
} else {
  report(false, "Neon API check skipped: needs NEON_API_KEY and NEON_PROJECT_ID in the production values");
}

console.log(failed === 0 ? "\nAll production checks passed." : `\n${failed} check(s) failed.`);
process.exit(failed === 0 ? 0 : 1);
