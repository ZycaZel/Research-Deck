// Writes <dir>/why.json for "Why did it move today?" (reports/why.html): every desk stock that moved 4% or more
// in a day over the last 5 trading days, set against the S&P 500 (SPY), its five closest "galaxy" neighbours
// (the stocks that moved most like it over the past year) and its galaxy group, plus results days (ZycaScan)
// and any SEC 8-K filed that day or the day before. Each gets a plain verdict. Also an honest test over the past
// year: after a big move made alone versus with its group, how often did the next 5 days continue it?
// The page itself adds today's moves live (reports/why.html reads /api/quotes and repeats classify() below).
// Usage: node scripts/why.mjs data      (run after the prices and galaxy.json are refreshed)
import { readFile, readdir, writeFile } from 'node:fs/promises';
const dir = process.argv[2] || 'data';
const UA = process.env.SEC_UA || 'ResearchDesk-filing-reader/1.0 (research@example.org)', sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url, ua = UA) { for (let t = 0; t < 3; t++) { try { const r = await fetch(url, { headers: { 'User-Agent': ua }, signal: AbortSignal.timeout(15000) }); if (r.ok) return await r.text(); if (r.status === 404) return null; } catch {} await sleep(1200 * (t + 1)); } return null; }
const G = JSON.parse(await readFile(`${dir}/galaxy.json`, 'utf8')), n = G.syms.length;
const C = (i, j) => { if (i === j) return 1; const a = Math.min(i, j), b = Math.max(i, j); return G.tri[a * n - (a * (a + 1)) / 2 + (b - a - 1)] / 100; };
const spy = JSON.parse(await readFile(`${dir}/prices/SPY.json`, 'utf8')), D = spy.d, ND = D.length;
const A = {}; for (const s of G.syms) { try { const p = JSON.parse(await readFile(`${dir}/prices/${s}.json`, 'utf8')), m = new Map(p.d.map((d, i) => [d, p.c[i]])); let last = null; A[s] = D.map((d) => { if (m.has(d)) last = m.get(d); return last; }); } catch {} }
const ret = (s, t) => (A[s] && A[s][t] && A[s][t - 1] ? A[s][t] / A[s][t - 1] - 1 : null);
const nb = G.syms.map((_, i) => G.syms.map((_, j) => [j, C(i, j)]).filter(([j]) => j !== i).sort((a, b) => b[1] - a[1]).slice(0, 5));
let earn = {}, next = {}; try { for (const r of JSON.parse(await readFile(`${dir}/shock.json`, 'utf8')).rows) { earn[r.s] = r.ev.map((e) => e.d); if (r.next) next[r.s] = r.next; } } catch {}
let tk = {}; try { for (const v of Object.values(JSON.parse((await get('https://www.sec.gov/files/company_tickers.json')) || '{}'))) tk[v.ticker.toUpperCase()] = v.cik_str; } catch {}
const r4 = (x) => Math.round(x * 1e4) / 1e4, avg = (v) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);
function classify(i, t) {
  const s = G.syms[i], own = ret(s, t), m = ret('SPY', t) ?? (spy.c[t] / spy.c[t - 1] - 1); if (own == null) return null;
  const nbm = avg(nb[i].map(([j]) => ret(G.syms[j], t)).filter((x) => x != null)), cl = G.cl[i], grp = cl >= 0 ? avg(G.syms.map((x, j) => (G.cl[j] === cl && j !== i ? ret(x, t) : null)).filter((x) => x != null)) : null;
  const peer = nbm ?? grp ?? 0, gap = own - peer;
  let kind;
  if (Math.abs(m) >= 0.015 && Math.sign(m) === Math.sign(own) && Math.abs(peer) >= Math.abs(m) * 0.8 && Math.abs(gap) <= Math.max(0.02, Math.abs(own) * 0.5)) kind = 'market';
  else if (Math.abs(peer) >= 0.02 && Math.sign(peer) === Math.sign(own) && Math.abs(gap) <= Math.max(0.02, Math.abs(own) * 0.5)) kind = 'group';
  else if (Math.abs(peer) >= 0.02 && Math.sign(peer) === Math.sign(own)) kind = 'more';
  else kind = 'alone';
  return { own, m, nbm, grp, gap, kind };
}
// recent movers
const days = [], mov = [];
for (let t = ND - 5; t < ND; t++) { days.push(D[t]); for (let i = 0; i < n; i++) { const c = classify(i, t); if (!c || Math.abs(c.own) < 0.04) continue; const s = G.syms[i];
  const ed = (earn[s] || []).find((d) => d === D[t] || d === D[t - 1]); mov.push({ s, d: D[t], name: G.names[i], own: r4(c.own), m: r4(c.m), nb: c.nbm != null ? r4(c.nbm) : null, grp: c.grp != null ? r4(c.grp) : null, kind: ed ? 'results' : c.kind, base: c.kind, nbs: nb[i].map(([j, cc]) => [G.syms[j], Math.round(cc * 100) / 100, ret(G.syms[j], t) != null ? r4(ret(G.syms[j], t)) : null]), results: ed || null, f: [] }); } }
// 8-Ks filed that day or the day before (US companies)
const atoms = new Map(), cikOf = (t) => tk[t.replace('-', '.')] || tk[t];
const need = [...new Set(mov.filter((x) => x.kind !== 'market' && x.kind !== 'group' && cikOf(x.s)).map((x) => x.s))];
await Promise.all([0, 1, 2, 3].map(async () => { while (need.length) { const q = need.shift(); atoms.set(q, await get(`https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${cikOf(q)}&type=8-K&dateb=&owner=include&count=10&output=atom`)); await sleep(500); } })); // about 6 requests a second at most
for (const x of mov) { if (!atoms.has(x.s) || x.kind === 'market' || x.kind === 'group') continue; x.sec = 1;
  const atom = atoms.get(x.s); if (!atom) continue; const prev = D[D.indexOf(x.d) - 1];
  for (const m of atom.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) { const e = m[1], fd = (e.match(/<filing-date>([^<]+)/) || [])[1]; if (fd !== x.d && fd !== prev) continue; x.f.push({ d: fd, items: ((e.match(/<items-desc>([^<]+)/) || [])[1] || '').replace(/^items? /i, ''), url: (e.match(/<filing-href>([^<]+)/) || [])[1] }); } }
// honest test over the past year
const T = { alone: [0, 0], more: [0, 0], group: [0, 0], market: [0, 0] };
for (let t = ND - 255; t < ND - 6; t++) for (let i = 0; i < n; i++) { const c = classify(i, t); if (!c || Math.abs(c.own) < 0.05) continue; const s = G.syms[i]; if (!A[s][t + 5]) continue; const nx = A[s][t + 5] / A[s][t] - 1; T[c.kind][0]++; if (Math.sign(nx) === Math.sign(c.own)) T[c.kind][1]++; }
const test = Object.fromEntries(Object.entries(T).map(([k, [a, b]]) => [k, { n: a, cont: a ? Math.round((b / a) * 100) / 100 : null }]));
mov.sort((a, b) => b.d.localeCompare(a.d) || Math.abs(b.own) - Math.abs(a.own));
// for the page's live view during US trading: ticker, name, group, five closest neighbours, SEC number, results dates near now
const live = G.syms.map((s, i) => [s, G.names[i], G.cl[i], nb[i].map(([j, cc]) => [j, Math.round(cc * 100) / 100]), cikOf(s) || 0, [...(earn[s] || []).filter((d) => d >= D[ND - 2]), ...(next[s] && next[s] > D[ND - 1] ? [next[s]] : [])]]);
await writeFile(`${dir}/why.json`, JSON.stringify({ asof: D[ND - 1], days, movers: mov, test, live }));
console.log(`Why did it move: ${mov.length} big moves in the last 5 days; test ${JSON.stringify(test)}.`);
