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
4. **Save and Deploy**. The site is live at `https://<project-name>.pages.dev` (name the project `colvio` to get `colvio.pages.dev`).
5. Optional custom domain: project → **Custom domains** → **Set up a custom domain**.

Every push to `main` then redeploys by itself, and every pull request gets a preview URL.

To keep extension-only commits from triggering a site build: project → **Settings** → **Builds** → **Build watch paths** → include `site/*`.

## If the address is not `colvio.pages.dev`

The canonical / hreflang / Open Graph URLs, `robots.txt` and `sitemap.xml` use `https://colvio.pages.dev`. With another address, replace it everywhere:

```bash
grep -rl "colvio.pages.dev" site scripts/site-privacy.mjs | xargs sed -i "s#https://colvio.pages.dev#https://your-domain#g"
```

## Updating the content

- Text: edit `index.html` and `fr/index.html` (keep both in step).
- Privacy policy: edit `PRIVACY.md`, then `node scripts/site-privacy.mjs`.
- Screenshots: after `cd tools/video && node store-shots.mjs`, crop `store/en/*.png` to the UI area (x 81–1199, y 159–800) and save as WebP in `assets/img/`.
