# Colvio website

Static landing page for Colvio, in English (`/`) and French (`/fr/`), plus the privacy policy (`/privacy`). Plain HTML and CSS, no build step, no framework, no cookies, no analytics.

```
site/
  index.html        English landing page
  fr/index.html     French landing page
  privacy.html      generated from ../PRIVACY.md (node scripts/site-privacy.mjs)
  404.html          Cloudflare Pages serves it for unknown paths
  _headers          security headers (CSP) and asset caching for Cloudflare Pages
  robots.txt, sitemap.xml
  assets/style.css  same identity as the store art: navy radial, Segoe UI, #0066FF / #00B7C3
  assets/site.js    first-visit FR redirect + click-to-load YouTube video
  assets/img/       screenshots cropped from store/en/*.png, icon, og image (store marquee)
```

## Preview locally

```bash
cd site && python3 -m http.server 8080   # then open http://localhost:8080
```

(Locally `/privacy` needs `/privacy.html`; Cloudflare Pages serves both.)

## Deploy on Cloudflare Pages (once)

1. Cloudflare dashboard → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
2. Pick the GitHub repository `zmissoum/colvio` (authorize the Cloudflare app on it if asked).
3. Settings:
   - Production branch: `main`
   - Framework preset: **None**
   - Build command: *(empty)*
   - Build output directory: `site`
4. **Save and Deploy**. The site is live at `https://<project-name>.pages.dev`.
5. Custom domain `getcolvio.com`: project → **Custom domains** → **Set up a custom domain** → `getcolvio.com` → **Activate domain**. With the domain bought on Cloudflare (Registrar), the DNS record is created by itself and HTTPS follows within minutes. Add `www.getcolvio.com` the same way, then a redirect rule `www.getcolvio.com/*` → `https://getcolvio.com/${1}` (Rules → Redirect Rules) so there is only one address.

Every push to `main` then redeploys by itself, and every pull request gets a preview URL.

To keep extension-only commits from triggering a site build: project → **Settings** → **Builds** → **Build watch paths** → include `site/*`.

## Address

The canonical / hreflang / Open Graph URLs, `robots.txt` and `sitemap.xml` use `https://getcolvio.com`. To move to another address, replace it everywhere:

```bash
grep -rl "getcolvio.com" site scripts/site-privacy.mjs | xargs sed -i "s#https://getcolvio.com#https://your-domain#g"
```

## Updating the content

- Text: edit `index.html` and `fr/index.html` (keep both in step).
- Privacy policy: edit `PRIVACY.md`, then `node scripts/site-privacy.mjs`.
- Screenshots: after `cd tools/video && node store-shots.mjs`, crop `store/en/*.png` to the UI area (x 81–1199, y 159–800) and save as WebP in `assets/img/`.

## Screenshots and module pages

Images are 2x renders of the demo mode (`npm run build` first, so `dist/` is current).

```sh
node scripts/site-shots.mjs /tmp/siteshots            # landing images, EN + FR UI
node scripts/site-module-shots.mjs /tmp/ms            # one shot per deep-dive chapter (optional 3rd arg: modules)
python3 scripts/site-webp.py /tmp/ms /tmp/siteshots   # → site/assets/img (webp q90) + scripts/site-modules.json
python3 scripts/site-crops.py                         # → *-m.webp phone crops + scripts/site-crops.json
node scripts/site-pages.mjs                           # → site/modules, site/fr/modules, landing module cards, sitemap
```

Module videos (one per deep-dive scene, EN + FR, shown at the top of each page section):

```sh
cd tools/video && node make-deep.mjs --module=<key>[,…]   # 1080p renders → tools/video/out/deep/colvio_<key>_<lang>.mp4
cd ../.. && node scripts/site-videos.mjs                  # → site/assets/video/<key>-<lang>.mp4 + .webp poster, scripts/site-videos.json
node scripts/site-pages.mjs
```

A page loads only the poster; `assets/site.js` swaps in a `<video>` when play is pressed (about 3 MB per video, no sound track). Re-render a module's video whenever its scene changes.

A partial screenshot run (`node scripts/site-module-shots.mjs /tmp/ms metadata,security` then `python3 scripts/site-webp.py /tmp/ms`) only replaces those modules; then `python3 scripts/site-crops.py`. Images are linked with `?v=<content hash>`, so a regenerated shot is never served stale from the cache.

Module texts come from the video scenes in `tools/video/deep/*.mjs`; the module list and grouping live in `scripts/site-modules.mjs`.

Assets under `/assets/*` are cached 24 h. CSS and JS are linked as `style.css?v=<hash>`: re-run `node scripts/site-pages.mjs` and `node scripts/site-privacy.mjs` after changing them so the hash (and every page) updates. A replaced image must get a new file name or `?v=`.

On phones (≤ 700 px) each shot shows its `-m.webp` crop (no sidebar, no empty space); wide crops pan sideways at a readable size. `SHOT_W`, `SHOT_H`, `SHOT_DSF` override the capture viewport.
