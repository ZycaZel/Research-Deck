// Refreshes data/prices/<TICKER>.json for every ticker in data/library.json
// (profiles and notes) plus any listed in data/watchlist.txt.
// Usage: node scripts/fetch-prices.mjs [output-dir]   (default: data/prices)
// A ticker that fails keeps its previous file.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import vm from 'node:vm';
import { getPrices } from './yahoo.mjs';

const out = process.argv[2] || 'data/prices';
const sym = (s) => String(s || '').trim().toUpperCase().replace(/^\$/, '').replace(/\./g, '-');

const lib = JSON.parse(await readFile('data/library.json', 'utf8'));
const list = new Set();
for (const t of lib.tickers || []) if (t?.sym) list.add(sym(t.sym));
for (const n of lib.notes || []) for (const s of n?.tickers || []) list.add(sym(s));
try {
  const extra = await readFile('data/watchlist.txt', 'utf8');
  for (const line of extra.split('\n')) {
    const s = sym(line.replace(/#.*/, ''));
    if (s) list.add(s);
  }
} catch { /* no watchlist */ }

// Markets tab (lib/markets.js): futures, indexes, metals, crypto, rates. Saved under a clean id
// (ES-F) and fetched with the price source's own symbol (ES=F).
const ysym = new Map();
let SYN = [];
try {
  const ctx = { window: {} };
  vm.runInNewContext(await readFile(new URL('../lib/markets.js', import.meta.url), 'utf8'), ctx);
  for (const m of ctx.window.RDMk.LIST) {
    if (m?.id && m?.y) { list.add(m.id); ysym.set(m.id, m.y); }
  }
  SYN = ctx.window.RDMk.LIST.filter((m) => m.syn);
} catch { /* no markets list */ }

await mkdir(out, { recursive: true });
let ok = 0, failed = 0;
for (const s of [...list].filter(Boolean).sort()) {
  try {
    // files use '-' (GLOBAL-BK) but Yahoo wants the exchange suffix after a dot (GLOBAL.BK); share classes keep '-' (BRK-B)
    const data = await getPrices(ysym.get(s) || s.replace(/-(BK|T|L|HK|TO|AX|SI|KS|NS)$/, '.$1'));
    await writeFile(`${out}/${s}.json`, JSON.stringify(data));
    console.log(`${s}: ${data.d.length} days to ${data.d.at(-1)}, last close ${data.c.at(-1)}`);
    ok++;
  } catch (e) {
    console.warn(`${s}: kept previous file (${e.message})`);
    failed++;
  }
  await new Promise((r) => setTimeout(r, 400));
}
// markets worked out from two others on the days both have: a product (gold in baht = gold futures x USD/THB x k)
// or, with div, a ratio (RSP/SPY). A ratio's true high and low of the day are not known, so its candle spans the
// open, the close, high/high and low/low, as chart sites do.
for (const m of SYN) {
  try {
    const [A, B] = await Promise.all(m.syn.map(async (id) => JSON.parse(await readFile(`${out}/${id}.json`, 'utf8'))));
    if (m.div) {
      const at = new Map(B.d.map((d, i) => [d, i])), R = [];
      A.d.forEach((d, i) => { const j = at.get(d); if (j == null) return; const q = ['o', 'h', 'l', 'c'].map((k) => A[k][i] / B[k][j]); if (q.every((x) => x > 0 && isFinite(x))) R.push([d, q[0], Math.max(...q), Math.min(...q), q[3]]); });
      if (R.length < 2) throw new Error('no shared days');
      const col = (k) => R.map((r) => +r[k].toFixed(5));
      await writeFile(`${out}/${m.id}.json`, JSON.stringify({ sym: m.id, d: R.map((r) => r[0]), o: col(1), h: col(2), l: col(3), c: col(4), v: R.map(() => 0), updated: A.updated, source: 'Worked out from Yahoo Finance prices' }));
      console.log(`${m.id}: ${R.length} days worked out from ${m.syn.join(' divided by ')}`);
      continue;
    }
    const fx = new Map(B.d.map((d, i) => [d, B.c[i]])), keep = A.d.map((d, i) => (fx.has(d) ? i : -1)).filter((i) => i >= 0);
    const f = (arr) => keep.map((i) => +(arr[i] * fx.get(A.d[i]) * m.k).toFixed(2));
    await writeFile(`${out}/${m.id}.json`, JSON.stringify({ sym: m.id, d: keep.map((i) => A.d[i]), o: f(A.o), h: f(A.h), l: f(A.l), c: f(A.c), v: keep.map(() => 0), updated: A.updated, source: 'Worked out from Yahoo Finance prices' }));
    console.log(`${m.id}: ${keep.length} days worked out from ${m.syn.join(' and ')}`);
  } catch (e) { console.warn(`${m.id}: kept previous file (${e.message})`); }
}
console.log(`Done: ${ok} updated, ${failed} kept as they were.`);
