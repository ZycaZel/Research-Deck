// Writes <dir>/latest-prices.json: { TICKER: [lastDate, lastClose, previousClose] } from the saved price files.
// Usage: node scripts/latest-prices.mjs _site/data
import { readdir, readFile, writeFile } from 'node:fs/promises';
const dir = process.argv[2] || 'data';
const out = {};
for (const f of await readdir(`${dir}/prices`)) {
  if (!f.endsWith('.json')) continue;
  try {
    const j = JSON.parse(await readFile(`${dir}/prices/${f}`, 'utf8'));
    if (Array.isArray(j?.d) && j.d.length) out[f.slice(0, -5)] = [j.d.at(-1), j.c.at(-1), j.c.at(-2) ?? null];
  } catch { /* skip unreadable file */ }
}
await writeFile(`${dir}/latest-prices.json`, JSON.stringify(out));
console.log(`latest-prices.json: ${Object.keys(out).length} tickers`);
