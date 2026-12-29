// "Famous investors" box on every stock page (lib/who.js): one small file per stock, data/who/<SYM>.json, made at build time
// from data/wall (quarterly 13F lists) and data/dated.json (trades with exact dates). Usage: node scripts/who.mjs _site/data
import fs from 'node:fs';
import path from 'node:path';
const out = path.join(process.argv[2] || '_site/data', 'who'), J = (f) => JSON.parse(fs.readFileSync(path.join('data', f), 'utf8'));
const I = J('wall/index.json'), S = J('wall/stocks.json'), D = J('dated.json'), lib = JSON.parse(fs.readFileSync('data/library.json', 'utf8')).tickers || [], F = I.funds;
const exact = new Map(), noTick = [];   // position values as filed, in thousands of dollars; rows the SEC list has no ticker for
const plain = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\b(inc|corp|corporation|co|ltd|limited|plc|llc|nv|sa|ag|holdings?|holding|company|the|class [a-c]|com|new)\b/g, ' ').replace(/\s+/g, ' ').trim();
F.forEach((f, r) => { for (const h of J(`wall/m-${f.id}.json`).hold) { if (h[0]) exact.set(r + '|' + h[0], h[3]); else noTick.push([plain(h[1]), [r, h[4], h[8]], h[3]]); } });
const rows = {}; for (const [s, [, R]] of Object.entries(S)) rows[s] = R;
const us = (t) => /^[A-Z]{1,5}(-[A-Z])?$/.test(t.sym) && !/^ETF|SET\)|TSE\)/.test(t.sector || '');
for (const t of lib) if (us(t) && !rows[t.sym]) { const n = plain(t.name), hit = n.length > 4 ? noTick.filter((x) => x[0] === n) : []; if (hit.length) { rows[t.sym] = hit.map((x) => x[1]); hit.forEach((x) => exact.set(x[1][0] + '|' + t.sym, x[2])); } }
// dated trades and 5% stakes, newest first (the same rules as lib/dated.js)
const ev = {}, add = (s, e) => (ev[s] = ev[s] || []).push(e), name = Object.fromEntries(F.map((f) => [f.id, f.name])), min = new Date(Date.parse(D.asof) - 365 * 864e5).toISOString().slice(0, 10);
const kindOf = (k) => !/\/A/.test(k[4]) && (k[6] == null || k[6] < 5) ? (k[5] >= 5 ? 'n' : '') : k[6] == null || Math.abs(k[5] - k[6]) < .5 ? '' : k[5] < 5 && k[6] >= 5 ? 'o' : k[5] > k[6] ? 'u' : 'd';
for (const [f, i, L, by] of D.t) { const z = L[L.length - 1], n = L.reduce((a, d) => a + d[1], 0), v = L.reduce((a, d) => a + d[1] * d[2], 0); if (z[0] >= min && Math.abs(v) >= 1e5) add(D.iss[i][0], { f, n: by || name[f], a: L[0][0], b: z[0], k: n > 0 ? 'b' : 's', v: Math.round(Math.abs(v)), sh: Math.abs(n), p: +(v / n).toFixed(2), d: z[3], i, acc: z[4] }); }
for (const k of D.k) { const q = kindOf(k); if (q && k[2] >= min) add(D.iss[k[1]][0], { f: k[0], n: name[k[0]], a: k[2], b: k[2], k: q, pc: k[5], pv: q === 'n' ? undefined : k[6], d: k[3], i: k[1], acc: k[7] }); }
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
const all = new Set([...Object.keys(rows), ...Object.keys(ev), ...lib.filter(us).map((t) => t.sym)]); let n = 0;
for (const s of all) {
  if (!/^[A-Z0-9.-]+$/.test(s)) continue;
  const R = (rows[s] || []).filter(([r]) => F[r]), fam = R.filter(([r]) => F[r].f), cnt = (L, k) => L.filter((x) => x[2] === k).length;
  const E = (ev[s] || []).sort((a, b) => (a.b < b.b ? 1 : a.b > b.b ? -1 : 0));
  const held = R.filter((x) => x[1] > 0).sort((a, b) => !!F[b[0]].f - !!F[a[0]].f || b[1] - a[1]).slice(0, 6);
  fs.writeFileSync(path.join(out, s + '.json'), JSON.stringify({
    q: I.asof, of: F.filter((f) => f.f).length, all: F.length,
    hold: fam.filter((x) => x[1] > 0).length, big: R.filter(([r, w]) => w > 0 && !F[r].f).length, c: { n: cnt(fam, 'n'), a: cnt(fam, 'a'), c: cnt(fam, 'c'), s: cnt(fam, 's') },
    top: held.map(([r, w, k]) => [F[r].id, F[r].name, F[r].who, w, exact.get(r + '|' + s) ?? Math.round(F[r].v * w * 10), k, F[r].f ? 1 : 0]),
    out: fam.filter((x) => x[2] === 's').slice(0, 4).map(([r]) => [F[r].id, F[r].name]), e: E.slice(0, 4), en: E.length })); n++;
}
console.log(`who: ${n} stock files, ${Object.keys(rows).length} with holders, ${Object.keys(ev).length} with dated trades`);
