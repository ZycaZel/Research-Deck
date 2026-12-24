/* Research Deck "Desk scan": a rule-based read of the chart, drawn in our own "research desk" style: a lens sweeps
   the chart and inks each level as it passes, a pen writes the example plan, and a "Desk read" checks the scan
   against the 50-day average, our Trend suite candle and our fair value.
   What it finds (all from the prices on the chart, no outside data):
   - Swings: a swing high is a bar whose high beats the 4 bars on each side (swing low likewise); each is
     labelled HH/LH (higher or lower high than the last one) or HL/LL.
   - Structure breaks: a close beyond the last swing high or low. In the direction of the trend it is a
     BOS (break of structure); against it, a CHoCH (change of character, the first sign the trend may turn).
   - Liquidity: the nearest swing high above the price (BSL, buy-side liquidity: stops of short sellers and
     breakout orders tend to sit there) and the nearest swing low below (SSL). EQH/EQL: two swing highs or
     lows within 0.15 x ATR of each other.
   - Fair value gaps (FVG): a three-bar gap where bar 1's high and bar 3's low do not overlap (or the reverse),
     at least 0.2 x ATR wide and not yet filled. Price often comes back to them.
   - Demand / supply zone: the last opposite candle before the move that made the latest break.
   - Fibonacci: 0.5, 0.618 and 0.786 retracements of the latest leg.
   - Example plan: with the trend, an entry at the 0.618 level (or the zone), a stop beyond the leg's start
     and the first target at the liquidity on the other side, shown only when reward/risk is at least 1.
   Rule-based and educational: not a recommendation.
   Usage: RDScan.mount({ch, cs, sym, p:{d,o,h,l,c}, after, play}) -> {update(p), replay(), destroy()} */
(function () {
  'use strict';
  const K = 4, LOOK = 260;
  const atrOf = (h, l, c, n = 14) => { const o = []; let a = null; for (let i = 0; i < c.length; i++) { const tr = i ? Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1])) : h[i] - l[i]; a = a == null ? tr : (a * (n - 1) + tr) / n; o.push(a); } return o; };
  const usd = (x) => { const c = window.RD_CCY || '$'; return x == null ? '–' : c + (Math.abs(x) >= 1000 ? x.toLocaleString('en-US', { maximumFractionDigits: 2 }) : Math.abs(x) >= 1 ? x.toFixed(2) : x.toPrecision(3)); };
  const pct = (x) => (x >= 0 ? '+' : '−') + Math.abs(x * 100).toFixed(1) + '%';
  const fdate = (t, th) => { if (typeof t === 'number') return new Date(t * 1000).toLocaleString(th ? 'th-TH' : 'en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }); return new Date(String(t) + 'T12:00:00Z').toLocaleDateString(th ? 'th-TH' : 'en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }); };

  function calc(P) {
    const N = P.c.length, s0 = Math.max(0, N - LOOK);
    const d = P.d.slice(s0), o = P.o.slice(s0), h = P.h.slice(s0), l = P.l.slice(s0), c = P.c.slice(s0), n = c.length;
    if (n < 30) return null;
    const A = atrOf(h, l, c), atr = A[n - 1] || (h[n - 1] - l[n - 1]) || 1, price = c[n - 1];
    // swings
    let sw = [];
    for (let i = K; i < n - K; i++) {
      let hi = true, lo = true;
      for (let j = 1; j <= K; j++) { if (!(h[i] > h[i - j] && h[i] >= h[i + j])) hi = false; if (!(l[i] < l[i - j] && l[i] <= l[i + j])) lo = false; }
      if (hi) sw.push({ i, t: 'H', v: h[i] }); if (lo) sw.push({ i, t: 'L', v: l[i] });
    }
    // keep them alternating (two highs in a row: keep the higher)
    const alt = [];
    for (const s of sw.sort((a, b) => a.i - b.i)) { const p = alt[alt.length - 1]; if (p && p.t === s.t) { if ((s.t === 'H' && s.v > p.v) || (s.t === 'L' && s.v < p.v)) alt[alt.length - 1] = s; } else alt.push(s); }
    sw = alt;
    let ph = null, pl = null;
    for (const s of sw) { if (s.t === 'H') { s.lab = ph ? (s.v > ph.v ? 'HH' : 'LH') : ''; ph = s; } else { s.lab = pl ? (s.v > pl.v ? 'HL' : 'LL') : ''; pl = s; } }
    // structure breaks
    let trend = 0; const brk = []; let lastH = null, lastL = null, k = 0;
    for (let i = 0; i < n; i++) {
      while (k < sw.length && sw[k].i + K <= i) { const s = sw[k++]; if (s.t === 'H') lastH = { ...s, done: false }; else lastL = { ...s, done: false }; }
      if (lastH && !lastH.done && c[i] > lastH.v) { brk.push({ i, from: lastH.i, v: lastH.v, dir: 1, kind: trend === -1 ? 'CHoCH' : 'BOS', legFrom: lastL ? lastL.i : null }); trend = 1; lastH.done = true; }
      if (lastL && !lastL.done && c[i] < lastL.v) { brk.push({ i, from: lastL.i, v: lastL.v, dir: -1, kind: trend === 1 ? 'CHoCH' : 'BOS', legFrom: lastH ? lastH.i : null }); trend = -1; lastL.done = true; }
    }
    const last = brk[brk.length - 1] || null;
    // liquidity: nearest unbroken swing high above / swing low below the price
    const unbroken = (s) => { for (let i = s.i + 1; i < n; i++) { if (s.t === 'H' ? h[i] > s.v : l[i] < s.v) return false; } return true; };
    const highs = sw.filter((s) => s.t === 'H' && s.v > price && unbroken(s)).sort((a, b) => a.v - b.v);
    const lows = sw.filter((s) => s.t === 'L' && s.v < price && unbroken(s)).sort((a, b) => b.v - a.v);
    const bsl = highs[0] || null, ssl = lows[0] || null;
    const eq = [];
    for (const t of ['H', 'L']) { const ss = sw.filter((s) => s.t === t).slice(-6); for (let a = 0; a < ss.length; a++) for (let b = a + 1; b < ss.length; b++) if (Math.abs(ss[a].v - ss[b].v) <= 0.15 * atr && unbroken(ss[b])) eq.push({ t, a: ss[a], b: ss[b] }); }
    const eqLast = { H: eq.filter((e) => e.t === 'H').pop() || null, L: eq.filter((e) => e.t === 'L').pop() || null };
    // fair value gaps, unfilled
    const gaps = [];
    for (let i = Math.max(2, n - 160); i < n; i++) {
      if (l[i] > h[i - 2] && l[i] - h[i - 2] > 0.2 * A[i]) gaps.push({ i: i - 1, dir: 1, lo: h[i - 2], hi: l[i] });
      if (h[i] < l[i - 2] && l[i - 2] - h[i] > 0.2 * A[i]) gaps.push({ i: i - 1, dir: -1, lo: h[i], hi: l[i - 2] });
    }
    const open = [];
    for (const g of gaps) {
      let lo = g.lo, hi = g.hi, filled = false;
      for (let j = g.i + 2; j < n; j++) { if (g.dir === 1) { if (l[j] <= lo) { filled = true; break; } hi = Math.min(hi, l[j]); } else { if (h[j] >= hi) { filled = true; break; } lo = Math.max(lo, h[j]); } }
      if (!filled && hi > lo) open.push({ ...g, lo, hi });
    }
    const fvgUp = open.filter((g) => g.dir === 1 && g.hi <= price).sort((a, b) => b.hi - a.hi).slice(0, 2);
    const fvgDn = open.filter((g) => g.dir === -1 && g.lo >= price).sort((a, b) => a.lo - b.lo).slice(0, 2);
    // zone: last opposite candle before the move that made the latest break
    let zone = null;
    if (last && last.legFrom != null) {
      for (let j = last.i; j >= last.legFrom; j--) {
        if (last.dir === 1 ? c[j] < o[j] : c[j] > o[j]) {
          const z = { i: j, dir: last.dir, lo: l[j], hi: h[j] };
          let ok = true; for (let m = j + 1; m < n; m++) if (last.dir === 1 ? c[m] < z.lo : c[m] > z.hi) { ok = false; break; }
          if (ok) zone = z; break;
        }
      }
    }
    // Fibonacci of the latest leg
    let fib = null;
    if (last && last.legFrom != null) {
      let ext = last.legFrom;
      for (let j = last.legFrom; j < n; j++) if (last.dir === 1 ? h[j] > h[ext] : l[j] < l[ext]) ext = j;
      const a = last.dir === 1 ? l[last.legFrom] : h[last.legFrom], b = last.dir === 1 ? h[ext] : l[ext];
      if (Math.abs(b - a) > atr) fib = { dir: last.dir, i0: last.legFrom, i1: ext, a, b, lv: [0.5, 0.618, 0.786].map((r) => ({ r, v: b - (b - a) * r })) };
    }
    // example plan, with the trend
    let plan = null;
    if (fib) {
      const dir = fib.dir, f618 = fib.lv[1].v;
      let entry = dir === 1 ? (f618 < price ? f618 : price) : (f618 > price ? f618 : price);
      if (zone && zone.dir === dir) entry = dir === 1 ? Math.min(entry, Math.max(zone.hi, f618)) : Math.max(entry, Math.min(zone.lo, f618));
      const stop = dir === 1 ? Math.min(fib.a, zone && zone.dir === 1 ? zone.lo : fib.a) - 0.25 * atr : Math.max(fib.a, zone && zone.dir === -1 ? zone.hi : fib.a) + 0.25 * atr;
      const t1 = dir === 1 ? Math.max(fib.b, bsl ? bsl.v : fib.b) : Math.min(fib.b, ssl ? ssl.v : fib.b);
      const t2 = dir === 1 ? fib.b + (fib.b - fib.a) * 0.618 : fib.b - (fib.a - fib.b) * 0.618;
      const risk = Math.abs(entry - stop), rr = risk > 0 ? Math.abs(t1 - entry) / risk : 0;
      if (rr >= 1 && (dir === 1 ? stop < entry && t1 > entry : stop > entry && t1 < entry)) plan = { dir, entry, stop, t1, t2, rr, rr2: Math.abs(t2 - entry) / risk, now: Math.abs(entry - price) < 0.1 * atr };
    }
    return { s0, n, d, h, l, c, atr, price, sw, brk: brk.slice(-3), last, trend, bsl, ssl, eqLast, fvgUp, fvgDn, zone, fib, plan };
  }

  // ---------- drawing: the "desk" look (ink lines, outlined tags, a lens that sweeps the chart) ----------
  const G = 'rgba(16,185,129,', R = 'rgba(244,63,94,', B = 'rgba(14,165,233,', Y = 'rgba(217,119,6,', V = 'rgba(139,92,246,';
  const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.pow(1 - t, 3));
  let LIGHT = false, PANEW = 1e9;
  const paper = () => (LIGHT ? 'rgba(255,253,248,.92)' : 'rgba(17,16,14,.88)');
  // an outlined tag in mono type, with a small ink dot: our own label style
  function tag(ctx, x, y, txt, col, al, pop) {
    if (al <= 0) return; const sc = pop == null ? 1 : 1 + 0.25 * Math.sin(Math.min(1, pop) * Math.PI);
    ctx.font = '600 10px "IBM Plex Mono",ui-monospace,monospace'; const w = ctx.measureText(txt).width + 16, h = 15;
    x = Math.max(w / 2 + 2, Math.min(x, PANEW - w / 2 - 2));
    ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc);
    ctx.globalAlpha = al; ctx.fillStyle = paper(); ctx.strokeStyle = col + '.95)'; ctx.lineWidth = 1.1;
    ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(-w / 2, -h / 2, w, h, 2); else ctx.rect(-w / 2, -h / 2, w, h); ctx.fill(); ctx.stroke();
    ctx.fillStyle = col + '1)'; ctx.beginPath(); ctx.arc(-w / 2 + 5, 0, 1.8, 0, 6.283); ctx.fill();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, 3, 0.5); ctx.restore();
  }
  // the lens: a ring with a handle and a glint, the light it casts on the chart behind it
  function lens(ctx, x, y, r, a) {
    if (a <= 0) return; ctx.save(); ctx.globalAlpha = a;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, LIGHT ? 'rgba(217,119,6,.10)' : 'rgba(251,191,36,.14)'); g.addColorStop(1, 'rgba(251,191,36,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill();
    ctx.strokeStyle = LIGHT ? 'rgba(28,27,24,.85)' : 'rgba(236,232,223,.9)'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.stroke();
    ctx.lineWidth = 4.5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x + r * 0.72, y + r * 0.72); ctx.lineTo(x + r * 1.25, y + r * 1.25); ctx.stroke();
    ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.beginPath(); ctx.arc(x, y, r * 0.7, 3.6, 4.4); ctx.stroke(); ctx.restore();
  }
  // a pen nib that writes the example plan
  function nib(ctx, x, y, ang, a) {
    if (a <= 0) return; ctx.save(); ctx.globalAlpha = a; ctx.translate(x, y); ctx.rotate(ang - Math.PI / 4);
    ctx.fillStyle = LIGHT ? '#1c1b18' : '#ece8df'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(5, -14); ctx.lineTo(0, -18); ctx.lineTo(-5, -14); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(217,119,6,1)'; ctx.fillRect(-5, -24, 10, 7); ctx.restore();
  }
  const CL = { HH: '▲H', LH: '▼H', HL: '▲L', LL: '▼L' };

  let ctxP = null, scoresP = null;
  const getCtx = () => ctxP || (ctxP = Promise.all([fetch((window.RD_BASE || '') + 'data/suite.json').then((r) => (r.ok ? r.json() : null)).catch(() => null), fetch((window.RD_BASE || '') + 'data/scores.json').then((r) => (r.ok ? r.json() : null)).catch(() => null)]));

  function mount(o) {
    const { cs } = o; let p = o.p, S = calc(p), t0 = 0, raf = 0, prog = 1, extra = null;
    let ser = null, chart = null, req = () => {};
    const X = (i) => chart.timeScale().logicalToCoordinate(S.s0 + i), Yp = (v) => ser.priceToCoordinate(v);
    const stage = (a, b) => ease((prog - a) / (b - a));
    // while the lens sweeps, everything to its left is inked in; labels pop as it passes
    const SW = 0.6, lensX = (w) => (prog >= SW ? Infinity : 10 + (w - 20) * ease(prog / SW));
    const seen = (x, w) => (prog >= SW ? 1 : x == null ? 0 : Math.max(0, Math.min(1, (lensX(w) - x) / 40)));
    const popOf = (x, w) => (prog >= SW || x == null ? null : Math.max(0, Math.min(1, (lensX(w) - x) / 60)));
    const clipL = (ctx, sz) => { if (prog < SW) { ctx.save(); ctx.beginPath(); ctx.rect(0, 0, lensX(sz.width), sz.height); ctx.clip(); return true; } return false; };
    const drawBottom = (ctx, sz) => {
      if (!S) return; LIGHT = (() => { try { const m = getComputedStyle(document.body).backgroundColor.match(/\d+/g); return m && (+m[0] * 0.3 + +m[1] * 0.59 + +m[2] * 0.11) > 140; } catch { return false; } })();
      const right = sz.width, x1 = X(S.n - 1) ?? right, c = clipL(ctx, sz);
      const box = (i, lo, hi, col, label) => { const xa = X(i), ya = Yp(hi), yb = Yp(lo); if (xa == null || ya == null || yb == null) return; ctx.fillStyle = col + '.10)'; ctx.fillRect(xa, ya, right - xa, yb - ya); ctx.strokeStyle = col + '.6)'; ctx.lineWidth = 1; ctx.setLineDash([6, 3]); ctx.beginPath(); ctx.moveTo(xa, ya); ctx.lineTo(right, ya); ctx.moveTo(xa, yb); ctx.lineTo(right, yb); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = col + '.9)'; ctx.fillRect(xa, ya, 2, yb - ya); };
      for (const g of S.fvgUp) box(g.i, g.lo, g.hi, G); for (const g of S.fvgDn) box(g.i, g.lo, g.hi, R);
      if (S.zone) box(S.zone.i, S.zone.lo, S.zone.hi, S.zone.dir === 1 ? G : R);
      if (c) ctx.restore();
      const aP = stage(0.62, 0.72);
      if (S.plan && aP > 0) {
        const P = S.plan, xa = Math.min(x1 + 6, right - 60), xb = Math.min(right - 4, xa + Math.max(70, (right - xa) * 0.9)), ye = Yp(P.entry), ys = Yp(P.stop), yt = Yp(P.t1);
        if (ye != null && ys != null && yt != null) {
          ctx.globalAlpha = aP;
          // hatched risk area, plain reward area
          ctx.save(); ctx.beginPath(); ctx.rect(xa, Math.min(ye, ys), xb - xa, Math.abs(ys - ye)); ctx.clip(); ctx.fillStyle = R + '.08)'; ctx.fillRect(xa, Math.min(ye, ys), xb - xa, Math.abs(ys - ye)); ctx.strokeStyle = R + '.35)'; ctx.lineWidth = 1; for (let k = -200; k < 400; k += 7) { ctx.beginPath(); ctx.moveTo(xa + k, Math.min(ye, ys)); ctx.lineTo(xa + k + 60, Math.max(ye, ys)); ctx.stroke(); } ctx.restore();
          ctx.fillStyle = G + '.12)'; ctx.fillRect(xa, Math.min(ye, yt), xb - xa, Math.abs(yt - ye));
          ctx.globalAlpha = 1;
        }
      }
    };
    const drawTop = (ctx, sz) => {
      if (!S) return; PANEW = sz.width; const right = sz.width, c = clipL(ctx, sz);
      for (const s of S.sw.slice(-6)) { if (!s.lab) continue; const x = X(s.i), y = Yp(s.v); if (x == null || y == null) continue; tag(ctx, x, y + (s.t === 'H' ? -13 : 13), CL[s.lab] || s.lab, (s.lab === 'HH' || s.lab === 'HL' ? G : R), seen(x, right), popOf(x, right)); }
      for (const b of S.brk) { const xa = X(b.from), xb = X(b.i), y = Yp(b.v); if (xa == null || xb == null || y == null) continue; const col = b.dir === 1 ? G : R; ctx.strokeStyle = col + '.9)'; ctx.lineWidth = 1.3; ctx.setLineDash(b.kind === 'CHoCH' ? [2, 3] : []); ctx.beginPath(); ctx.moveTo(xa, y); ctx.lineTo(xb, y); ctx.stroke(); ctx.setLineDash([]); tag(ctx, (xa + xb) / 2, y + (b.dir === 1 ? -11 : 11), b.kind === 'CHoCH' ? 'Turn ' + (b.dir === 1 ? '↑' : '↓') + '?' : 'Holds ' + (b.dir === 1 ? '↑' : '↓'), col, seen(xb, right), popOf(xb, right)); }
      const liq = (s, txt) => { if (!s) return; const xa = X(s.i), y = Yp(s.v); if (xa == null || y == null) return; ctx.strokeStyle = B + '.85)'; ctx.lineWidth = 1; ctx.setLineDash([1, 4]); ctx.beginPath(); ctx.moveTo(xa, y); ctx.lineTo(right, y); ctx.stroke(); ctx.setLineDash([]); tag(ctx, Math.min(right - 40, Math.max(xa + 30, right - 70)), y, txt, B, seen(xa, right), popOf(xa, right)); };
      liq(S.bsl, 'Stops above'); liq(S.ssl, 'Stops below');
      for (const e of [S.eqLast.H, S.eqLast.L]) if (e) { const xa = X(e.a.i), xb = X(e.b.i), y = Yp((e.a.v + e.b.v) / 2); if (xa != null && xb != null && y != null) { ctx.strokeStyle = V + '.9)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(xa, y); ctx.lineTo(xb, y); ctx.stroke(); tag(ctx, (xa + xb) / 2, y + (e.t === 'H' ? -11 : 11), e.t === 'H' ? 'Double top' : 'Double bottom', V, seen(xb, right), popOf(xb, right)); } }
      const zl = (i, lo, hi, col, label) => { const xa = X(i), ya = Yp(hi), yb = Yp(lo); if (xa == null || ya == null || yb == null) return; tag(ctx, Math.min(right - 40, xa + 30), (ya + yb) / 2, label, col, seen(xa, right), popOf(xa, right)); };
      for (const g of S.fvgUp) zl(g.i, g.lo, g.hi, G, 'Gap'); for (const g of S.fvgDn) zl(g.i, g.lo, g.hi, R, 'Gap');
      if (S.zone) zl(S.zone.i, S.zone.lo, S.zone.hi, S.zone.dir === 1 ? G : R, S.zone.dir === 1 ? 'Buy zone' : 'Sell zone');
      if (S.fib) { const xa = X(S.fib.i0); if (xa != null) for (const f of S.fib.lv) { const y = Yp(f.v); if (y == null) continue; ctx.strokeStyle = (f.r === 0.618 ? Y : 'rgba(148,163,184,') + '.7)'; ctx.lineWidth = 1; ctx.setLineDash([8, 4, 1, 4]); ctx.beginPath(); ctx.moveTo(xa, y); ctx.lineTo(right, y); ctx.stroke(); ctx.setLineDash([]); tag(ctx, xa + 26, y, (f.r * 100).toFixed(f.r === 0.5 ? 0 : 1) + '%', f.r === 0.618 ? Y : 'rgba(148,163,184,', seen(xa, right), popOf(xa, right)); } }
      if (c) ctx.restore();
      // the lens itself
      if (prog < SW + 0.06) { const lx = Math.min(right - 20, lensX(right) === Infinity ? right - 20 : lensX(right)), i = Math.max(0, Math.min(S.n - 1, Math.round((S.n - 1) * Math.min(1, prog / SW)))), xi = X(i), ly = Yp(S.c[i]) ?? sz.height / 2; lens(ctx, lx, ly, 26, prog < SW ? Math.min(1, prog / 0.05) : Math.max(0, 1 - (prog - SW) / 0.06)); }
      // the example plan, written by the pen
      const aA = stage(0.66, 0.92), aP = stage(0.62, 0.72);
      if (S.plan && aP > 0) {
        const P = S.plan, x1 = X(S.n - 1) ?? right, xa = Math.min(x1 + 6, right - 60), xb = Math.min(right - 4, xa + Math.max(70, (right - xa) * 0.9)), xr = Math.min(right - 46, xa + 56), yc = Yp(S.price), ye = Yp(P.entry), yt = Yp(P.t1), ys = Yp(P.stop);
        if (ye != null && ys != null && yt != null) {
          tag(ctx, xr, ys, 'Exit if ' + usd(P.stop), R, aP); tag(ctx, xr, ye, (P.dir === 1 ? 'Buy at ' : 'Short at ') + usd(P.entry), Y, aP); tag(ctx, xr, yt, 'Target ' + usd(P.t1) + ' (' + P.rr.toFixed(1) + 'R)', G, aP);
          if (yc != null && aA > 0) {
            // a stepped path (like a pen ruling lines): across to the entry level, then a straight ruled line up or down to the target
            const ex = xa + (xb - xa) * 0.3, pts = [[x1, yc], [ex, yc], [ex, ye], [xa + (xb - xa) * 0.55, ye], [xb - 12, yt]];
            const segL = pts.slice(1).map((q, k) => Math.hypot(q[0] - pts[k][0], q[1] - pts[k][1])), tot = segL.reduce((a, b) => a + b, 0); let left = tot * aA;
            ctx.strokeStyle = LIGHT ? 'rgba(28,27,24,.9)' : 'rgba(236,232,223,.95)'; ctx.lineWidth = 1.8; ctx.setLineDash([]); ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); let hx = pts[0][0], hy = pts[0][1], an = 0;
            for (let k = 0; k < segL.length && left > 0; k++) { const f = Math.min(1, left / segL[k]); hx = pts[k][0] + (pts[k + 1][0] - pts[k][0]) * f; hy = pts[k][1] + (pts[k + 1][1] - pts[k][1]) * f; an = Math.atan2(pts[k + 1][1] - pts[k][1], pts[k + 1][0] - pts[k][0]); ctx.lineTo(hx, hy); left -= segL[k]; }
            ctx.stroke();
            if (aA >= 1) { ctx.fillStyle = ctx.strokeStyle; ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx - 8 * Math.cos(an - 0.5), hy - 8 * Math.sin(an - 0.5)); ctx.lineTo(hx - 8 * Math.cos(an + 0.5), hy - 8 * Math.sin(an + 0.5)); ctx.closePath(); ctx.fill(); }
            else nib(ctx, hx, hy, an, 1);
          }
        }
      }
      // the stamp, once done: trend, and how many of our desk checks agree
      const aD = stage(0.92, 1);
      if (aD > 0) {
        const ag = extra && extra.n ? ` · ${extra.agree}/${extra.n} CHECKS AGREE` : '';
        const txt = 'DESK SCAN · ' + (S.trend === 1 ? 'UPTREND' : S.trend === -1 ? 'DOWNTREND' : 'NO CLEAR TREND') + ag;
        ctx.font = '700 10.5px "IBM Plex Mono",ui-monospace,monospace'; const w = ctx.measureText(txt).width + 18; ctx.save(); ctx.globalAlpha = aD; ctx.translate(Math.max(14, (sz.width - w) / 2), 16); ctx.rotate(-0.03); ctx.font = '700 10.5px "IBM Plex Mono",ui-monospace,monospace';
        ctx.strokeStyle = S.trend === 1 ? G + '1)' : S.trend === -1 ? R + '1)' : 'rgba(148,163,184,1)'; ctx.lineWidth = 1.6; ctx.fillStyle = paper(); ctx.fillRect(0, -9, w, 18); ctx.strokeRect(0, -9, w, 18); ctx.fillStyle = ctx.strokeStyle; ctx.textBaseline = 'middle'; ctx.fillText(txt, 9, 0.5); ctx.restore();
      }
    };
    const view = (z, fn) => ({ zOrder: () => z, renderer: () => ({ draw(t) { t.useMediaCoordinateSpace(({ context, mediaSize }) => { try { fn(context, mediaSize); } catch (e) { /* ignore a bad frame */ } }); } }) });
    const PR = { attached(a) { ser = a.series; chart = a.chart; req = a.requestUpdate; }, detached() {}, updateAllViews() {}, paneViews() { return [view('bottom', drawBottom), view('top', drawTop)]; } };
    cs.attachPrimitive(PR);
    const DUR = 4200;
    const tick = () => { prog = Math.min(1, (performance.now() - t0) / DUR); req(); if (prog < 1) raf = requestAnimationFrame(tick); };
    const replay = () => { cancelAnimationFrame(raf); t0 = performance.now(); prog = 0; raf = requestAnimationFrame(tick); card.classList.add('scanning'); setTimeout(() => card.classList.remove('scanning'), DUR); };

    // ---------- the desk read: the chart scan checked against Research Deck's own data ----------
    const sma = (a, n) => { if (a.length < n) return null; let s = 0; for (let i = a.length - n; i < a.length; i++) s += a[i]; return s / n; };
    const desk = (suite, scores) => {
      if (!S) return null; const dir = S.plan ? S.plan.dir : S.trend; if (!dir) return { n: 0, agree: 0, items: [] };
      const items = [], sym = o.sym, price = S.price, add = (ok, en, th) => items.push({ ok, en, th });
      add(S.trend === dir, `Chart structure: ${S.trend === 1 ? 'up' : S.trend === -1 ? 'down' : 'unclear'}.`, `โครงสร้างกราฟ: ${S.trend === 1 ? 'ขาขึ้น' : S.trend === -1 ? 'ขาลง' : 'ไม่ชัด'}`);
      const m50 = sma(p.c, 50), nm = o.intraday ? '50-candle' : '50-day', nmTh = o.intraday ? '50 แท่ง' : '50 วัน'; if (m50) add((price > m50 ? 1 : -1) === dir, `Price is ${price > m50 ? 'above' : 'below'} its ${nm} average (${usd(m50)}).`, `ราคา${price > m50 ? 'อยู่เหนือ' : 'อยู่ใต้'}ค่าเฉลี่ย ${nmTh} (${usd(m50)})`);
      const st = sym && suite && (suite.rows || []).find((r) => r.sym === sym);
      if (st && st.state) { const up = st.state === 'strong' || st.state === 'recovering'; add((up ? 1 : -1) === dir, `${o.intraday ? 'Daily ' : ''}Trend suite candle: ${({ strong: 'Green', fading: 'Gold', recovering: 'Blue', weak: 'Rose' })[st.state]} (momentum ${st.mom}).`, `แท่งเทียนชุดเทรนด์: ${({ strong: 'เขียว', fading: 'ทอง', recovering: 'น้ำเงิน', weak: 'ชมพูแดง' })[st.state]} (โมเมนตัม ${st.mom})`); }
      const sc = sym && scores && scores.rows && scores.rows[sym];
      if (sc && sc.dcf && sc.dcf.base > 0) { const below = price < sc.dcf.base; add((below ? 1 : -1) === dir, `Our base fair value is ${usd(sc.dcf.base)}: the price is ${below ? 'below' : 'above'} it (${pct(price / sc.dcf.base - 1)}).`, `มูลค่ายุติธรรมกรณีฐานของเรา ${usd(sc.dcf.base)}: ราคา${below ? 'ต่ำกว่า' : 'สูงกว่า'} (${pct(price / sc.dcf.base - 1)})`); }
      let warn = null;
      if (sc && sc.next && sc.next.date) { const days = Math.round((new Date(sc.next.date + 'T12:00:00Z') - new Date()) / 864e5); if (days >= 0 && days <= 14) warn = { en: `${sc.next.title || 'Results'} in ${days} day${days === 1 ? '' : 's'}: levels often break on the day.`, th: `${sc.next.title || 'ผลประกอบการ'} ในอีก ${days} วัน: ระดับราคามักถูกทะลุในวันนั้น` }; }
      return { n: items.length, agree: items.filter((x) => x.ok).length, items, warn, dir };
    };

    const card = document.createElement('section'); card.className = 'scanbox'; card.setAttribute('aria-label', 'Desk scan');
    if (o.after && o.after.parentNode) o.after.after(card);
    const bi = (en, th) => `<span class="mn-en">${en}</span><span class="mn-th" lang="th">${th}</span>`;
    const paint = () => {
      if (!S) { card.innerHTML = `<div class="sc-head"><span class="sc-kick">DESK SCAN</span></div><p>${bi('Not enough bars on this chart to scan.', 'จำนวนแท่งเทียนบนกราฟน้อยเกินไปที่จะสแกน')}</p>`; return; }
      const L = S.last, tr = S.trend;
      const row = (k, en, th) => `<div class="sc-r"><span class="sc-k">${k}</span><span>${bi(en, th)}</span></div>`;
      const rows = [];
      rows.push(row(bi('Trend', 'แนวโน้ม'), tr === 1 ? 'Up: higher highs and higher lows, and the latest break was upward.' : tr === -1 ? 'Down: lower highs and lower lows, and the latest break was downward.' : 'No clear structure yet.', tr === 1 ? 'ขาขึ้น: จุดสูงและจุดต่ำสูงขึ้น และการทะลุล่าสุดเป็นขาขึ้น' : tr === -1 ? 'ขาลง: จุดสูงและจุดต่ำต่ำลง และการทะลุล่าสุดเป็นขาลง' : 'ยังไม่มีโครงสร้างชัดเจน'));
      if (L) rows.push(row(bi('Latest break', 'การทะลุล่าสุด'), `${fdate(S.d[L.i])}: closed ${L.dir === 1 ? 'above' : 'below'} ${usd(L.v)}. ${L.kind === 'CHoCH' ? 'It went against the old trend, so the trend may be turning ("Turn?", known as CHoCH).' : 'It went with the trend, so the trend holds ("Holds", known as BOS).'}`, `${fdate(S.d[L.i], 1)}: ปิด${L.dir === 1 ? 'เหนือ' : 'ใต้'} ${usd(L.v)} ${L.kind === 'CHoCH' ? 'สวนแนวโน้มเดิม แนวโน้มอาจกำลังเปลี่ยน ("Turn?" หรือ CHoCH)' : 'ไปทางเดียวกับแนวโน้ม แนวโน้มยังคงอยู่ ("Holds" หรือ BOS)'}`));
      rows.push(row(bi('Where stops sit', 'จุดที่คำสั่งตัดขาดทุนรออยู่'), `Above ${S.bsl ? usd(S.bsl.v) + ' (' + pct(S.bsl.v / S.price - 1) + ')' : '— (new high)'}, below ${S.ssl ? usd(S.ssl.v) + ' (' + pct(S.ssl.v / S.price - 1) + ')' : '— (new low)'}. Price is often drawn to these.`, `ด้านบน ${S.bsl ? usd(S.bsl.v) + ' (' + pct(S.bsl.v / S.price - 1) + ')' : '— (จุดสูงใหม่)'} ด้านล่าง ${S.ssl ? usd(S.ssl.v) + ' (' + pct(S.ssl.v / S.price - 1) + ')' : '— (จุดต่ำใหม่)'} ราคามักถูกดึงไปหาระดับเหล่านี้`));
      const gEn = [...S.fvgUp.map((g) => usd(g.lo) + '–' + usd(g.hi) + ' below'), ...S.fvgDn.map((g) => usd(g.lo) + '–' + usd(g.hi) + ' above')], gTh = [...S.fvgUp.map((g) => usd(g.lo) + '–' + usd(g.hi) + ' ด้านล่าง'), ...S.fvgDn.map((g) => usd(g.lo) + '–' + usd(g.hi) + ' ด้านบน')];
      rows.push(row(bi('Open gaps', 'ช่องว่างราคาที่ยังเปิด'), gEn.length ? gEn.join('; ') + '.' : 'None nearby.', gTh.length ? gTh.join('; ') : 'ไม่มีใกล้ๆ'));
      if (S.zone) rows.push(row(bi(S.zone.dir === 1 ? 'Buy zone' : 'Sell zone', S.zone.dir === 1 ? 'โซนซื้อ' : 'โซนขาย'), `${usd(S.zone.lo)}–${usd(S.zone.hi)}: the last ${S.zone.dir === 1 ? 'down' : 'up'} candle before the strong move.`, `${usd(S.zone.lo)}–${usd(S.zone.hi)}: แท่งเทียน${S.zone.dir === 1 ? 'ลง' : 'ขึ้น'}สุดท้ายก่อนการเคลื่อนไหวแรง`));
      if (S.fib) rows.push(row(bi('Pullback levels', 'ระดับย่อตัว'), `Latest leg ${usd(S.fib.a)} → ${usd(S.fib.b)}: 50% ${usd(S.fib.lv[0].v)} · 61.8% ${usd(S.fib.lv[1].v)} · 78.6% ${usd(S.fib.lv[2].v)}.`, `ขาล่าสุด ${usd(S.fib.a)} → ${usd(S.fib.b)}: 50% ${usd(S.fib.lv[0].v)} · 61.8% ${usd(S.fib.lv[1].v)} · 78.6% ${usd(S.fib.lv[2].v)}`));
      const P = S.plan;
      const planHtml = P ? `<div class="sc-plan ${P.dir === 1 ? 'up' : 'dn'}"><div class="sc-pk">${P.dir === 1 ? bi('Example plan, written in pencil (uptrend, buy the dip)', 'แผนตัวอย่างแบบร่าง (ขาขึ้น ซื้อเมื่อย่อ)') : bi('Example plan, written in pencil (downtrend, a short sale)', 'แผนตัวอย่างแบบร่าง (ขาลง ขายชอร์ต)')}</div>
        <p class="sc-why">${P.dir === 1 ? bi(`In an uptrend the usual idea is to wait for a dip, not to chase. The plan waits for the price to come down to ${usd(P.entry)}, aims for ${usd(P.t1)}, and is wrong if the price closes below ${usd(P.stop)}.`, `ในขาขึ้น แนวคิดทั่วไปคือรอให้ราคาย่อ ไม่ไล่ราคา แผนนี้รอให้ราคาลงมาที่ ${usd(P.entry)} มีเป้าหมาย ${usd(P.t1)} และถือว่าผิดหากราคาปิดต่ำกว่า ${usd(P.stop)}`) : bi(`The entry is above the price on purpose. In a downtrend, prices often bounce up before falling again, so a short seller waits for a bounce to ${usd(P.entry)} (the 61.8% pullback level, where sellers often return), sells there, and aims for ${usd(P.t1)}. The idea is wrong if the price rises above ${usd(P.stop)}.`, `จุดเข้าอยู่เหนือราคาโดยตั้งใจ ในขาลง ราคามักเด้งขึ้นก่อนจะลงต่อ ผู้ขายชอร์ตจึงรอให้ราคาเด้งขึ้นไปที่ ${usd(P.entry)} (ระดับย่อตัว 61.8% ที่ผู้ขายมักกลับมา) ขายที่นั่น และตั้งเป้า ${usd(P.t1)} แนวคิดนี้ผิดหากราคาขึ้นเหนือ ${usd(P.stop)}`)}${P.dir === -1 && /[-.]BK$/i.test(o.sym || '') ? ' ' + bi('Most Thai investors cannot short-sell a stock, so for them this only shows where a bounce would usually run into sellers.', 'นักลงทุนไทยส่วนใหญ่ขายชอร์ตหุ้นไม่ได้ สำหรับพวกเขา แผนนี้จึงแค่บอกว่าการเด้งขึ้นมักจะเจอแรงขายที่ระดับไหน') : ''}</p>
        <div class="sc-pg"><div><small>${P.dir === 1 ? bi('Buy at', 'ซื้อที่') : bi('Short at', 'ขายชอร์ตที่')}</small><b>${usd(P.entry)}</b><small>${P.now ? bi('near the price now', 'ใกล้ราคาปัจจุบัน') : (P.dir === 1 ? bi('if the price dips ' + pct(P.entry / S.price - 1), 'หากราคาย่อ ' + pct(P.entry / S.price - 1)) : bi('if the price bounces up ' + pct(P.entry / S.price - 1), 'หากราคาเด้งขึ้น ' + pct(P.entry / S.price - 1)))}</small></div><div><small>${bi('Exit if wrong', 'ออกหากผิดทาง')}</small><b class="dn">${usd(P.stop)}</b><small>${pct(P.stop / P.entry - 1)}</small></div><div><small>${bi('Target', 'เป้าหมาย')}</small><b class="up">${usd(P.t1)}</b><small>${P.rr.toFixed(1)}R ${bi('(reward ÷ risk)', '(ผลตอบแทน ÷ ความเสี่ยง)')}</small></div><div><small>${bi('Stretch target', 'เป้าหมายขยาย')}</small><b class="up">${usd(P.t2)}</b><small>${P.rr2.toFixed(1)}R</small></div></div></div>`
        : `<p class="sc-none">${bi('No example plan: the levels here do not give at least 1R (reward at least equal to risk).', 'ไม่มีแผนตัวอย่าง: ระดับราคาที่นี่ยังให้ผลตอบแทนไม่ถึงความเสี่ยง (1R)')}</p>`;
      const D = extra;
      const deskHtml = D && D.n ? `<div class="sc-desk"><div class="sc-dk">${bi('Desk read', 'มุมมองจากโต๊ะวิจัย')} <span class="sc-meter">${'●'.repeat(D.agree)}${'○'.repeat(D.n - D.agree)}</span> <b>${bi(D.agree + ' of ' + D.n + ' checks agree with the ' + (D.dir === 1 ? 'upside' : 'downside') + ' read', 'สอดคล้อง ' + D.agree + ' จาก ' + D.n + ' ข้อกับมุมมอง' + (D.dir === 1 ? 'ขาขึ้น' : 'ขาลง'))}</b></div><ul>${D.items.map((x) => `<li class="${x.ok ? 'ok' : 'no'}">${x.ok ? '✓' : '✗'} ${bi(x.en, x.th)}</li>`).join('')}</ul>${D.warn ? `<p class="sc-warn">⚠ ${bi(D.warn.en, D.warn.th)}</p>` : ''}</div>` : '';
      card.innerHTML = `<div class="sc-head"><span class="sc-kick">DESK SCAN · ${bi('RULE-BASED', 'ตามกฎ')}</span><button type="button" class="sc-again" data-scan-again>${bi('Scan again', 'สแกนอีกครั้ง')}</button></div>
        <div class="sc-rows">${rows.join('')}</div>${deskHtml}${planHtml}
        <details class="sc-help"><summary>${bi('What the marks mean', 'ความหมายของเครื่องหมาย')}</summary><p>${bi('▲H / ▲L: a higher high or higher low (uptrend). ▼H / ▼L: a lower high or lower low (downtrend). "Holds ↑/↓": a close through the last swing with the trend (often called BOS). "Turn ↑/↓?": the first close through a swing against the trend (CHoCH). "Stops above/below": swing highs and lows where stop orders tend to gather (liquidity). "Double top/bottom": two swings at almost the same price. "Gap": a fast move that skipped prices (fair value gap). "Buy/Sell zone": the last opposite day before a strong move (order block). 50%, 61.8%, 78.6%: pullback levels of the latest leg. Desk read: the scan checked against the 50-day average, our Trend suite candle and our fair value, where we have them.', '▲H / ▲L: จุดสูงหรือจุดต่ำที่สูงขึ้น (ขาขึ้น) ▼H / ▼L: จุดสูงหรือจุดต่ำที่ต่ำลง (ขาลง) "Holds ↑/↓": ปิดทะลุสวิงล่าสุดตามแนวโน้ม (BOS) "Turn ↑/↓?": ปิดทะลุสวิงสวนแนวโน้มครั้งแรก (CHoCH) "Stops above/below": จุดสูงและต่ำของสวิงที่คำสั่งตัดขาดทุนมักรวมกัน (สภาพคล่อง) "Double top/bottom": สองสวิงที่ราคาเกือบเท่ากัน "Gap": ช่องว่างราคาจากการเคลื่อนไหวเร็ว (FVG) "Buy/Sell zone": วันสวนทางสุดท้ายก่อนการเคลื่อนไหวแรง (order block) 50%, 61.8%, 78.6%: ระดับย่อตัวของขาล่าสุด มุมมองจากโต๊ะวิจัย: ตรวจผลสแกนกับค่าเฉลี่ย 50 วัน แท่งเทียนชุดเทรนด์ และมูลค่ายุติธรรมของเรา (ถ้ามี)')}</p></details>
        <p class="sc-test">${bi('<b>How it has done:</b> we replayed these rules on past daily prices for 193 Research Deck stocks and ETFs (2023 to 2026, a strong market). Long example plans reached the target before the exit price 44% of the time and averaged +0.24R per trade (R = the amount risked). Short plans averaged −0.17R, a loss. A trend break alone did not predict the next 20 days. Treat the scan as a map of levels, not a signal.', '<b>ผลทดสอบย้อนหลัง:</b> เราทดสอบกฎเหล่านี้กับราคารายวันในอดีตของหุ้นและ ETF 193 ตัวใน Research Deck (ปี 2023 ถึง 2026 ซึ่งเป็นตลาดขาขึ้นแรง) แผนตัวอย่างฝั่งซื้อไปถึงเป้าหมายก่อนจุดออก 44% ของครั้ง และเฉลี่ย +0.24R ต่อครั้ง (R = จำนวนเงินที่เสี่ยง) แผนฝั่งขายเฉลี่ย −0.17R คือขาดทุน การทะลุแนวโน้มเพียงอย่างเดียวไม่ได้ทำนาย 20 วันถัดไป ให้ใช้การสแกนเป็นแผนที่ระดับราคา ไม่ใช่สัญญาณ')}${S.plan && S.plan.dir === -1 ? `<br><span class="sc-caution">${bi('⚠ This is a short (downside) plan: in our test these lost money on average.', '⚠ นี่คือแผนฝั่งขาย ซึ่งในการทดสอบของเราขาดทุนโดยเฉลี่ย')}</span>` : ''}</p>
        <p class="sc-foot">${bi('Worked out by fixed rules from the prices on this chart and our own research data. Not a forecast, and the example plan is not a recommendation to buy or sell.', 'คำนวณด้วยกฎตายตัวจากราคาบนกราฟนี้และข้อมูลวิจัยของเรา ไม่ใช่การพยากรณ์ และแผนตัวอย่างไม่ใช่คำแนะนำให้ซื้อหรือขาย')}</p>`;
    };
    card.addEventListener('click', (e) => { if (e.target.closest('[data-scan-again]')) { focus(); replay(); } });
    paint();
    let alive = true;
    getCtx().then(([suite, scores]) => { if (!alive) return; extra = desk(suite, scores); paint(); req(); });
    const focus = () => { try { const N = p.c.length, sm = window.innerWidth < 600, span = Math.min(N, sm ? 55 : 120); o.ch.timeScale().setVisibleLogicalRange({ from: N - span, to: N - 1 + Math.round(span * (sm ? 0.45 : 0.18)) }); } catch {} };
    if (o.play) { focus(); replay(); } else { prog = 1; }
    return {
      update(np) { p = np; S = calc(p); getCtx().then(([a, b]) => { if (alive) { extra = desk(a, b); paint(); req(); } }); },
      replay,
      destroy() { alive = false; cancelAnimationFrame(raf); try { cs.detachPrimitive(PR); } catch {} card.remove(); },
    };
  }
  window.RDScan = { mount, calc };
})();
