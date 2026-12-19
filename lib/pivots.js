/* Research Deck "Pivot levels": Fibonacci pivot points for the year, month and week. A panel under the chart
   shows performance over several periods, an "areas of interest" chart (recent closes, pivot lines, the
   nearest resistance and support zones with dashed arrows and % distance) and every level in three tables;
   the candle chart itself only gets the two zones as faint bands.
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
  const usd = (x) => { const c = window.RD_CCY || '$'; return x == null ? '–' : (x < 0 ? '−' + c : c) + Math.abs(x).toFixed(2); };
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
    out.all = all;
    out.hist = p.d.slice(-24).map((d, k) => ({ d, c: p.c[n - Math.min(24, n) + k] }));
    return out;
  }

  function prim(draw, z) { let ser = null, chart = null, req = () => {}; return { attached(a) { ser = a.series; chart = a.chart; req = a.requestUpdate; }, detached() {}, updateAllViews() {}, update() { req(); }, paneViews() { return [{ zOrder: () => z || 'bottom', renderer: () => ({ draw(t) { t.useMediaCoordinateSpace(({ context, mediaSize }) => draw(context, mediaSize, ser, chart)); } }) }]; } }; }

  // "Areas of interest" panel: recent closes, pivot lines with labels, and target boxes with dashed arrows
  function targets(S) {
    const c = S.price, all = S.all, out = [];
    const lvlTxt = (g) => g.items.map((x) => TF[x.t].name + ' ' + x.nm).join(' · ');
    if (S.res) out.push({ kind: 'res', title: 'Resistance zone', lo: S.res.lo, hi: S.res.hi, sub: lvlTxt(S.res), col: '#fbbf24', pri: 1 });
    else { const a = all.find((l) => l.v > c * 1.005); if (a) out.push({ kind: 'res', title: TF[a.t].name + ' ' + a.nm, lo: a.v, hi: a.v, sub: 'Next level above', col: '#fbbf24', pri: 1 }); }
    if (S.at) out.push({ kind: 'at', title: 'Price at zone', lo: S.at.lo, hi: S.at.hi, sub: lvlTxt(S.at), col: '#38bdf8', pri: 3 });
    let floor = c;
    if (S.sup) { out.push({ kind: 'sup', title: 'Support zone', lo: S.sup.lo, hi: S.sup.hi, sub: lvlTxt(S.sup), col: '#34d399', pri: 2 }); floor = S.sup.lo; }
    let k = 0, lastV = floor;
    for (const l of [...all].reverse()) {
      if (k >= 2) break;
      if (l.v < floor * 0.995 && l.v < lastV * 0.97 && l.v > c * 0.3) { out.push({ kind: 'low', title: TF[l.t].name + ' ' + l.nm, lo: l.v, hi: l.v, sub: '', col: '#7dd3fc', pri: 4 + k }); lastV = l.v; k++; }
    }
    return out.sort((a, b) => a.pri - b.pri).slice(0, 4).sort((a, b) => b.hi - a.hi);
  }

  function chartSVG(S, W) {
    const narrow = W < 620, H = Math.max(narrow ? 420 : 440, 40 + targets(S).length * ((narrow ? 70 : 54) + 6) + 30), x0 = 44, top = 34, bot = 24, PW = W - x0;
    const xh = x0 + PW * (narrow ? 0.46 : 0.50), xf = xh + PW * (narrow ? 0.07 : 0.12), bx = xf + 10, bw = W - bx - 4;
    const T = targets(S), hist = S.hist, c = S.price;
    const vals = hist.map((h) => h.c).concat(T.flatMap((t) => [t.lo, t.hi]));
    let lo = Math.min(...vals), hi = Math.max(...vals); const pad = (hi - lo) * 0.08 || c * 0.05; lo -= pad; hi += pad;
    const Y = (v) => top + (1 - (v - lo) / (hi - lo)) * (H - top - bot);
    const X = (i) => x0 + 6 + (i / Math.max(1, hist.length - 1)) * (xh - x0 - 6);
    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    let s = `<svg class="pv-svg" width="${W}" height="__H__" viewBox="0 0 ${W} __H__" role="img" aria-label="Areas of interest chart">`, Hout = H;
    s += `<text x="10" y="18" class="pv-h">AREAS OF INTEREST</text><text x="${W - 6}" y="18" text-anchor="end" class="pv-d">% distance from ${usd(c)}</text>`;
    // price grid
    const step = [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 25, 50, 100].find((st) => (hi - lo) / st <= 6) || 100;
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) { const y = Y(v); s += `<line x1="${x0}" x2="${xf}" y1="${y}" y2="${y}" class="pv-grid"/><text x="${x0 - 6}" y="${y + 4}" text-anchor="end" class="pv-ax">$${v.toFixed(step < 1 ? 2 : 0)}</text>`; }
    // future band
    s += `<rect x="${xh}" y="${top}" width="${xf - xh}" height="${H - top - bot}" class="pv-fut"/>`;
    // pivot lines (all levels inside the visible range) with labels on the left, spread so they do not overlap
    const lines = S.all.filter((l) => l.v >= lo && l.v <= hi).sort((a, b) => b.v - a.v), used = [];
    for (const l of lines) {
      const y = Y(l.v), T0 = TF[l.t];
      s += `<line x1="${x0}" x2="${xf}" y1="${y}" y2="${y}" stroke="${T0.col}" stroke-width="${l.t === 'y' ? 1.6 : 1.2}" ${l.t === 'y' ? '' : `stroke-dasharray="${l.t === 'm' ? '6 4' : '3 3'}"`} opacity=".85"/>`;
      const txt = `${narrow ? T0.short : T0.name} ${l.nm} ${usd(l.v)}`, tw = txt.length * 6.3 + 12;
      let lx = null; for (const cand of [x0 + 10, x0 + 10 + (xh - x0) * 0.45, xh + 4]) { if (!used.some((u) => Math.abs(u.y - y) < 17 && Math.abs(u.x - cand) < tw)) { lx = cand; break; } }
      if (lx == null || lx + tw > xf + 40) continue;
      used.push({ x: lx, y });
      s += `<rect x="${lx}" y="${y - 9}" width="${tw}" height="18" rx="4" class="pv-pill" stroke="${T0.col}"/><text x="${lx + 6}" y="${y + 4}" class="pv-pt" fill="${T0.col}">${esc(txt)}</text>`;
    }
    // price line
    s += `<polyline points="${hist.map((h, i) => X(i).toFixed(1) + ',' + Y(h.c).toFixed(1)).join(' ')}" class="pv-line"/>`;
    const px = X(hist.length - 1), py = Y(c);
    // target boxes on the right, spread vertically, with dashed arrows from today's price
    const bh = narrow ? 70 : 54; let boxes = T.map((t) => ({ ...t, y: Y((t.lo + t.hi) / 2) - bh / 2 }));
    for (let i = 1; i < boxes.length; i++) boxes[i].y = Math.max(boxes[i].y, boxes[i - 1].y + bh + 6);
    const overflow = boxes.length ? boxes[boxes.length - 1].y + bh - (H - bot) : 0; if (overflow > 0) boxes.forEach((b) => (b.y -= overflow));
    for (let i = boxes.length - 2; i >= 0; i--) boxes[i].y = Math.min(boxes[i].y, boxes[i + 1].y - bh - 6);
    if (boxes.length && boxes[0].y < 28) { const sh = 28 - boxes[0].y; boxes.forEach((b) => (b.y += sh)); }   // never cover the header
    for (const b of boxes) Hout = Math.max(Hout, b.y + bh + 6);   // grow the panel so no box is cut off
    for (const b of boxes) {
      const ty = Y((b.lo + b.hi) / 2), ax = bx - 6, ay = Math.min(Math.max(ty, b.y + 8), b.y + bh - 8);
      s += `<line x1="${px}" y1="${py}" x2="${ax}" y2="${ay}" stroke="${b.col}" stroke-width="1.6" stroke-dasharray="5 4"/>`;
      const ang = Math.atan2(ay - py, ax - px), hx = ax, hy = ay;
      s += `<polygon points="${hx},${hy} ${hx - 9 * Math.cos(ang - 0.4)},${hy - 9 * Math.sin(ang - 0.4)} ${hx - 9 * Math.cos(ang + 0.4)},${hy - 9 * Math.sin(ang + 0.4)}" fill="${b.col}"/>`;
      if (b.hi > b.lo) s += `<rect x="${xh}" y="${Y(b.hi)}" width="${xf - xh}" height="${Math.max(2, Y(b.lo) - Y(b.hi))}" fill="${b.col}" opacity=".16"/>`;
      const d1 = b.lo / c - 1, d2 = b.hi / c - 1, f1 = (x) => (narrow ? (x >= 0 ? '+' : '−') + Math.abs(x * 100).toFixed(1) + '%' : pc(x));
      const dist = Math.abs(d2 - d1) < 0.0005 ? f1(d1) : f1(Math.min(d1, d2)) + ' to ' + f1(Math.max(d1, d2));
      const price = b.hi - b.lo > 0.005 ? usd(b.lo) + '–' + usd(b.hi) : usd(b.lo);
      s += `<g><rect x="${bx}" y="${b.y}" width="${bw}" height="${bh}" rx="6" class="pv-box" stroke="${b.col}"/>`;
      s += `<text x="${bx + 8}" y="${b.y + 14}" class="pv-bt" fill="${b.col}">${esc(b.title.toUpperCase())}</text>`;
      if (narrow) {
        s += `<text x="${bx + 8}" y="${b.y + 30}" class="pv-bp">${esc(price)}</text><text x="${bx + 8}" y="${b.y + 46}" class="pv-bd">${esc(dist)}</text>`;
        if (b.sub) s += `<text x="${bx + 8}" y="${b.y + 61}" class="pv-bs">${esc(b.sub.length > 28 ? b.sub.slice(0, 27) + '…' : b.sub)}</text>`;
      } else {
        s += `<text x="${bx + 8}" y="${b.y + 31}" class="pv-bp">${esc(price)}</text><text x="${bx + bw - 8}" y="${b.y + 31}" text-anchor="end" class="pv-bd">${esc(dist)}</text>`;
        if (b.sub) s += `<text x="${bx + 8}" y="${b.y + 46}" class="pv-bs">${esc(b.sub.length > 44 ? b.sub.slice(0, 43) + '…' : b.sub)}</text>`;
      }
      s += `</g>`;
    }
    s += `<circle cx="${px}" cy="${py}" r="4.5" class="pv-dot"/><rect x="${px - 50}" y="${py - 26}" width="46" height="18" rx="4" class="pv-tag"/><text x="${px - 27}" y="${py - 13}" text-anchor="middle" class="pv-tagt">${usd(c)}</text>`;
    // dates
    const ticks = narrow ? 2 : 4; for (let k = 0; k <= ticks; k++) { const i = Math.round((k / ticks) * (hist.length - 1)), h = hist[i]; if (!h) continue; s += `<text x="${X(i)}" y="${H - 6}" text-anchor="middle" class="pv-ax">${new Date(h.d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).toUpperCase()}</text>`; }
    return (s + '</svg>').replace(/__H__/g, String(Math.ceil(Hout)));
  }

  function mount(o) {
    const { cs } = o; let p = o.p, S = calc(p);
    // on the candle chart: only the two zones, as faint bands (the full picture is in the panel below)
    const P = prim((ctx, sz, ser) => {
      for (const [z, col] of [[S.res, '251,191,36'], [S.sup, '52,211,153']]) {
        if (!z) continue; const y1 = ser.priceToCoordinate(z.hi), y2 = ser.priceToCoordinate(z.lo); if (y1 == null || y2 == null) continue;
        ctx.fillStyle = `rgba(${col},.10)`; ctx.fillRect(0, Math.min(y1, y2) - 2, sz.width, Math.max(4, Math.abs(y2 - y1) + 4));
      }
    });
    cs.attachPrimitive(P);
    const box = document.createElement('section'); box.className = 'pivbox'; box.setAttribute('aria-label', 'Pivot levels');
    if (o.after && o.after.parentNode) o.after.after(box);
    const paint = () => {
      const c = S.price, W = Math.max(300, Math.min(1100, (box.clientWidth || 360) - 28));
      const card = ([k, x]) => x ? `<div class="pv-c"><div><span class="pv-k">${k}</span><b class="${x.ch >= 0 ? 'up' : 'dn'}">${pc(x.ch)}</b></div><div class="pv-ref"><span>${x.open ? 'OPEN' : 'VS'} ${usd(x.ref)}</span><small>${x.d.slice(0, 4) === S.last.slice(0, 4) ? new Date(x.d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : fd(x.d)}</small></div></div>` : '';
      const label = { y: (f) => f.cur, m: (f) => new Date(f.cur + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }), w: (f) => fd(f.cur) + ' week' };
      const table = (t) => { const f = S.tf[t]; if (!f) return ''; const T0 = TF[t];
        return `<div class="pv-t"><h4 style="color:${T0.col}">${T0.name.toUpperCase()}</h4><small>${label[t](f)}</small><table><thead><tr><th>Label</th><th class="num">Level</th><th class="num">% away</th></tr></thead><tbody>${f.levels.map((l) => `<tr${l.nm === 'P' ? ' class="pv-p" style="--pc:' + T0.col + '"' : ''}><td>${l.nm}</td><td class="num">${usd(l.v)}${l.v < 0 ? '*' : ''}</td><td class="num ${l.v >= c ? 'up' : 'dn'}">${l.v > 0 ? pc(l.v / c - 1) : '–'}</td></tr>`).join('')}</tbody></table></div>`; };
      box.innerHTML = `<div class="pv-head"><div><span class="pv-kick">PIVOT LEVELS · FIBONACCI</span></div><div class="pv-close"><span>SESSION CLOSE</span><b>${usd(c)}</b><small>${fd(S.last)}</small></div></div>
        <div class="pv-cards">${S.perf.map(card).join('')}</div>
        <div class="pv-chart">${chartSVG(S, W)}</div>
        <div class="pv-tables">${['y', 'm', 'w'].map(table).join('')}</div>
        <p class="pv-foot"><span style="color:${TF.y.col}">━ Annual</span> <span style="color:${TF.m.col}">╍ Monthly</span> <span style="color:${TF.w.col}">┈ Weekly</span> · Pivots from the previous completed year, month and week. Zones are where levels from two or more timeframes sit within 5% of each other; arrows point to the nearest areas of interest, not forecasts. * Negative formula values, not prices.</p>`;
    };
    paint();
    let rw = 0; const ro = window.ResizeObserver ? new ResizeObserver(() => { const w = box.clientWidth; if (Math.abs(w - rw) > 20) { rw = w; paint(); } }) : null; if (ro) ro.observe(box);
    return {
      update(np) { p = np; S = calc(p); paint(); try { P.update(); } catch {} },
      destroy() { if (ro) ro.disconnect(); try { cs.detachPrimitive(P); } catch {} box.remove(); },
    };
  }
  window.RDPiv = { mount, calc };
})();
