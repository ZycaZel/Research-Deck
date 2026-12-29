// Makes the link-preview pictures (1200 x 630, the size LINE, Facebook and X show): og/<page>.jpg for every
// report page and og/stocks/<SYM>.jpg (the stock's DNA card) for every stock with DNA data. Run locally after
// `bash scripts/build-site.sh` (needs Playwright's Chromium): node scripts/og-cards.cjs [--pages] [--stocks]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', '_site'), OUT = path.join(__dirname, '..', 'og');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };
const one = (process.argv.find((a) => a.startsWith('--page=')) || '').slice(7);   // --pages --page=wall.html makes just that one
const want = (k) => process.argv.length <= 2 || process.argv.includes(k);
const KIOSK = 'header,.how,.honest,footer,.rd-lang,.try,.rd-snap,.start{display:none!important}body{padding-top:0!important}.stage{margin-top:8px!important}';
(async () => {
  const srv = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (q.url.startsWith('/og/')) f = path.join(OUT, decodeURIComponent(q.url.slice(4).split('?')[0])); if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html'); if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s); }).listen(0);
  const base = 'http://localhost:' + srv.address().port, b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  fs.mkdirSync(path.join(OUT, 'stocks'), { recursive: true });
  if (want('--pages')) {
    const wait = { 'showcase.html': 12000, 'twins.html': 11000, 'futures.html': 9000, 'xray.html': 8000, 'promises.html': 8000, 'galaxy.html': 8000, 'crash.html': 9000, 'mood.html': 10000, 'rotation.html': 10000, 'money.html': 9000, 'wall.html': 4000 };
    const pages = fs.readdirSync(path.join(ROOT, 'reports')).filter((f) => f.endsWith('.html') && f !== 'tour.html' && (!one || f === one));
    for (const f of pages) { try { await p.goto(base + '/reports/' + f + (f === 'twins.html' || f === 'xray.html' || f === 'shock.html' ? '?s=NVDA' : ''), { waitUntil: 'load' }); if (await p.$('.stage')) await p.addStyleTag({ content: KIOSK }); else await p.addStyleTag({ content: '.rd-lang{display:none!important}' }); await p.waitForTimeout(wait[f] || 5000); await p.screenshot({ path: path.join(OUT, f.replace('.html', '.jpg')), type: 'jpeg', quality: 80 }); process.stdout.write(f + ' '); } catch (e) { console.log('\n' + f + ' failed: ' + e.message); } }
    // home page and the tour share the tour's opening card
    await p.goto(base + '/reports/tour.html'); await p.addStyleTag({ content: '.rd-lang{display:none!important}' }); await p.waitForTimeout(1500); await p.screenshot({ path: path.join(OUT, 'tour.jpg'), type: 'jpeg', quality: 82 }); fs.copyFileSync(path.join(OUT, 'tour.jpg'), path.join(OUT, 'home.jpg'));
    console.log('\npages done');
  }
  if (want('--stocks')) {
    const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'dna.json'), 'utf8'));
    for (const s of Object.keys(d.stocks)) { await p.goto(base + '/og/card.html?s=' + encodeURIComponent(s)); await p.waitForFunction('window.READY === true', null, { timeout: 15000 }).catch(() => {}); await p.screenshot({ path: path.join(OUT, 'stocks', s + '.jpg'), type: 'jpeg', quality: 78 }); }
    console.log('stocks done: ' + Object.keys(d.stocks).length);
  }
  await b.close(); srv.close();
})();
