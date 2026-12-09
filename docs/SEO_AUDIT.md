# SEO, metadata and Lighthouse audit

Scope: the static site built by `npm run build` (`dist/`): public landing page (`/`),
member dashboard (`/app/`) and operator console (`/admin/`).

## What changed

- `static/landing.html`: the brand link now points to `/` (it was `href="#"`).
- `static/landing.html`: FAQPage JSON-LD added to the existing `@graph`, with the
  seven questions and answers taken verbatim from the visible FAQ.
- `static/sitemap.xml`: `lastmod` updated to 2026-12-08, the date the landing page
  copy last changed.

## Metadata audit (built output)

| Page | Title | Description | Robots | Canonical | OG / Twitter | JSON-LD |
|---|---|---|---|---|---|---|
| `/` | 57 chars | 157 chars | `index, follow, max-image-preview:large` | `https://fx-trading-signals.pages.dev/` | 10 OG, 4 Twitter | WebSite, SoftwareApplication, FAQPage |
| `/app/` | 42 chars | 120 chars | `noindex, nofollow` | none (intended) | none (intended) | none |
| `/admin/` | 39 chars | 142 chars | `noindex, nofollow` | none (intended) | none (intended) | none |

- `/` has one h1, seven h2, 15 h3, no images, eight buttons (all labelled), 13 links,
  and zero `href="#"` links.
- `robots.txt`: `Allow: /`, `Disallow: /api/`, sitemap line. `sitemap.xml` lists the
  landing page only.
- `/app/` and `/admin/` are private, signed-in areas and are deliberately excluded from
  search. Their low SEO score below is expected.

## Lighthouse (sandbox run)

Run against `dist/` served by a plain static server (`python3 -m http.server`).
Lighthouse 12, Chromium 131, mobile and desktop presets.

| URL | Preset | Perf | A11y | Best practices | SEO |
|---|---|---|---|---|---|
| `/` | desktop | 95–96 | 100 | 100 | 100 |
| `/` | mobile | not valid (see below) | 100 | 100 | 100 |
| `/app/` | desktop | 93 | 100 | 96 | 63 (noindex, intended) |
| `/app/` | mobile | 93 | 100 | 96 | 63 (noindex, intended) |
| `/admin/` | desktop | 99 | 100 | 100 | 63 (noindex, intended) |
| `/admin/` | mobile | 98 | 100 | 100 | 63 (noindex, intended) |

Desktop `/`: FCP 2.3 s, LCP 2.3 s, Speed Index 2.3 s, TBT 0 ms, CLS 0.

### Caveats

- **Mobile score for `/` is not valid.** Chrome in this sandbox captured no
  screenshots during the mobile emulation (`NO_SCREENSHOTS`), so Speed Index is
  missing and the performance score collapses to 0. It reproduced on two runs.
  Measure mobile on the live URL with PageSpeed Insights or Lighthouse on your machine.
- **Local-only findings.** The local server does not gzip and does not apply
  Cloudflare Pages headers. The "text compression" (about 60 KiB) and "cache lifetime"
  (about 165–209 KiB) audits are artifacts of this setup. Production sends
  `static/_headers` cache rules for `/assets/*` (immutable) and `/static/*` (one hour).
- **`/app/` console 404.** The local server does not serve the Worker API, so
  `/api/brokers` returns 404 here. Production proxies `/api/*` through Pages Functions.
- **Live timings** still need a PageSpeed or Lighthouse run against
  `https://fx-trading-signals.pages.dev/`. The sandbox cannot reach the live hosts.
