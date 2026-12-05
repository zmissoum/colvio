// Screenshots for the website (site/), taken from the BUILT panel (dist/) in demo mode — no real org.
//
//   npm run build && node scripts/site-shots.mjs <outDir>
//
// Writes <outDir>/<lang>/<module>.png for every sidebar module, in English and French UI, at
// 1280×800 CSS px and device scale 2 (2560×1600 files), so they stay sharp on retina screens.
// Convert them for the site with:  python3 scripts/site-webp.py <outDir> site/assets/img/modules
// Needs Playwright with a Chromium (not a dependency of the extension).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "tools", "site-shots"));
const { chromium } = createRequire(import.meta.url)("playwright");
const LOCALES = {
  en: (await import(new URL("../src/locales/en.js", import.meta.url))).default,
  fr: (await import(new URL("../src/locales/fr.js", import.meta.url))).default,
};

// Sidebar module ids (same list as scripts/smoke.mjs, without Help).
export const MODULES = ["explorer", "loader", "recyclebin", "show", "apitester", "script", "metadata", "automation", "apps",
  "graph", "schema", "solutions", "envvars", "webres", "translations", "licenses", "bu", "security", "teams",
  "adoption", "logins", "storage", "health", "ops"];

const vis = (p, t) => p.locator(`text="${t}" >> visible=true`).first();
const selectWith = (p, v) => p.locator("select >> visible=true").filter({ has: p.locator(`option[value="${v}"]`) }).first();
const tryStep = async (fn) => { try { await fn(); } catch { /* a demo detail changed: keep the default view */ } };

// Extra steps after opening a module, so the shot shows the module at work rather than empty.
const STEPS = {
  explorer: async (p) => {
    await vis(p, "Account").click(); await p.waitForTimeout(800);
    await selectWith(p, "accountnumber").selectOption("accountnumber");
    await selectWith(p, "startswith").selectOption("startswith");
    await p.getByPlaceholder(/text|texte/).first().fill("ACC");
    await p.getByRole("button", { name: /Execute|Exécuter/ }).first().click(); await p.waitForTimeout(1500);
    await p.evaluate(() => { for (const el of document.querySelectorAll("span")) if (el.textContent.trim() === "· mock") el.style.display = "none"; });
  },
  show: async (p) => { await p.getByRole("button", { name: /^(Inspect|Inspecter)$/ }).click(); await p.waitForTimeout(1800); },
  security: async (p) => {
    await vis(p, "Sales Manager").click(); await p.waitForTimeout(1800);
    await p.getByRole("button", { name: /Matrix|Matrice/ }).first().click(); await p.waitForTimeout(1800);
  },
  adoption: async (p) => { await p.waitForTimeout(2000); },
  storage: async (p) => { await p.waitForTimeout(3500); },
  health: async (p) => { await p.waitForTimeout(2500); },
};

const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json" };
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
  for (const lang of ["en", "fr"]) {
    const L = LOCALES[lang];
    fs.mkdirSync(path.join(OUT, lang), { recursive: true });
    const context = await browser.newContext({ viewport: { width: +(process.env.SHOT_W || 1280), height: +(process.env.SHOT_H || 800) }, deviceScaleFactor: +(process.env.SHOT_DSF || 2), locale: lang === "fr" ? "fr-FR" : "en-US" });
    try { await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(url).origin }); } catch { /* unsupported */ }
    await context.addInitScript((loc) => {
      try { localStorage.setItem("colvio_tour_done", "1"); localStorage.setItem("colvio_locale", loc); localStorage.setItem("colvio_theme", "dark"); } catch { /* blocked */ }
    }, lang);
    for (const id of MODULES) {
      // a fresh page per module: each shot starts from the module's own first screen
      const page = await context.newPage();
      await page.goto(url);
      await page.getByRole("button", { name: /Demo|démo/i }).first().click();
      const label = L[`nav.${id}`];
      const btn = page.locator("button", { hasText: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) }).first();
      try {
        await btn.waitFor({ timeout: 15000 });
        await page.waitForTimeout(600);
        await btn.click(); await page.waitForTimeout(1400);
        if (STEPS[id]) await tryStep(() => STEPS[id](page));
        await page.mouse.move(1279, 799);
        await page.screenshot({ path: path.join(OUT, lang, `${id}.png`) });
        console.log("captured", lang, id);
      } catch (e) { failures.push(`${lang}/${id}`); console.log(`  ⚠ ${lang}/${id}: ${String(e).split("\n")[0].slice(0, 160)}`); }
      await page.close();
    }
    await context.close();
  }
} finally { await browser.close(); server.close(); }
if (failures.length) { console.log("✗ failed:", failures.join(", ")); process.exitCode = 1; }
