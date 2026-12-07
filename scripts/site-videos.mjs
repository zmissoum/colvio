// Web versions of the module deep-dive videos, for the website's module pages.
//
//   node scripts/site-videos.mjs [renderDir]     (default: tools/video/out/deep)
//
// Takes every colvio_<scene>_<lang>.mp4 rendered by tools/video/make-deep.mjs (1080p) and writes:
//   site/assets/video/<scene>-<lang>.mp4   H.264, no sound track, moov first (streams at once)
//   site/assets/video/<scene>-<lang>.webp  poster: the video's title card
//   scripts/site-videos.json               { scene: { en: seconds, fr: seconds } } read by site-pages.mjs
// The pages load nothing but the poster until the visitor presses play (assets/site.js).
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = process.argv[2] || path.join(ROOT, "tools/video/out/deep");
const OUT = path.join(ROOT, "site/assets/video");
const FFMPEG = process.env.FFMPEG_PATH || "ffmpeg";
const JSON_OUT = path.join(ROOT, "scripts/site-videos.json");
fs.mkdirSync(OUT, { recursive: true });

const index = fs.existsSync(JSON_OUT) ? JSON.parse(fs.readFileSync(JSON_OUT, "utf8")) : {};
const ff = (args) => execFileSync(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: "inherit" });

for (const f of fs.readdirSync(SRC).sort()) {
  const m = f.match(/^colvio_([a-z]+)_(en|fr)\.mp4$/);
  if (!m) continue;
  const [, scene, lang] = m;
  const src = path.join(SRC, f), mp4 = path.join(OUT, `${scene}-${lang}.mp4`), poster = path.join(OUT, `${scene}-${lang}.webp`);
  // already converted from this render: skip (an interrupted run picks up where it stopped)
  const fresh = fs.existsSync(mp4) && fs.existsSync(poster) && fs.statSync(poster).mtimeMs > fs.statSync(src).mtimeMs;
  // UI screencast: mostly still frames, so a high CRF stays sharp; 1080p keeps the text readable full screen.
  if (!fresh) ff(["-i", src, "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "30", "-tune", "stillimage", "-profile:v", "high",
    "-pix_fmt", "yuv420p", "-movflags", "+faststart", mp4]);
  if (!fresh) ff(["-ss", "1", "-i", src, "-frames:v", "1", "-vf", "scale=1280:-2:flags=lanczos", "-c:v", "libwebp", "-quality", "82", poster]);
  let secs = 0;
  try { execFileSync(FFMPEG, ["-hide_banner", "-i", mp4], { stdio: ["ignore", "pipe", "pipe"] }); } catch (e) {
    const d = String(e.stderr).match(/Duration: (\d+):(\d+):([\d.]+)/);
    if (d) secs = Math.round(+d[1] * 3600 + +d[2] * 60 + +d[3]);
  }
  (index[scene] ||= {})[lang] = secs;
  fs.writeFileSync(JSON_OUT, JSON.stringify(Object.fromEntries(Object.entries(index).sort()), null, 1) + "\n");
  console.log(`${scene}-${lang}: ${secs} s, ${(fs.statSync(mp4).size / 1e6).toFixed(1)} MB`);
}
fs.writeFileSync(JSON_OUT, JSON.stringify(Object.fromEntries(Object.entries(index).sort()), null, 1) + "\n");
