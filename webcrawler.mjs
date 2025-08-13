import { chromium } from 'playwright';
import robotsParser from 'robots-parser';
import fs from 'fs';

// Usage: node check-hubspot.mjs <startUrl> [hubId=20747074] [maxPages=500] [baseDelayMs=1500]
const startUrl  = process.argv[2];
const hubId     = process.argv[3] || '20747074';
const maxPages  = parseInt(process.argv[4] || '500', 10);
const baseDelay = parseInt(process.argv[5] || '1500', 10);

if (!startUrl) {
  console.error('Usage: node check-hubspot.mjs <startUrl> [hubId] [maxPages] [baseDelayMs]');
  process.exit(1);
}

const START       = new URL(startUrl);
const ORIGIN      = START.origin;
const START_HOST  = START.hostname.replace(/^www\./, '');
const TARGET      = `js.hs-scripts.com/${hubId}.js`;
const USER_AGENT  = 'HubSpotChecker/1.2 (+contact: your-email@example.com)';

const queue   = [START.href];
const seen    = new Set();
const missing = [];

function normalize(u) {
  try {
    const url = new URL(u);
    url.hash = '';
    // Strip default ports
    if ((url.protocol === 'http:' && url.port === '80') || (url.protocol === 'https:' && url.port === '443')) url.port = '';
    // Ensure pathname exists
    if (!url.pathname) url.pathname = '/';
    return url.href;
  } catch { return null; }
}

function sameSite(u) {
  try { return new URL(u).hostname.replace(/^www\./, '') === START_HOST; } catch { return false; }
}

function httpish(u) { return /^https?:/i.test(u); }

async function loadRobots(origin) {
  const robotsUrl = new URL('/robots.txt', origin).href;
  try {
    const res = await fetch(robotsUrl, { redirect: 'follow' });
    if (!res.ok) throw new Error(`robots status ${res.status}`);
    const text = await res.text();
    return robotsParser(robotsUrl, text);
  } catch {
    // Default allow-all if robots cannot be fetched
    return robotsParser(robotsUrl, 'User-agent: *\nAllow: /\n');
  }
}

(async () => {
  const robots = await loadRobots(ORIGIN);
  const crawlDelay = (robots.getCrawlDelay(USER_AGENT) || robots.getCrawlDelay('*') || 0) * 1000;
  const delayMs = Math.max(baseDelay, crawlDelay);

  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const context = await browser.newContext({ userAgent: USER_AGENT });
  const page    = await context.newPage();

  while (queue.length && seen.size < maxPages) {
    const url = normalize(queue.shift());
    if (!url || seen.has(url)) continue;
    seen.add(url);

    if (!robots.isAllowed(url, USER_AGENT)) {
      console.log(`[${seen.size}] SKIP (robots) ${url}`);
      continue;
    }

    let found = false;
    const onReq = req => { if (req.url().includes(TARGET)) found = true; };
    page.on('request', onReq);

    try {
      const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      if (!resp || !resp.ok()) throw new Error(`HTTP ${resp ? resp.status() : 'n/a'}`);

      // Check rendered HTML too
      if ((await page.content()).includes(TARGET)) found = true;

      // Extract absolute, same-site http(s) links and enqueue
      const absLinks = await page.$$eval('a[href]', as => Array.from(new Set(
        as.map(a => {
          try { return new URL(a.getAttribute('href'), document.baseURI).href; } catch { return null; }
        }).filter(Boolean)
      )));

      let enqueued = 0;
      for (const l of absLinks) {
        if (!httpish(l) || !sameSite(l)) continue;
        const n = normalize(l);
        if (!n || seen.has(n)) continue;
        if (!robots.isAllowed(n, USER_AGENT)) continue;
        if (queue.length + seen.size < maxPages) { queue.push(n); enqueued++; }
      }
      console.log(`  -> discovered ${absLinks.length} links, enqueued ${enqueued}`);

    } catch (e) {
      console.log(`  ! error on ${url}: ${e.message}`);
    } finally {
      page.removeListener('request', onReq);
    }

    if (!found) missing.push(url);
    console.log(`[${seen.size}] ${found ? 'FOUND ' : 'MISSING'} ${url}`);

    await page.waitForTimeout(delayMs); // politeness
  }

  fs.writeFileSync('hubspot-missing-rendered.csv', 'Address\n' + missing.join('\n') + '\n', 'utf8');
  await browser.close();
  console.log(`\nDone. Checked ${seen.size} pages (max ${maxPages}). Missing: ${missing.length}. Delay: ${delayMs}ms`);
})();

