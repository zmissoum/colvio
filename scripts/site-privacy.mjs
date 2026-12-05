// Regenerates site/privacy.html from PRIVACY.md, so the website and the repo never disagree.
// Usage: node scripts/site-privacy.mjs   (run it after editing PRIVACY.md, then commit both)
// A tiny Markdown subset on purpose: headings, paragraphs, lists, tables, **bold**, `code`, [links](url).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const V = createHash("md5").update(fs.readFileSync(path.join(root, "site/assets/style.css"))).update(fs.readFileSync(path.join(root, "site/assets/site.js"))).digest("hex").slice(0, 8);
const md = fs.readFileSync(path.join(root, "PRIVACY.md"), "utf8").replace(/\r\n/g, "\n");

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const inline = (s) => esc(s)
  .replace(/`([^`]+)`/g, "<code>$1</code>")
  .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
  .replace(/\*([^*]+)\*/g, "<em>$1</em>")
  .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
const cells = (line) => line.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

const out = [];
let title = "Privacy Policy";
const lines = md.split("\n");
for (let i = 0; i < lines.length; i++) {
  const line = lines[i];
  if (!line.trim()) continue;
  let m;
  if ((m = line.match(/^# (.+)/))) { title = m[1]; out.push(`<h1>${inline(m[1])}</h1>`); continue; }
  if ((m = line.match(/^#{2,3} (.+)/))) { out.push(`<h2>${inline(m[1])}</h2>`); continue; }
  if (line.startsWith("|")) {
    const rows = [];
    while (i < lines.length && lines[i].startsWith("|")) rows.push(lines[i++]);
    i--;
    const [head, , ...body] = rows;
    out.push("<div class=\"table-scroll\"><table><thead><tr>" + cells(head).map((c) => `<th>${inline(c)}</th>`).join("") + "</tr></thead><tbody>" +
      body.map((r) => "<tr>" + cells(r).map((c) => `<td>${inline(c)}</td>`).join("") + "</tr>").join("") + "</tbody></table></div>");
    continue;
  }
  if (/^[-*] /.test(line)) {
    const items = [];
    while (i < lines.length && /^[-*] /.test(lines[i])) items.push(lines[i++].slice(2));
    i--;
    out.push("<ul>" + items.map((t) => `<li>${inline(t)}</li>`).join("") + "</ul>");
    continue;
  }
  const para = [line];
  while (i + 1 < lines.length && lines[i + 1].trim() && !/^(#|\||[-*] )/.test(lines[i + 1])) para.push(lines[++i]);
  const text = para.join(" ");
  out.push(/^\*\*Last updated/.test(text) ? `<p class="meta">${inline(text)}</p>` : `<p>${inline(text)}</p>`);
}

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="How Colvio handles your data: nothing is collected, nothing leaves your browser, and every permission explained.">
<link rel="canonical" href="https://getcolvio.com/privacy">
<meta name="theme-color" content="#0B0E14">
<link rel="icon" href="/assets/img/colvio.svg" type="image/svg+xml">
<link rel="icon" href="/favicon.png" type="image/png">
<link rel="stylesheet" href="/assets/style.css?v=${V}">
</head>
<body>
<!-- Generated from PRIVACY.md by scripts/site-privacy.mjs — edit PRIVACY.md, not this file. -->
<header class="top">
  <div class="wrap">
    <a class="brand" href="/"><img src="/assets/img/colvio.svg" alt="" width="32" height="32">Colvio</a>
    <nav class="nav" aria-label="Main"><a href="/">Home</a><a href="/fr/" hreflang="fr" lang="fr">Français</a><a href="https://github.com/zmissoum/colvio">GitHub</a><a href="https://www.linkedin.com/company/colviod365/">LinkedIn</a></nav>
    <a class="btn btn-primary btn-sm" href="https://chromewebstore.google.com/detail/colvio-for-dynamics-365/edieednbdaclheikneelkjfbckibhdgl">Install</a>
  </div>
</header>
<main class="doc"><div class="wrap">
${out.join("\n")}
</div></main>
<footer>
  <div class="wrap">
    <span>© 2026 Zakaria Missoum · Colvio is free software under the MIT license. Not affiliated with Microsoft.</span>
    <nav aria-label="Footer"><a href="/">Home</a><a href="https://github.com/zmissoum/colvio">GitHub</a><a href="https://www.linkedin.com/company/colviod365/">LinkedIn</a></nav>
  </div>
</footer>
</body>
</html>
`;
fs.writeFileSync(path.join(root, "site", "privacy.html"), html);
console.log(`site/privacy.html written (${out.length} blocks)`);
