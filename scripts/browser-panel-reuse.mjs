/**
 * browser-panel-reuse.mjs — in a REAL Chromium with the built extension (dist/) loaded: two clicks
 * on the Colvio icon from the same environment leave ONE Colvio tab, a click from another
 * environment opens its own.
 *
 * Usage: npm run build && npm run test:browser
 *
 * The toolbar icon can't be clicked by Playwright, so the click's tab work — openOrgPanel, the code
 * the service worker's chrome.action.onClicked runs (src/panelOpen.js) — is called from an
 * extension page, with the browser's real chrome.tabs / chrome.runtime and the same permissions.
 * The D365 environments are served locally by Playwright (no network).
 * Needs Playwright with a Chromium (not a dependency of the extension):
 *   npm i --no-save playwright && npx playwright install chromium
 * COLVIO_CHROMIUM=<path> runs another Chromium build — the bug this guards against showed on
 * Chromium 141 (Chrome for Testing 141.0.7390.122), where an extension without the "tabs"
 * permission can't see its own tabs' URLs; the bundled recent Chromium shows them.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");
const { chromium } = createRequire(import.meta.url)("playwright");

if (!fs.existsSync(path.join(DIST, "panelOpen.js"))) {
  console.error("❌ dist/panelOpen.js not found. Run `npm run build` first.");
  process.exit(1);
}

const DEV = "https://contoso-dev.crm4.dynamics.com", PROD = "https://contoso.crm4.dynamics.com";
const launch = process.env.COLVIO_CHROMIUM
  ? { executablePath: process.env.COLVIO_CHROMIUM, headless: true }
  : { channel: "chromium" }; // the new headless mode: the only one that loads extensions
const context = await chromium.launchPersistentContext("", {
  ...launch,
  args: [`--disable-extensions-except=${DIST}`, `--load-extension=${DIST}`],
});
const failures = [];
const check = (ok, what) => { console.log(`  ${ok ? "✓" : "✗"} ${what}`); if (!ok) failures.push(what); };
try {
  await context.route(/^https:\/\/[^/]*\.dynamics\.com\//, (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>Dynamics 365</title><p>D365</p>" }));
  let [sw] = context.serviceWorkers();
  if (!sw) sw = await context.waitForEvent("serviceworker");
  const extId = new URL(sw.url()).host;
  console.log(`🧪 Colvio icon twice on one environment — ${context.browser()?.version?.() || "Chromium"}`);

  for (const org of [DEV, PROD]) await (await context.newPage()).goto(`${org}/main.aspx`);
  // an extension page to drive chrome.* from (panel.html without an org: no environment's panel)
  const driver = await context.newPage();
  await driver.goto(`chrome-extension://${extId}/panel.html`);

  const click = (org) => driver.evaluate(async (org) => {
    const { openOrgPanel } = await import(chrome.runtime.getURL("panelOpen.js"));
    const [tab] = await chrome.tabs.query({ url: org + "/*" }); // host permission: this one is visible
    if (!tab) throw new Error(`no tab of ${org}`);
    return openOrgPanel(chrome, tab, org);
  }, org);
  const panelsOf = (org) => context.pages().filter(p => {
    try { return new URL(p.url()).searchParams.get("orgUrl") === org; } catch { return false; }
  }).length;
  // a tab created by chrome.tabs.create reaches context.pages() a moment later
  const settle = async (org, n) => { for (let i = 0; i < 50 && panelsOf(org) < n; i++) await driver.waitForTimeout(100); await driver.waitForTimeout(300); return panelsOf(org); };

  const first = await click(DEV);
  check(first.action === "created" && await settle(DEV, 1) === 1, "first click on DEV opens a Colvio tab");
  const second = await click(DEV);
  check(second.action === "focused" && second.tabId === first.tabId, `second click on DEV focuses it (got ${second.action})`);
  const devCount = await settle(DEV, 2);
  check(devCount === 1, `still one DEV Colvio tab (found ${devCount})`);
  const prod = await click(PROD);
  check(prod.action === "created" && await settle(PROD, 1) === 1 && panelsOf(DEV) === 1, "PROD gets its own, DEV's is left alone");
  const prodAgain = await click(PROD);
  check(prodAgain.tabId === prod.tabId && await settle(PROD, 2) === 1, "second click on PROD focuses PROD's");
} finally {
  await context.close();
}
if (failures.length) { console.error(`\n❌ ${failures.length} check(s) failed`); process.exit(1); }
console.log("\n✅ One Colvio tab per environment");
