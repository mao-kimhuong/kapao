// Checks production settings without printing any secret.
//
// 1. Get the production values into a local file (never commit it; .env* is git-ignored):
//      npx vercel@latest env pull .env.production.check --environment=production
// 2. Run:  node scripts/check-production-env.mjs .env.production.check
// 3. Delete the file:  rm .env.production.check
//
// Prints only yes/no answers, the Neon branch name, the Google provider type,
// the number of migrations and HTTP status codes. Reads the database, never writes.
// Exit code 0 = every check passed.

import { readFileSync, existsSync, readdirSync } from "node:fs";
import { neon } from "@neondatabase/serverless";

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
    report(branch.protected === true, branch.protected ? "the production branch is protected" : "the production branch is not protected (recommended: Neon Console > Branches > production > Protect)", true);
    report(endpoint.type === "read_write", "the endpoint can write (not a read replica)");
    report(prod.NEON_BRANCH_ID === endpoint.branch_id, "NEON_BRANCH_ID (used to delete logins) is that same branch");

    if ((prod.NEXT_PUBLIC_APP_URL ?? "").startsWith("https://")) {
      const site = new URL(prod.NEXT_PUBLIC_APP_URL).origin;
      const { domains } = await api(`/branches/${endpoint.branch_id}/auth/domains`);
      const trusted = (domains ?? []).some((d) => d.domain === site);
      report(trusted, `${site} is a trusted domain on that branch${trusted ? "" : " (fix: node scripts/neon-trusted-domain.mjs <file> --add)"}`);
    }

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


// 5. The production database has every migration (read only)
if (prod.DATABASE_URL) {
  try {
    const db = neon(prod.DATABASE_URL);
    const expected = readdirSync("drizzle").filter((f) => f.endsWith(".sql")).length;
    let applied = 0;
    try {
      [{ applied }] = await db`select count(*)::int as applied from drizzle.__drizzle_migrations`;
    } catch {
      applied = 0;
    }
    report(applied === expected, `production database has all migrations (${applied} of ${expected})${applied < expected ? " - run: DATABASE_URL=<production> npm run db:migrate" : ""}`);
    const [{ ok }] = await db`select to_regclass('public.rate_limits') is not null and to_regclass('public.user_settings') is not null and to_regclass('neon_auth.user') is not null as ok`;
    report(ok, "production tables exist (user_settings, rate_limits, neon_auth.user)");
  } catch (error) {
    report(false, `production database could not be reached (${error.message.split("\n")[0].replace(/postgres(ql)?:\/\/\S+/g, "[url]")})`);
  }
}

// 6. Neon Auth answers
if (prod.NEON_AUTH_BASE_URL) {
  try {
    const r = await fetch(`${prod.NEON_AUTH_BASE_URL.replace(/\/$/, "")}/ok`);
    report(r.ok, `Neon Auth answers (status ${r.status})`);
  } catch {
    report(false, "Neon Auth could not be reached at NEON_AUTH_BASE_URL");
  }
}

// 7. A harmless sign-in try on the live site, with a made-up account.
//    The answer tells where sign-up and sign-in break.
if (!(prod.NEXT_PUBLIC_APP_URL ?? "").startsWith("https://")) {
  report(false, "live sign-in test skipped: set NEXT_PUBLIC_APP_URL to the https address of the site, then redeploy");
} else {
  const app = prod.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  try {
    const r = await fetch(`${app}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "content-type": "application/json", Origin: app },
      body: JSON.stringify({ email: "kapao-check-does-not-exist@example.com", password: "not-a-real-password" }),
      redirect: "manual",
    });
    const body = (await r.text()).slice(0, 300);
    const code = (/"code"\s*:\s*"([A-Z_]+)"/.exec(body) ?? [])[1] ?? "";
    const meaning =
      r.status === 401 && /INVALID_EMAIL_OR_PASSWORD/.test(code) ? "sign-in works (wrong password was refused, as it should be)"
      : r.status === 503 ? "the app says sign-in is not configured: NEON_AUTH_BASE_URL or NEON_AUTH_COOKIE_SECRET (32+ characters) is missing in Vercel, or the deployment is older than the variables (redeploy)"
      : r.status === 403 || /ORIGIN/i.test(code + body) ? "Neon Auth refused the site: add this domain to Neon Console > Auth > trusted domains"
      : r.status === 401 && /vercel/i.test(body) ? "Vercel Deployment Protection is on: visitors must log in to Vercel first (turn it off for production)"
      : r.status === 429 ? "rate limited right now: try again in 15 minutes"
      : r.status >= 500 ? "server error: open Vercel > Logs and search \"app\":\"kapao\" for the line at this time"
      : `unexpected answer (${code || "no code"})`;
    report(r.status === 401 && /INVALID_EMAIL_OR_PASSWORD/.test(code), `live sign-in at ${new URL(app).host}: HTTP ${r.status} - ${meaning}`);
  } catch {
    report(false, "the live site could not be reached at NEXT_PUBLIC_APP_URL");
  }
}

console.log(failed === 0 ? "\nAll production checks passed." : `\n${failed} check(s) failed.`);
process.exit(failed === 0 ? 0 : 1);
