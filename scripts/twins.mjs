// Writes <dir>/twins.json and <dir>/twins/<SYM>.json for the Chart twins page (reports/twins.html):
// for every Research Deck stock, the 10 past 60-day charts (from any stock on the desk) that look most like its
// last 60 days, and what each did over the next 20 trading days. Twins only come from windows that ended before
// the stock's own window began. Usage: node scripts/twins.mjs data
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { W, H, buildLib, zwin, findTwins } from './twins-core.mjs';
const dir = process.argv[2] || 'data';
const names = {};
for (const f of ['library.json', 'index.json']) { try { const L = JSON.parse(await readFile(`${dir}/${f}`, 'utf8')); for (const t of L.tickers || []) names[String(t.sym).replace(/\./g, '-')] = t.name || ''; break; } catch {} }
let scores = {}; try { scores = JSON.parse(await readFile(`${dir}/scores.json`, 'utf8')).rows || {}; } catch {}
const series = [];
for (const f of await readdir(`${dir}/prices`)) {
  const sym = f.replace(/\.json$/, ''); if (!names[sym] && !scores[sym]) continue;
  try { const p = JSON.parse(await readFile(`${dir}/prices/${f}`, 'utf8')); if (p?.c?.length >= W + H + 5 && p.c.every((x) => x > 0)) series.push({ sym, d: p.d, c: p.c }); } catch {}
}
const lib = buildLib(series);
await mkdir(`${dir}/twins`, { recursive: true });
const rows = []; let date = '';
const r1 = (x) => Math.round(x * 10) / 10;
for (const s of series) {
  const n = s.c.length, e = n - 1, lg = s.c.map(Math.log), q = zwin(lg, e); if (!q) continue;
  const tw = findTwins(lib, q, s.d[e - W + 1]); if (tw.length < 5) continue;
  if (s.d[e] > date) date = s.d[e];
  const base = s.c[e], qp = s.c.slice(e - W + 1).map((x) => r1((x / base) * 100));
  const twins = tw.map((t) => { const z = series[t.si], b = z.c[t.e]; return { sym: z.sym, start: z.d[t.e - W + 1], end: t.end, c: +t.c.toFixed(3), ret: +t.ret.toFixed(4), p: z.c.slice(t.e - W + 1, t.e + H + 1).map((x) => r1((x / b) * 100)) }; });
  const rets = twins.map((t) => t.ret).sort((a, b) => a - b);
  const sum = { sym: s.sym, name: names[s.sym] || scores[s.sym]?.name || '', date: s.d[e], from: s.d[e - W + 1], up: twins.filter((t) => t.ret > 0).length, k: twins.length, med: +rets[rets.length >> 1].toFixed(4), lo: +rets[0].toFixed(4), hi: +rets[rets.length - 1].toFixed(4), sim: +(twins.reduce((a, t) => a + t.c, 0) / twins.length).toFixed(3) };
  rows.push(sum);
  await writeFile(`${dir}/twins/${s.sym}.json`, JSON.stringify({ ...sum, q: qp, twins }));
}
rows.sort((a, b) => a.sym.localeCompare(b.sym));
await writeFile(`${dir}/twins.json`, JSON.stringify({ asof: new Date().toISOString(), date, W, H, windows: lib.n, rows }));
console.log(`Chart twins: ${rows.length} stocks, ${lib.n} past windows searched.`);
