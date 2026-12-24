// Writes <dir>/rotation.json for the Rotation radar (reports/rotation.html): where each US sector fund and each
// theme ETF on the desk sits against the S&P 500 (SPY), week by week, as a relative-rotation map.
//   RS        = fund / SPY (weekly closes)
//   Strength  = 100 x EMA10(RS) / EMA40(RS)          (above 100: beating the market over recent months)
//   Momentum  = 100 + k x (Strength now - Strength 4 weeks ago), k chosen so both axes have the same spread
// Quadrants: Leading (strong, gaining), Weakening (strong, fading), Lagging (weak, falling), Improving (weak, gaining).
// Usage: node scripts/rotation.mjs data
import { readFile, writeFile } from 'node:fs/promises';
import { getPrices } from './yahoo.mjs';
const dir = process.argv[2] || 'data';
const SECTORS = { XLK: 'Technology', XLF: 'Financials', XLE: 'Energy', XLV: 'Health care', XLI: 'Industrials', XLY: 'Consumer discretionary', XLP: 'Consumer staples', XLU: 'Utilities', XLB: 'Materials', XLRE: 'Real estate', XLC: 'Communication services' };
const themes = {};
for (const f of ['library.json', 'index.json']) { try { const L = JSON.parse(await readFile(`${dir}/${f}`, 'utf8')); for (const t of L.tickers || []) if (/^ETF/.test(t.sector || '') && !SECTORS[t.sym]) themes[t.sym] = (t.sector || '').replace(/^ETF:\s*/, ''); break; } catch {} }
async function load(sym) {
  try { const p = JSON.parse(await readFile(`${dir}/prices/${sym}.json`, 'utf8')); if (p?.c?.length > 300) return p; } catch {}
  try { return await getPrices(sym); } catch { return null; }
}
const fri = (s) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + ((5 - d.getUTCDay() + 7) % 7)); return d.toISOString().slice(0, 10); };
const weekly = (p) => { const m = new Map(); p.d.forEach((d, i) => m.set(fri(d), p.c[i])); return m; };
const spy = await load('SPY'); if (!spy) { console.log('Rotation radar: no SPY prices; keeping the saved file.'); process.exit(0); }
const SW = weekly(spy), weeks = [...SW.keys()].sort();
const ema = (a, n) => { const k = 2 / (n + 1), o = []; let e = null; for (const x of a) { e = x == null ? e : e == null ? x : e + k * (x - e); o.push(e); } return o; };
const raw = [];
for (const [sym, label] of [...Object.entries(SECTORS).map(([s, n]) => [s, n, 'sector']), ...Object.entries(themes).map(([s, n]) => [s, n, 'theme'])].map((x) => [x[0], x])) {
  const p = await load(sym); if (!p) continue; const w = weekly(p);
  const rs = weeks.map((d) => (w.has(d) && SW.get(d) ? (100 * w.get(d)) / SW.get(d) : null));
  const a = ema(rs, 10), b = ema(rs, 40), str = a.map((x, i) => (x && b[i] ? (100 * x) / b[i] : null));
  const px = weeks.map((d) => w.get(d) ?? null);
  raw.push({ sym, name: label[1], group: label[2], str, px });
}
// equalise the axes: scale momentum so its spread matches strength's
let s1 = 0, s2 = 0, n1 = 0;
for (const r of raw) for (let i = 50; i < weeks.length; i++) if (r.str[i] && r.str[i - 4]) { s1 += (r.str[i] - 100) ** 2; s2 += (r.str[i] - r.str[i - 4]) ** 2; n1++; }
const K = Math.sqrt(s1 / s2);
const T = 26, start = weeks.length - T, rows = [];
for (const r of raw) {
  const pts = []; for (let i = start; i < weeks.length; i++) { const s = r.str[i], m = r.str[i - 4] ? 100 + K * (s - r.str[i - 4]) : null; pts.push(s && m ? [+s.toFixed(2), +m.toFixed(2)] : null); }
  if (pts.filter(Boolean).length < T - 2) continue;
  const last = pts[pts.length - 1], q = last[0] >= 100 ? (last[1] >= 100 ? 'leading' : 'weakening') : last[1] >= 100 ? 'improving' : 'lagging';
  const k = weeks.length - 1, ch = (n) => (r.px[k] && r.px[k - n] ? +(r.px[k] / r.px[k - n] - 1).toFixed(4) : null);
  rows.push({ sym: r.sym, name: r.name, group: r.group, q, pts, w1: ch(1), w4: ch(4), w13: ch(13) });
}
const spyCh = (n) => +(SW.get(weeks[weeks.length - 1]) / SW.get(weeks[weeks.length - 1 - n]) - 1).toFixed(4);
await writeFile(`${dir}/rotation.json`, JSON.stringify({ asof: new Date().toISOString(), last: spy.d[spy.d.length - 1], weeks: weeks.slice(start), spy: { w1: spyCh(1), w4: spyCh(4), w13: spyCh(13) }, rows }));
console.log(`Rotation radar: ${rows.length} funds, week of ${weeks[weeks.length - 1]}.`);
