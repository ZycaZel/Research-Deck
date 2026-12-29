/* Trades with exact dates (data/dated.json, data/dated-latest.json; made by scripts/wall/dated.py from SEC Form 4 and Schedule 13D/13G).
   RDDated.latest(el)            the newest buys and sells: a picture (bought above the line, sold below) and a list; used by flows.html and wall.html
   RDDated.runs(el, list, ...)   one line per run of trading days, opening to every single day; used on a fund's page and in the stock finder */
window.RDDated = (function () {
  'use strict';
  const css = `.dtc{display:flex;gap:6px 14px;flex-wrap:wrap;align-items:center;margin:10px 0 4px}.dtc span.g{display:flex;gap:4px;flex-wrap:wrap}.dtc button,.dtm{font:500 13px 'IBM Plex Sans','IBM Plex Sans Thai',sans-serif;color:#ece8df;background:#1b1e24;border:1px solid #23262d;border-radius:6px;min-height:36px;padding:5px 11px;cursor:pointer}.dtc button[aria-pressed=true]{background:#f2b23a;border-color:#f2b23a;color:#111}.dtc button:focus-visible,.dtm:focus-visible{outline:2px solid #f2b23a;outline-offset:2px}
.dtp{position:relative;margin:6px 0 0}.dtp svg{display:block;width:100%;height:auto;overflow:visible}.dtp text{font:500 11.5px 'IBM Plex Mono','IBM Plex Sans Thai',monospace;fill:#8b8f98}.dtp text.l{font-weight:600;fill:#ece8df;paint-order:stroke;stroke:#0b0c0f;stroke-width:3px;stroke-linejoin:round;pointer-events:none}.dtp circle{cursor:pointer;stroke:#0b0c0f;stroke-width:2}.dtp circle.on{stroke:#ece8df}
.dtt{min-height:42px;font-size:13.5px;color:#c9c6bf;margin:2px 0 8px}.dtt b{color:#ece8df}
.dt{display:grid;grid-template-columns:136px minmax(0,1fr) auto;gap:2px 14px;padding:10px 2px;border-bottom:1px solid #23262d;font-size:14.5px;align-items:baseline}.dt.on{background:rgba(242,178,58,.08)}.dt .dd{font:600 13px 'IBM Plex Mono','IBM Plex Sans Thai',monospace;color:#f2b23a}.dt .m{min-width:0}.dt a{color:#ece8df;text-decoration-color:#6b6f78;text-underline-offset:3px}.dt b{font-weight:600}.dt small{display:block;color:#8b8f98;font-size:12.5px;line-height:1.45}.dt small a{color:#8b8f98}.dt .v{text-align:right;font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}.dt .v small{font-weight:400}
.dt .b{color:#3ecf9f}.dt .s{color:#ff8a75}.dt .k{color:#f2b23a}
.dt details{grid-column:2/4}.dt summary{cursor:pointer;color:#8b8f98;font-size:12.5px;padding:3px 0}.dt summary:focus-visible{outline:2px solid #f2b23a}.dt table{border-collapse:collapse;font-size:13px;margin:2px 0 4px;width:auto}.dt td,.dt th{padding:3px 16px 3px 0;border:0;text-align:right;font-weight:400;font-variant-numeric:tabular-nums;font-family:inherit;color:#c9c6bf}.dt th{color:#8b8f98}.dt td:first-child,.dt th:first-child{text-align:left}
.dtf{color:#8b8f98;font-size:12.5px;margin:10px 0}.dtm{display:block;margin:12px auto 0}
@media (max-width:560px){.dt{grid-template-columns:minmax(0,1fr) auto}.dt .dd{grid-column:1/3}.dt details{grid-column:1/3}}`;
  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: css }));
  const TH = () => document.documentElement.lang === 'th', bi = (e, t) => '<span class="mn-en">' + e + '</span><span class="mn-th" lang="th">' + t + '</span>';
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const usd = (v) => { v = Math.abs(v); return '$' + (v >= 1e9 ? (v / 1e9).toFixed(v >= 1e10 ? 0 : 1) + 'B' : v >= 1e6 ? (v / 1e6).toFixed(v >= 1e7 ? 0 : 1) + 'M' : v >= 1e3 ? Math.round(v / 1e3) + 'K' : Math.round(v)); };
  const px = (p) => '$' + (p >= 1000 ? Math.round(p).toLocaleString('en-US') : p.toFixed(2)), n0 = (n) => Math.abs(n).toLocaleString('en-US');
  const yr = new Date().getUTCFullYear();
  const f1 = (d, t, o) => new Date(d + 'T12:00:00Z').toLocaleDateString(t ? 'th-TH-u-ca-gregory' : 'en-US', Object.assign({ timeZone: 'UTC' }, o));
  const day = (d, t) => f1(d, t, +d.slice(0, 4) === yr ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
  // "Dec 16–18", "Nov 28 – Dec 3"
  const span = (a, b, t) => a === b ? day(a, t) : a.slice(0, 7) === b.slice(0, 7) ? (t ? +a.slice(8) + '–' + day(b, t) : f1(a, t, { month: 'short', day: 'numeric' }) + '–' + +b.slice(8) + (+b.slice(0, 4) === yr ? '' : ', ' + b.slice(0, 4))) : f1(a, t, { month: 'short', day: 'numeric' }) + ' – ' + day(b, t);
  const when = (a, b) => bi(span(a, b, false), span(a, b, true));
  const filing = (cik, acc) => 'https://www.sec.gov/Archives/edgar/data/' + cik + '/' + acc.replace(/-/g, '') + '/' + acc + '-index.htm';
  const KD = { b: ['▲ bought', '▲ ซื้อ', 'b'], s: ['▼ sold', '▼ ขาย', 's'], n: ['◆ now owns over 5% of', '◆ ถือเกิน 5% ของ', 'k'], u: ['◆ bigger stake in', '◆ สัดส่วนเพิ่มใน', 'k'], d: ['◆ smaller stake in', '◆ สัดส่วนลดลงใน', 'k'], o: ['◆ no longer owns 5% of', '◆ ถือไม่ถึง 5% ของ', 'k'] };
  let DESK = null; const desk = async (base) => DESK || (DESK = await fetch(base + 'latest-prices.json').then((r) => r.json()).catch(() => ({})));
  const stock = (s) => DESK && DESK[s] ? '<a href="../#' + esc(s) + '"><b>' + esc(s) + '</b></a>' : '<b>' + esc(s) + '</b>';
  const nice = (s) => { s = String(s || '').replace(/\s*\/[A-Z ]+\/?\s*$/, '').replace(/[,.]?\s+(inc|corp|corporation|co|ltd|llc|plc|n\.?v|s\.?a|holdings?|company|limited)\b\.?/gi, (m) => /hold/i.test(m) ? ' Holdings' : ''); return (/^davita$/i.test(s) ? 'DaVita' : /^sirius xm/i.test(s) ? 'SiriusXM Holdings' : s === s.toUpperCase() ? s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()) : s).trim(); };
  const stake = (pc, pv) => bi(pc + '%' + (pv != null ? '<small>was ' + pv + '%</small>' : '<small>of its shares</small>'), pc + '%' + (pv != null ? '<small>เดิม ' + pv + '%</small>' : '<small>ของหุ้นบริษัท</small>'));

  function row(e, i) {   // one event of the latest list
    const k = KD[e.k], tr = e.k === 'b' || e.k === 's';
    return '<div class="dt" data-i="' + i + '"><span class="dd">' + when(e.a, e.b) + '</span><span class="m"><a href="wall.html#' + e.f + '"><b>' + esc(e.n) + '</b></a> <span class="' + k[2] + '">' + bi(k[0], k[1]) + '</span> ' + stock(e.s) +
      '<small>' + esc(nice(e.c)) + (tr ? ' · ' + bi(n0(e.sh) + ' shares at about ' + px(e.p), n0(e.sh) + ' หุ้น ที่ราคาราว ' + px(e.p)) : '') + (tr && e.pc != null ? ' · ' + bi('now holds ' + e.pc + '% (was ' + e.pv + '%)', 'ตอนนี้ถือ ' + e.pc + '% (เดิม ' + e.pv + '%)') : '') + '</small><small>' + (e.by ? bi('Reported by ', 'รายงานโดย ') + esc(nice(e.by)) + ' · ' : '') + '<a href="' + filing(e.i, e.acc) + '" target="_blank" rel="noopener">' + bi('Filed ' + day(e.d) + ' ↗', 'ยื่นเมื่อ ' + day(e.d, true) + ' ↗') + '</a></small></span><span class="v">' + (tr ? usd(e.v) : stake(e.pc, e.pv)) + '</span></div>';
  }
  function pulse(el, E, D, pick) {   // bubbles: one per run of trades, area = dollars, bought above the line and sold below
    const T = E.map((e, i) => [e, i]).filter(([e]) => e.k === 'b' || e.k === 's'), W = Math.max(320, el.clientWidth), sm = W < 560; if (!T.length) { el.innerHTML = ''; return; }
    const t0 = Date.parse(D.from), t1 = Date.parse(D.asof), L = 14, R = 14, X = (d) => L + (W - L - R) * Math.max(0, Math.min(1, (Date.parse(d) - t0) / (t1 - t0)));
    const mx = Math.max(...T.map(([e]) => Math.abs(e.v))), rm = sm ? 24 : 34, B = T.map(([e, i]) => ({ e, i, x: X(e.b), r: Math.max(3.5, rm * Math.sqrt(Math.abs(e.v) / mx)) })).sort((a, b) => b.r - a.r);
    const up = [], dn = []; for (const b of B) { const S = b.e.k === 'b' ? up : dn; b.x = Math.max(b.r + 2, Math.min(W - b.r - 2, b.x)); b.y = b.r + 5; for (let g = 0; g < 400 && S.some((q) => Math.hypot(q.x - b.x, q.y - b.y) < q.r + b.r + 1); g++) b.y += 2; S.push(b); }
    const hU = Math.max(40, ...up.map((b) => b.y + b.r)) + 16, hD = Math.max(40, ...dn.map((b) => b.y + b.r)) + 12, H = hU + hD + 20, lab = new Set(B.slice(0, sm ? 5 : 9));
    let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + (TH() ? 'การซื้อขายตามวันที่ ซื้ออยู่เหนือเส้น ขายอยู่ใต้เส้น รายการเดียวกันอยู่ด้านล่าง' : 'Trades by date, bought above the line and sold below; the same trades are listed underneath') + '"><line x1="0" x2="' + W + '" y1="' + hU + '" y2="' + hU + '" stroke="#3a3f48"/>';
    const dts = [0, .25, .5, .75, 1].map((f) => new Date(t0 + f * (t1 - t0)).toISOString().slice(0, 10)); dts.forEach((d, i) => { if (sm && i % 2) return; s += '<text x="' + (L + (W - L - R) * i / 4) + '" y="' + (H - 3) + '" text-anchor="' + (i === 0 ? 'start' : i === 4 ? 'end' : 'middle') + '">' + day(d, TH()) + '</text>'; });
    s += '<text x="0" y="11">' + (TH() ? '▲ ซื้อ' : '▲ Bought') + '</text><text x="0" y="' + (H - 22) + '">' + (TH() ? '▼ ขาย' : '▼ Sold') + '</text>';
    for (const b of B) s += '<circle data-i="' + b.i + '" cx="' + b.x.toFixed(1) + '" cy="' + (b.e.k === 'b' ? hU - b.y : hU + b.y).toFixed(1) + '" r="' + b.r.toFixed(1) + '" fill="' + (b.e.k === 'b' ? '#12a67c' : '#e8553d') + '"/>';
    for (const b of B) if (lab.has(b)) { const w = b.e.s.length * 7, out = b.r < 15, y = (b.e.k === 'b' ? hU - b.y : hU + b.y) + 4; s += '<text class="l" x="' + (out ? (b.x + b.r + w + 6 > W ? b.x - b.r - 4 : b.x + b.r + 4) : b.x).toFixed(1) + '" y="' + y.toFixed(1) + '" text-anchor="' + (out ? (b.x + b.r + w + 6 > W ? 'end' : 'start') : 'middle') + '">' + esc(b.e.s) + '</text>'; }
    el.innerHTML = s + '</svg>'; el.querySelectorAll('circle').forEach((c) => { c.onclick = () => pick(+c.dataset.i, true); c.onmouseenter = () => pick(+c.dataset.i, false); });
  }
  async function latest(el, base) {
    base = base || '../data/'; let D; try { [D] = await Promise.all([fetch(base + 'dated-latest.json').then((r) => { if (!r.ok) throw 0; return r.json(); }), desk(base)]); } catch { el.innerHTML = '<p class="dtf">' + bi('Could not load the latest trades.', 'โหลดรายการล่าสุดไม่ได้') + '</p>'; return; }
    let kind = '', all = false;
    el.innerHTML = '<div class="dtc"><span class="g" data-g="kind"></span></div><div class="dtp"></div><div class="dtt" aria-live="polite"></div><div class="dtl"></div><p class="dtf">' + bi('The list first shows at most two rows per investor. The price is an average of what was reported. It can differ from the market price that day, because big holders sometimes buy straight from the company or sell one large block. The percent held can fall even after buying, when the company issues new shares.', 'ตอนแรกแสดงไม่เกินสองรายการต่อนักลงทุนหนึ่งราย ราคาคือค่าเฉลี่ยตามที่รายงาน อาจต่างจากราคาตลาดวันนั้น เพราะผู้ถือรายใหญ่บางครั้งซื้อจากบริษัทโดยตรงหรือขายล็อตใหญ่ครั้งเดียว เปอร์เซ็นต์ที่ถืออาจลดลงแม้จะซื้อเพิ่ม ถ้าบริษัทออกหุ้นใหม่') + '</p>';
    const P = el.querySelector('.dtp'), T = el.querySelector('.dtt'), Ls = el.querySelector('.dtl');
    const btn = (g, L, v) => { const b = el.querySelector('[data-g=' + g + ']'); b.innerHTML = L.map((x) => '<button type="button" data-v="' + x[0] + '" aria-pressed="' + (x[0] === v) + '">' + bi(x[1], x[2]) + '</button>').join(''); };
    const draw = () => {
      btn('kind', [['', 'All', 'ทั้งหมด'], ['b', 'Bought', 'ซื้อ'], ['s', 'Sold', 'ขาย'], ['k', '5% stakes', 'ถือเกิน 5%']], kind);
      const E = D.e.filter((e) => !kind || (kind === 'k' ? 'nudo'.includes(e.k) : e.k === kind)), seen = {};
      const show = E.map((e, i) => [e, i]).filter(([e]) => all || (seen[e.f] = (seen[e.f] || 0) + 1) <= 2).slice(0, all ? 1e4 : 12);   // at first two per investor, so one busy fund does not fill the list
      Ls.innerHTML = show.map(([e, i]) => row(e, i)).join('') + (E.length ? '' : '<p class="dtf">' + bi('Nothing like that in the last 60 days.', 'ไม่มีรายการแบบนี้ใน 60 วันที่ผ่านมา') + '</p>') + (E.length > show.length ? '<button type="button" class="dtm">' + bi('Show all ' + E.length, 'แสดงทั้งหมด ' + E.length) + '</button>' : '');
      const hint = bi('Each bubble is one buy or sell. A bigger bubble is more money. Tap one to see it.', 'หนึ่งวงคือการซื้อหรือขายหนึ่งครั้ง วงใหญ่คือเงินมาก แตะเพื่อดูรายละเอียด');
      T.innerHTML = E.some((e) => e.k === 'b' || e.k === 's') ? hint : '';
      const pick = (i) => { const e = E[i]; P.querySelectorAll('circle').forEach((c) => c.classList.toggle('on', +c.dataset.i === i)); Ls.querySelectorAll('.dt').forEach((r) => r.classList.toggle('on', +r.dataset.i === i)); T.innerHTML = '<b>' + esc(e.n) + '</b> ' + bi(e.k === 'b' ? 'bought' : 'sold', e.k === 'b' ? 'ซื้อ' : 'ขาย') + ' <b>' + esc(e.s) + '</b> (' + esc(nice(e.c)) + ') · ' + when(e.a, e.b) + ' · <b>' + usd(e.v) + '</b> ' + bi('at about ' + px(e.p) + ' a share', 'ที่ราคาราว ' + px(e.p) + ' ต่อหุ้น') + ' · <a style="color:inherit" href="' + filing(e.i, e.acc) + '" target="_blank" rel="noopener">' + bi('filing ↗', 'เอกสาร ↗') + '</a>'; };
      pulse(P, E, D, pick); const m = Ls.querySelector('.dtm'); if (m) m.onclick = () => { all = true; draw(); };
    };
    el.querySelector('.dtc').onclick = (ev) => { const b = ev.target.closest('button'); if (!b) return; kind = b.dataset.v; all = false; draw(); };
    draw(); let w = innerWidth; addEventListener('resize', () => { if (innerWidth !== w) { w = innerWidth; draw(); } }); new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    return D;
  }
  // full history: data/dated.json, loaded once and only when asked for
  let ALL = null; const load = (base) => ALL || (ALL = Promise.all([fetch((base || '../data/') + 'dated.json').then((r) => { if (!r.ok) throw 0; return r.json(); }), desk(base || '../data/')]).then((x) => x[0]).catch((e) => { ALL = null; throw e; }));
  // a first report of 5% or more is new; anything else counts only when the percent moved
  const kindOf = (k) => !/\/A/.test(k[4]) && (k[6] == null || k[6] < 5) ? (k[5] >= 5 ? 'n' : '') : k[6] == null || Math.abs(k[5] - k[6]) < .1 ? '' : k[5] < 5 && k[6] >= 5 ? 'o' : k[5] > k[6] ? 'u' : 'd';
  function runs(el, D, o) {   // o.fund or o.stock; o.name(id) gives a fund's name
    const isS = (i) => D.iss[i][0] === o.stock, T = D.t.filter((g) => o.fund ? g[0] === o.fund : isS(g[1])).map((g) => ({ at: g[2][g[2].length - 1][0], g })), KK = D.k.filter((k) => (o.fund ? k[0] === o.fund : isS(k[1])) && kindOf(k)).map((k) => ({ at: k[2], k })), A = [...T, ...KK].sort((a, b) => (a.at < b.at ? 1 : -1)); let lim = 25;
    if (!A.length) return 0;
    const line = (x) => {
      const f = (x.g || x.k)[0], i = (x.g || x.k)[1], lead = o.fund ? '' : '<a href="wall.html#' + f + '"><b>' + esc(o.name(f)) + '</b></a> ', nm = '<small>' + esc(nice(D.iss[i][1])) + '</small>';
      if (x.k) { const k = x.k, nw = kindOf(k) === 'n', kd = KD[kindOf(k)]; return '<div class="dt"><span class="dd">' + when(k[2], k[2]) + '</span><span class="m">' + lead + '<span class="k">' + bi(kd[0], kd[1]) + '</span> ' + stock(D.iss[i][0]) + nm + '<small><a href="' + filing(i, k[7]) + '" target="_blank" rel="noopener">' + bi('Filed ' + day(k[3]) + ' ↗', 'ยื่นเมื่อ ' + day(k[3], true) + ' ↗') + '</a></small></span><span class="v">' + stake(k[5], nw ? null : k[6]) + '</span></div>'; }
      const L = x.g[2], n = L.reduce((a, d) => a + d[1], 0), v = L.reduce((a, d) => a + d[1] * d[2], 0), z = L[L.length - 1], kd = KD[n > 0 ? 'b' : 's'];
      return '<div class="dt"><span class="dd">' + when(L[0][0], z[0]) + '</span><span class="m">' + lead + '<span class="' + kd[2] + '">' + bi(kd[0], kd[1]) + '</span> ' + stock(D.iss[i][0]) + nm + '<small>' + bi(n0(n) + ' shares at about ' + px(v / n), n0(n) + ' หุ้น ที่ราคาราว ' + px(v / n)) + '</small>' + (x.g[3] ? '<small>' + bi('Reported by ', 'รายงานโดย ') + esc(nice(x.g[3])) + '</small>' : '') + '<small><a href="' + filing(i, z[4]) + '" target="_blank" rel="noopener">' + bi('Filed ' + day(z[3]) + ' ↗', 'ยื่นเมื่อ ' + day(z[3], true) + ' ↗') + '</a></small></span><span class="v">' + usd(v) + '</span>' + (L.length > 1 ? '<details><summary>' + bi('See all ' + L.length + ' days', 'ดูครบ ' + L.length + ' วัน') + '</summary><table><tr><th>' + bi('Date', 'วันที่') + '</th><th>' + bi('Shares', 'หุ้น') + '</th><th>' + bi('Price', 'ราคา') + '</th><th>' + bi('Money', 'เงิน') + '</th></tr>' + L.slice().reverse().map((d) => '<tr><td>' + when(d[0], d[0]) + '</td><td>' + n0(d[1]) + '</td><td>' + px(d[2]) + '</td><td>' + usd(d[1] * d[2]) + '</td></tr>').join('') + '</table></details>' : '') + '</div>';
    };
    const go = () => { el.innerHTML = A.slice(0, lim).map(line).join('') + (A.length > lim ? '<button type="button" class="dtm">' + bi('Show more (' + (A.length - lim) + ' left)', 'แสดงเพิ่ม (เหลือ ' + (A.length - lim) + ')') + '</button>' : ''); const m = el.querySelector('.dtm'); if (m) m.onclick = () => { lim += 50; go(); }; };
    go(); return A.length;
  }
  return { latest, load, runs };
})();
