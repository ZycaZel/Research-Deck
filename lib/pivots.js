/* Research Deck "Pivot levels": Fibonacci pivot points for the year, month and week, drawn on the chart,
   with support and resistance zones where levels from different timeframes cluster, and a card under the
   chart with performance over several periods and every level's distance from the price.
   Pivots come from the previous completed period: P = (high + low + close) / 3, and with range = high - low,
   R1/S1 = P +/- 0.382 x range, R2/S2 = P +/- 0.618 x range, R3/S3 = P +/- 1.0 x range.
   Usage: RDPiv.mount({ch, cs, p:{d,o,h,l,c}, after}) -> {update(p), destroy()} */
(function () {
  'use strict';
  const TF = {
    y: { name: 'Annual', short: 'Y', col: '#a78bfa', style: 0, width: 2 },
    m: { name: 'Monthly', short: 'M', col: '#fb923c', style: 2, width: 1 },
    w: { name: 'Weekly', short: 'W', col: '#38bdf8', style: 1, width: 1 },
  };
  const NAMES = ['R3', 'R2', 'R1', 'P', 'S1', 'S2', 'S3'], K = { R3: 1, R2: 0.618, R1: 0.382, P: 0, S1: -0.382, S2: -0.618, S3: -1 };
  const monday = (s) => { const x = new Date(s + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x.toISOString().slice(0, 10); };
  const key = { y: (s) => s.slice(0, 4), m: (s) => s.slice(0, 7), w: monday };
  const usd = (x) => (x == null ? '–' : (x < 0 ? '−$' : '$') + Math.abs(x).toFixed(Math.abs(x) >= 100 ? 2 : 2));
  const pc = (x) => (x == null ? '–' : (x >= 0 ? '+' : '−') + Math.abs(x * 100).toFixed(2) + '%');
  const fd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }); };

  function calc(p) {
    const n = p.c.length, last = p.d[n - 1], c = p.c[n - 1], out = { tf: {}, last, price: c };
    for (const t of ['y', 'm', 'w']) {
      const cur = key[t](last); let j = n - 1; while (j >= 0 && key[t](p.d[j]) === cur) j--;   // last bar of the previous period
      if (j < 0) continue;
      const prev = key[t](p.d[j]); let i = j; while (i > 0 && key[t](p.d[i - 1]) === prev) i--;
      let H = -Infinity, L = Infinity; for (let k = i; k <= j; k++) { H = Math.max(H, p.h[k]); L = Math.min(L, p.l[k]); }
      const C = p.c[j], P = (H + L + C) / 3, r = H - L;
      out.tf[t] = { from: p.d[i], to: p.d[j], cur, base: C, levels: NAMES.map((nm) => ({ nm, v: P + K[nm] * r })) };
    }
    // performance against earlier closes
    const closeBefore = (t) => { const cur = key[t](last); let j = n - 1; while (j >= 0 && key[t](p.d[j]) === cur) j--; return j >= 0 ? { v: p.c[j], d: p.d[j] } : null; };
    const rel = (b) => (b && b.v ? { ch: c / b.v - 1, ref: b.v, d: b.d } : null);
    out.perf = [
      ['From open', p.o[n - 1] ? { ch: c / p.o[n - 1] - 1, ref: p.o[n - 1], d: last, open: true } : null],
      ['Day', n > 1 ? rel({ v: p.c[n - 2], d: p.d[n - 2] }) : null],
      ['Week to date', rel(closeBefore('w'))],
      ['Month to date', rel(closeBefore('m'))],
      ['20 sessions', n > 20 ? rel({ v: p.c[n - 21], d: p.d[n - 21] }) : null],
      ['Year to date', rel(closeBefore('y'))],
    ];
    // zones: levels from at least two timeframes within 5% of each other; nearest above and below the price
    const all = []; for (const t in out.tf) for (const l of out.tf[t].levels) if (l.v > 0) all.push({ ...l, t });
    all.sort((a, b) => a.v - b.v);
    const groups = []; for (const l of all) { const g = groups[groups.length - 1]; if (g && (l.v - g[g.length - 1].v) / g[g.length - 1].v <= 0.05) g.push(l); else groups.push([l]); }
    const multi = groups.filter((g) => new Set(g.map((x) => x.t)).size >= 2).map((g) => ({ lo: g[0].v, hi: g[g.length - 1].v, items: g }));
    out.res = multi.find((g) => g.lo > c * 1.005) || null;
    out.sup = [...multi].reverse().find((g) => g.hi < c * 0.995) || null;
    out.at = multi.find((g) => c >= g.lo * 0.995 && c <= g.hi * 1.005) || null;   // the price is sitting on a cluster
    out.shown = all.filter((l) => l.v >= c * 0.45 && l.v <= c * 2.2);
    return out;
  }

  function prim(draw, z) { let ser = null, chart = null, req = () => {}; return { attached(a) { ser = a.series; chart = a.chart; req = a.requestUpdate; }, detached() {}, updateAllViews() {}, update() { req(); }, paneViews() { return [{ zOrder: () => z || 'bottom', renderer: () => ({ draw(t) { t.useMediaCoordinateSpace(({ context, mediaSize }) => draw(context, mediaSize, ser, chart)); } }) }]; } }; }

  function mount(o) {
    const { cs } = o; let p = o.p, S = calc(p), lines = [];
    // zones as shaded bands across the chart
    const P = prim((ctx, sz, ser) => {
      for (const [z, col, lab] of [[S.res, '251,146,60', 'Resistance zone'], [S.sup, '34,197,94', 'Support zone']]) {
        if (!z) continue; const y1 = ser.priceToCoordinate(z.hi), y2 = ser.priceToCoordinate(z.lo); if (y1 == null || y2 == null) continue;
        const top = Math.min(y1, y2) - 2, h = Math.max(4, Math.abs(y2 - y1) + 4);
        ctx.fillStyle = `rgba(${col},.13)`; ctx.fillRect(0, top, sz.width, h);
        ctx.font = '600 11px system-ui,-apple-system,sans-serif'; ctx.fillStyle = `rgba(${col},.95)`; ctx.textBaseline = 'bottom'; ctx.fillText(lab, 8, top - 2);
      }
    });
    // labels on top of the lines
    const PL = prim((ctx, sz, ser) => {
      // a small label at the right end of every pivot line (labels that would overlap are skipped)
      ctx.font = '600 10.5px system-ui,-apple-system,sans-serif'; ctx.textBaseline = 'middle'; const used = [];
      for (const l of [...S.shown].sort((a, b) => ({ y: 0, m: 1, w: 2 }[a.t] - { y: 0, m: 1, w: 2 }[b.t]))) {
        const y = ser.priceToCoordinate(l.v); if (y == null || y < 6 || y > sz.height - 6) continue;
        if (used.some((u) => Math.abs(u - y) < 11)) continue; used.push(y);
        const txt = TF[l.t].short + ' ' + l.nm + ' ' + l.v.toFixed(2), w = ctx.measureText(txt).width;
        ctx.fillStyle = 'rgba(15,18,26,.75)'; ctx.fillRect(sz.width - w - 10, y - 7, w + 6, 14);
        ctx.fillStyle = TF[l.t].col; ctx.fillText(txt, sz.width - w - 7, y);
      }
    }, 'top');
    cs.attachPrimitive(P); cs.attachPrimitive(PL);
    const draw = () => {
      for (const l of lines) try { cs.removePriceLine(l); } catch {}
      lines = [];
      for (const t of ['y', 'm', 'w']) {
        const f = S.tf[t]; if (!f) continue; const T = TF[t];
        for (const l of f.levels) {
          if (l.v <= 0 || l.v < S.price * 0.45 || l.v > S.price * 2.2) continue;   // keep the chart readable
          lines.push(cs.createPriceLine({ price: l.v, color: T.col, lineWidth: l.nm === 'P' ? T.width + 1 : T.width, lineStyle: T.style, axisLabelVisible: false, title: T.short + ' ' + l.nm }));
        }
      }
    };
    draw();
    const box = document.createElement('section'); box.className = 'pivbox'; box.setAttribute('aria-label', 'Pivot levels');
    if (o.after && o.after.parentNode) o.after.after(box);
    const paint = () => {
      const c = S.price;
      const card = ([k, x]) => x ? `<div class="pv-c"><span class="pv-k">${k}</span><b class="${x.ch >= 0 ? 'g' : 'r'}">${pc(x.ch)}</b><small>${x.open ? 'open' : 'vs'} ${usd(x.ref)}${x.open ? '' : ' · ' + fd(x.d)}</small></div>` : '';
      const zone = (z, kind) => z ? `<div class="pv-z ${kind}"><span class="pv-k">${kind === 'res' ? 'Resistance zone' : 'Support zone'}</span><b>${usd(z.lo)}${z.hi - z.lo > 0.005 ? '–' + usd(z.hi) : ''}</b><small>${z.items.map((x) => TF[x.t].name + ' ' + x.nm).join(' · ')}</small><em class="${kind === 'res' ? 'g' : 'r'}">${pc(z.lo / c - 1)}${z.hi - z.lo > 0.005 ? ' to ' + pc(z.hi / c - 1) : ''}</em></div>` : `<div class="pv-z ${kind}"><span class="pv-k">${kind === 'res' ? 'Resistance zone' : 'Support zone'}</span><small>No cluster of levels ${kind === 'res' ? 'above' : 'below'} the price.</small></div>`;
      const label = { y: (f) => f.cur, m: (f) => new Date(f.cur + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }), w: (f) => 'Week of ' + fd(f.cur) };
      const table = (t) => { const f = S.tf[t]; if (!f) return ''; const T = TF[t];
        return `<div class="pv-t"><h4 style="color:${T.col}">${T.name}</h4><small>${label[t](f)} · from ${fd(f.from)} to ${fd(f.to)}</small><table><thead><tr><th>Level</th><th class="num">Price</th><th class="num">Away</th></tr></thead><tbody>${f.levels.map((l) => `<tr${l.nm === 'P' ? ' class="pv-p"' : ''}><td>${l.nm}</td><td class="num">${usd(l.v)}${l.v < 0 ? '*' : ''}</td><td class="num ${l.v >= c ? 'g' : 'r'}">${l.v > 0 ? pc(l.v / c - 1) : '–'}</td></tr>`).join('')}</tbody></table></div>`; };
      box.innerHTML = `<h3>Pivot levels</h3><p class="muted">Price ${usd(c)} (${fd(S.last)}). Fibonacci pivots from the previous completed year, month and week; zones are where levels from two or more timeframes sit within 5% of each other.</p>
        <div class="pv-cards">${S.perf.map(card).join('')}</div>
        <div class="pv-zones">${S.at ? `<div class="pv-z at"><span class="pv-k">Price is at a zone</span><b>${usd(S.at.lo)}–${usd(S.at.hi)}</b><small>${S.at.items.map((x) => TF[x.t].name + ' ' + x.nm).join(' · ')}</small><em>Levels from several timeframes meet here: a close above or below it is often watched.</em></div>` : ''}${zone(S.res, 'res')}${zone(S.sup, 'sup')}</div>
        <div class="pv-tables">${['y', 'm', 'w'].map(table).join('')}</div>
        <p class="muted">Lines on the chart: <span style="color:${TF.y.col}">━ Annual</span> · <span style="color:${TF.m.col}">╍ Monthly</span> · <span style="color:${TF.w.col}">┈ Weekly</span>. * A negative value from the formula, not a real price. Pivot levels are reference points many traders watch, not predictions or recommendations.</p>`;
    };
    paint();
    return {
      update(np) { p = np; const old = JSON.stringify(Object.values(S.tf).map((f) => f.levels.map((l) => l.v))); S = calc(p); if (JSON.stringify(Object.values(S.tf).map((f) => f.levels.map((l) => l.v))) !== old) draw(); paint(); try { P.update(); PL.update(); } catch {} },
      destroy() { for (const l of lines) try { cs.removePriceLine(l); } catch {} try { cs.detachPrimitive(P); cs.detachPrimitive(PL); } catch {} box.remove(); },
    };
  }
  window.RDPiv = { mount, calc };
})();
