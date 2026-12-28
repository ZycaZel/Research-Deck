// "Why the market moved": checks a hand-written daily summary, adds the market moves from Yahoo Finance and
// writes data/market-news.json for the home page box (lib/markets.js, news()).
//
//   node scripts/market-news.mjs input.json
//
// input.json (written by the daily research session, see research-deck-private/pipeline/market_news/PLAYBOOK.md):
//   { "date": "2026-12-22", "session": "pre-market" | "midday" | "close", "mood": "down" | "up" | "mixed",
//     "headline": "...", "headlineTh": "...", "points": [{ "t": "...", "tTh": "..." }, ...],
//     "watch": "...", "watchTh": "...", "sources": [["title", "https://..."], ...] }
// The previous days' headlines are kept (last 10) so the box can show a short history.
import fs from 'node:fs';

const OUT = new URL('../data/market-news.json', import.meta.url);
const inp = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));

const fail = (m) => { console.error('ERROR: ' + m); process.exit(1); };
if (!/^\d{4}-\d{2}-\d{2}$/.test(inp.date || '')) fail('date must be YYYY-MM-DD');
if (!['pre-market', 'midday', 'close'].includes(inp.session)) fail('session must be "pre-market", "midday" or "close"');
if (!['down', 'up', 'mixed'].includes(inp.mood)) fail('mood must be down, up or mixed');
for (const k of ['headline', 'headlineTh']) if (!inp[k] || inp[k].length > 200) fail(`${k} is missing or longer than 200 characters`);
if (!Array.isArray(inp.points) || inp.points.length < 2 || inp.points.length > 6) fail('give 2 to 6 points');
for (const p of inp.points) if (!p.t || !p.tTh) fail('every point needs t and tTh');
if (!Array.isArray(inp.sources) || inp.sources.length < 2) fail('cite at least two sources');
for (const s of inp.sources) if (!Array.isArray(s) || !/^https:\/\//.test(s[1] || '')) fail('each source is [title, https url]');
const all = [inp.headline, ...inp.points.map((p) => p.t), inp.watch || ''].join(' ');
if (/\b(you should|we recommend|time to (buy|sell)|buy now|sell now|price target of)\b/i.test(all)) fail('advice wording is not allowed');

// The moves: futures before the US open, the cash indexes during trading and after the close.
const SYM = inp.session === 'pre-market'
  ? [['ES-F', 'ES=F', 'S&P 500 futures'], ['NQ-F', 'NQ=F', 'Nasdaq 100 futures'], ['YM-F', 'YM=F', 'Dow futures']]
  : [['SPY', '^GSPC', 'S&P 500'], ['QQQ', '^IXIC', 'Nasdaq'], ['YM-F', '^DJI', 'Dow'], ['RTY-F', '^RUT', 'Russell 2000']];
SYM.push(['VIX', '^VIX', 'VIX'], ['TNX', '^TNX', '10Y yield'], ['CL-F', 'CL=F', 'Crude oil'], ['GC-F', 'GC=F', 'Gold'], ['BTC-USD', 'BTC-USD', 'Bitcoin']);
const moves = [];
for (const [id, y, name] of SYM) {
  try {
    const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(y)}?range=1d&interval=5m`, { headers: { 'User-Agent': 'Mozilla/5.0 (research-deck)' } });
    const m = (await r.json())?.chart?.result?.[0]?.meta;
    const last = m?.regularMarketPrice, prev = m?.chartPreviousClose ?? m?.previousClose;
    if (last > 0 && prev > 0) moves.push({ id, name, last: +last.toFixed(y === '^TNX' ? 3 : 2), chg: +(last / prev - 1).toFixed(5) });
  } catch (e) { console.warn('no quote for', y, e.message); }
}
if (moves.length < 3) fail('could not fetch market moves');

let old = {};
try { old = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch {}
const past = [old.date && old.date !== inp.date ? { date: old.date, session: old.session, mood: old.mood, headline: old.headline, headlineTh: old.headlineTh } : null, ...(old.past || [])]
  .filter((x) => x && x.date !== inp.date).slice(0, 10);

const out = {
  date: inp.date, session: inp.session, asof: new Date().toISOString().slice(0, 16) + 'Z', mood: inp.mood,
  headline: inp.headline, headlineTh: inp.headlineTh, points: inp.points.map((p) => ({ t: p.t, tTh: p.tTh })),
  watch: inp.watch || '', watchTh: inp.watchTh || '', sources: inp.sources.map(([t, u]) => [t, u]), moves, past,
};
fs.writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n');
console.log(`market news for ${out.date} (${out.session}): ${moves.length} moves, ${out.points.length} points, ${past.length} past days`);
