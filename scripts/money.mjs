// Writes <dir>/money.json for Follow the money (reports/money.html): what well-known funds reported holding in
// Research Deck stocks at the end of each of their last 4 quarters (SEC Form 13F, shares only, no options), so the
// page can show who added, trimmed, started or sold out. 13F filings arrive up to 45 days after the quarter ends.
// Filings already in money.json are not downloaded again. Stocks are matched by CUSIP using <dir>/cusip-map.json.
// Usage: node scripts/money.mjs data [--cache dir] [--names out.json]
import { readFile, writeFile, mkdir } from 'node:fs/promises';
const dir = process.argv[2] || 'data', arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const CACHE = arg('--cache'), NAMES = arg('--names');
const UA = process.env.SEC_UA || 'ResearchDesk-filing-reader/1.0 (research@example.org)';
export const FUNDS = [
  [1067983, 'Berkshire Hathaway', 'Warren Buffett'], [1423053, 'Citadel Advisors', 'Ken Griffin'], [1350694, 'Bridgewater Associates', 'Ray Dalio founded'],
  [1037389, 'Renaissance Technologies', 'quant'], [1167483, 'Tiger Global', 'Chase Coleman'], [1029160, 'Soros Fund Management', 'George Soros founded'],
  [1536411, 'Duquesne Family Office', 'Stanley Druckenmiller'], [1656456, 'Appaloosa', 'David Tepper'], [1135730, 'Coatue', 'Philippe Laffont'],
  [1040273, 'Third Point', 'Dan Loeb'], [1103804, 'Viking Global', 'Andreas Halvorsen'], [1061165, 'Lone Pine Capital', 'Stephen Mandel founded'],
  [1747057, 'D1 Capital', 'Dan Sundheim'], [1697748, 'ARK Invest', 'Cathie Wood'], [1179392, 'Two Sigma', 'quant'], [1273087, 'Millennium', 'Izzy Englander'],
  [1603466, 'Point72', 'Steve Cohen'], [1088875, 'Baillie Gifford', 'growth investor'], [1791786, 'Elliott', 'Paul Singer'],
  [2045724, 'Situational Awareness', 'Leopold Aschenbrenner'], [1009207, 'D. E. Shaw', 'quant'],
];
const KEEP = 4, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url) { for (let t = 0; t < 4; t++) { try { const r = await fetch(url, { headers: { 'User-Agent': UA } }); if (r.ok) return await r.text(); if (r.status === 404) return null; } catch {} await sleep(1500 * (t + 1)); } return null; }
let old = { funds: [] }; try { old = JSON.parse(await readFile(`${dir}/money.json`, 'utf8')); } catch {}
// some filers still report values in thousands: check the implied price against the real close and fix the scale
const px = {}; async function closeOn(sym, d) { if (!(sym in px)) { try { px[sym] = JSON.parse(await readFile(`${dir}/prices/${sym}.json`, 'utf8')); } catch { px[sym] = null; } } const p = px[sym]; if (!p || !d) return null; let i = p.d.length - 1; while (i > 0 && p.d[i] > d) i--; return p.d[i] <= d ? p.c[i] : null; }
let map = {}; try { map = JSON.parse(await readFile(`${dir}/cusip-map.json`, 'utf8')).map || {}; } catch {}
const oldF = new Map(); for (const f of old.funds || []) for (const q of f.q || []) oldF.set(q.acc, q);
const names = new Map(), funds = [];
for (const [cik, name, who] of FUNDS) {
  const atom = await get(`https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${cik}&type=13F-HR&dateb=&owner=include&count=20&output=atom`); await sleep(150);
  if (!atom) { const prev = (old.funds || []).find((f) => f.cik === cik); if (prev) funds.push(prev); continue; }
  const ents = [...atom.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map((m) => m[1]).filter((e) => /term="13F-HR"/.test(e));
  const q = [];
  for (const e of ents) {
    if (q.length >= KEEP) break;
    const acc = (e.match(/<accession-number>([^<]+)/) || [])[1], filed = (e.match(/<filing-date>([^<]+)/) || [])[1], href = (e.match(/<filing-href>([^<]+)/) || [])[1]; if (!acc) continue;
    if (oldF.has(acc) && !NAMES) { q.push(oldF.get(acc)); continue; }
    let xml = null, period = null;
    if (CACHE) { try { xml = await readFile(`${CACHE}/${acc}.xml`, 'utf8'); period = (await readFile(`${CACHE}/${acc}.p`, 'utf8')).trim(); } catch {} }
    if (!xml) {
      const idx = await get(href); await sleep(150); if (!idx) continue;
      period = (idx.match(/Period of Report<\/div>\s*<div class="info">([^<]+)/) || [])[1] || null;
      const xs = [...idx.matchAll(/href="(\/Archives\/[^"]+\.xml)"/gi)].map((m) => m[1]).filter((u) => !/primary_doc/i.test(u));
      for (const u of xs) { const t = await get('https://www.sec.gov' + u); await sleep(150); if (t && /infoTable/i.test(t)) { xml = t; break; } }
      if (!xml) continue;
      if (CACHE) { await mkdir(CACHE, { recursive: true }); await writeFile(`${CACHE}/${acc}.xml`, xml); await writeFile(`${CACHE}/${acc}.p`, period || ''); }
    }
    const hold = {}; let total = 0, npos = 0;
    for (const m of xml.matchAll(/<(?:\w+:)?infoTable>([\s\S]*?)<\/(?:\w+:)?infoTable>/g)) {
      const r = m[1], g = (k) => (r.match(new RegExp('<(?:\\w+:)?' + k + '>([^<]*)<')) || [])[1] || '';
      if (g('putCall') || /PRN/i.test(g('sshPrnamtType'))) continue; const cusip = g('cusip').toUpperCase(), v = +g('value') || 0, sh = +g('sshPrnamt') || 0;
      total += v; npos++; if (NAMES && !names.has(cusip)) names.set(cusip, g('nameOfIssuer'));
      const sym = map[cusip]; if (!sym) continue; const h = hold[sym] || (hold[sym] = [0, 0]); h[0] += sh; h[1] += v;
    }
    const pd = period && /^\d{2}-\d{2}-\d{4}$/.test(period) ? period.slice(6) + '-' + period.slice(0, 2) + '-' + period.slice(3, 5) : period, ratios = [];
    for (const [sym, [sh, v]] of Object.entries(hold)) { const c = await closeOn(sym, pd); if (c && sh) ratios.push(v / sh / c); }
    ratios.sort((a, b) => a - b); const scale = ratios.length && ratios[ratios.length >> 1] < 0.02 ? 1000 : 1;
    if (scale > 1) { total *= scale; for (const h of Object.values(hold)) h[1] *= scale; }
    q.push({ acc, filed, period: pd, total, npos, hold });
  }
  funds.push({ cik, name, who, q });
  console.log(name, q.map((x) => x.period + ':' + Object.keys(x.hold).length).join(' '));
}
if (NAMES) await writeFile(NAMES, JSON.stringify([...names]));
await writeFile(`${dir}/money.json`, JSON.stringify({ asof: new Date().toISOString(), funds }));
console.log(`Follow the money: ${funds.length} funds.`);
