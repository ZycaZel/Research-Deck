// Writes <dir>/desk.json: the Desk scan (lib/scan.js) run on every Research Deck stock's daily prices, for the
// Desk scan signals page (reports/desk.html). The maths is the same calc() the chart uses, so the page and the
// chart never differ. For each stock: the trend, any trend break in the last 5 trading days, the example plan and
// how far the price is from its entry, and the Desk read (how many of our checks agree).
// Usage: node scripts/desk-signals.mjs data      (run after the prices and suite.json are refreshed)
import { readFile, readdir, writeFile } from 'node:fs/promises';
import vm from 'node:vm';

const dir = process.argv[2] || 'data';
const ctx = { window: {}, console, Math, Date, JSON };
vm.runInNewContext(await readFile(new URL('../lib/scan.js', import.meta.url), 'utf8'), ctx);
const calc = ctx.window.RDScan.calc;

const names = {};
for (const f of ['library.json', 'index.json']) {
  try { const L = JSON.parse(await readFile(`${dir}/${f}`, 'utf8')); for (const t of L.tickers || []) names[String(t.sym).replace(/\./g, '-')] = { name: t.name || '', sector: t.sector || '' }; break; } catch {}
}
let scores = {}, suite = {};
try { scores = JSON.parse(await readFile(`${dir}/scores.json`, 'utf8')).rows || {}; } catch {}
try { for (const r of JSON.parse(await readFile(`${dir}/suite.json`, 'utf8')).rows || []) suite[r.sym] = r; } catch {}

const rows = []; let date = '';
for (const f of await readdir(`${dir}/prices`)) {
  const sym = f.replace(/\.json$/, '');
  if (!scores[sym] && !names[sym]) continue;                      // Research Deck stocks only (not the Markets tab)
  let p; try { p = JSON.parse(await readFile(`${dir}/prices/${f}`, 'utf8')); } catch { continue; }
  if (!p?.c?.length || p.c.length < 80) continue;
  const S = calc(p); if (!S) continue;
  const n = S.n, price = S.price, last = p.d[p.d.length - 1]; if (last > date) date = last;
  // trend breaks in the last 5 trading days
  const ev = S.brk.filter((b) => b.i >= n - 5).map((b) => ({ kind: b.kind, dir: b.dir, level: +b.v.toFixed(4), date: S.d[b.i], back: n - 1 - b.i }));
  // the Desk read, as on the chart card
  const P = S.plan, dir0 = P ? P.dir : S.trend, checks = [];
  if (dir0) {
    checks.push(S.trend === dir0);
    const k = p.c.length; let m = 0; for (let i = k - 50; i < k; i++) m += p.c[i]; m /= 50; checks.push((price > m ? 1 : -1) === dir0);
    const st = suite[sym]?.state; if (st) checks.push(((st === 'strong' || st === 'recovering') ? 1 : -1) === dir0);
    const base = scores[sym]?.dcf?.base; if (base > 0) checks.push((price < base ? 1 : -1) === dir0);
  }
  const lowNow = p.l[p.l.length - 1], highNow = p.h[p.h.length - 1];
  const plan = P ? { dir: P.dir, entry: +P.entry.toFixed(4), stop: +P.stop.toFixed(4), t1: +P.t1.toFixed(4), t2: +P.t2.toFixed(4), rr: +P.rr.toFixed(2), dist: +(P.entry / price - 1).toFixed(4), atEntry: P.now || (lowNow <= P.entry && highNow >= P.entry) } : null;
  const nx = scores[sym]?.next; let earn = null;
  if (nx?.date) { const days = Math.round((new Date(nx.date + 'T12:00:00Z') - new Date(last + 'T12:00:00Z')) / 864e5); if (days >= 0 && days <= 14) earn = { date: nx.date, days }; }
  // the buy (demand) or sell (supply) zone, and whether the latest day traded inside it
  const z = S.zone ? { dir: S.zone.dir, lo: +S.zone.lo.toFixed(4), hi: +S.zone.hi.toFixed(4), inside: lowNow <= S.zone.hi && highNow >= S.zone.lo, dist: +((S.zone.dir === 1 ? S.zone.hi : S.zone.lo) / price - 1).toFixed(4) } : null;
  rows.push({ sym, zone: z, name: names[sym]?.name || scores[sym]?.name || '', sector: names[sym]?.sector || '', price: +price.toFixed(4), chg: p.c.length > 1 ? +(price / p.c[p.c.length - 2] - 1).toFixed(4) : 0, date: last, trend: S.trend, ev, plan, agree: checks.filter(Boolean).length, n: checks.length, state: suite[sym]?.state || null, earn });
}
rows.sort((a, b) => a.sym.localeCompare(b.sym));
await writeFile(`${dir}/desk.json`, JSON.stringify({ asof: new Date().toISOString(), date, rows }));
console.log(`Desk scan signals: ${rows.length} stocks, ${rows.filter((r) => r.zone && r.zone.dir === 1 && r.zone.inside).length} in a buy zone, ${rows.filter((r) => r.plan && r.plan.dir === 1 && r.plan.atEntry).length} long plans at entry, ${rows.filter((r) => r.ev.length).length} with a trend break in the last 5 days.`);
