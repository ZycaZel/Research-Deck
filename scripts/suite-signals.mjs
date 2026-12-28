// Writes <dir>/suite.json: the Trend suite state and recent signals for every Research Deck stock, for the
// Trend suite signals page (reports/suite.html). The maths is lib/ind.js's suiteCalc, so the page and the
// chart never differ.
// Usage: node scripts/suite-signals.mjs data      (run after the prices are refreshed)
import { readFile, readdir, writeFile } from 'node:fs/promises';
import vm from 'node:vm';

const dir = process.argv[2] || 'data';
const ctx = { window: {}, localStorage: { getItem: () => null, setItem: () => {} }, console };
vm.createContext(ctx);
vm.runInContext(await readFile(new URL('../lib/ind.js', import.meta.url), 'utf8'), ctx);
vm.runInContext(await readFile(new URL('../lib/pivots.js', import.meta.url), 'utf8'), ctx);
vm.runInContext(await readFile(new URL('../lib/gate.js', import.meta.url), 'utf8'), ctx);
const calc = ctx.window.RDInd.suiteCalc, piv = ctx.window.RDPiv.calc;
// broad groups for the heatmap, from each stock's sector label (first match wins)
const GROUPS = [
  ['Thailand (SET)', /thailand|\(SET\)/i],
  ['Quantum', /quantum/i],
  ['Healthcare & biotech', /pharma|biotech|medical|life science|health|gene|cancer|oncology|drug|medtech/i],
  ['AI data centers & cloud', /data center|neocloud|ai cloud|cloud and ai|ai infrastructure|cooling|for ai\b|on-site power for ai|ai networking/i],
  ['Semiconductors & photonics', /semiconductor|chip|memory|photonic|optical|optics|pqc hardware|packaging|rf components|compound|testing/i],
  ['Space, defense & aerospace', /space|satellite|defen[cs]e|aerospace|drone|lunar|lidar/i],
  ['Energy & power', /power|energy|nuclear|uranium|fuel cell|solar|oil|gas|batter|grid|electrical|electricity/i],
  ['Software & internet', /software|cloud|cyber|ad tech|e-commerce|big tech|consumer tech|data services|ai software|marketing|storage|networking|encryption/i],
  ['Financials & crypto', /bank|payment|fintech|insurance|conglomerate|crypto|brokerage/i],
  ['Materials & mining', /rare earth|lithium|copper|mining|mineral|materials|recycling|3d printing|manufacturing/i],
  ['Consumer & industrial', /retail|beverage|household|home|car rental|electric vehicle|government|water|robot|sensor/i],
];
const group = (sec) => (GROUPS.find(([, re]) => re.test(sec || '')) || ['Other'])[0];
let sectors = {};
const libNames = {};
// stock names and sectors: the full library (repo) or its index (built site)
for (const f of ['library.json', 'index.json']) {
  try { const L = JSON.parse(await readFile(`${dir}/${f}`, 'utf8')); for (const t of L.tickers || []) { const id = String(t.sym).replace(/\./g, '-'); sectors[t.sym] = sectors[id] = t.sector; libNames[id] = t.name || t.sym; } break; } catch {}
}
let scores = {};
try { scores = JSON.parse(await readFile(`${dir}/scores.json`, 'utf8')).rows || {}; } catch {}
const LOOK = 60;   // trading days of signal history kept per stock
// pivot zones (lib/pivots.js): resistance and support clusters, and the one the price is sitting on
function zonesOf(p) {
  let S; try { S = piv(p); } catch { return {}; }
  const z = (g) => (g ? { lo: +g.lo.toFixed(4), hi: +g.hi.toFixed(4), lab: g.items.map((x) => ({ y: 'Annual', m: 'Monthly', w: 'Weekly' }[x.t] + ' ' + x.nm)).join(' · ') } : null);
  return { zres: z(S.res), zsup: z(S.sup), zat: z(S.at) };
}
const rows = [], dates = {}, BR = {}, CL = {};   // BR: per date [above the 50-day line, stocks]; CL: closes for the drivers
for (const f of await readdir(`${dir}/prices`)) {
  const sym = f.replace(/\.json$/, '');
  if (!scores[sym] && !libNames[sym]) continue;   // only Research Deck stocks (researched, or in the library)
  let p; try { p = JSON.parse(await readFile(`${dir}/prices/${f}`, 'utf8')); } catch { continue; }
  if (!p?.c?.length || p.c.length < 80) continue;
  const n = p.c.length, r = calc(p), i = n - 1, r2 = (x) => (x == null ? null : +x.toFixed(x >= 100 ? 2 : x >= 1 ? 3 : 4));
  for (let k = Math.max(0, n - 90); k < n; k++) { const b = (BR[p.d[k]] ||= [0, 0]); if (r.e3[k] != null) { b[1]++; if (p.c[k] > r.e3[k]) b[0]++; } }
  CL[sym] = p;
  dates[p.d[i]] = (dates[p.d[i]] || 0) + 1;
  const ev = [];
  const add = (arr, type) => { for (const k of arr) if (k > i - LOOK) ev.push({ type, date: p.d[k], price: r2(p.c[k]), back: i - k }); };
  add(r.buy, 'buy'); add(r.sell, 'sell'); add(r.tbuy, 'tup'); add(r.tsell, 'tdown'); add(r.god, 'god');
  // overextended: only the first day of each run, so a long stretch shows once
  add(r.ext.filter((k, j, a) => a[j - 1] !== k - 1), 'ext');
  ev.sort((a, b) => a.back - b.back);
  // oversold now: the closing price that would turn momentum back above -20 (a green arrow) next session
  let trigger = null;
  if (r.mom[i] != null && r.mom[i] < -20) {
    const at = (x) => { const q = { d: [...p.d, 'next'], o: [...p.o, x], h: [...p.h, x], l: [...p.l, x], c: [...p.c, x] }; const m = calc(q).mom; return m[n] != null && m[n] >= -20; };
    let lo = p.c[i] * 0.7, hi = p.c[i] * 1.5;
    if (at(hi) && !at(lo)) { for (let it = 0; it < 30; it++) { const m = (lo + hi) / 2; if (at(m)) hi = m; else lo = m; } trigger = r2(hi); }
  }
  rows.push({
    sym, name: scores[sym]?.name || libNames[sym] || sym, date: p.d[i], price: r2(p.c[i]), chg: n > 1 ? +(p.c[i] / p.c[i - 1] - 1).toFixed(4) : null,
    state: r.state[i], prev: i > 0 ? r.state[i - 1] : null, mom: r.mom[i] == null ? null : +r.mom[i].toFixed(1), trd: r.trd[i] == null ? null : +r.trd[i].toFixed(1),
    ribbon: r2(r.e1[i]), gap: r.e1[i] ? +(p.c[i] / r.e1[i] - 1).toFixed(4) : null, ext: r.ext.includes(i), trigger, events: ev,
    // for the live candle colour on suite.html: 12/26/50-day EMAs, 14-day ATR, the close and the 34-day ribbon, as of this close
    lv: [r.m12[i], r.m26[i], r.e3[i], r.A[i], p.c[i], r.e1[i]].map((x) => (x == null ? null : +x.toPrecision(7))),
    sector: sectors[sym] || '', group: group(sectors[sym]), spark: p.c.slice(-60).map((x) => r2(x)), sd: p.d[Math.max(0, n - 60)],
    ...zonesOf(p),
  });
}
const date = Object.entries(dates).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
rows.sort((a, b) => a.sym.localeCompare(b.sym));
await writeFile(`${dir}/suite.json`, JSON.stringify({ asof: new Date().toISOString(), date, look: LOOK, rows }));
const today = rows.filter((x) => x.events.some((e) => e.back === 0 && e.date === date));
console.log(`suite.json: ${rows.length} stocks, data to ${date}; signals on the latest close: ${today.map((x) => x.sym + ':' + x.events.filter((e) => e.back === 0).map((e) => e.type).join('+')).join(' ') || 'none'}`);

// Markets tab (lib/markets.js): futures, indexes, metals, crypto, rates and currencies. A small snapshot
// per market so the Markets page loads fast: last close, change, Trend suite and Trend gate state, latest
// signal and a 60-day sparkline.
try {
  vm.runInContext(await readFile(new URL('../lib/markets.js', import.meta.url), 'utf8'), ctx);
  const MK = ctx.window.RDMk.LIST;
  const gateOf = ctx.window.RDGate.compute, out = [];
  for (const m of MK) {
    let p; try { p = JSON.parse(await readFile(`${dir}/prices/${m.id}.json`, 'utf8')); } catch { continue; }
    if (!p?.c?.length || p.c.length < 60) continue;
    const n = p.c.length, i = n - 1, r = calc(p), r2 = (x) => (x == null ? null : +x.toFixed(x >= 100 ? 2 : x >= 1 ? 3 : 5));
    let g = 0; try { const G = gateOf({ ...p, v: p.v || p.c.map(() => 0) }); g = G.gate[i]; } catch {}
    const ev = [];
    const add = (arr, type) => { for (const k of arr) if (k > i - LOOK) ev.push({ type, date: p.d[k], back: i - k }); };
    add(r.buy, 'buy'); add(r.sell, 'sell'); add(r.tbuy, 'tup'); add(r.tsell, 'tdown'); add(r.god, 'god');
    ev.sort((a, b) => a.back - b.back);
    const back = (k) => (n > k ? +(p.c[i] / p.c[i - k] - 1).toFixed(4) : null);
    const yi = p.d.findIndex((d) => d.slice(0, 4) === p.d[i].slice(0, 4));
    out.push({ id: m.id, y: m.y, date: p.d[i], price: r2(p.c[i]), prev: r2(p.c[i - 1]), chg: back(1), w1: back(5), m1: back(21), ytd: yi > 0 ? +(p.c[i] / p.c[yi - 1] - 1).toFixed(4) : null,
      state: r.state[i], mom: r.mom[i] == null ? null : +r.mom[i].toFixed(1), trd: r.trd[i] == null ? null : +r.trd[i].toFixed(1),
      ribbon: r2(r.e1[i]), ext: r.ext.includes(i), gate: g, last: ev[0] || null, spark: p.c.slice(-60).map((x) => r2(x)) });
  }
  // Market weather: four daily readings, each +1 (helps buyers), 0 or -1 (hurts them)
  //   S&P 500 and Nasdaq 100 (SPY, QQQ): above the 50-day line with the Trend gate long = +1; below with it short = -1
  //   VIX: under 18 = +1 (calm); over 25 = -1 (fear)
  //   breadth: share of Research Deck stocks above their 50-day line; over 60% = +1, under 40% = -1
  // total +2 or more = green, -2 or less = red, otherwise yellow
  const load = async (id) => { try { return JSON.parse(await readFile(`${dir}/prices/${id}.json`, 'utf8')); } catch { return null; } };
  const trendBy = (p) => {
    const m = new Map(); if (!p || p.c.length < 60) return m;
    const r = calc(p); let g = []; try { g = gateOf({ ...p, v: p.v || p.c.map(() => 0) }).gate; } catch {}
    try { const G = gateOf({ ...p, v: p.v || p.c.map(() => 0) }), j = p.c.length - 1; m.last = [r.e3[j], G.e13[j], G.e34[j]].map((x) => +x.toPrecision(8)); } catch {}
    p.d.forEach((d, i) => { if (r.e3[i] == null) return; const up = p.c[i] > r.e3[i]; m.set(d, { s: up && g[i] === 1 ? 1 : !up && g[i] === -1 ? -1 : 0, up, g: g[i] ?? 0, c: p.c[i] }); });
    return m;
  };
  const SP = trendBy(await load('SPY')), QQ = trendBy(await load('QQQ')), VX = new Map(), vp = await load('VIX');
  if (vp) vp.d.forEach((d, i) => VX.set(d, vp.c[i]));
  const days = [...SP.keys()].slice(-60), hist = [];
  for (const d of days) {
    const sp = SP.get(d), qq = QQ.get(d), vx = VX.get(d), b = BR[d], br = b && b[1] >= 50 ? b[0] / b[1] : null;
    const parts = {
      spy: sp ? sp.s : 0, qqq: qq ? qq.s : 0,
      vix: vx == null ? 0 : vx < 18 ? 1 : vx > 25 ? -1 : 0,
      br: br == null ? 0 : br > 0.6 ? 1 : br < 0.4 ? -1 : 0,
    };
    const score = parts.spy + parts.qqq + parts.vix + parts.br;
    hist.push({ d, score, light: score >= 2 ? 'green' : score <= -2 ? 'red' : 'yellow', parts, vix: vx ?? null, br: br == null ? null : +br.toFixed(3),
      spy: sp ? { up: sp.up, g: sp.g } : null, qqq: qq ? { up: qq.up, g: qq.g } : null });
  }
  const wx = hist.at(-1) || null;
  if (wx) { let k = hist.length - 1; while (k > 0 && hist[k - 1].light === wx.light) k--; wx.since = hist[k].d; wx.days = hist.length - k; }
  await writeFile(`${dir}/markets-now.json`, JSON.stringify({ asof: new Date().toISOString(), rows: out, weather: wx, wxh: hist.map((h) => [h.d, h.light, h.score]),
    // for the live reading in lib/markets.js: 50, 13 and 34-day EMAs of SPY and QQQ, and every stock's 50-day EMA, as of the last close
    wl: { spy: SP.last || null, qqq: QQ.last || null, br: rows.filter((x) => x.lv[2] != null).map((x) => [x.sym, x.lv[2]]) } }));
  console.log(`market weather: ${wx ? wx.light + ' (' + wx.score + ') since ' + wx.since : 'n/a'}`);

  // What moves each stock: correlation of daily moves over the past year with the S&P 500, Nasdaq 100,
  // Bitcoin, oil, gold and the 10-year yield, and beta to the S&P 500 (how far it moves when the index moves 1%)
  const F = [['spy', 'SPY'], ['qqq', 'QQQ'], ['btc', 'BTC-USD'], ['oil', 'CL-F'], ['gold', 'GC-F'], ['tnx', 'TNX']];
  const fmap = {};
  for (const [k, id] of F) { const p = await load(id); if (p) fmap[k] = new Map(p.d.map((d, i) => [d, p.c[i]])); }
  const corr = (a, b) => { const n = a.length, ma = a.reduce((x, y) => x + y, 0) / n, mb = b.reduce((x, y) => x + y, 0) / n; let sab = 0, saa = 0, sbb = 0; for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; sab += x * y; saa += x * x; sbb += y * y; } return saa && sbb ? { c: sab / Math.sqrt(saa * sbb), beta: sab / sbb } : null; };
  const drv = {};
  for (const [sym, p] of Object.entries(CL)) {
    const o = {}; let nn = 0;
    const start = Math.max(1, p.c.length - 252);
    for (const [k] of F) {
      const m = fmap[k]; if (!m) continue;
      const a = [], b = [];
      for (let i = start; i < p.c.length; i++) { const f0 = m.get(p.d[i - 1]), f1 = m.get(p.d[i]); if (f0 > 0 && f1 > 0 && p.c[i - 1] > 0) { a.push(p.c[i] / p.c[i - 1] - 1); b.push(f1 / f0 - 1); } }
      if (a.length < 120) continue;
      const r = corr(a, b); if (!r) continue;
      o[k] = +r.c.toFixed(2); if (k === 'spy') o.beta = +r.beta.toFixed(2); nn = Math.max(nn, a.length);
    }
    if (nn) drv[sym] = { n: nn, ...o };
  }
  await writeFile(`${dir}/drivers.json`, JSON.stringify({ asof: new Date().toISOString(), rows: drv }));
  console.log(`drivers.json: ${Object.keys(drv).length} stocks`);
  console.log(`markets-now.json: ${out.length} markets`);
} catch (e) { console.warn('markets snapshot failed', e.message); }
