// Writes public/offline.html from the "offline" messages in both languages.
// Run: node scripts/build-offline.mjs (also runs before every build).
import { readFileSync, writeFileSync } from "node:fs";

const read = (lang) => JSON.parse(readFileSync(new URL(`../src/messages/${lang}.json`, import.meta.url))).offline;
const km = read("km");
const en = read("en");
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const logo = `<svg width="48" height="48" viewBox="0 0 32 32" aria-hidden="true"><path d="M10 11V9a6 6 0 0 1 12 0v2" fill="none" stroke="#1d4ed8" stroke-width="2.5"/><path d="M5 11h22l2 14a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z" fill="#1d4ed8"/><path d="M4.5 15q11.5 9 23 0" fill="none" stroke="#fff" stroke-width="2"/><circle cx="16" cy="20" r="2.5" fill="#fff"/></svg>`;

const html = `<!doctype html>
<html lang="km">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Kapao</title>
<!-- Generated from src/messages/*.json "offline" by scripts/build-offline.mjs. Do not edit by hand. -->
<style>
:root{--bg:#fff;--text:#111827;--muted:#4b5563;--primary:#1d4ed8;--on-primary:#fff;color-scheme:light}
@media (prefers-color-scheme:dark){:root{--bg:#121212;--text:#f3f4f6;--muted:#a1a1aa;--primary:#60a5fa;--on-primary:#0b1220;color-scheme:dark}}
body{margin:0;background:var(--bg);color:var(--text);font-family:"Kantumruy Pro","Noto Sans Khmer",system-ui,sans-serif;line-height:1.7}
main{max-width:28rem;margin:0 auto;padding:48px 16px;display:flex;flex-direction:column;gap:12px}
h1{font-size:20px;margin:0}p{margin:0;color:var(--muted)}section{display:flex;flex-direction:column;gap:4px}
button{min-height:48px;border:0;border-radius:10px;background:var(--primary);color:var(--on-primary);font:inherit;font-weight:600;margin-top:12px}
</style>
</head>
<body>
<main>
${logo}
<section lang="km"><h1>${esc(km.title)}</h1><p>${esc(km.body)}</p></section>
<section lang="en"><h1>${esc(en.title)}</h1><p>${esc(en.body)}</p></section>
<button type="button" onclick="location.reload()">${esc(km.retry)} · ${esc(en.retry)}</button>
</main>
</body>
</html>
`;

writeFileSync(new URL("../public/offline.html", import.meta.url), html);
