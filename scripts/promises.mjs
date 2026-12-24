// Writes <dir>/promises.json for Said vs did (reports/promises.html): for each US company on the desk, the
// revenue guidance management gave for the NEXT quarter in each results release (8-K, Exhibit 99.1), and the
// revenue that quarter actually came in at (Yahoo quarterly total revenue). Releases come from ZycaScan's
// earnings list; releases already read are cached in promises.json. Usage: node scripts/promises.mjs data
import { readFile, writeFile, mkdir } from 'node:fs/promises';
const ci = process.argv.indexOf('--cache'), CACHE = ci > 0 ? process.argv[ci + 1] : null;
const dir = process.argv[2] || 'data', oi = process.argv.indexOf('--only'), ONLY = oi > 0 ? new Set(process.argv[oi + 1].split(',')) : null;
const UA = process.env.SEC_UA || 'ResearchDesk-filing-reader/1.0 (research@example.org)', sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url, ua = UA) { for (let t = 0; t < 4; t++) { try { const r = await fetch(url, { headers: { 'User-Agent': ua } }); if (r.ok) return await r.text(); if (r.status === 404) return null; } catch {} await sleep(1500 * (t + 1)); } return null; }
const UNIT = { thousand: 1e3, million: 1e6, billion: 1e9, m: 1e6, mm: 1e6, b: 1e9, bn: 1e9, k: 1e3 };
const num = (s) => +String(s).replace(/,/g, '');
// find next-quarter revenue guidance in a release's text
export function guidance(text) {
  const sents = text.replace(/\s+/g, ' ').split(/(?<=[.;])\s+(?=[A-Z•])|•/);
  const out = [];
  for (let i = 0; i < sents.length; i++) {
    let s = sents[i].trim(); const prev = (sents[i - 1] || '').trim();
    if (s.length > 600 || s.length < 30) continue;
    const cue = /(expect|guidance|outlook|anticipat|forecast|projected|we see)/i;
    const head = prev.length < 160 && /(outlook|guidance|expects?|for the (first|second|third|fourth) quarter)/i.test(prev);
    if (!cue.test(s) && !head) continue;
    if (!/(revenue|net sales|total sales|sales)/i.test(s)) continue;
    if (/(full[- ]year|fiscal year|for the year|annual|calendar 20\d\d|for 20\d\d)/i.test(s) && !/quarter/i.test(s)) continue;
    if (!/(quarter|Q[1-4]\b|three months)/i.test(s + ' ' + prev)) continue;
    if (/(quarter ended|three months ended|period ended|was \$|were \$|recorded|reported|preliminary|increases? from \$|from \$[\d.,]+\s*\w*\s+to\s+\$)/i.test(s)) continue;
    if (/\b(delivered|record quarterly|increased|exceed(ed|ing)|representing|represents|achieved|grew|expect to report|compared to|versus|higher than|lower than|related to)\b/i.test(s)) continue;
    const pre = s.slice(0, s.search(/\$\s?\d/)); if (!/\b(revenue|sales)\b(?!-)/i.test(pre) && !/\$[\d.,]+\s*(million|billion)?\s+(in|of)\s+(total\s+)?(revenue|sales)/i.test(s)) continue;
    if (/(ebitda|income|margin|loss|eps|per share|cash|expenses|opex|bookings|backlog)/i.test(pre)) continue;
    if (/\b([A-Z]{2,}|segment|product|services?|subscription|license|licensing|recurring|cloud|hardware|software)\s+(net\s+)?(revenue|sales)\b/.test(s) && !/\b(total|net)\s+(revenue|sales)/i.test(s)) continue;
    let m, lo, hi, unit;
    const U = '(thousand|million|billion|mm|bn|[mMbBkK])\\b';
    if ((m = s.match(new RegExp('\\$\\s?([\\d,.]+)\\s*(?:' + U + ')?\\s*(?:to|and|-|–|—)\\s*\\$?\\s?([\\d,.]+)\\s*' + U, 'i')))) { unit = UNIT[(m[4] || m[2] || '').toLowerCase()]; lo = num(m[1]) * (UNIT[(m[2] || m[4]).toLowerCase()] || 1); hi = num(m[3]) * unit; }
    else if ((m = s.match(new RegExp('\\$\\s?([\\d,.]+)\\s*' + U + ',?\\s*(?:plus or minus|\\+/-|±)\\s*([\\d.]+)\\s*%', 'i')))) { const c = num(m[1]) * UNIT[m[2].toLowerCase()], p = num(m[3]) / 100; lo = c * (1 - p); hi = c * (1 + p); }
    else if ((m = s.match(new RegExp('\\$\\s?([\\d,.]+)\\s*' + U + ',?\\s*(?:plus or minus|\\+/-|±)\\s*\\$\\s?([\\d,.]+)\\s*' + U, 'i')))) { const c = num(m[1]) * UNIT[m[2].toLowerCase()], d = num(m[3]) * UNIT[m[4].toLowerCase()]; lo = c - d; hi = c + d; }
    else if ((s.match(/\$\s?\d/g) || []).length === 1 && (m = s.match(new RegExp('(?:approximately|about|of)\\s+\\$\\s?([\\d,.]+)\\s*' + U, 'i')))) { lo = hi = num(m[1]) * UNIT[m[2].toLowerCase()]; }
    else continue;
    if (!(lo > 0 && hi >= lo && hi / lo < 1.6)) continue;
    // growth-rate style ranges ("up 5% to 7%") are skipped: we only keep dollar amounts
    out.push({ lo, hi, t: s.slice(0, 400) });
    break;
  }
  return out[0] || null;
}
function relText(html) { return html.replace(/<ix:header>[\s\S]*?<\/ix:header>/gi, ' ').replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<\/t[dh]>/gi, ' ').replace(/<\/(p|div|li|tr)>/gi, '. ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;|&#xa0;/gi, ' ').replace(/&amp;/g, '&').replace(/&#8217;|&rsquo;/g, "'").replace(/&#\d+;|&\w+;/g, ' '); }
let old = { rows: [] }; try { old = JSON.parse(await readFile(`${dir}/promises.json`, 'utf8')); } catch {}
const cache = new Map(); for (const r of old.rows || []) for (const e of r.ev || []) cache.set(e.acc, e);
const lib = JSON.parse(await readFile(`${dir}/library.json`, 'utf8').catch(() => readFile(`${dir}/index.json`, 'utf8')));
const earn = JSON.parse((await get('https://raw.githubusercontent.com/ZycaZel/ZycaScan/main/data/research/earnings.json', 'research-deck')) || '{"rows":{}}').rows || {};
const tk = JSON.parse((await get('https://www.sec.gov/files/company_tickers.json')) || '{}'), cik = {}; for (const v of Object.values(tk)) cik[v.ticker.toUpperCase()] = v.cik_str;
async function revenue(sym) {
  const u = `https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(sym)}?merge=false&padTimeSeries=true&period1=1640995200&period2=${Math.floor(Date.now() / 1000) + 86400}&type=quarterlyOperatingRevenue,quarterlyTotalRevenue`;
  try { const j = JSON.parse(await get(u, 'Mozilla/5.0')); for (const k of ['quarterlyOperatingRevenue', 'quarterlyTotalRevenue']) { const r = j.timeseries.result.find((x) => x.meta.type[0] === k); const v = (r && r[k] || []).filter(Boolean); if (v.length) return v.map((x) => [x.asOfDate, x.reportedValue.raw]); } return []; } catch { return []; }
}
const rows = [];
for (const t of lib.tickers) {
  const sym = t.sym; if (/\.(BK|T)$/.test(sym) || /^ETF/.test(t.sector || '') || (ONLY && !ONLY.has(sym))) continue;
  const E = (earn[sym]?.events || []).filter((e) => e.acc && e.date >= '2024-01-01'); const c = cik[sym.replace('-', '.')] || cik[sym]; if (!E.length || !c) continue;
  const ev = [];
  for (const e of E) {
    if (cache.has(e.acc) && !CACHE) { ev.push({ ...cache.get(e.acc), move: e.move ?? null }); continue; }
    if (CACHE) { try { const j = JSON.parse(await readFile(`${CACHE}/${e.acc}.json`, 'utf8')); ev.push({ acc: e.acc, date: e.date, move: e.move ?? null, g: j.text ? guidance(j.text) : null, url: j.url }); continue; } catch {} }
    const a = e.acc.replace(/-/g, ''), idx = await get(`https://www.sec.gov/Archives/edgar/data/${c}/${a}/${e.acc}-index.htm`); await sleep(130);
    let g = null, url = null; if (idx) { const ex = [...idx.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => m[1]).find((r) => /EX-99/i.test(r) && /\.htm/i.test(r)); const u = ex && (ex.match(/href="([^"]+\.htm)"/) || [])[1];
      if (u) { url = 'https://www.sec.gov' + u.replace(/^\/ix\?doc=/, ''); const h = await get(url); await sleep(130); if (h) { const txt = relText(h); g = guidance(txt); if (CACHE) { await mkdir(CACHE, { recursive: true }); await writeFile(`${CACHE}/${e.acc}.json`, JSON.stringify({ url, text: txt.replace(/\s+/g, ' ') })); } } } }
    ev.push({ acc: e.acc, date: e.date, move: e.move ?? null, g, url });
  }
  const rev = ev.some((e) => e.g) ? await revenue(sym.replace('-', '-')) : [];
  for (const e of ev) { e.q = e.act = e.res = null; if (!e.g) continue; if (!rev.length) { e.g = null; continue; }
    const rep = rev.filter(([d]) => d < e.date).pop(); if (!rep) continue;
    const mid = (e.g.lo + e.g.hi) / 2; if (mid < 0.6 * rep[1] || mid > 2 * rep[1]) { e.g = null; continue; } const nxt = rev.find(([d]) => d > rep[0]); e.q = nxt ? nxt[0] : null;
    if (nxt) { e.act = nxt[1]; const { lo, hi } = e.g, tol = lo === hi ? 0.01 : 0; e.res = e.act > hi * (1 + tol) ? 'beat' : e.act < lo * (1 - tol) ? 'miss' : 'within'; } }
  const sc = ev.filter((e) => e.res); if (ev.filter((e) => e.g).length < 2) continue;
  rows.push({ sym, name: t.name, ev: ev.sort((x, y) => y.date.localeCompare(x.date)), n: sc.length, beat: sc.filter((e) => e.res === 'beat').length, within: sc.filter((e) => e.res === 'within').length, miss: sc.filter((e) => e.res === 'miss').length,
    gap: sc.length ? +(sc.reduce((s, e) => s + (e.act / ((e.g.lo + e.g.hi) / 2) - 1), 0) / sc.length).toFixed(4) : null });
  console.log(sym, ev.filter((e) => e.g).length + '/' + ev.length, 'scored', sc.length);
}
await writeFile(`${dir}/promises.json`, JSON.stringify({ asof: new Date().toISOString(), rows }));
console.log(`Said vs did: ${rows.length} companies with quarterly revenue guidance.`);
