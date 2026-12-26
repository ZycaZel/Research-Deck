// Writes <dir>/heartbeat.json for the RSP/SPY line (the "market heartbeat"): the equal-weight S&P 500 (RSP) divided
// by the normal one (SPY). It rises when the average stock beats the giants (the market is broadening) and falls
// when a few giants carry the index (narrowing).
//   now:   above or below its 50-day average, since when, and where it sits in its one-year range
//   hist:  one point a week since RSP began in 2003, with its highest and lowest closes
//   test:  whether two popular rules worked. For every day since 2004, what the line did over the next 63 trading
//          days (3 months), dividends included, compared with any day:
//            wave  = the line keeps going the way it is going (above or below its 50-day average)
//            edge  = the line turns back once it is in the top or bottom tenth of its one-year range
// The reading comes from the saved daily file (same numbers as the chart); the long history is downloaded.
// If the download fails (or SKIP_PRICES=1) the saved history and test are kept.
// Usage: node scripts/heartbeat.mjs data
import { readFile, writeFile } from 'node:fs/promises';
const dir = process.argv[2] || 'data', H = 63, YEAR = 252, EDGE = 0.1;
const r4 = (x) => +x.toFixed(4), r5 = (x) => +x.toFixed(5);
const p = JSON.parse(await readFile(`${dir}/prices/RSP-SPY.json`, 'utf8'));
let old = {}; try { old = JSON.parse(await readFile(`${dir}/heartbeat.json`, 'utf8')); } catch {}

const sma = (a, n) => { let s = 0; return a.map((x, i) => { s += x; if (i >= n) s -= a[i - n]; return i < n - 1 ? null : s / n; }); };
// place in the last year's closing range, 0 (lowest) to 1 (highest)
const place = (a, i) => { const w = a.slice(Math.max(0, i - YEAR + 1), i + 1), lo = Math.min(...w), hi = Math.max(...w); return hi > lo ? (a[i] - lo) / (hi - lo) : 0.5; };

const c = p.c, n = c.length, i = n - 1, m = sma(c, 50), up = c[i] > m[i];
let k = i; while (k > 50 && c[k - 1] > m[k - 1] === up) k--;
const w0 = Math.max(0, n - YEAR), yr = c.slice(w0), lo = Math.min(...yr), hi = Math.max(...yr);
const now = { d: p.d[i], r: r5(c[i]), avg: r5(m[i]), up, since: p.d[k], days: i - k + 1, place: r4(place(c, i)), lo: [p.d[w0 + yr.lastIndexOf(lo)], r5(lo)], hi: [p.d[w0 + yr.lastIndexOf(hi)], r5(hi)], m1: n > 21 ? r4(c[i] / c[i - 21] - 1) : null, m3: n > H ? r4(c[i] / c[i - H] - 1) : null };

async function long(sym) {
  const u = `https://query1.finance.yahoo.com/v8/finance/chart/${sym}?period1=1051747200&period2=${Math.floor(Date.now() / 1000)}&interval=1d`;
  const res = (await (await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0 (research-deck)' } })).json())?.chart?.result?.[0];
  const q = res?.indicators?.quote?.[0]?.close, a = res?.indicators?.adjclose?.[0]?.adjclose; if (!q || !a) throw new Error('no history for ' + sym);
  return new Map(res.timestamp.map((t, j) => [new Date(t * 1000).toISOString().slice(0, 10), [q[j], a[j]]]).filter(([, v]) => v[0] > 0 && v[1] > 0));
}
let hist = old.hist, test = old.test, ends = old.ends;
if (process.env.SKIP_PRICES !== '1') try {
  const [A, B] = await Promise.all([long('RSP'), long('SPY')]);
  const D = [...A.keys()].filter((d) => B.has(d) && d <= p.d[i]).sort(); if (D.length < 4000) throw new Error('history too short');
  const R = D.map((d) => A.get(d)[0] / B.get(d)[0]), T = D.map((d) => A.get(d)[1] / B.get(d)[1]), M = sma(R, 50), N = D.length;
  const wk = new Map(); D.forEach((d, j) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + 5 - (x.getUTCDay() || 7)); wk.set(x.toISOString().slice(0, 10), j); });
  hist = [...wk.values()].map((j) => [D[j], r4(R[j]), M[j] == null ? null : R[j] > M[j] ? 1 : 0]);
  const at = (v) => [D[R.indexOf(v)], r5(v)]; ends = { lo: at(R.reduce((a, b) => Math.min(a, b))), hi: at(R.reduce((a, b) => Math.max(a, b))) };
  const st = { all: [], up: [], dn: [], top: [], bot: [] };
  for (let j = YEAR; j + H < N; j++) {
    const f = T[j + H] / T[j] - 1, q = place(R, j); st.all.push([j, f]); (R[j] > M[j] ? st.up : st.dn).push([j, f]);
    if (q >= 1 - EDGE) st.top.push([j, f]); else if (q <= EDGE) st.bot.push([j, f]);
  }
  // sep: how many separate, non-overlapping 3-month stretches those days really cover
  const sum = (a) => { let sep = 0, last = -1e9; for (const [j] of a) if (j - last >= H) { sep++; last = j; } return { n: a.length, sep, rose: r4(a.filter((x) => x[1] > 0).length / a.length), avg: r4(a.reduce((s, x) => s + x[1], 0) / a.length) }; };
  test = { from: D[YEAR], to: D[N - 1 - H], h: H, ...Object.fromEntries(Object.entries(st).map(([key, a]) => [key, sum(a)])) };
} catch (e) { console.warn('heartbeat history: kept the saved one (' + e.message + ')'); }
if (!hist || !test) { console.warn('heartbeat: no history yet, nothing written'); process.exit(1); }
await writeFile(`${dir}/heartbeat.json`, JSON.stringify({ asof: new Date().toISOString(), now, ends, test, hist }));
console.log(`heartbeat: ${up ? 'broadening' : 'narrowing'} since ${now.since} (${now.days} days), ${Math.round(now.place * 100)}% of its one-year range; rose after: any day ${test.all.rose}, above avg ${test.up.rose}, below ${test.dn.rose}, top ${test.top.rose}, bottom ${test.bot.rose}`);
