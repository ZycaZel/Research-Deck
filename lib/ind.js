/* Research Deck chart indicators for Lightweight Charts v5: RSI, MACD, Bollinger Bands,
   20-day average volume and a comparison line with the S&P 500 (SPY), rebased to the first bar on screen.
   The choice is remembered in this browser. Exposes window.RDInd. */
(function () {
  'use strict';
  const LIST = [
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
  function apply(o) {
    const { L, ch, p, col, alpha } = o, d = p.d, c = p.c, cleanup = [];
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
