/**
 * smoke.mjs — open every module of the BUILT panel (dist/) in demo mode and fail if one crashes.
 *
 * Usage: npm run build && npm run smoke
 *
 * Unit tests cover the logic; this covers the screens: for each sidebar module it checks that the
 * module renders (no "Something went wrong" error boundary) and that the page logs no error.
 * Needs Playwright with a Chromium (not a dependency of the extension):
 *   npm i --no-save playwright && npx playwright install chromium
 * SMOKE_CHROMIUM=<path> launches another Chromium executable.
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");
const { chromium } = createRequire(import.meta.url)("playwright");
const en = (await import(new URL("../src/locales/en.js", import.meta.url))).default;

// Every module id of src/app.jsx's sidebar, in its order. A module added to the sidebar without
// being listed here makes the run fail (see the "unlisted" check), so the list can't go stale.
const MODULES = ["explorer", "loader", "recyclebin", "show", "apitester", "script", "metadata", "automation", "apps",
  "graph", "schema", "solutions", "envvars", "webres", "translations", "licenses", "bu", "security", "teams",
  "adoption", "logins", "storage", "health", "ops", "help"];

const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json" };

if (!fs.existsSync(path.join(DIST, "panel.html"))) {
  console.error("❌ dist/panel.html not found. Run `npm run build` first.");
  process.exit(1);
}

const server = http.createServer((req, res) => {
  const rel = decodeURIComponent((req.url || "/").split("?")[0]);
  const file = path.normalize(path.join(DIST, rel === "/" ? "panel.html" : rel));
  if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${server.address().port}/panel.html`;

const browser = await chromium.launch(process.env.SMOKE_CHROMIUM ? { executablePath: process.env.SMOKE_CHROMIUM } : {});
const failures = [];
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "en-US" });
  try { await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(url).origin }); } catch { /* not supported */ }
  await context.addInitScript(() => {
    try { localStorage.setItem("colvio_tour_done", "1"); localStorage.setItem("colvio_locale", "en"); } catch { /* storage blocked */ }
  });
  const page = await context.newPage();
  let errors = [];
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", e => errors.push(String(e)));
  await page.goto(url);
  await page.getByRole("button", { name: /Demo Mode/i }).click();

  // Sidebar entries are buttons whose first line is the module's label.
  const navButton = (label) => page.locator("button", { hasText: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) }).first();
  const crashText = en["error.something_wrong"];
  // The sidebar appears once the demo connection and its permission check are done.
  await navButton(en["nav.explorer"]).waitFor({ timeout: 15000 });
  await navButton(en["nav.help"]).waitFor({ timeout: 15000 });
  await page.waitForTimeout(1000);

  const shown = new Set();
  for (const id of Object.keys(en).filter(k => /^nav\.[a-z]+$/.test(k)).map(k => k.slice(4))) {
    if (await navButton(en[`nav.${id}`]).count()) shown.add(id);
  }
  const unlisted = [...shown].filter(id => !MODULES.includes(id));
  if (unlisted.length) failures.push(`sidebar modules missing from scripts/smoke.mjs: ${unlisted.join(", ")}`);

  for (const id of MODULES) {
    const label = en[`nav.${id}`];
    errors = [];
    const btn = navButton(label);
    if (!(await btn.count())) { failures.push(`${id}: no "${label}" entry in the sidebar`); continue; }
    await btn.click();
    await page.waitForTimeout(1200);
    const crashed = await page.locator(`text="${crashText}" >> visible=true`).count();
    if (crashed) failures.push(`${id}: the module crashed ("${crashText}")`);
    if (errors.length) failures.push(`${id}: console error — ${errors[0].slice(0, 300)}`);
    console.log(`${crashed || errors.length ? "✗" : "✓"} ${label}`);
  }
} finally {
  await browser.close();
  server.close();
}

if (failures.length) {
  console.error(`\n❌ ${failures.length} problem(s):\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log(`\n✅ ${MODULES.length} modules opened in demo mode without error.`);
