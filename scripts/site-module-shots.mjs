// Screenshots + texts for the website's module pages (site/modules/…), from the BUILT panel (dist/)
// in demo mode — no real org. Reuses the deep-dive video scenes (tools/video/deep/*.mjs): each
// chapter is played, then the screen is captured (no captions, no cursor).
//
//   npm run build && node scripts/site-module-shots.mjs <outDir>
//   python3 scripts/site-webp.py <outDir>                   → site/assets/img/m/<module>/NN.webp
//   node scripts/site-pages.mjs                             → site/modules/*.html + site/fr/modules/*.html
//
// <outDir>/manifest.json lists, per site module, its chapters (EN/FR title + text) and their shots.
// Needs Playwright with a Chromium (not a dependency of the extension).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { SITE_MODULES } from "./site-modules.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "tools", "site-shots"));
const ONLY = process.argv[3] ? process.argv[3].split(",") : null;
const { chromium } = createRequire(import.meta.url)("playwright");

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

// The scenes' helper API (tools/video/lib.mjs helpers()), minus the on-screen cursor and captions.
function helpers(page) {
  const wait = (ms) => page.waitForTimeout(ms);
  const vis = (txt) => page.locator(`text="${txt}" >> visible=true`).first();
  return {
    page, wait, vis,
    async open(label) {
      await page.locator("button", { hasText: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) }).first().click(); await wait(900);
    },
    async click(loc) { await loc.click(); await wait(500); },
    async hover(loc) { try { await loc.hover({ timeout: 3000 }); } catch { /* hover is cosmetic */ } await wait(150); },
    async type(loc, text) { await loc.click(); await loc.pressSequentially(text, { delay: 20 }); },
    async dblclick(loc) { await loc.dblclick(); await wait(500); },
    async select(loc, option) { await loc.selectOption(option); await wait(600); },
    async press(key) { await page.keyboard.press(key); await wait(400); },
    async confirm(answer = "ok") {
      await page.locator('[role="dialog"][aria-modal="true"] [data-confirm="ok"]').first().waitFor({ timeout: 8000 });
      await page.locator(`[data-confirm="${answer}"]`).first().click(); await wait(450);
    },
    async confirmed(loc) { await this.click(loc); await this.confirm("ok"); },
    async scroll(dy) { await page.mouse.move(1000, 520); for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, dy / 6); await wait(70); } },
  };
}

const browser = await chromium.launch(process.env.SMOKE_CHROMIUM ? { executablePath: process.env.SMOKE_CHROMIUM } : {});
const manifest = fs.existsSync(path.join(OUT, "manifest.json")) ? JSON.parse(fs.readFileSync(path.join(OUT, "manifest.json"), "utf8")) : {};
const failures = [];
try {
  for (const mod of SITE_MODULES) {
    if (ONLY && !ONLY.includes(mod.id)) continue;
    const dir = path.join(OUT, mod.id);
    fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
    const sections = [];
    let n = 0;
    for (const sceneKey of mod.scenes) {
      const def = (await import(new URL(`../tools/video/deep/${sceneKey}.mjs`, import.meta.url))).default;
      const context = await browser.newContext({ viewport: { width: +(process.env.SHOT_W || 1280), height: +(process.env.SHOT_H || 720) }, deviceScaleFactor: +(process.env.SHOT_DSF || 2), locale: "en-US" });
      try { await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(url).origin }); } catch { /* unsupported */ }
      await context.addInitScript((extra) => {
        try {
          localStorage.setItem("colvio_tour_done", "1"); localStorage.setItem("colvio_locale", "en"); localStorage.setItem("colvio_theme", "dark");
          for (const [k, v] of Object.entries(extra || {})) localStorage.setItem(k, String(v));
        } catch { /* blocked */ }
        // some scenes drive the video overlay directly: a silent stand-in, nothing drawn on the shots
        const noop = () => {};
        window.__cv = { caption: noop, hideCaption: noop, cursor: noop, ripple: noop, card: noop, hideCard: noop };
      }, def.storage || {});
      const page = await context.newPage();
      await page.goto(url);
      await page.getByRole("button", { name: /Demo Mode/i }).click();
      await page.waitForTimeout(1200);
      const h = helpers(page);
      const chapters = [];
      for (const ch of def.chapters) {
        let ok = true;
        try { await ch.run(h); } catch (e) { ok = false; failures.push(`${mod.id}/${sceneKey}/${ch.key}`); console.log(`  ⚠ ${sceneKey} · ${ch.key}: ${String(e).split("\n")[0].slice(0, 140)}`); }
        await h.wait(500);
        await page.mouse.move(1279, 719);
        // demo mode prints "· mock" where a live org prints the query time: not on the website
        await page.evaluate(() => { for (const el of document.querySelectorAll("span")) if (el.textContent.trim() === "· mock") el.style.display = "none"; });
        let shot = null;
        if (ok) { n++; shot = String(n).padStart(2, "0"); await page.screenshot({ path: path.join(dir, `${shot}.png`) }); }
        const strip = (t) => String(t).replace(/^\d+\s*·\s*/, "");
        chapters.push({ key: ch.key, shot, en: [strip(ch.en[0]), ch.en[1]], fr: [strip(ch.fr[0]), ch.fr[1]] });
      }
      sections.push({ scene: sceneKey, label: def.label, tagline: def.tagline, chapters });
      await context.close();
      console.log(`captured ${mod.id} ← ${sceneKey} (${chapters.filter(c => c.shot).length}/${chapters.length})`);
    }
    manifest[mod.id] = sections;
  }
} finally { await browser.close(); server.close(); }
fs.writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(manifest, null, 1));
if (failures.length) console.log(`✗ ${failures.length} chapters failed (left out of the pages):`, failures.join(", "));
