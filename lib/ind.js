/* Research Deck chart indicators for Lightweight Charts v5: RSI, MACD, Bollinger Bands,
   20-day average volume and a comparison line with the S&P 500 (SPY), rebased to the first bar on screen.
   The choice is remembered in this browser. Exposes window.RDInd. */
(function () {
  'use strict';
  const LIST = [
    ['suite', 'Trend suite', 'A volatility channel, a trend cloud between the 34- and 50-day averages, the gap from price to the ribbon shaded (green above, rose below), candles coloured by trend, a gold spark over god candles (a huge green day on heavy volume), and two panes with buy (green) and sell (rose) arrows and dots'],
    ['gate', 'Trend gate', 'Trend gate: green when the 13 EMA is above the 34 EMA and the price is above the daily 50-day EMA (longs only), red when both are below (shorts only), no colour when they disagree (stay out). Entries when the ATR trailing line turns with the gate, a 2 x ATR stop (1R), results in R and a trade manager under the chart'],
    ['fan', 'Trend fan', 'Trend fan: eight averages (20 to 55) drawn as one shaded band, green in an uptrend and rose in a downtrend, with Bounce and Reject marks where a candle pushed into the band and closed back out, and the zones they leave. Includes the Trend radar table: trend, RSI and Stochastic on 15-minute, 1-hour, daily and weekly candles. Tested on 199 of our stocks (daily candles): Bounce and Reject marks did no better than a coin flip over the next 5 to 20 days, and their zones held only about a third of the time, so use the fan to read the trend, not as a signal. Rule-based, not a recommendation'],
    ['scan', 'Desk scan', 'Desk scan: a lens sweeps the chart and marks swings, trend breaks, where stops sit, open gaps, the buy or sell zone, pullback levels and an example plan, then checks the read against our Trend suite, the 50-day average and our fair value. Rule-based, not a recommendation'],
    ['fv', 'Fair value', 'Fair value: the bear, base and bull values per share from our DCF scenarios, drawn as price lines'],
    ['piv', 'Pivot levels', 'Pivot levels: Fibonacci pivots for the year, month and week on the chart, support and resistance zones where they cluster, and a card with performance and every level\'s distance from the price'],
    ['rsi', 'RSI', 'RSI (14): above 70 is often called overbought, below 30 oversold'],
    ['macd', 'MACD', 'MACD (12, 26, 9): momentum; the line crossing above its signal line is read as bullish'],
    ['bb', 'Bollinger', 'Bollinger Bands (20, 2): a 20-day average with bands two standard deviations away'],
    ['vma', 'Avg volume', '20-day average volume, drawn over the volume bars'],
    ['spy', 'vs S&P 500', 'The S&P 500 (SPY) on the same scale, starting at the same price as the first bar on screen']
  ];
  let on = new Set();
  try { on = new Set(JSON.parse(localStorage.getItem('rd-ind') || '[]')); } catch {}
  const ema = (a, n) => { const k = 2 / (n + 1); let p = null, s = 0; return a.map((x, i) => { if (x == null) return null; if (i < n - 1) { s += x; return null; } if (p == null) { s += x; p = s / n; return p; } p = x * k + p * (1 - k); return p; }); };
  const sma = (a, n) => { let s = 0; return a.map((x, i) => { s += x; if (i >= n) s -= a[i - n]; return i < n - 1 ? null : s / n; }); };
  const sd = (a, n, m) => a.map((_, i) => { if (i < n - 1) return null; let v = 0; for (let j = i - n + 1; j <= i; j++) v += (a[j] - m[i]) ** 2; return Math.sqrt(v / n); });
  const rsi = (c, n = 14) => { const o = c.map(() => null); let g = 0, l = 0; for (let i = 1; i < c.length; i++) { const d = c[i] - c[i - 1], u = d > 0 ? d : 0, w = d < 0 ? -d : 0; if (i <= n) { g += u / n; l += w / n; if (i < n) continue; } else { g = (g * (n - 1) + u) / n; l = (l * (n - 1) + w) / n; } o[i] = l ? 100 - 100 / (1 + g / l) : 100; } return o; };
  let spyP = null, scP = null;
  const scoresP = () => scP || (scP = fetch('data/scores.json').then((r) => (r.ok ? r.json() : null)).catch(() => null));
  const spy = () => spyP || (spyP = fetch('data/prices/SPY.json').then((r) => (r.ok ? r.json() : null)).catch(() => null));

  function bar(el, onChange) {
    el.innerHTML = '<span class="ind-k">Indicators</span>' + LIST.map(([k, t, h]) => `<button type="button" class="ind" data-ind="${k}" aria-pressed="${on.has(k)}" title="${h}">${t}</button>`).join('') + '<a class="ind-link" href="reports/suite.html" title="Trend suite signals across every stock">Trend suite signals →</a>';
    el.onclick = (e) => { const b = e.target.closest('[data-ind]'); if (!b) return; const k = b.dataset.ind; on.has(k) ? on.delete(k) : on.add(k); if (k === 'scan' && on.has(k)) window.RDScanPlay = 1; try { localStorage.setItem('rd-ind', JSON.stringify([...on])); } catch {} b.setAttribute('aria-pressed', on.has(k)); onChange(); };
  }

  // o: {L, ch, cs, p (prices {d,o,h,l,c,v}), col (css var -> colour), alpha, skipRsi, hasVol, sym}
  // ---- Trend suite: ATR channel, EMA trend cloud, trend-coloured candles, momentum and trend panes with arrows and dots
  const atr = (p, n = 14) => { const o = []; let a = null; for (let i = 0; i < p.c.length; i++) { const tr = i ? Math.max(p.h[i] - p.l[i], Math.abs(p.h[i] - p.c[i - 1]), Math.abs(p.l[i] - p.c[i - 1])) : p.h[i] - p.l[i]; a = a == null ? tr : (a * (n - 1) + tr) / n; o.push(i < n - 1 ? null : a); } return o; };
  const clip = (x, m) => (x == null ? null : Math.max(-m, Math.min(m, x)));
  // arrow with a stem: up (buy) under the bar, down (sell) over it
  function arrow(ctx, x, y, s, up, fill, edge) { const d = up ? 1 : -1; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + s, y + d * s * 1.1); ctx.lineTo(x + s * 0.38, y + d * s * 1.1); ctx.lineTo(x + s * 0.38, y + d * s * 2.1); ctx.lineTo(x - s * 0.38, y + d * s * 2.1); ctx.lineTo(x - s * 0.38, y + d * s * 1.1); ctx.lineTo(x - s, y + d * s * 1.1); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = edge; ctx.stroke(); }
  function dot(ctx, x, y, r, fill, edge) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = edge; ctx.stroke(); }
  // draws inside the pane of the series it is attached to
  // four-point spark (god candle): long vertical points, short horizontal ones, a soft halo behind
  function spark(ctx, x, y, r, fill, edge) {
    ctx.save(); ctx.fillStyle = fill; ctx.globalAlpha = 0.18; ctx.beginPath(); ctx.arc(x, y, r * 1.15, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
    const k = 0.28; ctx.beginPath(); ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x + r * k, y - r * k, x + r * 0.78, y); ctx.quadraticCurveTo(x + r * k, y + r * k, x, y + r);
    ctx.quadraticCurveTo(x - r * k, y + r * k, x - r * 0.78, y); ctx.quadraticCurveTo(x - r * k, y - r * k, x, y - r); ctx.closePath();
    ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = edge; ctx.stroke(); ctx.restore();
  }
  function prim(drawFn, topFn) { let req = () => {}, ser = null, chart = null; const v = (z, fn) => ({ zOrder: () => z, renderer: () => ({ draw(t) { t.useMediaCoordinateSpace(({ context, mediaSize }) => fn(context, mediaSize, ser, chart)); } }) }); return { attached(a) { req = a.requestUpdate; ser = a.series; chart = a.chart; }, detached() {}, updateAllViews() {}, paneViews() { return topFn ? [v('bottom', drawFn), v('top', topFn)] : [v('bottom', drawFn)]; } }; }
  // the Trend suite maths on daily prices {c,h,l}; also used by scripts/suite-signals.mjs for the signals page
  function suiteCalc(p) {
    const c = p.c, n = c.length, A = atr(p), basis = ema(c, 21), e1 = ema(c, 34), e3 = ema(c, 50), m12 = ema(c, 12), m26 = ema(c, 26);
    const mom = c.map((_, i) => (m12[i] == null || m26[i] == null || !A[i] ? null : clip(((m12[i] - m26[i]) / A[i]) * 25, 45)));
    const trd = c.map((x, i) => (e3[i] == null || !A[i] ? null : clip(((x - e3[i]) / A[i]) * 10, 45)));
    // signals: momentum turning up from below -20 (buy) or down from above +20 (sell); trend crossing zero
    const buy = [], sell = [], tbuy = [], tsell = [], ext = [], god = [];
    // god candle: a green day whose body is at least 2x the usual daily range (14-day ATR to the day before), on at
    // least 2x the 20-day average volume, closing in the top quarter of the day's range and above the last close.
    // Needs volume, so markets without it (indexes, currencies) never show one.
    const v = p.v || [], vs = []; { let t = 0; for (let i = 0; i < n; i++) { t += v[i] || 0; if (i >= 20) t -= v[i - 20] || 0; vs.push(i >= 19 ? t / 20 : null); } }
    for (let i = 1; i < n; i++) {
      if (mom[i - 1] != null && mom[i] != null) { if (mom[i - 1] < -20 && mom[i] >= -20) buy.push(i); if (mom[i - 1] > 20 && mom[i] <= 20) sell.push(i); }
      if (trd[i - 1] != null && trd[i] != null) { if (trd[i - 1] < 0 && trd[i] >= 0) tbuy.push(i); if (trd[i - 1] > 0 && trd[i] <= 0) tsell.push(i); }
      if (basis[i] != null && A[i] && c[i] > basis[i] + 2.5 * A[i]) ext.push(i);
      if (p.o && p.h && p.l && A[i - 1] && vs[i - 1] > 0 && v[i] >= 2 * vs[i - 1] && c[i] > p.o[i] && c[i] > c[i - 1] && c[i] - p.o[i] >= 2 * A[i - 1] && p.h[i] - c[i] <= 0.25 * (p.h[i] - p.l[i])) god.push(i);
    }
    // candle state: strong (above the 50-day, momentum rising), fading, recovering (below, rising) or weak
    const state = c.map((x, i) => { const m = mom[i], below = e3[i] != null && x < e3[i], rising = m == null || m > 0; return below ? (rising ? 'recovering' : 'weak') : (rising ? 'strong' : 'fading'); });
    return { A, basis, e1, e3, m12, m26, mom, trd, buy, sell, tbuy, tsell, ext, god, state };
  }
  function suite(o) {
    const { L, ch, cs } = o, dark = matchMedia('(prefers-color-scheme: dark)').matches && document.documentElement.dataset.theme !== 'light' || document.documentElement.dataset.theme === 'dark';
    // everything is worked out from the prices; recalculated when live bars arrive so the lines reach today's candle
    let p, d, c, n, A, basis, e1, e3, mom, trd, buy, sell, tbuy, tsell, ext, god;
    const calc = (pp) => {
      p = pp; d = p.d; c = p.c; n = c.length;
      ({ A, basis, e1, e3, mom, trd, buy, sell, tbuy, tsell, ext, god } = suiteCalc(p));
    };
    calc(o.p);
    // palette: green = strong, amber = fading, blue = recovering, rose = weak
    const GOLD = dark ? '#e8b85c' : '#b8860b', UP = dark ? '#34d399' : '#059669', FADE = dark ? '#fbbf24' : '#d97706', REC = dark ? '#60a5fa' : '#2563eb', DOWN = dark ? '#fb7185' : '#e11d48', EDGE = dark ? '#0b0d12' : '#ffffff';
    const rgb = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16)).join(','), cUP = rgb(UP), cDN = rgb(DOWN), cFD = rgb(FADE), cRC = rgb(REC);
    const candle = (i) => {
      const m = mom[i], below = e3[i] != null && c[i] < e3[i], rising = m == null || m > 0;
      const k = below ? (rising ? REC : DOWN) : (rising ? UP : FADE);
      return { time: d[i], open: p.o[i], high: p.h[i], low: p.l[i], close: c[i], color: k, wickColor: k, borderColor: k };
    };
    cs.setData(d.map((_, i) => candle(i)));
    const P1 = prim((ctx, sz, ser, chart) => {
      const ts = chart.timeScale(), r = ts.getVisibleLogicalRange(); if (!r) return;
      const i0 = Math.max(1, Math.floor(r.from) - 1), i1 = Math.min(n - 1, Math.ceil(r.to) + 1);
      const X = (i) => ts.logicalToCoordinate(i), Y = (v) => ser.priceToCoordinate(v);
      const path = (fn, from, to, step) => { let s = false; for (let i = from; step > 0 ? i <= to : i >= to; i += step) { const v = fn(i); if (v == null) continue; const x = X(i), y = Y(v); if (x == null || y == null) continue; s ? ctx.lineTo(x, y) : (ctx.moveTo(x, y), (s = true)); } };
      // volatility channel: 21-day average +/- 2 ATR, faint fill with dotted edges
      const up2 = (i) => (basis[i] == null || !A[i] ? null : basis[i] + 2 * A[i]), dn2 = (i) => (basis[i] == null || !A[i] ? null : basis[i] - 2 * A[i]);
      ctx.beginPath(); path(up2, i0, i1, 1); path(dn2, i1, i0, -1); ctx.closePath(); ctx.fillStyle = dark ? 'rgba(129,140,248,.07)' : 'rgba(79,70,229,.05)'; ctx.fill();
      ctx.setLineDash([2, 4]); ctx.lineWidth = 1; ctx.strokeStyle = dark ? 'rgba(129,140,248,.55)' : 'rgba(79,70,229,.45)';
      for (const fn of [up2, dn2]) { ctx.beginPath(); path(fn, i0, i1, 1); ctx.stroke(); }
      ctx.setLineDash([]);
      // trend cloud between the 34- and 50-day averages: blue while the faster one leads, amber when it lags
      for (let i = i0; i < i1; i++) {
        if (e1[i] == null || e3[i] == null || e1[i + 1] == null || e3[i + 1] == null) continue;
        const xa = X(i), xb = X(i + 1); if (xa == null || xb == null) continue;
        ctx.beginPath(); ctx.moveTo(xa, Y(e1[i])); ctx.lineTo(xb, Y(e1[i + 1])); ctx.lineTo(xb, Y(e3[i + 1])); ctx.lineTo(xa, Y(e3[i])); ctx.closePath();
        ctx.fillStyle = `rgba(${e1[i] >= e3[i] ? cRC : cFD},${dark ? 0.32 : 0.25})`; ctx.fill();
      }
      // price-to-ribbon highlight: shade between the close and the top ribbon line (green above, rose below)
      const seg = (xa, ya, ra, xb, yb, rb, up) => { ctx.beginPath(); ctx.moveTo(xa, ya); ctx.lineTo(xb, yb); ctx.lineTo(xb, rb); ctx.lineTo(xa, ra); ctx.closePath(); ctx.fillStyle = `rgba(${up ? cUP : cDN},.16)`; ctx.fill(); };
      for (let i = i0; i < i1; i++) {
        if (e1[i] == null || e1[i + 1] == null) continue;
        const xa = X(i), xb = X(i + 1); if (xa == null || xb == null) continue;
        const ya = Y(c[i]), yb = Y(c[i + 1]), ra = Y(e1[i]), rb = Y(e1[i + 1]); if ([ya, yb, ra, rb].some((v) => v == null)) continue;
        const da = c[i] - e1[i], db = c[i + 1] - e1[i + 1];
        if ((da >= 0) === (db >= 0)) seg(xa, ya, ra, xb, yb, rb, da >= 0);
        else { const f = da / (da - db), xm = xa + (xb - xa) * f, ym = ya + (yb - ya) * f; seg(xa, ya, ra, xm, ym, ym, da >= 0); seg(xm, ym, ym, xb, yb, rb, db >= 0); }
      }
      // dotted connector at the latest bar between the close and the ribbon
      const li = n - 1;
      if (e1[li] != null && li >= i0 && li <= i1) { const x = X(li), y = Y(c[li]), ry = Y(e1[li]); if (x != null && y != null && ry != null) { ctx.strokeStyle = c[li] >= e1[li] ? UP : DOWN; ctx.lineWidth = 1.5; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(x + 6, y); ctx.lineTo(x + 6, ry); ctx.stroke(); ctx.setLineDash([]); } }
      const s = Math.max(5, Math.min(8, ts.width() / Math.max(1, r.to - r.from) * 0.6));
      for (const i of buy) if (i >= i0 && i <= i1) { const x = X(i), y = Y(p.l[i]); if (x != null && y != null) arrow(ctx, x, y + 5, s, true, UP, EDGE); }
      for (const i of sell) if (i >= i0 && i <= i1) { const x = X(i), y = Y(p.h[i]); if (x != null && y != null) arrow(ctx, x, y - 5, s, false, DOWN, EDGE); }
      // overextended: a small hollow ring above the bar
      ctx.strokeStyle = FADE; ctx.lineWidth = 1.5;
      for (const i of ext) if (i >= i0 && i <= i1) { const x = X(i), y = Y(p.h[i]); if (x == null || y == null) continue; ctx.beginPath(); ctx.arc(x, y - 9, 3, 0, Math.PI * 2); ctx.stroke(); }
      // god candle: a gold four-point spark over the bar, with a soft halo, above the overextended ring
      for (const i of god) if (i >= i0 && i <= i1) { const x = X(i), y = Y(p.h[i]); if (x == null || y == null) continue; spark(ctx, x, y - 22, s * 1.25, GOLD, EDGE); }
    }, (ctx) => {
      // badge in the top-left corner: how far the latest close is from the ribbon
      const li = n - 1; if (e1[li] == null) return;
      const g = (c[li] / e1[li] - 1) * 100, up = g >= 0, th = document.documentElement.lang === 'th';
      const txt = `${th ? 'ริบบอน' : 'Ribbon'} ${window.RD_CCY ?? '$'}${e1[li].toFixed(e1[li] < 1 ? 4 : 2)}  ·  ${th ? 'ราคา' : 'price'} ${up ? '+' : ''}${g.toFixed(1)}%`;
      ctx.font = '600 11px system-ui,-apple-system,sans-serif'; const w = ctx.measureText(txt).width + 22;
      ctx.fillStyle = dark ? 'rgba(17,20,28,.85)' : 'rgba(255,255,255,.9)'; ctx.strokeStyle = up ? UP : DOWN; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(6, 6, w, 20, 10) : ctx.rect(6, 6, w, 20); ctx.fill(); ctx.stroke();
      dot(ctx, 16, 16, 3.5, up ? UP : DOWN, up ? UP : DOWN);
      ctx.fillStyle = dark ? '#e8eaf0' : '#1d2230'; ctx.textBaseline = 'middle'; ctx.fillText(txt, 24, 16.5);
    });
    cs.attachPrimitive(P1);
    // ribbon edges: the 34-day (title 'Ribbon') and 50-day averages
    // the ribbon's latest price shows on the price axis (like the price tag) with a faint dotted level line
    const lineData = (a) => d.map((t, i) => (a[i] == null ? { time: t } : { time: t, value: a[i] }));
    const ribS = [[() => e1, 2, dark ? 'rgba(147,197,253,.95)' : 'rgba(37,99,235,.9)'], [() => e3, 1, dark ? 'rgba(147,197,253,.55)' : 'rgba(37,99,235,.5)']].map(([a, w, col], k) => { const s = ch.addSeries(L.LineSeries, { color: col, lineWidth: w, priceLineVisible: k === 0, priceLineStyle: 1, priceLineWidth: 1, priceLineColor: dark ? 'rgba(147,197,253,.6)' : 'rgba(37,99,235,.5)', lastValueVisible: k === 0, crosshairMarkerVisible: false, title: k === 0 ? 'Ribbon' : '' }); s.setData(lineData(a())); return [s, a]; });
    // two panes: momentum (green / rose) and trend (blue / amber); bar strength shown by opacity; signals as dots
    const fills = [];
    const pane = (gv, pos, neg, title, gb, gs, bc, sc) => {
      const pi = ch.panes().length, h = ch.addSeries(L.HistogramSeries, { priceLineVisible: false, lastValueVisible: false, title, base: 0, priceFormat: { type: 'price', precision: 0, minMove: 1 } }, pi);
      const fill = () => { const vals = gv(); h.setData(d.map((t, i) => (vals[i] == null ? { time: t } : { time: t, value: vals[i], color: `rgba(${vals[i] >= 0 ? pos : neg},${(0.3 + 0.6 * Math.abs(vals[i]) / 45).toFixed(2)})` }))); };
      fill(); fills.push(fill);
      for (const lv of [20, -20]) h.createPriceLine({ price: lv, color: 'rgba(140,140,160,.45)', lineWidth: 1, lineStyle: 1, axisLabelVisible: false, title: '' });
      h.attachPrimitive(prim((ctx, sz, ser, chart) => { const ts = chart.timeScale(), yt = ser.priceToCoordinate(38), yb = ser.priceToCoordinate(-38), bi = gb(), si = gs(); for (const i of bi) { const x = ts.logicalToCoordinate(i); if (x != null && yb != null) dot(ctx, x, Math.min(yb, sz.height - 6), 4, bc, EDGE); } for (const i of si) { const x = ts.logicalToCoordinate(i); if (x != null && yt != null) dot(ctx, x, Math.max(yt, 6), 4, sc, EDGE); } }));
      return pi;
    };
    pane(() => mom, cUP, cDN, 'Momentum', () => buy, () => sell, UP, DOWN);
    pane(() => trd, cRC, cFD, 'Trend', () => tbuy, () => tsell, REC, FADE);
    // live bars (today's candle, and any days the saved price file has not caught up with yet)
    const live = (bars) => {
      const b0 = o.p, last = b0.d[b0.d.length - 1], q = { d: [...b0.d], o: [...b0.o], h: [...b0.h], l: [...b0.l], c: [...b0.c], v: [...(b0.v || [])] };
      for (const x of bars) { if (!x || x.date < last || x.close == null) continue; const j = x.date === last ? q.d.length - 1 : q.d.length; q.d[j] = x.date; q.o[j] = x.open; q.h[j] = x.high; q.l[j] = x.low; q.c[j] = x.close; q.v[j] = x.volume || 0; }
      const from = b0.d.length - 1; calc(q);
      for (let i = from; i < n; i++) try { cs.update(candle(i), i < n - 1); } catch {}
      for (const [s, a] of ribS) s.setData(lineData(a()));
      fills.forEach((f) => f());
    };
    // replace all prices at once (intraday charts, which reload every minute)
    live.set = (pp) => { calc(pp); cs.setData(d.map((_, i) => candle(i))); for (const [s, a] of ribS) s.setData(lineData(a())); fills.forEach((f) => f()); };
    return live;
  }

  function apply(o) {
    const { L, ch, p, col, alpha } = o, d = p.d, c = p.c, cleanup = [];
    let live = null, gate = null, piv = null;
    if (on.has('suite')) try { live = suite(o); } catch (e) { console.warn('trend suite', e); }
    if (on.has('fv') && o.sym) {
      let alive = true, fl = [];
      scoresP().then((j) => {
        const v = j?.rows?.[o.sym]?.dcf; if (!alive || !v) return;
        for (const [k, nm, color, st] of [['bear', 'Bear', col('--bear'), 2], ['base', 'Fair value', col('--ink'), 0], ['bull', 'Bull', col('--bull'), 2]]) if (v[k] > 0) fl.push(o.cs.createPriceLine({ price: v[k], color, lineWidth: k === 'base' ? 2 : 1, lineStyle: st, axisLabelVisible: true, title: nm + ' (DCF)' }));
      });
      cleanup.push(() => { alive = false; for (const l of fl) try { o.cs.removePriceLine(l); } catch {} });
    }
    if (on.has('piv') && window.RDPiv) try { piv = RDPiv.mount({ ch, cs: o.cs, p: { d, o: p.o, h: p.h, l: p.l, c }, after: document.getElementById('chart') }); cleanup.push(() => piv.destroy()); } catch (e) { console.warn('pivot levels', e); }
    let fan = null;
    if (on.has('fan') && window.RDFan) try { fan = RDFan.mount({ ch, cs: o.cs, sym: o.sym, p: { d, o: p.o, h: p.h, l: p.l, c }, after: document.getElementById('chart') }); cleanup.push(() => fan.destroy()); } catch (e) { console.warn('trend fan', e); }
    let scan = null;
    if (on.has('scan') && window.RDScan) try { scan = RDScan.mount({ ch, cs: o.cs, sym: o.sym, p: { d, o: p.o, h: p.h, l: p.l, c }, after: document.getElementById('chart'), play: !!window.RDScanPlay || (() => { try { const f = localStorage.getItem('rd-scan-play') === '1'; localStorage.removeItem('rd-scan-play'); return f; } catch { return false; } })() }); window.RDScanPlay = 0; cleanup.push(() => scan.destroy()); } catch (e) { console.warn('chart scan', e); }
    if (on.has('gate') && window.RDGate) try { gate = RDGate.mount({ L, ch, cs: o.cs, bars: { d, o: p.o, h: p.h, l: p.l, c, v: p.v || c.map(() => 0) }, after: document.getElementById('chart') }); cleanup.push(() => gate.destroy()); } catch (e) { console.warn('trend gate', e); }
    const line = (data, opt, pane) => { const s = ch.addSeries(L.LineSeries, { lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, ...opt }, pane); s.setData(d.map((t, i) => (data[i] == null ? { time: t } : { time: t, value: data[i] }))); return s; };
    const nextPane = () => ch.panes().length;
    const panes = [];
    if (on.has('bb')) { const m = sma(c, 20), s = sd(c, 20, m), clr = col('--watch'); line(m, { color: alpha(clr, 0.9), lineStyle: 2, title: '' }); line(m.map((x, i) => (x == null ? null : x + 2 * s[i])), { color: clr, title: 'BB' }); line(m.map((x, i) => (x == null ? null : x - 2 * s[i])), { color: clr, title: '' }); }
    if (on.has('vma') && o.hasVol) { const s = ch.addSeries(L.LineSeries, { priceScaleId: 'vol', color: col('--mute'), lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }); const m = sma(p.v.map((x) => x || 0), 20); s.setData(d.map((t, i) => (m[i] == null ? { time: t } : { time: t, value: m[i] }))); }
    if (on.has('rsi') && !o.skipRsi) {
      const pi = nextPane(), s = line(rsi(c), { color: col('--acc'), lineWidth: 2, title: 'RSI 14', lastValueVisible: true }, pi);
      s.createPriceLine({ price: 70, color: col('--bear'), lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: '' });
      s.createPriceLine({ price: 30, color: col('--bull'), lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: '' });
      panes.push(pi);
    }
    if (on.has('macd')) {
      const pi = nextPane(), a = ema(c, 12), b = ema(c, 26), m = a.map((x, i) => (x == null || b[i] == null ? null : x - b[i])), first = m.findIndex((x) => x != null);
      const sig = m.map(() => null); if (first >= 0) { const e = ema(m.slice(first), 9); e.forEach((x, i) => { sig[first + i] = x; }); }
      const h = ch.addSeries(L.HistogramSeries, { priceLineVisible: false, lastValueVisible: false, priceFormat: { type: 'price', precision: 3, minMove: 0.001 } }, pi);
      h.setData(d.map((t, i) => (m[i] == null || sig[i] == null ? { time: t } : { time: t, value: m[i] - sig[i], color: alpha(m[i] - sig[i] >= 0 ? col('--bull') : col('--bear'), 0.5) })));
      line(m, { color: col('--acc'), lineWidth: 2, title: 'MACD', priceFormat: { type: 'price', precision: 3, minMove: 0.001 } }, pi);
      line(sig, { color: col('--watch'), title: 'Signal', priceFormat: { type: 'price', precision: 3, minMove: 0.001 } }, pi);
      panes.push(pi);
    }
    const ps = ch.panes(); if (ps.length > 1) { ps[0].setStretchFactor(1); for (let i = 1; i < ps.length; i++) ps[i].setStretchFactor(0.3); }
    if (on.has('spy') && o.sym !== 'SPY') {
      let s = null, alive = true;
      spy().then((j) => {
        if (!alive || !j || !Array.isArray(j.d)) return;
        const m = new Map(j.d.map((t, i) => [t, j.c[i]])), sp = d.map((t) => m.get(t) ?? null);
        s = ch.addSeries(L.LineSeries, { color: '#8e4ec6', lineWidth: 2, priceLineVisible: false, lastValueVisible: true, crosshairMarkerVisible: false, title: 'S&P 500' });
        const rebase = () => {
          const r = ch.timeScale().getVisibleLogicalRange(); let i0 = Math.max(0, Math.ceil(r ? r.from : 0));
          while (i0 < d.length - 1 && sp[i0] == null) i0++;
          const k = sp[i0] ? c[i0] / sp[i0] : 1;
          s.setData(d.map((t, i) => (i < i0 || sp[i] == null ? { time: t } : { time: t, value: sp[i] * k })));
        };
        let tm = null; const f = () => { clearTimeout(tm); tm = setTimeout(() => { if (alive) try { rebase(); } catch {} }, 120); };
        rebase(); ch.timeScale().subscribeVisibleLogicalRangeChange(f);
        cleanup.push(() => { try { ch.timeScale().unsubscribeVisibleLogicalRangeChange(f); } catch {} });
      });
      cleanup.push(() => { alive = false; });
    }
    // live bars after the saved prices: merged into a copy of the daily prices
    const merged = (bars) => { const last = d[d.length - 1], q = { d: [...d], o: [...p.o], h: [...p.h], l: [...p.l], c: [...c], v: [...(p.v || c.map(() => 0))] }; for (const x of bars || []) { if (!x || x.date < last || x.close == null) continue; const j = x.date === last ? q.d.length - 1 : q.d.length; q.d[j] = x.date; q.o[j] = x.open; q.h[j] = x.high; q.l[j] = x.low; q.c[j] = x.close; q.v[j] = x.volume || 0; } return q; };
    return { destroy: () => cleanup.forEach((f) => f()), live: (bars) => { if (live) try { live(bars); } catch (e) { console.warn('trend suite live', e); } if (gate) try { gate.update(merged(bars)); } catch (e) { console.warn('trend gate live', e); } if (piv) try { piv.update(merged(bars)); } catch (e) { console.warn('pivot levels live', e); } if (scan) try { scan.update(merged(bars)); } catch (e) { console.warn('chart scan live', e); } if (fan) try { fan.update(merged(bars)); } catch (e) { console.warn('trend fan live', e); } } };
  }
  window.RDInd = { bar, apply, suiteCalc, suite: (o) => suite(o), has: (k) => on.has(k), toggle: (k) => { on.has(k) ? on.delete(k) : on.add(k); try { localStorage.setItem('rd-ind', JSON.stringify([...on])); } catch {} return on.has(k); } };
})();
