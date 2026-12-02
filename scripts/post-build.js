/**
 * post-build.js — Copy static files to dist/ after Vite build
 * Works on Windows, macOS, Linux
 */
import { cpSync, existsSync, mkdirSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");
const dist = resolve(root, "dist");

// sandbox.html / sandbox.js: the Script Console runner (manifest sandbox page, not bundled).
// content.js is NOT copied: it is built from src/content/ by vite.content.config.js (npm run build).
const files = ["manifest.json", "background.js", "sandbox.html", "sandbox.js"];
// Pure modules the service worker imports (background.js is an ES module): src/x.js → dist/x.js
const moduleFiles = ["saveCapture.js", "panelRouting.js", "panelOpen.js"];
const dirs = ["icons"];

console.log("📦 Copy static files to dist/...");

// Copy individual files
for (const file of files) {
  const src = resolve(root, file);
  const dest = resolve(dist, file);
  if (existsSync(src)) {
    cpSync(src, dest);
    console.log(`  ✓ ${file}`);
  } else {
    console.warn(`  ⚠ ${file} not found`);
  }
}

for (const file of moduleFiles) {
  const src = resolve(root, "src", file);
  if (existsSync(src)) { cpSync(src, resolve(dist, file)); console.log(`  ✓ ${file} (service worker module)`); }
  else console.warn(`  ⚠ src/${file} not found — the service worker will fail to load`);
}

// Copy directories
for (const dir of dirs) {
  const src = resolve(root, dir);
  const dest = resolve(dist, dir);
  if (existsSync(src)) {
    cpSync(src, dest, { recursive: true });
    console.log(`  ✓ ${dir}/`);
  } else {
    console.warn(`  ⚠ ${dir}/ not found — icons are missing`);
  }
}

console.log("\n✅ Build complete! Load dist/ in chrome://extensions");
