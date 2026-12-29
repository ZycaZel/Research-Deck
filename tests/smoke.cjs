// Smoke test for the built site in _site/: every page loads on desktop and phone
// with no script errors, no sideways scrolling and its main content present.
// Run after `SKIP_PRICES=1 bash scripts/build-site.sh`:  node tests/smoke.cjs
// or, about three times faster, the same checks in four parts at once:  bash tests/smoke-all.sh
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, devices } = require('playwright');

const ROOT = path.join(__dirname, '..', '_site');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain' };
const fail = [];
const check = (ok, msg) => { if (!ok) fail.push(msg); };

// ---- data files parse and look sane
const j = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', f), 'utf8'));
try {
  const idx = j('index.json');
  check(idx.tickers.length > 50 && idx.notes.length > 500, 'data/index.json has too few tickers or notes');
  const scores = j('scores.json');
  check(Object.keys(scores.rows).length >= 100, 'data/scores.json has too few rows');
  const th = j('theses.json');
  for (const [s, t] of Object.entries(th.theses)) check(t.checks.every((c) => ['confirmed', 'on track', 'mixed', 'broken', 'open'].includes(c.status)), `theses.json ${s}: unknown status`);
  j('catalysts.json'); j('latest-prices.json');
} catch (e) { fail.push('data file error: ' + e.message); }

// ---- tiny static server with the same clean-URL behaviour as Cloudflare
let live = false;   // when true, /api/quotes answers like worker.js: at most 200 stocks per request (A to Z), here all up 10% just now
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (live && u.pathname === '/api/quotes') {
    const syms = [...new Set((u.searchParams.get('syms') || '').split(','))].sort().slice(0, 200);
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, quotes: Object.fromEntries(syms.map((s) => [s, { price: 11, prev: 10, time: Date.now() }])) }));
  }
  let p = decodeURIComponent(u.pathname);
  let f = path.join(ROOT, p);
  if (p.endsWith('/')) f = path.join(f, 'index.html');
  if (!fs.existsSync(f) && fs.existsSync(f + '.html')) f += '.html';
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}`;
  const idx = j('index.json');
  const note = idx.notes.find((n) => n.id.endsWith('-research-2026-12')) || idx.notes[0];
  // the note with the longest link, which is the one most likely to push a phone page sideways
  const linkLen = (n) => Math.max(0, ...((n.body || '').match(/https?:\/\/\S+/g) || []).map((u) => u.length));
  const longest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'library.json'), 'utf8')).notes.reduce((a, b) => (linkLen(b) > linkLen(a) ? b : a));
  const reports = fs.readdirSync(path.join(ROOT, 'reports')).filter((f) => f.endsWith('.html'));
  const pages = [
    ['/', 'home', '#view'], ['/#VRT', 'ticker VRT', '#fvbox'], ['/#MOG-A', 'ticker MOG-A', '#fvbox'], ['/#QMCO', 'ticker QMCO', '#fvbox'],
    ['/#n-' + note.id, 'note', '#view'], ['/#n-' + longest.id, 'note with the longest link', '#view'], ['/#markets', 'markets', '#mkGroups'], ['/#NQ-F', 'market NQ-F', '#cbox'], ['/#RSP-SPY', 'market RSP/SPY', '#hbtest'],
    ...reports.map((f) => ['/reports/' + f, 'report ' + f, 'main, body']),
  ];
  const [part, parts] = (process.env.SMOKE_PART || '0/1').split('/').map(Number);   // e.g. 2/4 = every fourth page load, starting at the third
  let k = 0, done = 0;
  const browser = await chromium.launch();
  for (const [vp, opts] of [['desktop', { viewport: { width: 1280, height: 900 } }], ['phone', devices['iPhone 12']]]) {
    const ctx = await browser.newContext(opts);
    for (const [url, name, sel] of pages) {
      if (k++ % parts !== part) continue;
      done++;
      const page = await ctx.newPage();
      const errs = [];
      page.on('pageerror', (e) => errs.push(e.message));
      page.on('response', (r) => { if (r.status() >= 400 && r.url().startsWith(base) && !/\/data\/prices\/|\/api\//.test(r.url())) errs.push(`${r.status()} ${r.url().slice(base.length)}`); });
      try {
        await page.goto(base + url, { waitUntil: 'load', timeout: 30000 });
        await page.waitForTimeout(url.includes('#') ? 2500 : 1200);
        const r = await page.evaluate((s) => {
          const el = document.querySelector(s);
          return { ov: document.documentElement.scrollWidth - window.innerWidth, text: el ? el.innerText.trim().length : -1, hidden: el ? el.hidden : null };
        }, sel);
        check(!errs.length, `${vp} ${name}: ${errs.join(' | ')}`);
        check(r.ov <= 2, `${vp} ${name}: page scrolls sideways by ${r.ov}px`);
        check(r.text > 40 && r.hidden !== true, `${vp} ${name}: ${sel} is missing or empty`);
      } catch (e) { fail.push(`${vp} ${name}: ${e.message}`); }
      await page.close();
    }
    await ctx.close();
  }
  // every stock must get its live price, however long the watchlist grows
  // (on 28 Dec 2026 the heatmap asked for 223 stocks in one request, and the last 23 kept an old price)
  if (part === 0) {
    live = true;
    for (const [f, sel] of [['heatmap', '.t span'], ['grid', '.card .top span span:last-child']]) {
      const page = await browser.newPage();
      try {
        await page.goto(`${base}/reports/${f}.html`, { waitUntil: 'load', timeout: 30000 });
        await page.waitForTimeout(1500);
        const r = await page.evaluate((s) => ({ all: [...document.querySelectorAll(s)].map((e) => e.innerText), head: document.getElementById('asof').innerText }), sel);
        const old = r.all.filter((x) => x !== '+10.0%').length, n = j('suite.json').rows.length;
        check(r.all.length === n && !old, `report ${f}: ${old} of ${r.all.length} stocks did not get the live price (${n} expected)`);
        check(r.head.includes('Live'), `report ${f}: not marked as live (${r.head})`);
      } catch (e) { fail.push(`report ${f} live prices: ${e.message}`); }
      await page.close();
    }
    live = false;
  }
  // The Wall Street 100: every card draws, a portfolio opens with its four tabs, the stock finder counts only the list shown
  if (part === 1 % parts) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.addInitScript(() => localStorage.setItem('rd-lang', 'th'));
    const page = await ctx.newPage(), errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    try {
      const I = j('wall/index.json');
      check(I.funds.filter((c) => c.f).length >= 85 && I.funds.filter((c) => c.b).length === 100, 'wall: a list is not complete');
      check(I.funds.every((c) => fs.existsSync(path.join(ROOT, 'data', 'wall', `m-${c.id}.json`))), 'wall: a portfolio file is missing');
      await page.goto(`${base}/reports/wall.html`, { waitUntil: 'load', timeout: 30000 });
      for (const set of ['f', 'b']) {
        await page.click(`[data-set=${set}]`); await page.click('#more');
        const n = await page.locator('.pc').count(), want = I.funds.filter((c) => c[set]).length;
        check(n === want, `wall: ${n} of ${want} cards in list ${set}`);
      }
      await page.click('[data-set=f]'); await page.fill('#q', 'NVDA'); await page.waitForSelector('#note:not([hidden])');
      const held = await page.evaluate(() => [+document.querySelector('#note').innerText.match(/มีผู้ถือ (\d+)/)[1], document.querySelectorAll('.pc').length]);
      check(held[0] > 0 && held[0] <= held[1] && held[1] <= 100, `wall: stock finder says ${held[0]} holders on ${held[1]} cards`);
      await page.click('.pc'); await page.waitForSelector('.tiles');
      // trades with exact dates: the newest list, and a fund's own tab
      const DL = j('dated-latest.json'), DA = j('dated.json'), bad = DA.t.filter((g) => !g[2].length || g[2].some((d) => !/^20\d\d-\d\d-\d\d$/.test(d[0]) || d[0] > DA.asof || d[0] > d[3] || d[2] <= 0 || Math.abs(d[1] * d[2]) > 2e10 || (d[1] > 0) !== (g[2][0][1] > 0)) || new Set(g[2].map((d) => d[0])).size !== g[2].length);
      check(DA.t.length > 500 && !bad.length, `dated trades: ${DA.t.length} runs, ${bad.length} look wrong, first ${JSON.stringify(bad[0])}`);
      check(DL.e.length && DL.e.every((e) => 'bsnudo'.includes(e.k) && e.b >= DL.from && e.b <= DL.asof && I.funds.some((f) => f.id === e.f)), 'dated trades: the newest list looks wrong');
      check(await page.locator('#dl .dt').count() >= Math.min(8, DL.e.length), 'wall: the newest dated trades do not show');
      for (const t of ['o', 'a', 'v', 'h']) { await page.click(`[data-tab=${t}]`); check((await page.locator('#tb').innerText()).trim().length > 20, `wall: tab ${t} is empty`); }
      check(/[\u0E00-\u0E7F]/.test(await page.locator('.say').innerText()), 'wall: the portfolio summary is not in Thai');
      check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'wall: a portfolio scrolls sideways on a phone');
      await page.goBack(); await page.waitForSelector('.pc');
      await page.evaluate((id) => { location.hash = '#' + id; }, DA.t[0][0]); await page.waitForSelector('.tiles'); await page.click('[data-tab=d]'); await page.waitForSelector('#dr .dt', { timeout: 8000 });
      check(/[\u0E00-\u0E7F]/.test(await page.locator('#dr .dt').first().innerText()), 'wall: dated trades are not in Thai');
      await page.goto(`${base}/reports/wall.html?old#1`); await page.waitForSelector('.pc', { timeout: 8000 });   // an old link to a fund that left the wall
      check(!errs.length, 'wall: ' + errs[0]);
    } catch (e) { fail.push(`wall: ${e.message}`); }
    await ctx.close();
  }
  // the "Famous investors" box on stock pages: right count, both languages, and an honest line when nobody big holds the stock
  if (part === 2 % parts) {
    const I = j('wall/index.json'), S = j('wall/stocks.json'), W = (s) => j(`who/${s}.json`), ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage(), errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    try {
      for (const s of ['NVDA', 'AAPL', 'PLTR']) check(W(s).hold === S[s][1].filter(([r, w]) => w > 0 && I.funds[r].f).length && W(s).hold > 5, `who: ${s} counts ${W(s).hold} holders`);
      check(!fs.existsSync(path.join(ROOT, 'data', 'who', 'BOTZ.json')) || W('BOTZ').hold + W('BOTZ').big > 0, 'who: a fund page would say that nobody holds it');
      const none = j('index.json').tickers.map((t) => t.sym).find((s) => fs.existsSync(path.join(ROOT, 'data', 'who', s + '.json')) && !W(s).hold && !W(s).big && !W(s).e.length);
      await page.goto(`${base}/#NVDA`, { waitUntil: 'load', timeout: 30000 }); await page.waitForSelector('#whobox .who-r', { timeout: 8000 });
      const r = await page.evaluate(() => [document.querySelectorAll('.who-s i').length, document.querySelector('#whobox').innerText, document.documentElement.scrollWidth <= innerWidth + 1]);
      check(r[0] === W('NVDA').of && r[1].includes(`${W('NVDA').hold} of the ${W('NVDA').of}`), `who: the NVDA box shows ${r[0]} stripes`); check(r[2], 'who: the NVDA page scrolls sideways on a phone');
      await page.evaluate(() => document.querySelector('.rd-lang').click()); await page.waitForTimeout(300);
      check(/นักลงทุนดัง/.test(await page.locator('#whobox').innerText()), 'who: the box does not switch to Thai');
      if (none) { await page.evaluate((s) => { location.hash = '#' + s; }, none); await page.waitForSelector('#whobox:not([hidden]) p', { timeout: 8000 }); check((await page.locator('#whobox').innerText()).includes(none), `who: ${none} has no line about holders`); }
      check(!errs.length, 'who: ' + errs[0]);
    } catch (e) { fail.push(`who: ${e.message}`); }
    await ctx.close();
  }
  // a shortlist stock's page must be in Thai when the site is in Thai
  if (part === 0) {
    const pick = j('shortlist.json').picks.reduce((x, y) => (y.date > x.date ? y : x));
    const ctx = await browser.newContext();
    await ctx.addInitScript(() => localStorage.setItem('rd-lang', 'th'));
    const page = await ctx.newPage();
    try {
      await page.goto(`${base}/#${pick.sym}`, { waitUntil: 'load', timeout: 30000 });
      await page.waitForTimeout(2500);
      const li = await page.evaluate(() => [...document.querySelectorAll('.cases li, p.lead')].map((e) => e.innerText));
      const en = li.filter((x) => !/[\u0E00-\u0E7F]/.test(x));
      check(li.length > 3 && !en.length, `Thai page for ${pick.sym}: ${en.length} of ${li.length} lines are still in English`);
    } catch (e) { fail.push(`Thai page for ${pick.sym}: ${e.message}`); }
    await ctx.close();
  }
  await browser.close();
  server.close();
  console.log(parts > 1 ? `Part ${part + 1} of ${parts}: ${done} of ${pages.length * 2} page loads checked.` : `${pages.length} pages × 2 viewports checked.`);
  if (fail.length) { console.error('FAILED:\n- ' + fail.join('\n- ')); process.exit(1); }
  console.log('All good.');
})();
