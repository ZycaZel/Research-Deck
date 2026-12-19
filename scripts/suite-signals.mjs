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
const calc = ctx.window.RDInd.suiteCalc;
let scores = {};
try { scores = JSON.parse(await readFile(`${dir}/scores.json`, 'utf8')).rows || {}; } catch {}
const LOOK = 60;   // trading days of signal history kept per stock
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
  });
}
const date = Object.entries(dates).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
rows.sort((a, b) => a.sym.localeCompare(b.sym));
await writeFile(`${dir}/suite.json`, JSON.stringify({ asof: new Date().toISOString(), date, look: LOOK, rows }));
const today = rows.filter((x) => x.events.some((e) => e.back === 0 && e.date === date));
console.log(`suite.json: ${rows.length} stocks, data to ${date}; signals on the latest close: ${today.map((x) => x.sym + ':' + x.events.filter((e) => e.back === 0).map((e) => e.type).join('+')).join(' ') || 'none'}`);
