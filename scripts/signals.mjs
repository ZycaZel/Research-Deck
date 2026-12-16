// Writes <dir>/signals.json: which stocks gave a buy or sell signal on their latest close, for each of
// the chart's three rules (the same code as the stock page: it is read from index.html, so they never differ).
// Usage: node scripts/signals.mjs data      (run after fetch-prices; the Worker sends the notifications)
import { readFile, readdir, writeFile } from 'node:fs/promises';
const dir = process.argv[2] || 'data';
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const a = html.indexOf('const ema='), b = html.indexOf('\n};', html.indexOf('const STRATS=')) + 3;
const { STRATS } = new Function(html.slice(a, b) + '\nreturn {STRATS};')();
let scores = {};
try { scores = JSON.parse(await readFile(`${dir}/scores.json`, 'utf8')).rows || {}; } catch {}
const out = { asof: new Date().toISOString(), date: null, buys: [], sells: [], watch: [] }, dates = {};
for (const f of await readdir(`${dir}/prices`)) {
  const sym = f.replace(/\.json$/, '');
  if (!scores[sym]) continue;                       // only stocks in Research Deck (not SPY or the baht rate)
  let p; try { p = JSON.parse(await readFile(`${dir}/prices/${f}`, 'utf8')); } catch { continue; }
  if (!p?.d?.length || p.d.length < 60) continue;
  const n = p.c.length, last = p.d[n - 1]; dates[last] = (dates[last] || 0) + 1;
  for (const [k, S] of Object.entries(STRATS)) {
    let r; try { r = S.run(p); } catch { continue; }
    const s = r.sig[r.sig.length - 1];
    if (s && s.i === n - 1) {
      const row = { sym, name: scores[sym].name || sym, rule: k, ruleName: S.name, why: s.b ? S.buy : S.sell, date: last, price: p.c[n - 1] };
      (s.b ? out.buys : out.sells).push(row);
    }
    // the price that would trigger a buy at the next close (only when the rule is not already holding)
    if (s && s.b === 1) continue;
    const c0 = p.c[n - 1], buyAt = (x) => { const q = { ...p, d: [...p.d, 'next'], o: [...p.o, x], h: [...p.h, x], l: [...p.l, x], c: [...p.c, x], v: [...(p.v || []), 0] }; try { const z = S.run(q).sig.at(-1); return !!(z && z.i === n && z.b === 1); } catch { return false; } };
    let lo = c0 * 0.7, hi = c0 * 1.3;
    if (!buyAt(hi) || buyAt(lo)) continue;               // no trigger within ±30%, or any price would trigger
    for (let it = 0; it < 30; it++) { const m = (lo + hi) / 2; if (buyAt(m)) hi = m; else lo = m; }
    out.watch.push({ sym, rule: k, ruleName: S.name, why: S.buy, level: +hi.toFixed(hi >= 1 ? 2 : 4), last: c0, date: last });
  }
}
out.date = Object.entries(dates).sort((x, y) => y[1] - x[1])[0]?.[0] || null;
out.buys = out.buys.filter((x) => x.date === out.date); out.sells = out.sells.filter((x) => x.date === out.date); out.watch = out.watch.filter((x) => x.date === out.date);
await writeFile(`${dir}/signals.json`, JSON.stringify(out));
console.log(`signals.json: ${out.date}: ${out.buys.length} buy and ${out.sells.length} sell signals; ${out.watch.length} buy triggers to watch`, out.buys.map((x) => x.sym + ':' + x.rule).join(' '));
