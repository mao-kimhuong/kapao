// Shows (and with --add, fixes) Neon Auth's trusted domains on the branch
// your production settings use. Fixes 403 INVALID_ORIGIN on sign-up/sign-in.
//
//   npx vercel@latest env pull .env.production.check --environment=production
//   node scripts/neon-trusted-domain.mjs .env.production.check          # look only
//   node scripts/neon-trusted-domain.mjs .env.production.check --add    # add the site
//   rm .env.production.check
//
// Uses DATABASE_URL (to find the branch), NEXT_PUBLIC_APP_URL (the site),
// NEON_API_KEY and NEON_PROJECT_ID. Prints no secrets.

import { existsSync, readFileSync } from "node:fs";

const file = process.argv[2];
const add = process.argv.includes("--add");
if (!file || !existsSync(file)) {
  console.error("Usage: node scripts/neon-trusted-domain.mjs <production env file> [--add]");
  process.exit(2);
}
const env = Object.fromEntries(
  readFileSync(file, "utf8")
    .split("\n")
    .map((l) => /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(l))
    .filter(Boolean)
    .map((m) => [m[1], m[2].replace(/^"(.*)"$/, "$1").replace(/^'(.*)'$/, "$1")]),
);
for (const name of ["DATABASE_URL", "NEXT_PUBLIC_APP_URL", "NEON_API_KEY", "NEON_PROJECT_ID"]) {
  if (!env[name]) {
    console.error(`${name} is missing in ${file}`);
    process.exit(2);
  }
}

const site = new URL(env.NEXT_PUBLIC_APP_URL).origin; // https://host, no trailing slash
const base = `https://console.neon.tech/api/v2/projects/${encodeURIComponent(env.NEON_PROJECT_ID)}`;
const api = async (path, init = {}) => {
  const r = await fetch(base + path, {
    ...init,
    headers: { Authorization: `Bearer ${env.NEON_API_KEY}`, Accept: "application/json", "Content-Type": "application/json" },
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`Neon API ${init.method ?? "GET"} ${path.split("/").slice(-2).join("/")} answered ${r.status}: ${text.slice(0, 160)}`);
  return text ? JSON.parse(text) : {};
};

const endpointId = new URL(env.DATABASE_URL).hostname.split(".")[0].replace(/-pooler$/, "");
const { endpoint } = await api(`/endpoints/${endpointId}`);
const { branch } = await api(`/branches/${endpoint.branch_id}`);
console.log(`Branch used by production: "${branch.name}" (${branch.id})`);

const list = async () => (await api(`/branches/${branch.id}/auth/domains`)).domains ?? [];
let domains = await list();
console.log("Trusted domains on this branch:", domains.length ? "" : "(none)");
for (const d of domains) console.log(`  ${d.domain}${d.domain === site ? "   <- your site" : ""}`);

if (domains.some((d) => d.domain === site)) {
  console.log(`\nok  ${site} is trusted on this branch.`);
  process.exit(0);
}
if (!add) {
  console.log(`\nFAIL ${site} is NOT trusted on this branch. Run again with --add to add it.`);
  process.exit(1);
}
await api(`/branches/${branch.id}/auth/domains`, {
  method: "POST",
  body: JSON.stringify({ domain: site, auth_provider: "better_auth" }),
});
domains = await list();
const ok = domains.some((d) => d.domain === site);
console.log(ok ? `\nok  added ${site}. Try signing up on the site now.` : `\nFAIL could not confirm ${site} was added.`);
process.exit(ok ? 0 : 1);
