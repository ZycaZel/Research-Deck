// Writes <dir>/patterns.json for the Pattern checker (reports/patterns.html): for each chart pattern, every
// time it happened on a Research Deck stock, and what the price did 5, 10, 20 and 60 trading days later,
// compared with an ordinary day. Uses the app's own maths (lib/ind.js suiteCalc, lib/gate.js), so the
// patterns are exactly the candles and arrows you see on the charts.
// Usage: node scripts/patterns.mjs data      (run after the prices are refreshed)
import { readFile, readdir, writeFile } from 'node:fs/promises';
import vm from 'node:vm';

const dir = process.argv[2] || 'data';
const ctx = { window: {}, localStorage: { getItem: () => null, setItem: () => {} }, console };
vm.createContext(ctx);
for (const f of ['ind.js', 'gate.js']) vm.runInContext(await readFile(new URL('../lib/' + f, import.meta.url), 'utf8'), ctx);
const calc = ctx.window.RDInd.suiteCalc, gateOf = ctx.window.RDGate.compute;
let scores = {};
try { scores = JSON.parse(await readFile(`${dir}/scores.json`, 'utf8')).rows || {}; } catch {}

const H = [5, 10, 20, 60];
// pattern tests: (state, i, ctx) -> true on the day the pattern appears (judged on that day's close)
const first = (st, i, s) => st[i] === s && st[i - 1] !== s;
const before = (st, i, set, skip = []) => { let k = i - 1; while (k > 0 && skip.includes(st[k])) k--; return set.includes(st[k]); };
const PATTERNS = [
  { id: 'gold-after-red', name: 'First gold candle after red', group: 'Trend suite candles', what: 'Price climbs back above its 50-day line after a weak spell, but momentum is still falling.', test: (x, i) => first(x.st, i, 'fading') && before(x.st, i, ['weak'], ['recovering']) },
  { id: 'green-after-red', name: 'First green candle after red or blue', group: 'Trend suite candles', what: 'Price is back above its 50-day line and momentum has turned up.', test: (x, i) => first(x.st, i, 'strong') && before(x.st, i, ['weak', 'recovering'], ['fading']) },
  { id: 'green-after-gold', name: 'Green candle right after a gold candle', group: 'Trend suite candles', what: 'Momentum turns back up while the price is still above its 50-day line: a gold (fading) day followed by a green (strong) day.', test: (x, i) => x.st[i] === 'strong' && x.st[i - 1] === 'fading' },
  { id: 'blue-after-red', name: 'First blue candle after red', group: 'Trend suite candles', what: 'Still below the 50-day line, but momentum has started rising.', test: (x, i) => first(x.st, i, 'recovering') && x.st[i - 1] === 'weak' },
  { id: 'red-after-green', name: 'First red candle after green or gold', group: 'Trend suite candles', what: 'Price falls below its 50-day line with momentum falling.', test: (x, i) => first(x.st, i, 'weak') && before(x.st, i, ['strong', 'fading'], ['recovering']) },
  { id: 'green-arrow', name: 'Green arrow', group: 'Trend suite arrows', what: 'Momentum turns back up through −20 after a deep dip.', test: (x, i) => x.buy.has(i) },
  { id: 'green-arrow-above', name: 'Green arrow above the 50-day line', group: 'Trend suite arrows', what: 'A green arrow while the price is still above its 50-day line: a dip inside an uptrend.', test: (x, i) => x.buy.has(i) && x.e3[i] != null && x.c[i] > x.e3[i] },
  { id: 'red-arrow', name: 'Red arrow', group: 'Trend suite arrows', what: 'Momentum turns back down through +20 after a big run.', test: (x, i) => x.sell.has(i) },
  { id: 'trend-up', name: 'Trend turned up', group: 'Trend suite arrows', what: 'The trend line crosses above zero: price moves above its 50-day line by enough to count.', test: (x, i) => x.tbuy.has(i) },
  { id: 'trend-down', name: 'Trend turned down', group: 'Trend suite arrows', what: 'The trend line crosses below zero.', test: (x, i) => x.tsell.has(i) },
  { id: 'overextended', name: 'Overextended (first day)', group: 'Trend suite arrows', what: 'Price is more than 2.5 daily ranges above its 21-day average: stretched.', test: (x, i) => x.ext.has(i) && !x.ext.has(i - 1) },
  { id: 'god-candle', name: 'God candle', group: 'Big candles', what: 'One huge green day: a body at least twice the usual daily range, on at least twice the usual volume, closing near the high.', test: (x, i) => x.god.has(i) },
  { id: 'gate-long', name: 'Trend gate opens: Long only', group: 'Trend gate', what: 'The 13-day line moves above the 34-day line with the price above the 50-day line.', test: (x, i) => x.gate[i] === 1 && x.gate[i - 1] !== 1 },
  { id: 'gate-short', name: 'Trend gate turns: Short only', group: 'Trend gate', what: 'The 13-day line drops below the 34-day line with the price below the 50-day line.', test: (x, i) => x.gate[i] === -1 && x.gate[i - 1] !== -1 },
];

// the market's trend on each date: S&P 500 (SPY) above or below its 50-day line
const mkt = new Map();
try { const s = JSON.parse(await readFile(`${dir}/prices/SPY.json`, 'utf8')), r = calc(s); s.d.forEach((d, i) => { if (r.e3[i] != null) mkt.set(d, s.c[i] > r.e3[i]); }); } catch {}

const BINS = [-0.3, -0.2, -0.1, -0.05, 0, 0.05, 0.1, 0.2, 0.3];   // histogram edges for forward returns
const bin = (r) => { let k = 0; while (k < BINS.length && r >= BINS[k]) k++; return k; };
const blank = () => ({ n: 0, r: Object.fromEntries(H.map((h) => [h, []])) });
const keyF = ['all', 'up', 'down'];
const acc = {}, base = {};
for (const f of keyF) { base[f] = blank(); for (const p of PATTERNS) (acc[p.id] ||= {})[f] = blank(); }
const halves = {}; // pattern -> [first half rows, second half rows] for the 20-day check
const examples = {}; for (const p of PATTERNS) { examples[p.id] = []; halves[p.id] = [blank(), blank()]; }
const baseHalves = [blank(), blank()];
const nextState = {}; for (const p of PATTERNS) nextState[p.id] = {};
let from = null, to = null, stocks = 0;
const push = (a, c, i) => { a.n++; for (const h of H) if (i + h < c.length) a.r[h].push(c[i + h] / c[i] - 1); };

const files = (await readdir(`${dir}/prices`)).filter((f) => scores[f.replace(/\.json$/, '')]);
// split date for the two-halves check: the middle trading day of SPY's history
const spyDates = [...mkt.keys()].sort();
const mid = spyDates[Math.floor(spyDates.length / 2)] || '9999';
for (const f of files) {
  const sym = f.replace(/\.json$/, '');
  let p; try { p = JSON.parse(await readFile(`${dir}/prices/${f}`, 'utf8')); } catch { continue; }
  if (!p?.c?.length || p.c.length < 250) continue;
  stocks++;
  const r = calc(p); let g = []; try { g = gateOf({ ...p, v: p.v || p.c.map(() => 0) }).gate; } catch {}
  const x = { st: r.state, e3: r.e3, c: p.c, buy: new Set(r.buy), sell: new Set(r.sell), tbuy: new Set(r.tbuy), tsell: new Set(r.tsell), ext: new Set(r.ext), god: new Set(r.god || []), gate: g };
  const c = p.c;
  for (let i = 60; i < c.length; i++) {
    const d = p.d[i], m = mkt.get(d), mf = m == null ? null : m ? 'up' : 'down', half = d < mid ? 0 : 1;
    from = from == null || d < from ? d : from; to = to == null || d > to ? d : to;
    push(base.all, c, i); if (mf) push(base[mf], c, i); push(baseHalves[half], c, i);
    for (const pt of PATTERNS) {
      if (!pt.test(x, i)) continue;
      push(acc[pt.id].all, c, i); if (mf) push(acc[pt.id][mf], c, i); push(halves[pt.id][half], c, i);
      // the candle colour that came after this pattern's first day (for candle patterns)
      if (pt.group === 'Trend suite candles') { let j = i; while (j < c.length && r.state[j] === r.state[i]) j++; const nx = j < c.length ? r.state[j] : 'open'; nextState[pt.id][nx] = (nextState[pt.id][nx] || 0) + 1; }
      examples[pt.id].push({ sym, d, px: +c[i].toFixed(c[i] >= 1 ? 2 : 4), r20: i + 20 < c.length ? +(c[i + 20] / c[i] - 1).toFixed(4) : null });
    }
  }
}

const med = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const r4 = (x) => (x == null ? null : +x.toFixed(4));
const stats = (a) => Object.fromEntries(H.map((h) => { const v = a.r[h]; if (!v.length) return [h, null];
  const hist = Array(BINS.length + 1).fill(0); for (const x of v) hist[bin(x)]++;
  return [h, { n: v.length, avg: r4(v.reduce((s, x) => s + x, 0) / v.length), med: r4(med(v)), up: r4(v.filter((x) => x > 0).length / v.length), hist: hist.map((k) => r4(k / v.length)) }]; }));
const upOf = (a, h) => (a.r[h].length ? a.r[h].filter((x) => x > 0).length / a.r[h].length : null);
const medOf = (a, h) => med(a.r[h]);
// verdict at 20 days: does the pattern beat an ordinary day in BOTH halves of the period (earlier and later)?
// A difference of 3 points in how often the price rose, in the same direction both times, counts as a lean.
function verdict(id) {
  const out = [];
  for (const k of [0, 1]) { const u = upOf(halves[id][k], 20), b = upOf(baseHalves[k], 20); out.push(u == null || b == null || halves[id][k].r[20].length < 100 ? null : u - b); }
  const [a, b] = out;
  if (a == null || b == null) return { key: 'few', text: 'Too few cases in one half of the period to judge.', diff: out.map(r4) };
  if (a >= 0.03 && b >= 0.03) return { key: 'better', text: 'Rose more often than an ordinary day in both halves of the period.', diff: [r4(a), r4(b)] };
  if (a <= -0.03 && b <= -0.03) return { key: 'worse', text: 'Rose less often than an ordinary day in both halves of the period.', diff: [r4(a), r4(b)] };
  if (Math.abs(a) < 0.03 && Math.abs(b) < 0.03) return { key: 'none', text: 'About the same as an ordinary day: a coin flip.', diff: [r4(a), r4(b)] };
  return { key: 'mixed', text: 'Better in one half of the period and not in the other: not reliable.', diff: [r4(a), r4(b)] };
}

const out = {
  asof: new Date().toISOString(), from, to, mid, stocks, horizons: H, bins: BINS,
  base: Object.fromEntries(keyF.map((f) => [f, { n: base[f].n, h: stats(base[f]) }])),
  patterns: PATTERNS.map((p) => ({
    id: p.id, name: p.name, group: p.group, what: p.what,
    filters: Object.fromEntries(keyF.map((f) => [f, { n: acc[p.id][f].n, h: stats(acc[p.id][f]) }])),
    next: Object.keys(nextState[p.id]).length ? nextState[p.id] : null,
    verdict: verdict(p.id),
    recent: examples[p.id].filter((e) => e.r20 != null).sort((a, b) => b.d.localeCompare(a.d)).slice(0, 15),
    pending: examples[p.id].filter((e) => e.r20 == null).length,
  })),
};
await writeFile(`${dir}/patterns.json`, JSON.stringify(out));
console.log(`patterns.json: ${stocks} stocks, ${from} to ${to}; ` + out.patterns.map((p) => `${p.id} ${p.filters.all.n} (${p.verdict.key})`).join(', '));
