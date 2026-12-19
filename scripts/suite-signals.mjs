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
try { for (const t of JSON.parse(await readFile(`${dir}/library.json`, 'utf8')).tickers) sectors[t.sym] = t.sector; } catch {
  try { for (const t of JSON.parse(await readFile(`${dir}/index.json`, 'utf8')).tickers || []) sectors[t.sym] = t.sector; } catch {} }
let scores = {};
try { scores = JSON.parse(await readFile(`${dir}/scores.json`, 'utf8')).rows || {}; } catch {}
const LOOK = 60;   // trading days of signal history kept per stock
// pivot zones (lib/pivots.js): resistance and support clusters, and the one the price is sitting on
function zonesOf(p) {
  let S; try { S = piv(p); } catch { return {}; }
  const z = (g) => (g ? { lo: +g.lo.toFixed(4), hi: +g.hi.toFixed(4), lab: g.items.map((x) => ({ y: 'Annual', m: 'Monthly', w: 'Weekly' }[x.t] + ' ' + x.nm)).join(' · ') } : null);
  return { zres: z(S.res), zsup: z(S.sup), zat: z(S.at) };
}
const rows = [], dates = {};
for (const f of await readdir(`${dir}/prices`)) {
  const sym = f.replace(/\.json$/, '');
  if (!scores[sym]) continue;   // only Research Deck stocks
  let p; try { p = JSON.parse(await readFile(`${dir}/prices/${f}`, 'utf8')); } catch { continue; }
  if (!p?.c?.length || p.c.length < 80) continue;
  const n = p.c.length, r = calc(p), i = n - 1, r2 = (x) => (x == null ? null : +x.toFixed(x >= 100 ? 2 : x >= 1 ? 3 : 4));
  dates[p.d[i]] = (dates[p.d[i]] || 0) + 1;
  const ev = [];
  const add = (arr, type) => { for (const k of arr) if (k > i - LOOK) ev.push({ type, date: p.d[k], price: r2(p.c[k]), back: i - k }); };
  add(r.buy, 'buy'); add(r.sell, 'sell'); add(r.tbuy, 'tup'); add(r.tsell, 'tdown');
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
    sym, name: scores[sym].name || sym, date: p.d[i], price: r2(p.c[i]), chg: n > 1 ? +(p.c[i] / p.c[i - 1] - 1).toFixed(4) : null,
    state: r.state[i], mom: r.mom[i] == null ? null : +r.mom[i].toFixed(1), trd: r.trd[i] == null ? null : +r.trd[i].toFixed(1),
    ribbon: r2(r.e1[i]), gap: r.e1[i] ? +(p.c[i] / r.e1[i] - 1).toFixed(4) : null, ext: r.ext.includes(i), trigger, events: ev,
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
    add(r.buy, 'buy'); add(r.sell, 'sell'); add(r.tbuy, 'tup'); add(r.tsell, 'tdown');
    ev.sort((a, b) => a.back - b.back);
    const back = (k) => (n > k ? +(p.c[i] / p.c[i - k] - 1).toFixed(4) : null);
    const yi = p.d.findIndex((d) => d.slice(0, 4) === p.d[i].slice(0, 4));
    out.push({ id: m.id, y: m.y, date: p.d[i], price: r2(p.c[i]), prev: r2(p.c[i - 1]), chg: back(1), w1: back(5), m1: back(21), ytd: yi > 0 ? +(p.c[i] / p.c[yi - 1] - 1).toFixed(4) : null,
      state: r.state[i], mom: r.mom[i] == null ? null : +r.mom[i].toFixed(1), trd: r.trd[i] == null ? null : +r.trd[i].toFixed(1),
      ribbon: r2(r.e1[i]), ext: r.ext.includes(i), gate: g, last: ev[0] || null, spark: p.c.slice(-60).map((x) => r2(x)) });
  }
  await writeFile(`${dir}/markets-now.json`, JSON.stringify({ asof: new Date().toISOString(), rows: out }));
  console.log(`markets-now.json: ${out.length} markets`);
} catch (e) { console.warn('markets snapshot failed', e.message); }
