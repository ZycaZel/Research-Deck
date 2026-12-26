/* Research Deck drawing tools for TradingView Lightweight Charts (v5).
   Trend line, ray, horizontal line, zone, Fibonacci retracement, anchored VWAP, text note and a measure tool.
   Drawings are anchored to dates and prices, so they stay in place when you zoom or scroll,
   and they are saved in this browser (localStorage), one set per stock.
   Usage: RDDraw.attach({chart, series, data:{d,o,h,l,c,v}, key, toolbar, container}) -> {destroy(), live(bars)} */
(function () {
  'use strict';
  const ICON = {
    cursor: '<path d="M5 3l12 7-5 1.6L9.4 17z"/>',
    trend: '<path d="M4 16L16 4"/><circle cx="4" cy="16" r="1.8"/><circle cx="16" cy="4" r="1.8"/>',
    ray: '<path d="M4 15L18 5"/><circle cx="4" cy="15" r="1.8"/><path d="M15 4.6l3.2.4-.9 3"/>',
    hline: '<path d="M2 10h16"/><circle cx="10" cy="10" r="1.8"/>',
    rect: '<rect x="3.5" y="5" width="13" height="10" rx="1"/>',
    fib: '<path d="M3 4h14M3 8h14M3 12h14M3 16h14"/><path d="M5 16L15 4" stroke-dasharray="2 2"/>',
    text: '<path d="M4 5h12M10 5v11"/>',
    avwap: '<circle cx="4" cy="15" r="1.8"/><path d="M5.6 14.2C8 13 9 8.5 11.5 7.5S15 7 17.5 5.5"/><path d="M4 18h3" stroke-width="1.2"/>',
    measure: '<path d="M10 3v14M6.5 6.5L10 3l3.5 3.5M6.5 13.5L10 17l3.5-3.5"/>',
    magnet: '<path d="M5 3v7a5 5 0 0010 0V3h-3.5v7a1.5 1.5 0 01-3 0V3z"/>',
    undo: '<path d="M7 5L3.5 8.5 7 12"/><path d="M4 8.5h7.5a4.5 4.5 0 010 9H9"/>',
    del: '<path d="M4 6h12M8 6V4h4v2M6 6l1 11h6l1-11"/>',
    clear: '<path d="M4 4l12 12M16 4L4 16"/>',
    brush: '<path d="M3 17c2.5-.5 3.5-3 5.5-3.5S11 15 13 13"/><path d="M12.5 4.5l3 3L9 14l-3.5.5.5-3.5z"/>',
    pen: '<path d="M13.5 3.5l3 3L7 16H4v-3z"/><path d="M11.5 5.5l3 3"/>',
    bell: '<path d="M10 3a4.5 4.5 0 00-4.5 4.5V11L4 13.5h12L14.5 11V7.5A4.5 4.5 0 0010 3z"/><path d="M8.3 16a1.8 1.8 0 003.4 0"/>'
  };
  const TOOLS = [
    ['cursor', 'Select, move and pan (Esc)'],
    ['trend', 'Trend line: drag, or tap two points'],
    ['ray', 'Ray: a trend line that extends to the right'],
    ['hline', 'Horizontal line: tap a price level'],
    ['rect', 'Zone: drag a rectangle (support or resistance area)'],
    ['fib', 'Fibonacci retracement: drag from a swing low to a swing high (or high to low)'],
    ['avwap', 'Anchored VWAP: tap a candle (an earnings day, a big high or a low) to see the average price paid by everyone who bought since then'],
    ['text', 'Text note: tap where the note goes'],
    ['brush', 'Freehand pen: draw freely with a finger, mouse or Apple Pencil'],
    ['measure', 'Measure: drag to see the % change, dollar change and days']
  ];
  const COLORS = ['#2962ff', '#e5484d', '#12a150', '#f59f00', '#8e4ec6', '#78808f'];
  const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
  const svg = (k) => '<svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[k] + '</svg>';
  const fmtP = (p) => (Math.abs(p) >= 1 ? p.toFixed(2) : p.toPrecision(3));
  const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')'; };
  const ALERTABLE = ['trend', 'ray', 'hline', 'rect'];
  const PLAN = { entry: ['Entry', '#2962ff'], stop: ['Stop', '#e5484d'], target: ['Target', '#12a150'] };

  function attach(o) {
    const { chart, series, data, key, toolbar, container } = o;
    const D = data.d, n = D.length, idx = new Map(D.map((x, i) => [x, i]));
    const ts = chart.timeScale();
    let list = load(), sel = null, tool = 'cursor', color = COLORS[0], magnet = true, draft = null, temp = null, undo = [], drag = null, req = () => {}, plan = o.plan || null, pdrag = null;
    const LS = 'rd-draw:' + key, LU = 'rd-draw-u:' + key, RDA = window.RDA;
    let localUp = 0; try { localUp = +localStorage.getItem(LU) || 0; } catch {}
    function load() { try { const v = JSON.parse(localStorage.getItem('rd-draw:' + key) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } }
    function keep() { try { if (list.length) { localStorage.setItem(LS, JSON.stringify(list)); localStorage.setItem(LU, String(localUp)); } else { localStorage.removeItem(LS); localStorage.setItem(LU, String(localUp)); } } catch {} }
    // each drawing also records its bar positions relative to the latest bar, so the server can follow
    // a trend line forward in time to check alerts
    function stamp() { for (const dw of list) { dw.ref = D[n - 1]; for (const a of dw.pts) a.r = +(lgOf(a) - (n - 1)).toFixed(3); } }
    function save() { localUp = Date.now(); stamp(); keep(); if (RDA) RDA.saveDrawings(key, list, localUp); paintBar(); }
    function adopt() { // take the synced copy when it is newer than this device's
      const s = RDA && RDA.drawingsFor(key);
      if (s && s.updated > localUp) { list = Array.isArray(s.list) ? s.list : []; localUp = s.updated; keep(); sel = null; draft = null; paintBar(); redraw(); }
      else if (RDA && RDA.signedIn && localUp > (s ? s.updated : 0) && list.length) RDA.saveDrawings(key, list, localUp);
    }
    const onSync = (what, sym) => { if (what === 'sync' || what === 'auth' || (what === 'drawings' && (!sym || sym === key))) { adopt(); paintBar(); } };
    function snap() { undo.push(JSON.stringify(list)); if (undo.length > 60) undo.shift(); }

    // anchors: {t: bar date, f: bars past that date, p: price}
    const lgOf = (a) => { let i = idx.get(a.t); if (i == null) { let lo = 0, hi = n - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (D[m] <= a.t) lo = m; else hi = m - 1; } i = lo; } return i + (a.f || 0); };
    const anc = (lg, p) => { const b = Math.max(0, Math.min(n - 1, Math.round(lg))); return { t: D[b], f: +(lg - b).toFixed(3), p }; };
    // anchored VWAP: volume-weighted average of the typical price (high + low + close) / 3 from the anchor bar on,
    // including live bars that arrive after the saved prices
    let extra = [];
    const bar = (i) => (i < n ? [data.h[i], data.l[i], data.c[i], data.v ? data.v[i] || 0 : 0] : extra[i - n] ? [extra[i - n].high, extra[i - n].low, extra[i - n].close, extra[i - n].volume || 0] : null);
    const lastIx = () => n - 1 + extra.length;
    const tp = (i) => { const b = bar(i); return b ? (b[0] + b[1] + b[2]) / 3 : null; };
    function avw(dw) {
      const i0 = Math.max(0, Math.min(n - 1, Math.round(lgOf(dw.pts[0])))), out = []; let pv = 0, vv = 0, k = 0, sum = 0;
      for (let i = i0; i <= lastIx(); i++) { const b = bar(i); if (!b) break; const t = (b[0] + b[1] + b[2]) / 3; k++; sum += t; if (b[3] > 0) { pv += t * b[3]; vv += b[3]; } out.push([i, vv > 0 ? pv / vv : sum / k]); }
      return out;
    }
    const avwFix = (dw) => { if (dw.type !== 'avwap') return; const a = dw.pts[0], b = Math.max(0, Math.min(n - 1, Math.round(lgOf(a)))); dw.pts = [{ t: D[b], f: 0, p: +tp(b).toFixed(4) }]; };
    const X = (a) => ts.logicalToCoordinate(lgOf(a));
    const Y = (a) => series.priceToCoordinate(a.p);
    function at(x, y, noSnap) {
      let lg = ts.coordinateToLogical(x), p = series.coordinateToPrice(y);
      if (lg == null || p == null) return null;
      if (magnet && !noSnap) {
        const b = Math.round(lg);
        if (b >= 0 && b < n) {
          let best = null;
          for (const v of [data.o[b], data.h[b], data.l[b], data.c[b]]) { const yy = series.priceToCoordinate(v); if (yy != null && Math.abs(yy - y) < 14 && (!best || Math.abs(yy - y) < best[0])) best = [Math.abs(yy - y), v]; }
          lg = b; if (best) p = best[1];
        }
      }
      return anc(lg, p);
    }

    // ---- drawing (series primitive: redrawn by the chart on every zoom, scroll and resize)
    function seg(ctx, x1, y1, x2, y2) { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
    function label(ctx, txt, x, y, c, bg, align) {
      ctx.font = '600 12px "IBM Plex Sans", system-ui, sans-serif'; const w = ctx.measureText(txt).width + 10;
      const lx = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
      ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(lx, y - 10, w, 20, 4) : ctx.rect(lx, y - 10, w, 20); ctx.fill();
      ctx.fillStyle = c; ctx.textBaseline = 'middle'; ctx.fillText(txt, lx + 5, y + 0.5);
    }
    function geom(dw) { return dw.pts.map((a) => [X(a), Y(a)]); }
    function bell(ctx, x, y) { ctx.font = '13px system-ui, sans-serif'; ctx.textBaseline = 'middle'; ctx.fillText('🔔', x, y); }
    function renderPlan(ctx, W) {
      if (!plan) return;
      const y = {}; for (const k in PLAN) if (plan[k] > 0) y[k] = series.priceToCoordinate(plan[k]);
      if (y.entry != null && y.stop != null) { ctx.fillStyle = 'rgba(229,72,77,.08)'; ctx.fillRect(0, Math.min(y.entry, y.stop), W, Math.abs(y.entry - y.stop)); }
      if (y.entry != null && y.target != null) { ctx.fillStyle = 'rgba(18,161,80,.08)'; ctx.fillRect(0, Math.min(y.entry, y.target), W, Math.abs(y.entry - y.target)); }
      for (const k in y) {
        if (y[k] == null) continue; const [nm, c] = PLAN[k];
        ctx.strokeStyle = c; ctx.lineWidth = pdrag && pdrag.k === k ? 2.4 : 1.6; ctx.setLineDash([6, 4]); seg(ctx, 0, y[k], W, y[k]); ctx.setLineDash([]);
        const ch = k !== 'entry' && plan.entry > 0 ? ' (' + ((plan[k] / plan.entry - 1) * 100 >= 0 ? '+' : '') + ((plan[k] / plan.entry - 1) * 100).toFixed(1) + '%)' : '';
        label(ctx, nm + ' ' + fmtP(plan[k]) + ch, 8, y[k], '#fff', c, 'left');
      }
    }
    function render(ctx, W, H) {
      renderPlan(ctx, W);
      const all = list.concat(draft ? [draft] : [], temp ? [temp] : []);
      for (const dw of all) {
        const g = geom(dw); if (g.some(([x, y]) => x == null || y == null)) continue;
        const on = sel === dw.id || dw === draft, c = dw.color || COLORS[0];
        ctx.strokeStyle = c; ctx.lineWidth = on ? 2.2 : 1.6; ctx.setLineDash([]);
        const [[x1, y1], [x2, y2] = [x1, y1]] = g;
        if (dw.type === 'trend') seg(ctx, x1, y1, x2, y2);
        else if (dw.type === 'ray') { const dx = x2 - x1, dy = y2 - y1; if (!dx && !dy) seg(ctx, x1, y1, x2, y2); else { const k = dx ? ((dx > 0 ? W : 0) - x1) / dx : (dy > 0 ? H - y1 : -y1) / dy; seg(ctx, x1, y1, x1 + dx * Math.max(k, 1), y1 + dy * Math.max(k, 1)); } }
        else if (dw.type === 'hline') { seg(ctx, 0, y1, W, y1); }
        else if (dw.type === 'rect') { ctx.fillStyle = rgba(c, 0.13); ctx.fillRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1)); ctx.strokeRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1)); }
        else if (dw.type === 'fib') {
          const a = dw.pts[0].p, b = dw.pts[1].p, l = Math.min(x1, x2), r = Math.max(x1, x2, l + 40);
          FIB.forEach((v, i) => { const pr = b + (a - b) * v, y = series.priceToCoordinate(pr); if (y == null) return;
            if (i) { const py = series.priceToCoordinate(b + (a - b) * FIB[i - 1]); ctx.fillStyle = rgba(c, i % 2 ? 0.07 : 0.12); ctx.fillRect(l, Math.min(y, py), r - l, Math.abs(y - py)); }
            ctx.strokeStyle = c; ctx.lineWidth = v === 0.5 || v === 0.618 ? 1.6 : 1; seg(ctx, l, y, r, y);
            ctx.font = '600 11.5px "IBM Plex Sans", system-ui, sans-serif'; ctx.fillStyle = c; ctx.textBaseline = 'bottom'; ctx.fillText(v + ' (' + fmtP(pr) + ')', l + 3, y - 2); });
          ctx.setLineDash([4, 4]); ctx.lineWidth = 1; seg(ctx, x1, y1, x2, y2); ctx.setLineDash([]);
        }
        else if (dw.type === 'text') { label(ctx, dw.text || 'Note', x1, y1, '#fff', c, 'left'); }
        else if (dw.type === 'avwap') {
          const v = avw(dw); ctx.lineWidth = on ? 2.6 : 2; ctx.beginPath(); let st = false, lx = null, ly = null;
          for (const [i, p] of v) { const x = ts.logicalToCoordinate(i), y = series.priceToCoordinate(p); if (x == null || y == null) continue; st ? ctx.lineTo(x, y) : (ctx.moveTo(x, y), (st = true)); lx = x; ly = y; }
          ctx.stroke();
          ctx.beginPath(); ctx.arc(x1, y1, 3.5, 0, 7); ctx.fillStyle = c; ctx.fill();
          // name tag beside the anchor (the latest value is on the price axis)
          if (v.length) label(ctx, 'AVWAP', x1 + 8, y1 + 16, '#fff', c, 'left');
        }
        else if (dw.type === 'path') { ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.lineWidth = on ? 3 : 2.4; ctx.beginPath(); g.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); ctx.lineCap = 'butt'; }
        else if (dw.type === 'measure') {
          const a = dw.pts[0].p, b = dw.pts[1].p, up = b >= a, mc = up ? '#12a150' : '#e5484d', bars = Math.round(lgOf(dw.pts[1]) - lgOf(dw.pts[0]));
          ctx.fillStyle = rgba(mc, 0.14); ctx.fillRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
          ctx.strokeStyle = mc; ctx.lineWidth = 1.4; seg(ctx, (x1 + x2) / 2, y1, (x1 + x2) / 2, y2);
          const pc = a ? (b / a - 1) * 100 : 0;
          label(ctx, (pc >= 0 ? '+' : '') + pc.toFixed(2) + '%  ' + (b - a >= 0 ? '+' : '−') + (window.RD_CCY ?? '$') + fmtP(Math.abs(b - a)) + '  ' + Math.abs(bars) + ' trading days', (x1 + x2) / 2, up ? Math.min(y1, y2) - 14 : Math.max(y1, y2) + 14, '#fff', mc, 'center');
        }
        if (dw.alert && ALERTABLE.includes(dw.type)) { ctx.fillStyle = c; if (dw.type === 'hline') bell(ctx, W - 24, y1 - 11); else if (dw.type === 'rect') bell(ctx, Math.max(x1, x2) - 18, Math.min(y1, y2) + 11); else bell(ctx, x2 + 6, y2 - 10); }
        if (on && dw.type !== 'measure' && dw.type !== 'path') { for (const [x, y] of dw.type === 'hline' ? [[Math.min(W - 30, Math.max(30, x1)), y1]] : g) { ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = c; ctx.stroke(); } }
      }
    }
    const prim = {
      attached(p) { req = p.requestUpdate; },
      detached() { req = () => {}; },
      updateAllViews() {},
      paneViews() { return [{ zOrder: () => 'top', renderer: () => ({ draw(t) { t.useMediaCoordinateSpace(({ context, mediaSize }) => render(context, mediaSize.width, mediaSize.height)); } }) }]; },
      priceAxisViews() {
        const pv = plan ? Object.keys(PLAN).filter((k) => plan[k] > 0).map((k) => ({ coordinate: () => series.priceToCoordinate(plan[k]) ?? -100, text: () => fmtP(plan[k]), textColor: () => '#fff', backColor: () => PLAN[k][1], visible: () => true, tickVisible: () => true })) : [];
        const av = list.filter((x) => x.type === 'avwap').map((x) => { const v = avw(x), p = v.length ? v[v.length - 1][1] : null; return { coordinate: () => (p == null ? -100 : series.priceToCoordinate(p) ?? -100), text: () => (p == null ? '' : fmtP(p)), textColor: () => '#fff', backColor: () => x.color || COLORS[0], visible: () => p != null, tickVisible: () => true }; });
        return pv.concat(av, list.filter((x) => x.type === 'hline' || (x.id === sel && x.type !== 'text' && x.type !== 'avwap')).flatMap((x) => (x.type === 'hline' ? x.pts.slice(0, 1) : x.pts).map((a) => ({
          coordinate: () => series.priceToCoordinate(a.p) ?? -100, text: () => fmtP(a.p), textColor: () => '#fff', backColor: () => x.color || COLORS[0], visible: () => true, tickVisible: () => true }))));
      }
    };
    series.attachPrimitive(prim);
    const redraw = () => req();

    // ---- hit testing (pixels)
    function dSeg(px, py, x1, y1, x2, y2) { const dx = x2 - x1, dy = y2 - y1, L = dx * dx + dy * dy; let t = L ? ((px - x1) * dx + (py - y1) * dy) / L : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(px - x1 - t * dx, py - y1 - t * dy); }
    let tol = 8;
    function hit(px, py, kind) { tol = kind && kind !== 'mouse' ? 14 : 8; return hit1(px, py, false) || hit1(px, py, true); }
    function hit1(px, py, areas) {
      for (let i = list.length - 1; i >= 0; i--) {
        const dw = list[i], g = geom(dw); if (g.some(([x, y]) => x == null || y == null)) continue;
        const [[x1, y1], [x2, y2] = [x1, y1]] = g;
        if (!areas && dw.id === sel && dw.type !== 'hline' && dw.type !== 'path') for (let k = 0; k < g.length; k++) if (Math.hypot(px - g[k][0], py - g[k][1]) < 12) return { dw, h: k };
        let d = 99;
        if (dw.type === 'trend') d = dSeg(px, py, x1, y1, x2, y2);
        else if (dw.type === 'ray') { const k = 5000; d = dSeg(px, py, x1, y1, x1 + (x2 - x1) * k, y1 + (y2 - y1) * k); }
        else if (dw.type === 'hline') d = Math.abs(py - y1);
        else if (dw.type === 'path') { for (let k = 1; k < g.length; k++) d = Math.min(d, dSeg(px, py, g[k - 1][0], g[k - 1][1], g[k][0], g[k][1])); }
        else if (dw.type === 'text') { if (px >= x1 - 4 && px <= x1 + 8 + 7.5 * (dw.text || 'Note').length && Math.abs(py - y1) < 13) d = 0; }
        else if (dw.type === 'avwap') { let q = null; for (const [i, p] of avw(dw)) { const x = ts.logicalToCoordinate(i), y = series.priceToCoordinate(p); if (x == null || y == null) continue; if (q) d = Math.min(d, dSeg(px, py, q[0], q[1], x, y)); q = [x, y]; } }
        else if (!areas) { /* areas are tested in the second pass */ }
        else if (dw.type === 'rect' || dw.type === 'fib') { const l = Math.min(x1, x2), r = Math.max(x1, x2, dw.type === 'fib' ? l + 40 : 0), t = Math.min(y1, y2), b = Math.max(y1, y2); if (px >= l - 6 && px <= r + 6 && py >= t - 6 && py <= b + 6) d = 0; }
        if (d < tol) return { dw, h: -1 };
      }
      return null;
    }

    // ---- pointer handling
    const layer = document.createElement('div');
    layer.className = 'rd-dlayer'; layer.setAttribute('aria-hidden', 'true');
    container.style.position = 'relative'; container.appendChild(layer);
    const loc = (e) => { const r = container.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const inPane = (x, y) => x >= 0 && x <= ts.width() && y >= 0 && y <= (chart.panes()[0]?.getHeight() || 1e9);
    function finish() {
      const dw = draft; draft = null; layer.style.cursor = '';
      if (dw.type === 'measure') temp = dw; else { snap(); delete dw.draft; list.push(dw); sel = dw.id; save(); }
      setTool('cursor'); redraw();
    }
    let downAt = null;
    layer.addEventListener('pointerdown', (e) => {
      e.preventDefault(); const [x, y] = loc(e); if (!inPane(x, y)) return;
      const a = at(x, y, tool === 'measure'); if (!a) return;
      if (!draft) {
        temp = null;
        if (tool === 'hline') { snap(); const dw = { id: Date.now().toString(36), type: 'hline', pts: [a], color }; list.push(dw); sel = dw.id; save(); setTool('cursor'); redraw(); return; }
        if (tool === 'avwap') { snap(); const dw = { id: Date.now().toString(36), type: 'avwap', pts: [a], color }; avwFix(dw); list.push(dw); sel = dw.id; save(); setTool('cursor'); setStatus('Anchored VWAP: the average price paid by everyone who bought since ' + dw.pts[0].t + '. Price above it means most of them are in profit.'); redraw(); return; }
        if (tool === 'text') { const tx = (prompt('Note text', '') || '').trim().slice(0, 80); if (tx) { snap(); const dw = { id: Date.now().toString(36), type: 'text', pts: [a], color, text: tx }; list.push(dw); sel = dw.id; save(); } setTool('cursor'); redraw(); return; }
        if (tool === 'brush') { stroke = { id: Date.now().toString(36), type: 'path', pts: [at(x, y, true)], color, last: [x, y], pid: e.pointerId, keep: true }; draft = stroke; try { layer.setPointerCapture(e.pointerId); } catch {} redraw(); return; }
        draft = { id: Date.now().toString(36), type: tool, pts: [a, a], color }; downAt = [x, y]; try { layer.setPointerCapture(e.pointerId); } catch {}
      } else { draft.pts[1] = a; finish(); }
      redraw();
    });
    layer.addEventListener('pointermove', (e) => { if (stroke) return strokeMove(e); if (!draft) return; const [x, y] = loc(e); const a = at(x, y, tool === 'measure'); if (a) { draft.pts[1] = a; redraw(); } });
    layer.addEventListener('pointerup', (e) => { if (stroke) return strokeEnd(e); if (!draft || !downAt) return; const [x, y] = loc(e); const moved = Math.hypot(x - downAt[0], y - downAt[1]) > 6; downAt = null; if (moved) finish(); else setStatus(tool === 'measure' ? 'Now tap the end point.' : 'Now tap the second point.'); });

    // freehand strokes (brush tool, or Apple Pencil in select mode)
    let stroke = null, penDraw = true; try { penDraw = localStorage.getItem('rd-pen-draw') !== '0'; } catch {}
    function strokeMove(e) {
      if (!stroke || e.pointerId !== stroke.pid) return;
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      for (const ev of evs.length ? evs : [e]) { const [x, y] = loc(ev); if (Math.hypot(x - stroke.last[0], y - stroke.last[1]) < 2.5) continue; const a = at(x, y, true); if (a) { stroke.pts.push(a); stroke.last = [x, y]; } }
      if (stroke.pts.length > 1500) stroke.pts = stroke.pts.filter((_, i) => i % 2 === 0);
      redraw();
    }
    function strokeEnd(e) {
      if (!stroke || (e && e.pointerId !== stroke.pid)) return;
      const dw = stroke; stroke = null; draft = null; chart.applyOptions({ handleScroll: true, handleScale: true });
      if (dw.pts.length > 1) { delete dw.last; delete dw.pid; delete dw.keep; snap(); list.push(dw); sel = null; save(); setStatus('Drawn. Tap a stroke to select, move or delete it.'); }
      if (tool === 'brush') { paintBar(); setStatus('Keep drawing, or pick the arrow to stop.'); }
      redraw();
    }
    // cursor mode: select and drag drawings; anything else goes to the chart (pan and zoom)
    const blockTouch = (e) => { if (drag || stroke || pdrag) e.preventDefault(); };
    container.addEventListener('touchmove', blockTouch, { passive: false });
    // Apple Pencil touches arrive as touches with touchType "stylus": stop them scrolling the page
    const stylusStart = (e) => { const t0 = e.changedTouches && e.changedTouches[0]; if (t0 && t0.touchType === 'stylus' && (stroke || drag)) e.preventDefault(); };
    container.addEventListener('touchstart', stylusStart, { passive: false });
    const onDown = (e) => {
      if (tool !== 'cursor' || e.button > 0) return;
      const [x, y] = loc(e); if (!inPane(x, y)) return;
      if (plan) for (const k in PLAN) { const yy = plan[k] > 0 ? series.priceToCoordinate(plan[k]) : null; if (yy != null && Math.abs(yy - y) < 9) {
        e.preventDefault(); e.stopPropagation(); pdrag = { k }; chart.applyOptions({ handleScroll: false, handleScale: false }); redraw(); return; } }
      if (stroke && e.pointerId !== stroke.pid) { e.preventDefault(); e.stopPropagation(); return; } // palm while drawing
      const h = hit(x, y, e.pointerType);
      if (temp) { temp = null; redraw(); }
      if (!h && e.pointerType === 'pen' && penDraw) { // Pencil draws; fingers keep panning
        e.preventDefault(); e.stopPropagation(); sel = null;
        chart.applyOptions({ handleScroll: false, handleScale: false });
        stroke = { id: Date.now().toString(36), type: 'path', pts: [at(x, y, true)], color, last: [x, y], pid: e.pointerId }; draft = stroke; paintBar(); redraw(); return;
      }
      if (!h) { if (sel) { sel = null; paintBar(); redraw(); } return; }
      e.preventDefault(); e.stopPropagation();
      sel = h.dw.id; paintBar();
      const lg0 = ts.coordinateToLogical(x), p0 = series.coordinateToPrice(y);
      drag = { dw: h.dw, h: h.h, lg0, p0, orig: JSON.parse(JSON.stringify(h.dw.pts)), moved: false };
      chart.applyOptions({ handleScroll: false, handleScale: false });
      redraw();
    };
    const onMove = (e) => {
      if (stroke && !stroke.keep) return strokeMove(e);
      if (pdrag) { const [, y] = loc(e); const p = series.coordinateToPrice(y); if (p > 0) { plan = { ...plan, [pdrag.k]: +p.toFixed(p >= 1 ? 2 : 4) }; pdrag.moved = true; redraw(); o.onPlan && o.onPlan(plan, false); } return; }
      if (!drag) return; const [x, y] = loc(e); const dw = drag.dw;
      if (!drag.moved) { snap(); drag.moved = true; }
      if (drag.h >= 0) { const a = at(x, y); if (a) dw.pts[drag.h] = a; }
      else { const lg = ts.coordinateToLogical(x), p = series.coordinateToPrice(y); if (lg == null || p == null) return; const dl = dw.type === 'hline' ? 0 : Math.round(lg - drag.lg0), dp = p - drag.p0; dw.pts = drag.orig.map((a) => { const b = anc(lgOf(a) + dl, a.p + dp); return b; }); }
      avwFix(dw);
      redraw();
    };
    const onUp = (e) => { if (stroke && !stroke.keep) return strokeEnd(e); if (pdrag) { const m = pdrag.moved; pdrag = null; chart.applyOptions({ handleScroll: true, handleScale: true }); redraw(); if (m && o.onPlan) o.onPlan(plan, true); return; } if (!drag) return; const m = drag.moved; drag = null; chart.applyOptions({ handleScroll: true, handleScale: true }); if (m) save(); };
    container.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    const onDbl = (e) => { if (tool !== 'cursor') return; const [x, y] = loc(e); const h = hit(x, y); if (h && h.dw.type === 'text') { const tx = (prompt('Edit note', h.dw.text) || '').trim().slice(0, 80); if (tx) { snap(); h.dw.text = tx; save(); redraw(); } } };
    container.addEventListener('dblclick', onDbl);
    const onKey = (e) => {
      if (!document.body.contains(container) || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '') || document.querySelector('dialog[open]')) return;
      if (e.key === 'Escape') { if (draft || tool !== 'cursor') { draft = null; setTool('cursor'); } else if (sel || temp) { sel = null; temp = null; paintBar(); } redraw(); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { e.preventDefault(); delSel(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && undo.length) { e.preventDefault(); doUndo(); }
    };
    document.addEventListener('keydown', onKey);
    function delSel() { if (!sel) return; snap(); list = list.filter((x) => x.id !== sel); sel = null; save(); redraw(); }
    function doUndo() { if (!undo.length) return; list = JSON.parse(undo.pop()); sel = null; save(); redraw(); }

    // ---- toolbar
    toolbar.innerHTML = '<div class="dt-row"><div class="dt-g" role="group" aria-label="Drawing tools">' + TOOLS.map(([k, t]) => '<button type="button" class="dt" data-tool="' + k + '" title="' + t + '" aria-label="' + t + '">' + svg(k) + '</button>').join('') + '</div>' +
      '<div class="dt-g" role="group" aria-label="Colour">' + COLORS.map((c) => '<button type="button" class="dt sw" data-col="' + c + '" title="Colour" aria-label="Colour ' + c + '"><i style="background:' + c + '"></i></button>').join('') + '</div>' +
      '<div class="dt-g"><button type="button" class="dt" data-dact="pen" title="Apple Pencil draws freehand lines directly; fingers still move and zoom the chart" aria-label="Apple Pencil draws">' + svg('pen') + '</button><button type="button" class="dt" data-dact="magnet" title="Magnet: snap points to the candle open, high, low or close" aria-label="Magnet">' + svg('magnet') + '</button>' +
      '<button type="button" class="dt" data-dact="alert" title="Alert: get notified when the price crosses the selected line or zone" aria-label="Alert on the selected drawing">' + svg('bell') + '</button>' +
      '<button type="button" class="dt" data-dact="undo" title="Undo (Ctrl+Z)" aria-label="Undo">' + svg('undo') + '</button>' +
      '<button type="button" class="dt" data-dact="del" title="Delete the selected drawing (Delete key)" aria-label="Delete selected drawing">' + svg('del') + '</button>' +
      '<button type="button" class="dt" data-dact="clear" title="Remove all drawings on this stock" aria-label="Remove all drawings">' + svg('clear') + '</button></div></div>' +
      '<span class="dt-s" aria-live="polite"></span>';
    const status = toolbar.querySelector('.dt-s');
    function setStatus(s) { status.textContent = s; }
    function paintBar() {
      toolbar.querySelectorAll('[data-tool]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tool === tool));
      const sc = sel && list.find((x) => x.id === sel);
      toolbar.querySelectorAll('[data-col]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.col === (sc ? sc.color : color)));
      toolbar.querySelector('[data-dact=magnet]').setAttribute('aria-pressed', magnet);
      toolbar.querySelector('[data-dact=pen]').setAttribute('aria-pressed', penDraw);
      toolbar.querySelector('[data-dact=undo]').disabled = !undo.length;
      const ab = toolbar.querySelector('[data-dact=alert]'); ab.disabled = !(sc && ALERTABLE.includes(sc.type)); ab.setAttribute('aria-pressed', !!(sc && sc.alert));
      toolbar.querySelector('[data-dact=del]').disabled = !sel;
      toolbar.querySelector('[data-dact=clear]').disabled = !list.length;
      if (tool === 'cursor') setStatus(sc && sc.alert ? (RDA && RDA.signedIn ? 'Alert on: you get a notification when the price crosses this ' + (sc.type === 'rect' ? 'zone' : 'line') + ' (checked every 5 minutes in US market hours).' : 'Alert saved. Sign in (top of the page) to get it as a notification.') : sel ? 'Selected: drag to move, drag a dot to reshape, tap the bell for an alert, or delete it.' : list.length ? list.length + ' drawing' + (list.length === 1 ? '' : 's') + (RDA && RDA.signedIn ? ', synced to your account.' : ', saved in this browser. Sign in to keep them on every device.') : 'Pick a tool to draw on the chart.');
    }
    function setTool(t) {
      tool = t; draft = null; layer.classList.toggle('on', t !== 'cursor');
      if (t !== 'cursor') { sel = null; setStatus({ trend: 'Drag on the chart, or tap the start and end points.', ray: 'Drag on the chart, or tap two points.', brush: 'Draw freely. With Apple Pencil you can also draw without choosing this tool.', hline: 'Tap the price level.', rect: 'Drag over the zone, or tap two corners.', fib: 'Drag from the swing low to the swing high, or the other way.', avwap: 'Tap the candle to start from: an earnings day, a big high or a low.', text: 'Tap where the note goes.', measure: 'Drag between two points to measure.' }[t]); }
      paintBar(); redraw();
    }
    const onBar = (e) => {
      const b = e.target.closest('button'); if (!b || !toolbar.contains(b)) return;
      if (b.dataset.tool) setTool(b.dataset.tool === tool && tool !== 'cursor' ? 'cursor' : b.dataset.tool);
      else if (b.dataset.col) { color = b.dataset.col; try { localStorage.setItem('rd-draw-color', color); } catch {} const sc = sel && list.find((x) => x.id === sel); if (sc) { snap(); sc.color = color; save(); redraw(); } paintBar(); }
      else if (b.dataset.dact === 'pen') { penDraw = !penDraw; try { localStorage.setItem('rd-pen-draw', penDraw ? '1' : '0'); } catch {} paintBar(); setStatus(penDraw ? 'Apple Pencil now draws freehand on the chart; use a finger to move and zoom.' : 'Apple Pencil now works like a finger.'); return; }
      else if (b.dataset.dact === 'magnet') { magnet = !magnet; try { localStorage.setItem('rd-draw-magnet', magnet ? '1' : '0'); } catch {} paintBar(); }
      else if (b.dataset.dact === 'alert') { const sc = sel && list.find((x) => x.id === sel); if (sc && ALERTABLE.includes(sc.type)) { snap(); sc.alert = !sc.alert; save(); redraw(); } }
      else if (b.dataset.dact === 'undo') doUndo();
      else if (b.dataset.dact === 'del') delSel();
      else if (b.dataset.dact === 'clear') { if (confirm('Remove all ' + list.length + ' drawings on this stock?')) { snap(); list = []; sel = null; save(); redraw(); } }
    };
    toolbar.addEventListener('click', onBar);
    try { color = localStorage.getItem('rd-draw-color') || color; magnet = localStorage.getItem('rd-draw-magnet') !== '0'; } catch {}
    setTool('cursor');
    if (list.some((d) => !d.ref)) { stamp(); keep(); }
    if (RDA) { RDA.on(onSync); adopt(); }

    return {
      setPlan(p) { plan = p && (p.entry > 0 || p.stop > 0 || p.target > 0) ? { ...p } : null; redraw(); },
      // live bars after the saved prices (today's candle): anchored VWAP lines follow them
      live(bars) { const last = D[n - 1]; extra = (bars || []).filter((b) => b && b.date > last && b.close != null).sort((a, b) => (a.date < b.date ? -1 : 1)); redraw(); },
      destroy() {
        document.removeEventListener('keydown', onKey); window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', onUp);
        toolbar.removeEventListener('click', onBar); container.removeEventListener('pointerdown', onDown, true); container.removeEventListener('touchmove', blockTouch); container.removeEventListener('touchstart', stylusStart); container.removeEventListener('dblclick', onDbl);
        try { series.detachPrimitive(prim); } catch {} layer.remove(); if (RDA) RDA.off(onSync);
      },
      get drawings() { return list; }
    };
  }
  window.RDDraw = { attach };
})();
