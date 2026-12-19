// Writes <dir>/insiders.json for the insider buying page (reports/insiders.html):
//  - ZycaAlgo's daily scan of SEC Form 4 filings: open-market buys of at least $100,000 by officers and
//    directors, not pre-planned (10b5-1) trades, across the market, for the last ~75 days;
//  - ZycaScan's Form 4 summary for every Research Deck stock (buys and sells over the last 90 days).
// Usage: node scripts/insiders.mjs data
import { readFile, writeFile } from 'node:fs/promises';
const dir = process.argv[2] || 'data';
const RAW = 'https://raw.githubusercontent.com/ZycaZel';
const get = async (url) => { try { const r = await fetch(url); return r.ok ? await r.json() : null; } catch { return null; } };
let scores = {};
try { scores = JSON.parse(await readFile(`${dir}/scores.json`, 'utf8')).rows || {}; } catch {}
const mine = new Set(Object.keys(scores));
// ZycaAlgo archive files are named by date: try each weekday of the last 75 days
const days = [];
for (let k = 0; k < 75; k++) { const d = new Date(Date.now() - k * 864e5); if (d.getUTCDay() % 6) days.push(d.toISOString().slice(0, 10)); }
const files = await Promise.all(days.map((d) => get(`${RAW}/ZycaAlgo/main/data/archive/insider-buys-${d}.json`)));
const latest = await get(`${RAW}/ZycaAlgo/main/data/latest.json`);
const byKey = new Map(), dates = [];
for (const f of [latest, ...files]) {
  if (!f || !Array.isArray(f.qualifying_buys)) continue;
  if (f.date && !dates.includes(f.date)) dates.push(f.date);
  const cl = f.cluster_tickers || {};
  for (const b of f.qualifying_buys) {
    const key = [b.ticker, b.insider, b.txn_date, Math.round(b.shares)].join('|');
    if (byKey.has(key)) continue;
    byKey.set(key, { t: b.ticker, co: b.company, who: b.insider, role: b.title, sh: Math.round(b.shares), px: +(+b.price).toFixed(4), usd: Math.round(b.total), txn: b.txn_date, filed: b.date_filed, url: b.filing_url, cluster: !!cl[b.ticker], mine: mine.has(b.ticker) });
  }
}
const buys = [...byKey.values()].sort((a, b) => (b.filed || '').localeCompare(a.filed || '') || b.usd - a.usd);
// ZycaScan: insider activity on Research Deck stocks
const fil = await get(`${RAW}/ZycaScan/main/data/research/filings.json`);
const ours = {};
for (const [s, v] of Object.entries(fil?.insiders || {})) {
  if (!mine.has(s) || !v) continue;
  ours[s] = { name: scores[s].name || s, since: v.since, buyUsd: v.buy_value || 0, buyN: v.buy_n || 0, sellUsd: v.sell_value || 0, sellN: v.sell_n || 0, planned: v.planned_sell_share ?? null, recent: (v.recent || []).slice(0, 6).map((r) => ({ d: r.date, code: r.code, who: r.owner, role: r.role, sh: Math.round(r.shares || 0), px: r.price, usd: Math.round(r.value || 0), planned: !!r.planned })) };
}
dates.sort().reverse();
await writeFile(`${dir}/insiders.json`, JSON.stringify({ asof: new Date().toISOString(), zycaDates: dates.length, from: dates[dates.length - 1] || null, to: dates[0] || null, buys, ours, oursAsof: fil?.asof || null }));
console.log(`insiders.json: ${buys.length} qualifying buys over ${dates.length} scan days (${dates[dates.length - 1]} to ${dates[0]}), ${buys.filter((b) => b.mine).length} in Research Deck stocks; ZycaScan Form 4 summaries for ${Object.keys(ours).length} stocks`);
