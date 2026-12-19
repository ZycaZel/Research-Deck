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
try {
  const ctx = { window: {} };
  vm.runInNewContext(await readFile(new URL('../lib/markets.js', import.meta.url), 'utf8'), ctx);
  for (const m of ctx.window.RDMk.LIST) {
    if (m?.id && m?.y) { list.add(m.id); ysym.set(m.id, m.y); }
  }
} catch { /* no markets list */ }

await mkdir(out, { recursive: true });
let ok = 0, failed = 0;
for (const s of [...list].filter(Boolean).sort()) {
  try {
    const data = await getPrices(ysym.get(s) || s);
    await writeFile(`${out}/${s}.json`, JSON.stringify(data));
    console.log(`${s}: ${data.d.length} days to ${data.d.at(-1)}, last close ${data.c.at(-1)}`);
    ok++;
  } catch (e) {
    console.warn(`${s}: kept previous file (${e.message})`);
    failed++;
  }
  await new Promise((r) => setTimeout(r, 400));
}
console.log(`Done: ${ok} updated, ${failed} kept as they were.`);
