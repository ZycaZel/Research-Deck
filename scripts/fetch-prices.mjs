// Refreshes data/prices/<TICKER>.json for every ticker in data/library.json
// (profiles and notes) plus any listed in data/watchlist.txt.
// Usage: node scripts/fetch-prices.mjs [output-dir]   (default: data/prices)
// A ticker that fails keeps its previous file.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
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

await mkdir(out, { recursive: true });
let ok = 0, failed = 0;
for (const s of [...list].filter(Boolean).sort()) {
  try {
    const data = await getPrices(s);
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
