// Writes <dir>/rules.json: every chart signal rule backtested on every Research Deck stock (the same rules and
// backtest as the stock page), for the rule scoreboard (reports/rules.html).
// Usage: node scripts/rules.mjs data
import { readFile, readdir, writeFile } from 'node:fs/promises';
const dir = process.argv[2] || 'data';
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const a = html.indexOf('const ema='), b = html.indexOf('\n};', html.indexOf('const STRATS=')) + 3;
const { STRATS } = new Function(html.slice(a, b) + '\nreturn {STRATS};')();
// same as backtest() on the stock page: all-in on a buy, all-out on a sell; an open trade is marked at the last close
function backtest(c, sig) { let eq = 1, n = 0, w = 0, open = null; for (const x of sig) { if (x.b) open = x; else if (open) { const r = c[x.i] / c[open.i] - 1; n++; if (r > 0) w++; eq *= 1 + r; open = null; } } if (open) eq *= c[c.length - 1] / c[open.i]; return { ret: eq - 1, n, win: n ? w / n : null, open: !!open }; }
let scores = {};
try { scores = JSON.parse(await readFile(`${dir}/scores.json`, 'utf8')).rows || {}; } catch {}
const rows = {}, keys = Object.keys(STRATS);
for (const f of await readdir(`${dir}/prices`)) {
  const sym = f.replace(/\.json$/, '');
  if (!scores[sym]) continue;
  let p; try { p = JSON.parse(await readFile(`${dir}/prices/${f}`, 'utf8')); } catch { continue; }
  if (!p?.c?.length || p.c.length < 250) continue;
  const c = p.c, bh = c[c.length - 1] / c[0] - 1, res = {};
  for (const k of keys) { try { const r = backtest(c, STRATS[k].run(p).sig); res[k] = { ret: +r.ret.toFixed(4), n: r.n, win: r.win == null ? null : +r.win.toFixed(3), open: r.open }; } catch {} }
  const best = keys.filter((k) => res[k]).sort((x, y) => res[y].ret - res[x].ret)[0];
  rows[sym] = { name: scores[sym].name || sym, from: p.d[0], to: p.d[p.d.length - 1], bh: +bh.toFixed(4), rules: res, best };
}
// per rule: median return, how often it beat buy-and-hold, average win rate, how often it was the best rule
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
const summary = {};
for (const k of keys) {
  const rs = Object.values(rows).filter((r) => r.rules[k]);
  const wins = rs.map((r) => r.rules[k].win).filter((x) => x != null);
  summary[k] = { name: STRATS[k].name, buy: STRATS[k].buy, sell: STRATS[k].sell, stocks: rs.length, median: med(rs.map((r) => r.rules[k].ret)), beatBH: rs.length ? +(rs.filter((r) => r.rules[k].ret > r.bh).length / rs.length).toFixed(3) : null, avgWin: wins.length ? +(wins.reduce((s, x) => s + x, 0) / wins.length).toFixed(3) : null, best: rs.filter((r) => r.best === k).length, trades: rs.reduce((s, r) => s + r.rules[k].n, 0) };
}
const bhMed = med(Object.values(rows).map((r) => r.bh));
await writeFile(`${dir}/rules.json`, JSON.stringify({ asof: new Date().toISOString(), keys, summary, bhMedian: bhMed, rows }));
console.log(`rules.json: ${Object.keys(rows).length} stocks; ` + keys.map((k) => `${k}: median ${(summary[k].median * 100).toFixed(0)}%, beat B&H ${(summary[k].beatBH * 100).toFixed(0)}%, best on ${summary[k].best}`).join(' | ') + ` | buy and hold median ${(bhMed * 100).toFixed(0)}%`);
