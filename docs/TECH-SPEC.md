# Motzkin Park Terrace: Technical Spec

## 1. Purpose
Lead-generation website for Motzkin Park Terrace (villas, Sarjapur–Attibele Road, Bengaluru). Visitors from search, AI answers and paid ads request a site visit, brochure or callback. Every enquiry lands in a Google Sheet for manual follow-up, with attribution to the ad or search source.

Live address: https://motzkingroup.com

## 2. Components

| Component | Path | Stack | Role |
|---|---|---|---|
| Landing page | `landing/` | Static HTML, CSS, vanilla JS (no build step, no dependencies) | The live site: one-page marketing site, privacy page, thank-you page |
| Lead webhook | `apps-script/lead-sheet.gs` | Google Apps Script web app | Receives leads, writes to Google Sheet, sends alerts |
| Full site | `site/` | Next.js 15 (App Router), React 19, TypeScript, Tailwind v4, shadcn/ui | Larger multi-page build with its own lead API route. Not the one currently deployed per `deploy/DEPLOY.md` |
| Docs | `docs/`, `deploy/DEPLOY.md` | Markdown | Plan, marketing, deployment runbook |

## 3. Landing page
- Pages: `index.html`, `privacy.html`, `thank-you.html`, plus `robots.txt`, `sitemap.xml` and `index.md` (a markdown copy of the home page for AI agents).
- `config.js` holds runtime settings (webhook URL, tag IDs, phone and WhatsApp numbers). It is the only file edited per environment.
- `assets/app.js`: UTM, gclid and fbclid capture (first touch per session), visit planner, form submit, offline retry queue (held up to 24 h), scroll motion, analytics events.
- `assets/thank-you.js`: personalises the thank-you page and fires the lead conversion event.
- Fonts, images (WebP, 640 and 1280 widths) and logos are self-hosted under `assets/`.
- `set-domain.mjs` replaces the `__SITE_URL__` placeholder in `index.html`, `robots.txt` and `sitemap.xml` with the real domain.

## 4. Integrations

| Integration | How | Notes |
|---|---|---|
| Google Sheets | Form POSTs JSON (`text/plain`, `no-cors`) to the Apps Script `/exec` URL | Appends a row to the `Leads` tab. Page cannot read the reply, so it assumes success; a test lead is the only proof |
| Email alerts | Apps Script sends to the sales inboxes | Configured by script property |
| WhatsApp alerts | Apps Script calls CallMeBot | Optional |
| Google Ads lead forms | Same `/exec` URL accepts the Ads webhook payload | Optional |
| Google Tag Manager | `GTM-P9PL5NXN`, loaded from `app.js` and `thank-you.js` | Holds GA4 and the Meta Pixel; custom events go through `dataLayer` |
| Google tag (Google Ads) | `AW-18567320761` via `googleAdsId` in `config.js`; `gtag.js` loaded from `app.js` and `thank-you.js` | Sits beside GTM. If an Ads tag also exists inside GTM, there will be two |
| Meta Pixel and Conversions API | Pixel inside GTM; event IDs are generated per lead for de-duplication | CAPI is implemented only in the Next.js build (`site/app/api/lead/route.ts`) |
| Cloudflare Turnstile | Optional captcha, off by default | |
| Search Console, Bing Webmaster | Manual, after launch | Verify the domain and submit `sitemap.xml` |

### Events pushed to `dataLayer`
Click tracking uses `data-track` attributes on elements. The thank-you page pushes `lead_thankyou` with `event_id` and `lead_intent`; map it in GTM to the Google Ads conversion and the Meta Lead event.

## 5. Lead data
Sheet columns: timestamp, name, phone, email, config (4 or 5 BHK), intent (visit, brochure, callback), visit_date, source, medium, campaign, gclid, fbclid, page, landing_page, status, owner, next_follow_up, notes, event_id.

Status values: New, Contacted, Site Visit Booked, Visited, Negotiation, Booked, Lost. The sheet script sets `New`; the sales team updates it.

## 6. Deployment

| Piece | Target | Method |
|---|---|---|
| Landing page | Cloudflare Pages, domain `motzkingroup.com` | Direct upload of the contents of `deploy/upload/` (`index.html` at the top level). Cloudflare reads `_headers` for headers and cache rules. Vercel is supported via `landing/vercel.json` |
| `www` | Cloudflare redirect rule | 301 to the bare domain, query string preserved |
| Markdown for AI agents | Cloudflare rewrite rule | `Accept: text/markdown` on `/` is rewritten to `/index.md` |
| Lead webhook | Google Apps Script, web app | Deploy, then ship later edits as a new version of the same deployment so the `/exec` URL does not change |
| Full site (`site/`) | Not specified in the runbook | Standard Next.js build (`npm run build && npm start`); environment variables are listed in `site/.env.example` |

**Release steps (landing page)**
1. Edit files in `landing/`.
2. Run `set-domain.mjs` if the placeholders are still present.
3. Copy changed files into `deploy/upload/` and zip its contents. Latest package: `deploy/motzkin-park-terrace-upload-2026-11-26.zip`.
4. Upload as a new Cloudflare Pages deployment, then purge the cache.
5. Verify with a test lead: thank-you page loads, row appears in `Leads`, alert arrives, tags fire (Tag Assistant), no console errors.

## 7. Known gaps
- `landing/` and `deploy/upload/` are maintained by hand-copy; they can drift. A small build script would remove this.
- The Sheet integration has no delivery confirmation to the browser (a `no-cors` limitation).
- Ads conversion action and GTM mapping for `lead_thankyou` still need to be set up in Google Ads and GTM.
- Contact details and facts follow the brochure (4 and 5 BHK, 48 villas); the Next.js site's older 3 and 4 BHK copy needs updating before it is used.
