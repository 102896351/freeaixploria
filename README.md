# Free AIxploria — AI Tools Dataset

A structured dataset of AI tools built from the public listings of [AIxploria](https://www.aixploria.com/).
This repository stores **data only** (no copied page markup, CSS, JS, or images), for use as reference material
when building an independent AI tools directory.

## Contents

- `data/tools.json` — 2407 unique tools (name, description, website, source URL, rating, votes, plan, categories)
- `data/categories.json` — 69 categories with source URLs
- `data/category-index.json` — category slug → tool IDs
- `ALL_TOOLS.md` — human-readable list of all tools
- `CATEGORIES.md` — category overview
- `categories/*.md` — per-category lists
- `scripts/` — the scraper used to collect the data (for reproducibility)

## Data source & attribution

- Source: https://www.aixploria.com/ (AIxploria)
- Collection method: headless-assisted browser navigation of public listing pages; no attempt to bypass paid access.
- Every tool record keeps its original `sourceUrl` (aixploria detail page) and `website` (the tool's own site).
- Affiliate / tracking query parameters were stripped from website URLs where possible.

## Usage notes / legal

The descriptions are **source material** collected from the public directory. If you publish a derivative site:

1. Rewrite descriptions in your own words; do not republish them verbatim.
2. Keep attribution and a link back to the source where appropriate.
3. Respect each tool's own trademarks and terms.
4. This dataset is provided as-is, without warranty. The original content remains the property of its respective owners.

## Regenerate

```bash
npm install puppeteer-core
node scripts/scrape.js --discover
node scripts/build_repo.js
```

Requires a Chromium/Edge DevTools endpoint at `http://127.0.0.1:9222`.
