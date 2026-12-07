// Generates the website's module pages and the module lists that link to them.
//
//   node scripts/site-pages.mjs
//
// Reads scripts/site-modules.mjs (the list) and scripts/site-modules.json (chapters + screenshots,
// written by scripts/site-webp.py). Writes:
//   site/modules/index.html, site/modules/<slug>.html          (English)
//   site/fr/modules/index.html, site/fr/modules/<slug>.html    (French)
//   the block between <!-- modules:start --> and <!-- modules:end --> of site/index.html and site/fr/index.html
//   site/sitemap.xml
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SITE_MODULES, GROUPS } from "./site-modules.mjs";
import { createHash } from "node:crypto";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
// Cache-busting token: assets are cached 24h, so a CSS/JS change must change the URL.
const V = createHash("md5").update(fs.readFileSync(path.join(ROOT, "site/assets/style.css"))).update(fs.readFileSync(path.join(ROOT, "site/assets/site.js"))).digest("hex").slice(0, 8);
const bust = (html) => html.replace(/\/assets\/(style\.css|site\.js)(\?v=[a-z0-9]+)?"/g, `/assets/$1?v=${V}"`);
const SITE = path.join(ROOT, "site");
const BASE = "https://getcolvio.com";
const STORE = "https://chromewebstore.google.com/detail/colvio-for-dynamics-365/edieednbdaclheikneelkjfbckibhdgl";
const LINKEDIN = "https://www.linkedin.com/company/colviod365/";
const DATA = JSON.parse(fs.readFileSync(path.join(ROOT, "scripts", "site-modules.json"), "utf8"));
// module videos (scripts/site-videos.mjs): { scene: { en: seconds, fr: seconds } }
const VIDEOS = fs.existsSync(path.join(ROOT, "scripts", "site-videos.json")) ? JSON.parse(fs.readFileSync(path.join(ROOT, "scripts", "site-videos.json"), "utf8")) : {};
// mobile crops (scripts/site-crops.py): the shot without sidebar and empty space
const CROPS = fs.existsSync(path.join(ROOT, "scripts", "site-crops.json")) ? JSON.parse(fs.readFileSync(path.join(ROOT, "scripts", "site-crops.json"), "utf8")) : {};

// ?v=<content hash>: images are cached 24 h, and a regenerated shot keeps its file name
const IMGV = {};
const iv = (src) => IMGV[src] ||= `/assets/img/${src}?v=${createHash("md5").update(fs.readFileSync(path.join(SITE, "assets/img", src))).digest("hex").slice(0, 8)}`;
// <picture>: full shot on wide screens, the cropped one on phones
function pic(src, w, h, alt, attrs = 'loading="lazy"') {
  const c = CROPS[src];
  const img = `<img src="${iv(src)}" width="${w}" height="${h}" ${attrs} alt="${alt}">`;
  return c ? `<picture><source media="(max-width: 700px)" srcset="${iv(c.m)}" width="${c.w}" height="${c.h}">${img}</picture>` : img;
}
// a wide crop pans sideways on phones, so its text stays readable
const pans = (src) => { const c = CROPS[src]; return !!c && c.w / c.h > 1.25; };
function shot(src, w, h, alt, lang) {
  const pan = pans(src);
  return `<div class="shot"><a class="show-img${pan ? " pan" : ""}" href="${iv(src)}" title="${T[lang].zoom}">${pic(src, w, h, alt)}</a>${pan ? `<p class="pan-hint">${T[lang].pan}</p>` : ""}</div>`;
}

// A module video: only its poster loads with the page; the MP4 streams once play is pressed (assets/site.js).
function video(scene, lang, label) {
  const secs = VIDEOS[scene]?.[lang];
  if (!secs) return "";
  const t = T[lang], len = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  const name = esc(t.watch.replace("{0}", label));
  return `    <figure class="video mod-video">
      <button type="button" data-video="/assets/video/${scene}-${lang}.mp4" aria-label="${name} (${len})">
        <img src="/assets/video/${scene}-${lang}.webp" width="1280" height="720" loading="lazy" alt="">
        <span class="play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg></span>
        <span class="video-len">${t.videoWord} · ${len}</span>
      </button>
    </figure>`;
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const T = {
  en: {
    home: "/", modules: "/modules/", other: "/fr/", otherLang: "fr", otherLabel: "FR", otherName: "Français",
    install: "Install", add: "Add to Chrome — it's free", store: STORE,
    navFeatures: "Features", navModules: "Modules", navPrivacy: "Privacy", navFaq: "FAQ",
    privacyHref: "/#privacy", faqHref: "/#faq", featuresHref: "/#features",
    allModules: "All modules", modulesTitle: "Every Colvio module", modulesLead: "24 modules in one side panel, for data, development and administration. Pick one to see what it does, screen by screen.",
    moduleWord: "module", demo: "Screens from Colvio's demo mode: sample data, no real organization.",
    seeAlso: "Other modules", tryIt: "Try it on your next Dynamics 365 tab", tryLead: "Free, open source, no account. Open Dynamics 365, click the Colvio icon, and you're in.",
    footer: "© 2026 Zakaria Missoum · Colvio is free software under the MIT license. Not affiliated with Microsoft.",
    privacy: "Privacy", skip: "Skip to content", zoom: "Open the full-size screenshot", pan: "Swipe to see more · tap to enlarge", allLink: "See every module →",
    groupsHeading: "One side panel, three toolboxes", groupsEyebrow: "24 modules",
    watch: "Play the video: {0}", videoWord: "Video",
  },
  fr: {
    home: "/fr/", modules: "/fr/modules/", other: "/", otherLang: "en", otherLabel: "EN", otherName: "English",
    install: "Installer", add: "Ajouter à Chrome, c'est gratuit", store: STORE + "?hl=fr",
    navFeatures: "Fonctionnalités", navModules: "Modules", navPrivacy: "Confidentialité", navFaq: "FAQ",
    privacyHref: "/fr/#confidentialite", faqHref: "/fr/#faq", featuresHref: "/fr/#fonctionnalites",
    allModules: "Tous les modules", modulesTitle: "Tous les modules de Colvio", modulesLead: "24 modules dans un seul panneau latéral, pour les données, le développement et l'administration. Choisissez-en un pour voir ce qu'il fait, écran par écran.",
    moduleWord: "module", demo: "Écrans du mode démo de Colvio : données d'exemple, aucune vraie organisation.",
    seeAlso: "Autres modules", tryIt: "Essayez-le sur votre prochain onglet Dynamics 365", tryLead: "Gratuit, open source, sans compte. Ouvrez Dynamics 365, cliquez sur l'icône Colvio, c'est parti.",
    footer: "© 2026 Zakaria Missoum · Colvio est un logiciel libre sous licence MIT. Sans lien avec Microsoft.",
    privacy: "Confidentialité", skip: "Aller au contenu", zoom: "Ouvrir la capture en taille réelle", pan: "Glissez pour voir la suite · touchez pour agrandir", allLink: "Voir tous les modules →",
    groupsHeading: "Un panneau latéral, trois boîtes à outils", groupsEyebrow: "24 modules",
    watch: "Lire la vidéo : {0}", videoWord: "Vidéo",
  },
};

const tagline = (m, lang) => m.tagline ? m.tagline[lang] : DATA[m.id][0].tagline[lang];
const pageUrl = (m, lang) => (lang === "fr" ? "/fr" : "") + `/modules/${m.slug}`;

function head(lang, { title, desc, path: p, alt, image }) {
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${BASE}${p}">
<link rel="alternate" hreflang="${lang}" href="${BASE}${p}">
<link rel="alternate" hreflang="${T[lang].otherLang}" href="${BASE}${alt}">
<link rel="alternate" hreflang="x-default" href="${BASE}${lang === "en" ? p : alt}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Colvio">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${BASE}${p}">
<meta property="og:image" content="${BASE}/assets/img/${image || "og.png"}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0B0E14">
<link rel="icon" href="/assets/img/colvio.svg" type="image/svg+xml">
<link rel="icon" href="/favicon.png" type="image/png">
<link rel="apple-touch-icon" href="/assets/img/icon192.png">
<link rel="stylesheet" href="/assets/style.css?v=${V}">
<script src="/assets/site.js?v=${V}"></script>
</head>
<body>
<a class="skip" href="#main">${T[lang].skip}</a>
<header class="top">
  <div class="wrap">
    <a class="brand" href="${T[lang].home}"><img src="/assets/img/colvio.svg" alt="" width="32" height="32">Colvio</a>
    <nav class="nav" aria-label="Main">
      <a href="${T[lang].featuresHref}">${T[lang].navFeatures}</a>
      <a href="${T[lang].modules}">${T[lang].navModules}</a>
      <a href="${T[lang].privacyHref}">${T[lang].navPrivacy}</a>
      <a href="${T[lang].faqHref}">${T[lang].navFaq}</a>
      <a href="https://github.com/zmissoum/colvio">GitHub</a>
    </nav>
    <a class="lang" href="${alt}" hreflang="${T[lang].otherLang}" lang="${T[lang].otherLang}" data-lang="${T[lang].otherLang}">${T[lang].otherLabel}</a>
    <a class="btn btn-primary btn-sm" href="${T[lang].store}">${T[lang].install}</a>
  </div>
</header>
<main id="main">
`;
}

function foot(lang, alt) {
  const t = T[lang];
  return `<section class="final">
  <div class="wrap">
    <h2>${t.tryIt}</h2>
    <p class="sub">${t.tryLead}</p>
    <div class="cta"><a class="btn btn-primary" href="${t.store}">${t.add}</a></div>
  </div>
</section>
</main>
<footer>
  <div class="wrap">
    <span>${t.footer}</span>
    <nav aria-label="Footer">
      <a href="${t.modules}">${t.allModules}</a>
      <a href="/privacy"${lang === "fr" ? ' hreflang="en"' : ""}>${t.privacy}</a>
      <a href="https://github.com/zmissoum/colvio">GitHub</a>
      <a href="${LINKEDIN}">LinkedIn</a>
      <a href="${alt}" hreflang="${t.otherLang}" lang="${t.otherLang}" data-lang="${t.otherLang}">${t.otherName}</a>
    </nav>
  </div>
</footer>
</body>
</html>
`;
}

// Module cards grouped as in the panel's sidebar.
function groupCards(lang, current) {
  return `<div class="groups">
${Object.keys(GROUPS).map(g => `      <div class="card group">
        <h3><span>${GROUPS[g][lang]}</span></h3>
        <ul>
${SITE_MODULES.filter(m => m.group === g).map(m => `          <li${m.id === current ? ' class="here"' : ""}><a href="${pageUrl(m, lang)}"><b>${esc(m.name[lang])}</b>${esc(tagline(m, lang))}</a></li>`).join("\n")}
        </ul>
      </div>`).join("\n")}
    </div>`;
}

function chapterBlocks(m, lang) {
  const blocks = [];
  if (m.static) {
    m.static[lang].forEach(([title, text], i) => blocks.push({ title, text, img: i === 0 ? `m/ops/01-${lang}.webp` : null, w: 1280, h: 800 }));
  } else {
    const sections = DATA[m.id];
    sections.forEach((s, si) => {
      if (si > 0) blocks.push({ heading: s.tagline[lang], label: s.label });
      if (s.scene) blocks.push({ video: video(s.scene, lang, si > 0 ? s.tagline[lang] : m.name[lang]) });
      for (const ch of s.chapters) if (ch.img) blocks.push({ title: ch[lang][0], text: ch[lang][1], img: ch.img, w: 1280, h: 720 });
    });
  }
  let side = 0;
  return blocks.map(b => {
    if (b.video !== undefined) return b.video;
    if (b.heading) { side = 0; return `    <h2 class="mod-sub">${esc(b.heading)}</h2>`; }
    const img = b.img ? shot(b.img, b.w, b.h, esc(b.title), lang) : "";
    const cls = b.img ? `show${side++ % 2 ? " rev" : ""}` : "show text-only";
    return `    <div class="${cls}">
      <div class="show-text"><h3>${esc(b.title)}</h3><p>${esc(b.text)}</p></div>
      ${img}
    </div>`;
  }).filter(Boolean).join("\n");
}

function modulePage(m, lang) {
  const t = T[lang];
  const other = lang === "en" ? "fr" : "en";
  const p = pageUrl(m, lang), alt = pageUrl(m, other);
  const firstImg = m.static ? `m/ops/01-${lang}.webp` : DATA[m.id].flatMap(s => s.chapters).find(c => c.img)?.img;
  const others = SITE_MODULES.filter(x => x.id !== m.id);
  return head(lang, { title: `${m.name[lang]} — Colvio for Dynamics 365`, desc: tagline(m, lang), path: p, alt, image: firstImg }) +
`<section class="hero mod-hero">
  <div class="wrap">
    <p class="crumbs"><a href="${t.modules}">${t.allModules}</a> <span aria-hidden="true">/</span> ${GROUPS[m.group][lang]}</p>
    <h1>${esc(m.name[lang])}</h1>
    <p class="lead">${esc(tagline(m, lang))}</p>
    <div class="cta"><a class="btn btn-primary" href="${t.store}">${t.add}</a></div>
  </div>
</section>
<section class="mod-body">
  <div class="wrap">
${chapterBlocks(m, lang)}
    <p class="demo-note">${t.demo}</p>
  </div>
</section>
<section class="alt">
  <div class="wrap">
    <h2>${t.seeAlso}</h2>
    <div class="mod-links">
${others.map(o => `      <a href="${pageUrl(o, lang)}">${esc(o.name[lang])}</a>`).join("\n")}
    </div>
  </div>
</section>
` + foot(lang, alt);
}

function indexPage(lang) {
  const t = T[lang];
  const p = lang === "fr" ? "/fr/modules/" : "/modules/", alt = lang === "fr" ? "/modules/" : "/fr/modules/";
  return head(lang, { title: `${t.modulesTitle} — Colvio for Dynamics 365`, desc: t.modulesLead, path: p, alt }) +
`<section class="hero mod-hero">
  <div class="wrap">
    <h1>${t.modulesTitle}</h1>
    <p class="lead">${t.modulesLead}</p>
  </div>
</section>
<section class="mod-body">
  <div class="wrap">
    ${groupCards(lang)}
  </div>
</section>
` + foot(lang, alt);
}

for (const lang of ["en", "fr"]) {
  const dir = path.join(SITE, ...(lang === "fr" ? ["fr"] : []), "modules");
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), indexPage(lang));
  for (const m of SITE_MODULES) fs.writeFileSync(path.join(dir, `${m.slug}.html`), modulePage(m, lang));

  // the landing page's module list
  const landing = path.join(SITE, ...(lang === "fr" ? ["fr"] : []), "index.html");
  const html = fs.readFileSync(landing, "utf8");
  const start = "<!-- modules:start -->", end = "<!-- modules:end -->";
  if (!html.includes(start)) throw new Error(`${landing}: no ${start} marker`);
  const block = `${start}
    <p class="eyebrow">${T[lang].groupsEyebrow}</p>
    <h2>${T[lang].groupsHeading}</h2>
    ${groupCards(lang)}
    <p class="sub"><a href="${T[lang].modules}">${T[lang].allLink}</a></p>
    ${end}`;
  let out = html.slice(0, html.indexOf(start)) + block + html.slice(html.indexOf(end) + end.length);
  // feature shots: <!-- shot NAME.webp | ALT --> … <!-- /shot -->  (first run converts the plain <div class="show-img"><img …></div>)
  out = out.replace(/<div class="show-img"><img src="\/assets\/img\/([^"]+)" width="1280" height="800" loading="lazy" alt="([^"]*)"><\/div>/g, '<!-- shot $1 | $2 --><!-- /shot -->')
    .replace(/<!-- shot (\S+) \| ([^>]*?) -->[\s\S]*?<!-- \/shot -->/g, (_, src, alt) => `<!-- shot ${src} | ${alt} -->${shot(src, 1280, 800, alt, lang)}<!-- /shot -->`);
  // hero: cropped on phones too, no link
  out = out.replace(/(<div class="hero-shot">\s*)(?:<picture>[\s\S]*?<\/picture>|<img src="\/assets\/img\/([^"]+)"[^>]*>)/, (m0, pre) => {
    const mm = m0.match(/<img src="\/assets\/img\/([^"?]+)[^"]*"[^>]*? alt="([^"]*)"/);
    return pre + pic(mm[1], 1280, 800, mm[2], 'fetchpriority="high"');
  });
  fs.writeFileSync(landing, bust(out));
}

// sitemap: every page with its other-language twin
const pairs = [["/", "/fr/"], ["/modules/", "/fr/modules/"], ...SITE_MODULES.map(m => [pageUrl(m, "en"), pageUrl(m, "fr")])];
const url = (loc, en, fr) => `  <url>
    <loc>${BASE}${loc}</loc>
    <xhtml:link rel="alternate" hreflang="en" href="${BASE}${en}"/>
    <xhtml:link rel="alternate" hreflang="fr" href="${BASE}${fr}"/>
  </url>`;
fs.writeFileSync(path.join(SITE, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${pairs.flatMap(([en, fr]) => [url(en, en, fr), url(fr, en, fr)]).join("\n")}
  <url><loc>${BASE}/privacy</loc></url>
</urlset>
`);
console.log(`module pages: ${SITE_MODULES.length} × 2 languages + 2 indexes; sitemap: ${pairs.length * 2 + 1} URLs`);
