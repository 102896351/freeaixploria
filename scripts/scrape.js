const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');

const BASE = 'https://www.aixploria.com';
const OUT = 'raw_tools.json';
const CONCURRENCY = 1;
const PAGE_DELAY = 350;

const categories = JSON.parse(fs.readFileSync('categories.json', 'utf8'));

// Build page URL queue: all free-ai pages, all last-ai pages, all category pages (page 1),
// plus paginated category pages discovered dynamically.
const queue = [];
const seenUrls = new Set();
function addUrl(url, source, catName) {
  if (!url || seenUrls.has(url)) return;
  seenUrls.add(url);
  queue.push({ url, source, catName });
}

for (let p = 1; p <= 180; p++) {
  addUrl(`${BASE}/en/free-ai/?paged=${p}&filter=gratuit`, 'free-ai', null);
}
for (let p = 1; p <= 20; p++) {
  addUrl(`${BASE}/en/last-ai/?paged=${p}&filter=recent`, 'last-ai', null);
}
for (const cat of categories) {
  addUrl(cat.href, 'category', cat.text);
}
addUrl(`${BASE}/en/ultimate-list-ai/`, 'ultimate', null);
addUrl(`${BASE}/en/verified-ai-tools/`, 'verified', null);
addUrl(`${BASE}/en/ai-freemium/`, 'freemium', null);
addUrl(`${BASE}/en/ai-paid/`, 'paid', null);
addUrl(`${BASE}/en/ai-free-trial/`, 'free-trial', null);

console.log(`Queue: ${queue.length} pages`);

function extractTools() {
  const tools = [];
  const containers = document.querySelectorAll('.post-item, [class*="aix_post-card-head"]');
  containers.forEach(container => {
    // name link: prefer the post-title anchor
    let nameLink = container.querySelector('.post-title a.dark-title, .aix_post-card-title a.aix_post-card-titlelink');
    if (!nameLink) {
      // fallback: first data-postid link that isn't a "Visit" link
      nameLink = Array.from(container.querySelectorAll('a[data-postid]')).find(a => {
        const t = (a.textContent || '').trim();
        return t && !/^visit$/i.test(t) && !/copy link/i.test(t);
      });
    }
    if (!nameLink) return;
    const id = nameLink.getAttribute('data-postid') || '';
    const name = (nameLink.getAttribute('title') || nameLink.textContent || '').trim();
    if (!id || !name || /^visit$/i.test(name)) return;

    // website url: the visit button or same-following link that points off-site
    let website = '';
    const visit = container.querySelector('.visit-site-button4, a.aix_post-card-cta');
    if (visit && visit.href && !visit.href.startsWith('javascript')) website = visit.href;
    if (!website) {
      const offsite = Array.from(container.querySelectorAll('a[href]')).find(a => {
        const h = a.href;
        return h && !h.includes('aixploria.com') && !h.includes('javascript:') && h.startsWith('http');
      });
      if (offsite) website = offsite.href;
    }

    // description: p.post-excerpt data-title or text
    const excerpt = container.querySelector('p.post-excerpt, .aix_post-card-excerpt');
    let description = '';
    if (excerpt) {
      description = (excerpt.getAttribute('data-title') || excerpt.textContent || '').trim();
      description = description.replace(/^[«"']+|[»"']+$/g, '').trim();
    }

    // detail page: a link to aixploria.com/en/<slug>/
    let detail = '';
    const detailA = Array.from(container.querySelectorAll('a[href]')).find(a =>
      a.href.includes('aixploria.com/en/') && /\/(en\/)?[a-z0-9-]+\/$/.test(a.href) &&
      !/\/category\/|\/last-ai\/|\/free-ai\//.test(a.href)
    );
    if (detailA) detail = detailA.href;

    const ratingEl = container.querySelector('[class*="rating"], .aix_post-card-rating');
    const rating = ratingEl ? (ratingEl.textContent || '').trim().slice(0, 30) : '';
    const votesEl = container.querySelector('.numbers-upvote, .aix_post-card-likes');
    const votes = votesEl ? (votesEl.textContent || '').trim().replace(/[^\d]/g, '') : '';
    const typeEl = container.querySelector('[class*="websites-type-"], .aix_post-card-type-name');
    const plan = typeEl ? (typeEl.className.match(/websites-type-(\w+)/) || [])[1] || (typeEl.textContent || '').trim() : '';
    const verified = !!container.querySelector('.verification-icon, .verif-bluec');

    tools.push({ id, name, website, detail, description, rating, votes, plan, verified });
  });
  return tools;
}

async function discoverCategoryPages(page) {
  const extra = [];
  for (const cat of categories) {
    try {
      await page.goto(cat.href, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForFunction(() => !document.title.includes('Just a moment') && !document.title.includes('请稍候'), { timeout: 30000 }).catch(() => {});
      const maxPage = await page.evaluate(() => {
        let max = 1;
        document.querySelectorAll('a[href]').forEach(a => {
          const m = a.href.match(/[?&]paged=(\d+)/);
          if (m) max = Math.max(max, parseInt(m[1], 10));
        });
        return Math.min(max, 40);
      });
      if (maxPage > 1) {
        const base = cat.href.split('?')[0];
        for (let p = 2; p <= maxPage; p++) {
          const url = base + (base.includes('?') ? '&' : '?') + `paged=${p}`;
          addUrl(url, 'category-page', cat.text);
        }
      }
    } catch (e) { /* skip */ }
  }
  console.log(`After category discovery: ${queue.length} pages`);
}

(async () => {
  const browser = await puppeteer.connect({ browserURL: 'http://127.0.0.1:9222', defaultViewport: null });
  const page = await browser.newPage();

  if (process.argv.includes('--discover')) {
    await discoverCategoryPages(page);
  }

  const toolsById = new Map();
  let processed = 0, failed = 0;

  for (const task of queue) {
    try {
      await page.goto(task.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForFunction(() => !document.title.includes('Just a moment') && !document.title.includes('请稍候'), { timeout: 30000 }).catch(() => {});
      const tools = await page.evaluate(extractTools);
      for (const t of tools) {
        if (!toolsById.has(t.id)) {
          t.categories = task.catName ? [task.catName] : [];
          t.sources = [task.source];
          toolsById.set(t.id, t);
        } else {
          const existing = toolsById.get(t.id);
          if (task.catName && !existing.categories.includes(task.catName)) existing.categories.push(task.catName);
          if (!existing.sources.includes(task.source)) existing.sources.push(task.source);
          // fill missing fields
          for (const k of ['website', 'detail', 'description', 'rating', 'votes', 'plan']) {
            if (!existing[k] && t[k]) existing[k] = t[k];
          }
        }
      }
      processed++;
      if (processed % 20 === 0) {
        console.log(`[${processed}/${queue.length}] unique=${toolsById.size} failed=${failed}`);
        fs.writeFileSync(OUT, JSON.stringify(Array.from(toolsById.values()), null, 2));
      }
      await new Promise(r => setTimeout(r, PAGE_DELAY));
    } catch (e) {
      failed++;
      console.log(`FAIL ${task.url}: ${e.message.slice(0, 80)}`);
    }
  }

  fs.writeFileSync(OUT, JSON.stringify(Array.from(toolsById.values()), null, 2));
  console.log(`DONE processed=${processed} failed=${failed} unique=${toolsById.size} -> ${OUT}`);
  await page.close();
  await browser.disconnect();
})().catch(e => { console.error('ERROR:', e.message); process.exit(1); });
