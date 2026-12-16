/* Research Deck chart indicators for Lightweight Charts v5: RSI, MACD, Bollinger Bands,
   20-day average volume and a comparison line with the S&P 500 (SPY), rebased to the first bar on screen.
   The choice is remembered in this browser. Exposes window.RDInd. */
(function () {
  'use strict';
  const LIST = [
    ['suite', 'Trend suite', 'Price bands, a moving-average ribbon with the gap to price shaded (teal above, red below), candles coloured by trend, and two momentum panes with buy (blue) and sell (pink) diamonds'],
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
  let spyP = null;
  const spy = () => spyP || (spyP = fetch('data/prices/SPY.json').then((r) => (r.ok ? r.json() : null)).catch(() => null));

  function bar(el, onChange) {
    el.innerHTML = '<span class="ind-k">Indicators</span>' + LIST.map(([k, t, h]) => `<button type="button" class="ind" data-ind="${k}" aria-pressed="${on.has(k)}" title="${h}">${t}</button>`).join('');
    el.onclick = (e) => { const b = e.target.closest('[data-ind]'); if (!b) return; const k = b.dataset.ind; on.has(k) ? on.delete(k) : on.add(k); try { localStorage.setItem('rd-ind', JSON.stringify([...on])); } catch {} b.setAttribute('aria-pressed', on.has(k)); onChange(); };
  }

  // o: {L, ch, cs, p (prices {d,o,h,l,c,v}), col (css var -> colour), alpha, skipRsi, hasVol, sym}
  // ---- Trend suite: ATR bands, EMA ribbon, trend-coloured candles, momentum and trend panes with diamonds
  const atr = (p, n = 14) => { const o = []; let a = null; for (let i = 0; i < p.c.length; i++) { const tr = i ? Math.max(p.h[i] - p.l[i], Math.abs(p.h[i] - p.c[i - 1]), Math.abs(p.l[i] - p.c[i - 1])) : p.h[i] - p.l[i]; a = a == null ? tr : (a * (n - 1) + tr) / n; o.push(i < n - 1 ? null : a); } return o; };
  const clip = (x, m) => (x == null ? null : Math.max(-m, Math.min(m, x)));
  function diamond(ctx, x, y, r, fill) { ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.stroke(); }
  // draws inside the pane of the series it is attached to
  function prim(drawFn, topFn) { let req = () => {}, ser = null, chart = null; const v = (z, fn) => ({ zOrder: () => z, renderer: () => ({ draw(t) { t.useMediaCoordinateSpace(({ context, mediaSize }) => fn(context, mediaSize, ser, chart)); } }) }); return { attached(a) { req = a.requestUpdate; ser = a.series; chart = a.chart; }, detached() {}, updateAllViews() {}, paneViews() { return topFn ? [v('bottom', drawFn), v('top', topFn)] : [v('bottom', drawFn)]; } }; }
  function suite(o) {
    const { L, ch, cs, p } = o, d = p.d, c = p.c, n = c.length, dark = matchMedia('(prefers-color-scheme: dark)').matches && document.documentElement.dataset.theme !== 'light' || document.documentElement.dataset.theme === 'dark';
    const A = atr(p), basis = ema(c, 21), e1 = ema(c, 34), e2 = ema(c, 42), e3 = ema(c, 50);
    const m12 = ema(c, 12), m26 = ema(c, 26);
    const mom = c.map((_, i) => (m12[i] == null || m26[i] == null || !A[i] ? null : clip(((m12[i] - m26[i]) / A[i]) * 25, 45)));
    const trd = c.map((x, i) => (e3[i] == null || !A[i] ? null : clip(((x - e3[i]) / A[i]) * 10, 45)));
    // signals: momentum turning up from below -20 (buy) or down from above +20 (sell); trend crossing zero
    const buy = [], sell = [], tbuy = [], tsell = [], ext = [];
    for (let i = 1; i < n; i++) {
      if (mom[i - 1] != null && mom[i] != null) { if (mom[i - 1] < -20 && mom[i] >= -20) buy.push(i); if (mom[i - 1] > 20 && mom[i] <= 20) sell.push(i); }
      if (trd[i - 1] != null && trd[i] != null) { if (trd[i - 1] < 0 && trd[i] >= 0) tbuy.push(i); if (trd[i - 1] > 0 && trd[i] <= 0) tsell.push(i); }
      if (basis[i] != null && A[i] && c[i] > basis[i] + 2.5 * A[i]) ext.push(i);
    }
    // candles coloured by trend
    const TEAL = '#1fc8b0', PURP = '#8b7cf6', RED = '#ef5a6f', WHITE = dark ? '#f2f2f2' : '#9aa0aa';
    cs.setData(d.map((t, i) => {
      let k = TEAL; const m = mom[i], below = e3[i] != null && c[i] < e3[i];
      if (m != null && m <= 0) k = below ? RED : PURP; else if (below) k = PURP;
      if (i && mom[i - 1] > 0 && m <= 0) k = WHITE;
      return { time: t, open: p.o[i], high: p.h[i], low: p.l[i], close: c[i], color: k, wickColor: k, borderColor: k };
    }));
    // bands (drawn behind the candles) and diamonds on the price pane
    const shade = dark ? '200,205,215' : '90,95,110';
    const P1 = prim((ctx, sz, ser, chart) => {
      const ts = chart.timeScale(), r = ts.getVisibleLogicalRange(); if (!r) return;
      const i0 = Math.max(1, Math.floor(r.from) - 1), i1 = Math.min(n - 1, Math.ceil(r.to) + 1);
      for (const [k, a] of [[3, 0.05], [2, 0.07], [1, 0.09]]) {
        ctx.beginPath(); let started = false;
        for (let i = i0; i <= i1; i++) { if (basis[i] == null || !A[i]) continue; const x = ts.logicalToCoordinate(i), y = ser.priceToCoordinate(basis[i] + k * A[i]); if (x == null || y == null) continue; started ? ctx.lineTo(x, y) : (ctx.moveTo(x, y), (started = true)); }
        for (let i = i1; i >= i0; i--) { if (basis[i] == null || !A[i]) continue; const x = ts.logicalToCoordinate(i), y = ser.priceToCoordinate(basis[i] - k * A[i]); if (x == null || y == null) continue; ctx.lineTo(x, y); }
        ctx.closePath(); ctx.fillStyle = `rgba(${shade},${a})`; ctx.fill();
      }
      // price-to-ribbon highlight: shade between the close and the top ribbon line (teal above, red below)
      const seg = (xa, ya, ra, xb, yb, rb, up) => { ctx.beginPath(); ctx.moveTo(xa, ya); ctx.lineTo(xb, yb); ctx.lineTo(xb, rb); ctx.lineTo(xa, ra); ctx.closePath(); ctx.fillStyle = up ? 'rgba(31,200,176,.22)' : 'rgba(239,90,111,.22)'; ctx.fill(); };
      for (let i = i0; i < i1; i++) {
        if (e1[i] == null || e1[i + 1] == null) continue;
        const xa = ts.logicalToCoordinate(i), xb = ts.logicalToCoordinate(i + 1); if (xa == null || xb == null) continue;
        const ya = ser.priceToCoordinate(c[i]), yb = ser.priceToCoordinate(c[i + 1]), ra = ser.priceToCoordinate(e1[i]), rb = ser.priceToCoordinate(e1[i + 1]); if ([ya, yb, ra, rb].some(v => v == null)) continue;
        const da = c[i] - e1[i], db = c[i + 1] - e1[i + 1];
        if ((da >= 0) === (db >= 0)) seg(xa, ya, ra, xb, yb, rb, da >= 0);
        else { const f = da / (da - db), xm = xa + (xb - xa) * f, ym = ya + (yb - ya) * f; seg(xa, ya, ra, xm, ym, ym, da >= 0); seg(xm, ym, ym, xb, yb, rb, db >= 0); }
      }
      // dotted connector at the latest bar between the close and the ribbon
      const li = n - 1;
      if (e1[li] != null && li >= i0 && li <= i1) { const x = ts.logicalToCoordinate(li), y = ser.priceToCoordinate(c[li]), ry = ser.priceToCoordinate(e1[li]); if (x != null && y != null && ry != null) { ctx.strokeStyle = c[li] >= e1[li] ? '#1fc8b0' : '#ef5a6f'; ctx.lineWidth = 1.5; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(x + 6, y); ctx.lineTo(x + 6, ry); ctx.stroke(); ctx.setLineDash([]); } }
      const bw = Math.max(3, Math.min(7, ts.width() / Math.max(1, r.to - r.from) * 0.45));
      for (const i of buy) if (i >= i0 && i <= i1) { const x = ts.logicalToCoordinate(i), y = ser.priceToCoordinate(p.l[i]); if (x != null && y != null) diamond(ctx, x, y + 14, bw, '#2aa8ff'); }
      for (const i of sell) if (i >= i0 && i <= i1) { const x = ts.logicalToCoordinate(i), y = ser.priceToCoordinate(p.h[i]); if (x != null && y != null) diamond(ctx, x, y - 14, bw, '#ff3d7f'); }
      ctx.fillStyle = dark ? '#e8e8e8' : '#5a5f73';
      for (const i of ext) if (i >= i0 && i <= i1) { const x = ts.logicalToCoordinate(i), y = ser.priceToCoordinate(p.h[i]); if (x == null || y == null) continue; ctx.beginPath(); ctx.moveTo(x - 4, y - 12); ctx.lineTo(x + 4, y - 12); ctx.lineTo(x, y - 6); ctx.closePath(); ctx.fill(); }
    }, (ctx) => {
      // badge in the top-left corner: how far the latest close is from the ribbon
      const li = n - 1; if (e1[li] == null) return;
      const g = (c[li] / e1[li] - 1) * 100, up = g >= 0, th = document.documentElement.lang === 'th';
      const txt = `${th ? 'ราคาเทียบริบบอน' : 'Price vs ribbon'} ${up ? '+' : ''}${g.toFixed(1)}%`;
      ctx.font = '600 11px system-ui,-apple-system,sans-serif'; const w = ctx.measureText(txt).width + 12;
      ctx.fillStyle = up ? '#1fc8b0' : '#ef5a6f'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(6, 6, w, 19, 5) : ctx.rect(6, 6, w, 19); ctx.fill();
      ctx.fillStyle = '#0b0d12'; ctx.textBaseline = 'middle'; ctx.fillText(txt, 12, 16);
    });
    cs.attachPrimitive(P1);
    // moving-average ribbon (support)
    const rib = dark ? ['rgba(232,214,186,.95)', 'rgba(232,214,186,.7)', 'rgba(232,214,186,.45)'] : ['rgba(150,120,80,.9)', 'rgba(150,120,80,.65)', 'rgba(150,120,80,.4)'];
    [[e1, 3], [e2, 2], [e3, 1.5]].forEach(([a, w], k) => { const s = ch.addSeries(L.LineSeries, { color: rib[k], lineWidth: w, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, title: k === 0 ? 'Ribbon' : '' }); s.setData(d.map((t, i) => (a[i] == null ? { time: t } : { time: t, value: a[i] }))); });
    // two panes: momentum (cyan / purple) and trend (blue / red), each with diamonds
    const pane = (vals, pos, neg, title, bi, si) => {
      const pi = ch.panes().length, h = ch.addSeries(L.HistogramSeries, { priceLineVisible: false, lastValueVisible: false, title, base: 0, priceFormat: { type: 'price', precision: 0, minMove: 1 } }, pi);
      h.setData(d.map((t, i) => (vals[i] == null ? { time: t } : { time: t, value: vals[i], color: vals[i] >= 0 ? pos : neg })));
      for (const lv of [20, -20]) h.createPriceLine({ price: lv, color: 'rgba(140,140,160,.5)', lineWidth: 1, lineStyle: 2, axisLabelVisible: false, title: '' });
      h.attachPrimitive(prim((ctx, sz, ser, chart) => { const ts = chart.timeScale(), yt = ser.priceToCoordinate(38), yb = ser.priceToCoordinate(-38); for (const i of bi) { const x = ts.logicalToCoordinate(i); if (x != null && yb != null) diamond(ctx, x, Math.min(yb, sz.height - 7), 5, '#2aa8ff'); } for (const i of si) { const x = ts.logicalToCoordinate(i); if (x != null && yt != null) diamond(ctx, x, Math.max(yt, 7), 5, '#ff3d7f'); } }));
      return pi;
    };
    pane(mom, 'rgba(38,198,218,.75)', 'rgba(156,106,222,.75)', 'Momentum', buy, sell);
    pane(trd, 'rgba(66,135,245,.7)', 'rgba(229,72,77,.6)', 'Trend', tbuy, tsell);
  }

  function apply(o) {
    const { L, ch, p, col, alpha } = o, d = p.d, c = p.c, cleanup = [];
    if (on.has('suite')) try { suite(o); } catch (e) { console.warn('trend suite', e); }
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
    return { destroy: () => cleanup.forEach((f) => f()) };
  }
  window.RDInd = { bar, apply, has: (k) => on.has(k) };
})();
