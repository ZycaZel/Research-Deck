// Writes <dir>/xray.json for Filing X-ray (reports/xray.html): for every US company on the desk, the newest
// quarterly or annual report (10-Q / 10-K) compared sentence by sentence with the one before it of the same kind.
// Numbers, months and quarter words are masked before comparing, so "revenue rose 12% in the third quarter" and
// "revenue rose 9% in the second quarter" count as the same sentence; only genuinely new or deleted wording is kept.
// New and deleted sentences are ranked by watch-words (risk words and growth words). Companies whose newest filing
// is already in xray.json are skipped. Usage: node scripts/xray.mjs data [--only SYM,SYM]
import { readFile, writeFile } from 'node:fs/promises';
const dir = process.argv[2] || 'data', oi = process.argv.indexOf('--only'), ONLY = oi > 0 ? new Set(process.argv[oi + 1].split(',')) : null;
const UA = process.env.SEC_UA || 'ResearchDesk-filing-reader/1.0 (research@example.org)', sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url) { for (let t = 0; t < 4; t++) { try { const r = await fetch(url, { headers: { 'User-Agent': UA } }); if (r.ok) return await r.text(); if (r.status === 404) return null; } catch {} await sleep(1500 * (t + 1)); } return null; }
export const WATCH = {
  risk: ['going concern', 'material weakness', 'impairment', 'restructuring', 'reduction in force', 'workforce reduction', 'layoff', 'litigation', 'lawsuit', 'class action', 'subpoena', 'investigation', 'default', 'covenant', 'waiver', 'tariff', 'export control', 'sanction', 'shortage', 'delay', 'cybersecurity incident', 'breach', 'recall', 'termination', 'terminated', 'loss of', 'decline', 'decreased demand', 'customer concentration', 'single customer', 'dilution', 'at-the-market', 'convertible', 'goodwill', 'write-down', 'write-off', 'downturn', 'uncertainty', 'inflation', 'interest rate'],
  growth: ['record', 'backlog', 'new customer', 'awarded', 'contract', 'partnership', 'collaboration', 'expansion', 'capacity', 'data center', 'artificial intelligence', ' ai ', 'demand', 'acquisition', 'acquired', 'launch', 'approval', 'cleared', 'milestone', 'share repurchase', 'buyback', 'dividend', 'profitab', 'guidance'],
};
const MONTHS = /\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\b/g;
const QW = /\b(first|second|third|fourth|three|six|nine|twelve)\b/g;
const mask = (s) => s.toLowerCase().replace(/[\d][\d,.]*/g, '#').replace(MONTHS, 'M').replace(QW, 'Q').replace(/\s+/g, ' ').trim();
function sentences(html) {
  let t = html.replace(/<ix:header>[\s\S]*?<\/ix:header>/gi, ' ').replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<table[\s\S]*?<\/table>/gi, ' ');
  t = t.replace(/<\/(p|div|li|h\d|tr|br)>/gi, '\n').replace(/<[^>]+>/g, ' ');
  t = t.replace(/&nbsp;|&#160;|&#xa0;/gi, ' ').replace(/&amp;/g, '&').replace(/&#8217;|&rsquo;/g, "'").replace(/&#8220;|&#8221;|&ldquo;|&rdquo;/g, '"').replace(/&#8212;|&mdash;/g, '—').replace(/&#8211;|&ndash;/g, '–').replace(/&#\d+;|&\w+;/g, ' ');
  const out = [];
  for (const para of t.split(/\n+/)) for (let s of para.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+(?=[A-Z"(])/)) {
    s = s.trim(); if (s.length < 70 || s.length > 700) continue;
    const letters = (s.match(/[a-z]/gi) || []).length; if (letters / s.length < 0.6) continue;
    if (/^(table of contents|index|part [ivx]+|item \d)/i.test(s)) continue;
    out.push(s);
  }
  return out;
}
const score = (s) => { const l = ' ' + s.toLowerCase() + ' '; let r = 0, g = 0; const tags = []; for (const w of WATCH.risk) if (l.includes(w)) { r++; tags.push(w.trim()); } for (const w of WATCH.growth) if (l.includes(w)) { g++; tags.push(w.trim()); } return { r, g, tags: [...new Set(tags)].slice(0, 4) }; };
async function primary(href) {
  const idx = await get(href); await sleep(130); if (!idx) return null;
  const period = (idx.match(/Period of Report<\/div>\s*<div class="info">([^<]+)/) || [])[1] || null;
  const rows = [...idx.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => m[1]);
  for (const r of rows) { const u = (r.match(/href="([^"]+\.htm)"/) || [])[1], ty = (r.match(/<td[^>]*>\s*(10-[QK])\s*<\/td>/) || [])[1]; if (u && ty) return { url: 'https://www.sec.gov' + u.replace(/^\/ix\?doc=/, ''), period }; }
  return null;
}
let old = { rows: [] }; try { old = JSON.parse(await readFile(`${dir}/xray.json`, 'utf8')); } catch {}
const oldBy = new Map((old.rows || []).map((r) => [r.sym, r]));
const lib = JSON.parse(await readFile(`${dir}/library.json`, 'utf8').catch(() => readFile(`${dir}/index.json`, 'utf8')));
const tk = JSON.parse((await get('https://www.sec.gov/files/company_tickers.json')) || '{}'), cik = {};
for (const v of Object.values(tk)) cik[v.ticker.toUpperCase()] = v.cik_str;
const rows = [];
for (const t of lib.tickers) {
  const sym = t.sym; if (/\.(BK|T)$/.test(sym) || /^ETF/.test(t.sector || '')) continue; if (ONLY && !ONLY.has(sym)) { if (oldBy.has(sym)) rows.push(oldBy.get(sym)); continue; }
  const c = cik[sym.replace('-', '.')] || cik[sym.replace('-', '')] || cik[sym]; if (!c) continue;
  const atom = await get(`https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${c}&type=10-&dateb=&owner=include&count=20&output=atom`); await sleep(130);
  if (!atom) { if (oldBy.has(sym)) rows.push(oldBy.get(sym)); continue; }
  const ents = [...atom.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map((m) => ({ form: (m[1].match(/term="([^"]+)"/) || [])[1], acc: (m[1].match(/<accession-number>([^<]+)/) || [])[1], filed: (m[1].match(/<filing-date>([^<]+)/) || [])[1], href: (m[1].match(/<filing-href>([^<]+)/) || [])[1] })).filter((e) => e.form === '10-Q' || e.form === '10-K');
  const a = ents[0], b = a && ents.find((e) => e.form === a.form && e.acc !== a.acc); if (!a || !b) continue;
  const prev = oldBy.get(sym); if (prev && prev.acc === a.acc) { rows.push(prev); continue; }
  const pa = await primary(a.href), pb = await primary(b.href); if (!pa || !pb) continue;
  const ha = await get(pa.url); await sleep(130); const hb = await get(pb.url); await sleep(130); if (!ha || !hb) continue;
  const sa = sentences(ha), sb = sentences(hb), ma = new Set(sa.map(mask)), mb = new Set(sb.map(mask));
  const uniq = (list, other) => { const seen = new Set(), out = []; for (const s of list) { const m = mask(s); if (other.has(m) || seen.has(m)) continue; seen.add(m); out.push(s); } return out; };
  const A = uniq(sa, mb), Bv = uniq(sb, ma);
  // pair reworded sentences: best word overlap (Jaccard on masked words) of at least 0.55
  const toks = (x) => new Set(mask(x).split(/[^a-z#]+/).filter((w) => w.length > 2));
  const TB = Bv.map(toks), inv = new Map(); TB.forEach((set, i) => { for (const w of set) { if (!inv.has(w)) inv.set(w, []); inv.get(w).push(i); } });
  const usedB = new Set(), edited = [], added = [];
  for (const s of A) {
    const ta = toks(s), hits = new Map(); for (const w of ta) { const l = inv.get(w); if (l && l.length < 60) for (const i of l) hits.set(i, (hits.get(i) || 0) + 1); }
    let best = -1, bj = 0; for (const [i, n] of hits) { if (usedB.has(i)) continue; const j = n / (ta.size + TB[i].size - n); if (j > bj) { bj = j; best = i; } }
    if (best >= 0 && bj >= 0.55) { usedB.add(best); edited.push([Bv[best], s]); } else added.push(s);
  }
  const removed = Bv.filter((_, i) => !usedB.has(i));
  // word diff (LCS) for an edited pair
  const wdiff = (o, n) => { const a = o.split(/\s+/), b = n.split(/\s+/), M = a.length, N = b.length; if (M * N > 40000) return [[-1, o], [1, n]];
    const L = Array.from({ length: M + 1 }, () => new Uint16Array(N + 1)); for (let i = M - 1; i >= 0; i--) for (let j = N - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const out = [], push = (k, w) => { const l = out[out.length - 1]; if (l && l[0] === k) l[1] += ' ' + w; else out.push([k, w]); }; let i = 0, j = 0;
    while (i < M && j < N) { if (a[i] === b[j]) { push(0, a[i]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) push(-1, a[i++]); else push(1, b[j++]); }
    while (i < M) push(-1, a[i++]); while (j < N) push(1, b[j++]); return out; };
  const W2 = (x) => { const sc = score(x); return sc.r * 2 + sc.g; };
  const wset = (txt) => new Set(txt.toLowerCase().replace(/[^a-z\s-]/g, ' ').split(/[\s-]+/).filter((w) => w.length > 2 && !/^(january|february|march|april|may|june|july|august|september|october|november|december|first|second|third|fourth|three|six|nine|twelve)$/.test(w)));
  const ed = edited.map(([o, n]) => { const d = wdiff(o, n), ins = wset(d.filter((x) => x[0] === 1).map((x) => x[1]).join(' ')), dl = wset(d.filter((x) => x[0] === -1).map((x) => x[1]).join(' '));
    const diff = [...ins].filter((w) => !dl.has(w)).concat([...dl].filter((w) => !ins.has(w))), sc = score(diff.join(' ')); return { d, ...sc, k: diff.length }; }).filter((x) => x.k >= 3);
  ed.sort((p, q) => q.r * 2 + q.g - (p.r * 2 + p.g) || q.k - p.k);
  const rank = (x) => x.map((t) => ({ t, ...score(t) })).sort((p, q) => q.r * 2 + q.g - (p.r * 2 + p.g) || q.t.length - p.t.length);
  const add = rank(added), del = rank(removed);
  const cnt = (list, w) => list.reduce((n, s) => n + (' ' + s.toLowerCase() + ' ').split(w).length - 1, 0);
  const words = []; for (const [kind, ws] of Object.entries(WATCH)) for (const w of ws) { const n1 = cnt(sa, w), n0 = cnt(sb, w); if (n1 !== n0 && (n1 + n0) >= 3) words.push({ w: w.trim(), kind, was: n0, now: n1 }); }
  words.sort((p, q) => Math.abs(q.now - q.was) - Math.abs(p.now - p.was));
  rows.push({ sym, name: t.name, form: a.form, acc: a.acc, filed: a.filed, period: pa.period, url: pa.url, prevFiled: b.filed, prevPeriod: pb.period, prevUrl: pb.url, n: sa.length, nPrev: sb.length, nAdd: add.length, nDel: del.length, nEd: ed.length,
    added: add.slice(0, 8), removed: del.slice(0, 5), edited: ed.slice(0, 8), words: words.slice(0, 10) });
  console.log(sym, a.form, a.filed, 'new', add.length, 'edited', ed.length, 'gone', del.length);
}
rows.sort((p, q) => q.filed.localeCompare(p.filed));
await writeFile(`${dir}/xray.json`, JSON.stringify({ asof: new Date().toISOString(), rows }));
console.log(`Filing X-ray: ${rows.length} companies.`);
