// Builds the data for five showcase pages from the saved daily prices (and ZycaScan's earnings list):
//   galaxy.json  Correlation galaxy  (reports/galaxy.html)   how alike every pair of desk stocks moved over the last year
//   crash.json   Crash replay        (reports/crash.html)    every S&P 500 drop of 10%+ since 2022 and how each stock fared
//   mood.json    Market mood ring    (reports/mood.html)     daily breadth: share of desk stocks above their 50-day average, at highs, at lows
//   season.json  Seasonality clock   (reports/season.html)   average move by calendar month and weekday
//   shock.json   Earnings shock      (reports/shock.html)    how much each stock moved on past results days
// Each file also carries the honest test shown on its page. Usage: node scripts/showcase2.mjs data
import { readFile, readdir, writeFile } from 'node:fs/promises';
const dir = process.argv[2] || 'data';
const meta = {};
for (const f of ['library.json', 'index.json']) { try { const L = JSON.parse(await readFile(`${dir}/${f}`, 'utf8')); for (const t of L.tickers || []) meta[String(t.sym).replace(/\./g, '-')] = { name: t.name || '', sector: (t.sector || '').replace(/^ETF:\s*/, 'ETF: ') }; break; } catch {} }
const P = {};
for (const f of await readdir(`${dir}/prices`)) { const s = f.replace(/\.json$/, ''); if (!meta[s] && s !== 'SPY') continue; try { const p = JSON.parse(await readFile(`${dir}/prices/${f}`, 'utf8')); if (p?.c?.length > 260 && p.c.every((x) => x > 0)) P[s] = p; } catch {} }
const spy = P.SPY; if (!spy) { console.log('Showcase data: no SPY prices.'); process.exit(0); }
const syms = Object.keys(P).filter((s) => s !== 'SPY').sort();
const D = spy.d, ND = D.length;
// closes aligned to SPY's trading days (carry the last close forward on local holidays)
const A = {};
for (const s of syms) { const p = P[s], m = new Map(p.d.map((d, i) => [d, p.c[i]])); let last = null; A[s] = D.map((d) => { if (m.has(d)) last = m.get(d); return last; }); }
const r2 = (x) => Math.round(x * 100) / 100, r4 = (x) => Math.round(x * 1e4) / 1e4;
const pearson = (x, y) => { const n = x.length; let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0; for (let i = 0; i < n; i++) { sx += x[i]; sy += y[i]; sxx += x[i] * x[i]; syy += y[i] * y[i]; sxy += x[i] * y[i]; } return (n * sxy - sx * sy) / Math.sqrt((n * sxx - sx * sx) * (n * syy - sy * sy)); };

// ---------- Correlation galaxy ----------
function corrMatrix(list, a, b) {
  const Z = list.map((s) => { const c = A[s], r = []; for (let i = a + 1; i <= b; i++) r.push(c[i] && c[i - 1] ? Math.log(c[i] / c[i - 1]) : 0); const m = r.reduce((x, y) => x + y, 0) / r.length; const sd = Math.sqrt(r.reduce((x, y) => x + (y - m) ** 2, 0) / r.length) || 1; return r.map((x) => (x - m) / sd); });
  const n = list.length, T = b - a, C = Array.from({ length: n }, () => new Float32Array(n));
  for (let i = 0; i < n; i++) for (let j = i; j < n; j++) { let d = 0; for (let t = 0; t < T; t++) d += Z[i][t] * Z[j][t]; C[i][j] = C[j][i] = d / T; }
  return C;
}
{
  const g = syms.filter((s) => A[s][ND - 501]);
  const C = corrMatrix(g, ND - 251, ND - 1), Cp = corrMatrix(g, ND - 501, ND - 251), n = g.length;
  // clusters: average-linkage grouping, merging while the average correlation between two groups stays >= 0.42
  let G = g.map((_, i) => [i]);
  for (;;) { let bi = -1, bj = -1, bv = 0.42;
    for (let x = 0; x < G.length; x++) for (let y = x + 1; y < G.length; y++) { let t = 0; for (const i of G[x]) for (const j of G[y]) t += C[i][j]; const v = t / (G[x].length * G[y].length); if (v > bv) { bv = v; bi = x; bj = y; } }
    if (bi < 0) break; G[bi] = G[bi].concat(G[bj]); G.splice(bj, 1); }
  const groups = new Map(G.map((m, k) => [k, m]));
  const clusters = []; const cl = new Array(n).fill(-1);
  for (const [, mem] of [...groups].sort((a, b) => b[1].length - a[1].length)) { if (mem.length < 3) continue; let ic = 0, ip = 0; for (const i of mem) for (const j of mem) if (i < j) { ic += C[i][j]; ip++; } const sc = {}; for (const i of mem) { const s = (meta[g[i]]?.sector || 'Other').replace(/^ETF: /, ''); sc[s] = (sc[s] || 0) + 1; } const top = Object.entries(sc).sort((a, b) => b[1] - a[1]).slice(0, 2).map((x) => x[0]); const id = clusters.length; clusters.push({ id, label: top.join(' / '), n: mem.length, c: r2(ic / ip) }); for (const i of mem) cl[i] = id; }
  const tri = []; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) tri.push(Math.round(C[i][j] * 100));
  // honest test: did last year's pattern of who-moves-with-whom repeat this year?
  const x = [], y = []; let keep = 0, tot = 0;
  for (let i = 0; i < n; i++) { for (let j = i + 1; j < n; j++) { x.push(Cp[i][j]); y.push(C[i][j]); } const nb = (M) => [...M[i].keys()].filter((j) => j !== i).sort((a, b) => M[i][b] - M[i][a]).slice(0, 5); const a = nb(Cp), b = new Set(nb(C)); keep += a.filter((j) => b.has(j)).length; tot += 5; }
  await writeFile(`${dir}/galaxy.json`, JSON.stringify({ asof: D[ND - 1], from: D[ND - 251], syms: g, names: g.map((s) => meta[s]?.name || ''), sectors: g.map((s) => meta[s]?.sector || ''), cl, clusters, tri, test: { pairs: x.length, stab: r2(pearson(x, y)), keep: r2(keep / tot) } }));
  console.log(`Galaxy: ${n} stocks, ${clusters.length} clusters, year-to-year stability ${r2(pearson(x, y))}.`);
}

// ---------- Crash replay ----------
{
  const c = spy.c, ep = []; let pk = 0, i = 1;
  while (i < ND) { if (c[i] >= c[pk]) { pk = i; i++; continue; } let tr = i, j = i; while (j < ND && c[j] < c[pk]) { if (c[j] < c[tr]) tr = j; j++; } if (c[tr] / c[pk] - 1 <= -0.1) ep.push({ pk, tr, rec: j < ND ? j : null }); pk = j < ND ? j : ND - 1; i = j + 1; }
  const out = [];
  for (const e of ep) {
    const end = e.rec ?? ND - 1, wk = []; for (let k = e.pk; k <= end; k += 5) wk.push(k); if (wk[wk.length - 1] !== end) wk.push(end);
    const rows = [];
    for (const s of syms) { const a = A[s]; if (!a[e.pk]) continue; const p0 = a[e.pk]; let mn = 0, mi = e.pk; for (let k = e.pk; k <= end; k++) { const d = a[k] / p0 - 1; if (d < mn) { mn = d; mi = k; } } let rec = null; for (let k = mi; k < ND; k++) if (a[k] >= p0) { rec = k - e.pk; break; }
      rows.push({ s, dd: r4(a[e.tr] / p0 - 1), mx: r4(mn), rec, w: wk.map((k) => r4(a[k] / p0 - 1)) }); }
    out.push({ peak: D[e.pk], trough: D[e.tr], recovered: e.rec != null ? D[e.rec] : null, spy: r4(c[e.tr] / c[e.pk] - 1), days: e.tr - e.pk, recDays: e.rec != null ? e.rec - e.pk : null, weeks: wk.map((k) => D[k]), spyW: wk.map((k) => r4(c[k] / c[e.pk] - 1)), rows });
  }
  // honest test: did the stocks that held up best in one drop also hold up best in the next?
  const tests = []; for (let k = 1; k < out.length; k++) { const a = new Map(out[k - 1].rows.map((r) => [r.s, r.mx])), x = [], y = []; for (const r of out[k].rows) if (a.has(r.s)) { x.push(a.get(r.s)); y.push(r.mx); } if (x.length > 20) { const rk = (v) => { const o = v.map((z, i) => [z, i]).sort((p, q) => p[0] - q[0]), R = new Array(v.length); o.forEach(([, i], r) => (R[i] = r)); return R; }; tests.push({ a: out[k - 1].peak, b: out[k].peak, n: x.length, rho: r2(pearson(rk(x), rk(y))) }); } }
  await writeFile(`${dir}/crash.json`, JSON.stringify({ asof: D[ND - 1], episodes: out, names: Object.fromEntries(syms.map((s) => [s, meta[s]?.name || ''])), tests }));
  console.log(`Crash replay: ${out.length} S&P 500 drops of 10% or more.`);
}

// ---------- Market mood ring ----------
{
  const rows = [], START = 260;
  for (let t = START; t < ND; t++) { let n = 0, ab = 0, hi = 0, lo = 0, up = 0;
    for (const s of syms) { const a = A[s]; if (!a[t - 252] || !a[t]) continue; n++; let m = 0; for (let k = t - 49; k <= t; k++) m += a[k]; m /= 50; if (a[t] > m) ab++; let mx = 0, mn = Infinity; for (let k = t - 252; k < t; k++) { if (a[k] > mx) mx = a[k]; if (a[k] < mn) mn = a[k]; } if (a[t] >= mx) hi++; if (a[t] <= mn) lo++; if (a[t] > a[t - 1]) up++; }
    if (n >= 30) rows.push([D[t], r2(spy.c[t]), r4(ab / n), r4(hi / n), r4(lo / n), r4(up / n), n]); }
  // for the page's live reading: per stock, the sum of its last 49 closes, the one-year high and low, and the last close
  const live = {}; for (const s of syms) { const a = A[s]; if (!a[ND - 252] || !a[ND - 1]) continue; const y = a.slice(ND - 252, ND).filter((x) => x); live[s] = [r4(a.slice(ND - 49, ND).reduce((p, q) => p + q, 0)), Math.max(...y), Math.min(...y), a[ND - 1]]; }
  // honest test: S&P 500 over the next 20 trading days, by how many stocks were above their 50-day average
  const fwd = (k) => { const i = D.indexOf(rows[k][0]); return i + 20 < ND ? spy.c[i + 20] / spy.c[i] - 1 : null; };
  const grp = (f) => { const v = rows.map((r, k) => (f(r[2]) ? fwd(k) : null)).filter((x) => x != null); return v.length ? { n: v.length, up: r2(v.filter((x) => x > 0).length / v.length), avg: r4(v.reduce((a, b) => a + b, 0) / v.length) } : null; };
  await writeFile(`${dir}/mood.json`, JSON.stringify({ asof: D[ND - 1], cols: ['date', 'spy', 'above50', 'highs', 'lows', 'upDay', 'n'], rows: rows.slice(-520), live, test: { low: grp((x) => x < 0.25), mid: grp((x) => x >= 0.25 && x <= 0.75), high: grp((x) => x > 0.75), all: grp(() => true) } }));
  console.log(`Mood ring: ${rows.length} days.`);
}

// ---------- Seasonality clock ----------
{
  const out = {}, splitX = [], splitY = [];
  for (const s of ['SPY', ...syms]) { const p = P[s]; const mon = {}, wd = Array.from({ length: 5 }, () => []);
    for (let i = 1; i < p.d.length; i++) { const dt = new Date(p.d[i] + 'T12:00:00Z'), w = dt.getUTCDay(); if (w >= 1 && w <= 5) wd[w - 1].push(p.c[i] / p.c[i - 1] - 1); }
    // month returns from month-end closes
    let prevC = null, prevM = null; for (let i = 0; i < p.d.length; i++) { const m = p.d[i].slice(0, 7); if (prevM && m !== prevM) { const y = prevM.slice(0, 4), mm = +prevM.slice(5); if (prevC) (mon[mm] = mon[mm] || []).push([y, p.c[i - 1] / prevC - 1]); prevC = p.c[i - 1]; } if (!prevM) prevC = p.c[0]; prevM = m; }
    const avg = (v) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);
    const months = Array.from({ length: 12 }, (_, k) => { const v = (mon[k + 1] || []).map((x) => x[1]); return v.length ? [r4(avg(v)), r2(v.filter((x) => x > 0).length / v.length), v.length] : null; });
    out[s] = { m: months, w: wd.map((v) => [r4(avg(v) || 0), r2(v.filter((x) => x > 0).length / (v.length || 1)), v.length]) };
    // honest test: average month move in 2022-2023 against 2024-2026, same stock and month
    if (s !== 'SPY') for (let k = 1; k <= 12; k++) { const v = mon[k] || [], a = v.filter((x) => x[0] <= '2023').map((x) => x[1]), b = v.filter((x) => x[0] >= '2024').map((x) => x[1]); if (a.length && b.length) { splitX.push(avg(a)); splitY.push(avg(b)); } }
  }
  await writeFile(`${dir}/season.json`, JSON.stringify({ asof: D[ND - 1], names: Object.fromEntries(syms.map((s) => [s, meta[s]?.name || ''])), stocks: out, test: { n: splitX.length, r: r2(pearson(splitX, splitY)) } }));
  console.log(`Seasonality: ${Object.keys(out).length} stocks, early-vs-late month correlation ${r2(pearson(splitX, splitY))}.`);
}

// ---------- Stock DNA ----------
// 12 traits per stock, each scaled 0 to 1 against the other desk stocks (null when we have no data):
// trend, 1-year return, swing size, link to the market, nearness to the 1-year high, upside to fair value,
// moat, clean books, leadership, insider buying, results-day shock, price against peers.
async function dna(shockRows) {
  let scores = {}, suite = {}, ins = {};
  try { scores = JSON.parse(await readFile(`${dir}/scores.json`, 'utf8')).rows || {}; } catch {}
  try { for (const r of JSON.parse(await readFile(`${dir}/suite.json`, 'utf8')).rows || []) suite[r.sym] = r; } catch {}
  try { for (const b of JSON.parse(await readFile(`${dir}/insiders.json`, 'utf8')).buys || []) { const k = String(b.t).replace(/\./g, '-'); ins[k] = (ins[k] || 0) + (b.usd || 0); } } catch {}
  let gal = null; try { gal = JSON.parse(await readFile(`${dir}/galaxy.json`, 'utf8')); } catch {}
  const shock = new Map((shockRows || []).map((r) => [r.s, r.med]));
  const sr = []; for (let i = ND - 251; i < ND; i++) sr.push(Math.log(spy.c[i] / spy.c[i - 1]));
  const raw = {};
  for (const s of syms) { const a = A[s]; if (!a[ND - 252]) continue; const r = []; for (let i = ND - 251; i < ND; i++) r.push(a[i] && a[i - 1] ? Math.log(a[i] / a[i - 1]) : 0);
    const m = r.reduce((x, y) => x + y, 0) / r.length, sd = Math.sqrt(r.reduce((x, y) => x + (y - m) ** 2, 0) / r.length);
    let cv = 0, vs = 0; const ms = sr.reduce((x, y) => x + y, 0) / sr.length; for (let i = 0; i < r.length; i++) { cv += (r[i] - m) * (sr[i] - ms); vs += (sr[i] - ms) ** 2; }
    const hi = Math.max(...a.slice(ND - 252)), sc = scores[s] || {}, st = suite[s]?.state;
    raw[s] = { trend: st ? { strong: 1, recovering: 0.7, fading: 0.4, weak: 0.1 }[st] : null, ret: a[ND - 1] / a[ND - 252] - 1, swing: sd * Math.sqrt(252), beta: cv / vs, high: a[ND - 1] / hi,
      value: sc.dcf?.base > 0 && sc.price > 0 ? sc.dcf.base / sc.price - 1 : null, moat: sc.moat ?? null, clean: sc.flags != null ? 1 - sc.flags / 10 : null, lead: sc.lead ?? null,
      ins: ins[s] || 0, shock: shock.get(s) ?? null, peers: sc.val ? { Cheap: 0.9, Fair: 0.55, Expensive: 0.2 }[sc.val] ?? null : null };
  }
  const keys = ['trend', 'ret', 'swing', 'beta', 'high', 'value', 'moat', 'clean', 'lead', 'ins', 'shock', 'peers'];
  const pct = {}; for (const k of ['ret', 'swing', 'beta', 'high', 'value', 'shock']) { const v = Object.values(raw).map((x) => x[k]).filter((x) => x != null).sort((p, q) => p - q); pct[k] = (x) => (x == null ? null : v.filter((y) => y <= x).length / v.length); }
  const out = {};
  for (const [s, x] of Object.entries(raw)) {
    const t = [x.trend, pct.ret(x.ret), pct.swing(x.swing), pct.beta(x.beta), pct.high(x.high), pct.value(x.value), x.moat != null ? x.moat / 5 : null, x.clean, x.lead != null ? x.lead / 5 : null, x.ins > 0 ? Math.min(1, Math.log10(x.ins / 1e4) / 4) : 0, pct.shock(x.shock), x.peers];
    const gi = gal ? gal.syms.indexOf(s) : -1;
    out[s] = { n: meta[s]?.name || '', sec: meta[s]?.sector || '', cl: gi >= 0 ? gal.cl[gi] : -1, t: t.map((v) => (v == null ? null : r2(Math.max(0, Math.min(1, v))))),
      raw: [st2(x.trend), r4(x.ret), r4(x.swing), r2(x.beta), r4(x.high), x.value != null ? r4(x.value) : null, x.moat, x.clean != null ? r2(x.clean * 10) : null, x.lead, Math.round(x.ins), x.shock, x.peers] };
  }
  function st2(v) { return v; }
  await writeFile(`${dir}/dna.json`, JSON.stringify({ asof: D[ND - 1], keys, stocks: out }));
  console.log(`Stock DNA: ${Object.keys(out).length} stocks.`);
}

// ---------- Earnings shock meter ----------
{
  let earn = null;
  try { const r = await fetch('https://raw.githubusercontent.com/ZycaZel/ZycaScan/main/data/research/earnings.json', { headers: { 'User-Agent': 'research-deck' } }); if (r.ok) earn = (await r.json()).rows; } catch {}
  if (!earn) { console.log('Earnings shock: ZycaScan earnings list unavailable; keeping the saved file.'); }
  else {
    let scores = {}; try { scores = JSON.parse(await readFile(`${dir}/scores.json`, 'utf8')).rows || {}; } catch {}
    const rows = []; let ft = 0, ftN = 0, rev = 0;
    for (const s of syms) { const ev = (earn[s]?.events || []).filter((e) => e.move != null).map((e) => ({ d: e.date, t: e.timing || '', m: r4(e.move), m5: e.move5 != null ? r4(e.move5) : null, x: e.excess != null ? r4(e.excess) : null })); if (ev.length < 2) continue;
      const ab = ev.map((e) => Math.abs(e.m)).sort((a, b) => a - b), med = ab[ab.length >> 1];
      for (const e of ev) if (e.m5 != null && Math.abs(e.m) >= 0.03) { ftN++; if (Math.sign(e.m5) === Math.sign(e.m) && Math.abs(e.m5) > Math.abs(e.m)) ft++; if (Math.sign(e.m5) !== Math.sign(e.m)) rev++; }
      const nx = scores[s]?.next; rows.push({ s, name: meta[s]?.name || '', med: r4(med), up: ev.filter((e) => e.m > 0).length, n: ev.length, ev, next: nx?.date && /result|earning/i.test(nx.title || '') ? nx.date : null }); }
    await writeFile(`${dir}/shock.json`, JSON.stringify({ asof: D[ND - 1], rows, test: { n: ftN, further: r2(ft / ftN), reversed: r2(rev / ftN) } }));
    console.log(`Earnings shock: ${rows.length} stocks; after a 3%+ first-day move, it went further by day 5 ${Math.round((ft / ftN) * 100)}% of the time and reversed ${Math.round((rev / ftN) * 100)}%.`);
    await dna(rows);
  }
  if (!earn) { let rows = []; try { rows = JSON.parse(await readFile(`${dir}/shock.json`, 'utf8')).rows; } catch {} await dna(rows); }
}
