const fs = require('fs');
const path = require('path');

const RAW = 'raw_tools.json';
const OUTDIR = 'freeaixploria';

const raw = JSON.parse(fs.readFileSync(RAW, 'utf8'));
const categories = JSON.parse(fs.readFileSync('categories.json', 'utf8'));

function slugify(s) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

// Normalize affiliate / tracking URLs to a clean origin where possible
function cleanUrl(u) {
  if (!u) return '';
  try {
    const url = new URL(u);
    // drop common tracking params
    const drop = ['utm_source','utm_medium','utm_campaign','utm_term','utm_content','fbclid','gclid','ref','fpr','via','irclickid','sharedid','irpid','irgwc','afsrc','sid','clickid'];
    drop.forEach(k => url.searchParams.delete(k));
    return url.toString();
  } catch (e) { return u; }
}

const byId = new Map();
const byName = new Map();
let dupes = 0;

for (const t of raw) {
  const name = (t.name || '').trim();
  if (!name || !t.id) continue;
  const key = t.id;
  const record = {
    id: t.id,
    name,
    slug: slugify(name),
    description: (t.description || '').replace(/\s+/g, ' ').trim(),
    website: cleanUrl(t.website),
    sourceUrl: t.detail || '',
    rating: (t.rating || '').match(/[\d.]+/) ? parseFloat((t.rating || '').match(/[\d.]+/)[0]) : null,
    votes: parseInt(t.votes || '0', 10) || 0,
    plan: t.plan || null,
    verified: !!t.verified,
    categories: (t.categories || []).filter(Boolean),
    sources: t.sources || []
  };
  if (byId.has(key)) {
    const ex = byId.get(key);
    // merge categories
    record.categories = Array.from(new Set([...ex.categories, ...record.categories]));
    record.sources = Array.from(new Set([...ex.sources, ...record.sources]));
    byId.set(key, record);
    dupes++;
  } else if (byName.has(name.toLowerCase())) {
    // same name, different id -> likely dupe entry, merge by keeping first id but union categories
    const ex = byName.get(name.toLowerCase());
    ex.categories = Array.from(new Set([...ex.categories, ...record.categories]));
    ex.sources = Array.from(new Set([...ex.sources, ...record.sources]));
    dupes++;
  } else {
    byId.set(key, record);
    byName.set(name.toLowerCase(), record);
  }
}

const tools = Array.from(byId.values()).sort((a, b) => b.votes - a.votes);

// Category mapping
const catList = categories.map(c => ({
  name: c.text.replace(/^#/, ''),
  slug: slugify(c.text.replace(/^#/, '')),
  sourceUrl: c.href
}));

// Build category -> tools index
const catIndex = {};
for (const cat of catList) catIndex[cat.slug] = [];
for (const t of tools) {
  for (const c of t.categories) {
    const slug = slugify(c.replace(/^#/, ''));
    if (catIndex[slug]) catIndex[slug].push(t.id);
  }
}

if (!fs.existsSync(OUTDIR)) fs.mkdirSync(OUTDIR, { recursive: true });
fs.mkdirSync(path.join(OUTDIR, 'data'), { recursive: true });

fs.writeFileSync(path.join(OUTDIR, 'data', 'tools.json'), JSON.stringify(tools, null, 2));
fs.writeFileSync(path.join(OUTDIR, 'data', 'categories.json'), JSON.stringify(catList, null, 2));
fs.writeFileSync(path.join(OUTDIR, 'data', 'category-index.json'), JSON.stringify(catIndex, null, 2));

// Markdown index by category
let md = `# AI Tools Directory — Data Snapshot\n\n`;
md += `> Source: [AIxploria](https://www.aixploria.com/) · Scraped ${new Date().toISOString().slice(0,10)}\n`;
md += `> ${tools.length} unique tools across ${catList.length} categories.\n\n`;
md += `## Categories\n\n`;
for (const cat of catList) {
  const ids = catIndex[cat.slug] || [];
  md += `- [${cat.name}](categories/${cat.slug}.md) — ${ids.length} tools\n`;
}
fs.writeFileSync(path.join(OUTDIR, 'CATEGORIES.md'), md);

fs.mkdirSync(path.join(OUTDIR, 'categories'), { recursive: true });
for (const cat of catList) {
  const ids = catIndex[cat.slug] || [];
  if (!ids.length) continue;
  let cm = `# ${cat.name}\n\n`;
  cm += `Source category: ${cat.sourceUrl}\n\n`;
  for (const id of ids) {
    const t = tools.find(x => x.id === id);
    cm += `### [${t.name}](${t.website})\n\n${t.description}\n\n`;
    cm += `- Source: ${t.sourceUrl}\n- Rating: ${t.rating || 'n/a'} · Votes: ${t.votes}\n\n`;
  }
  fs.writeFileSync(path.join(OUTDIR, 'categories', `${cat.slug}.md`), cm);
}

// Overall markdown index
let all = `# All AI Tools (${tools.length})\n\n`;
for (const t of tools) {
  all += `## [${t.name}](${t.website})\n\n${t.description}\n\n`;
  all += `- Slug: \`${t.slug}\` · ID: ${t.id}\n`;
  all += `- Source: ${t.sourceUrl || 'n/a'}\n`;
  all += `- Categories: ${t.categories.join(', ') || 'n/a'}\n`;
  all += `- Rating: ${t.rating || 'n/a'} · Votes: ${t.votes} · Verified: ${t.verified}\n\n`;
}
fs.writeFileSync(path.join(OUTDIR, 'ALL_TOOLS.md'), all);

// README with provenance & usage notes
const readme = `# Free AIxploria — AI Tools Dataset

A structured dataset of AI tools built from the public listings of [AIxploria](https://www.aixploria.com/).
This repository stores **data only** (no copied page markup, CSS, JS, or images), for use as reference material
when building an independent AI tools directory.

## Contents

- \`data/tools.json\` — ${tools.length} unique tools (name, description, website, source URL, rating, votes, plan, categories)
- \`data/categories.json\` — ${catList.length} categories with source URLs
- \`data/category-index.json\` — category slug → tool IDs
- \`ALL_TOOLS.md\` — human-readable list of all tools
- \`CATEGORIES.md\` — category overview
- \`categories/*.md\` — per-category lists
- \`scripts/\` — the scraper used to collect the data (for reproducibility)

## Data source & attribution

- Source: https://www.aixploria.com/ (AIxploria)
- Collection method: headless-assisted browser navigation of public listing pages; no attempt to bypass paid access.
- Every tool record keeps its original \`sourceUrl\` (aixploria detail page) and \`website\` (the tool's own site).
- Affiliate / tracking query parameters were stripped from website URLs where possible.

## Usage notes / legal

The descriptions are **source material** collected from the public directory. If you publish a derivative site:

1. Rewrite descriptions in your own words; do not republish them verbatim.
2. Keep attribution and a link back to the source where appropriate.
3. Respect each tool's own trademarks and terms.
4. This dataset is provided as-is, without warranty. The original content remains the property of its respective owners.

## Regenerate

\`\`\`bash
npm install puppeteer-core
node scripts/scrape.js --discover
node scripts/build_repo.js
\`\`\`

Requires a Chromium/Edge DevTools endpoint at \`http://127.0.0.1:9222\`.
`;
fs.writeFileSync(path.join(OUTDIR, 'README.md'), readme);

// copy scripts for reproducibility
fs.mkdirSync(path.join(OUTDIR, 'scripts'), { recursive: true });
for (const f of ['scrape.js', 'build_repo.js', 'categories.json']) {
  const dest = f === 'categories.json' ? path.join(OUTDIR, 'scripts', 'categories.json') : path.join(OUTDIR, 'scripts', f);
  fs.copyFileSync(f, dest);
}
fs.writeFileSync(path.join(OUTDIR, 'package.json'), JSON.stringify({
  name: 'freeaixploria',
  version: '1.0.0',
  private: true,
  description: 'Structured AI tools dataset sourced from public AIxploria listings',
  scripts: { scrape: 'node scripts/scrape.js --discover', build: 'node scripts/build_repo.js' },
  devDependencies: { 'puppeteer-core': '^24.0.0' }
}, null, 2));

console.log(`tools=${tools.length} categories=${catList.length} dupes=${dupes}`);
console.log(`withWebsite=${tools.filter(t=>t.website).length} withDesc=${tools.filter(t=>t.description).length} withDetail=${tools.filter(t=>t.sourceUrl).length}`);
