/* Research Deck "Chart scan": a rule-based read of the chart, drawn on it with a short scan animation.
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
   Usage: RDScan.mount({ch, cs, p:{d,o,h,l,c}, after, play}) -> {update(p), replay(), destroy()} */
(function () {
  'use strict';
  const K = 4, LOOK = 260;
  const atrOf = (h, l, c, n = 14) => { const o = []; let a = null; for (let i = 0; i < c.length; i++) { const tr = i ? Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1])) : h[i] - l[i]; a = a == null ? tr : (a * (n - 1) + tr) / n; o.push(a); } return o; };
  const usd = (x) => { const c = window.RD_CCY || '$'; return x == null ? '–' : c + (Math.abs(x) >= 1000 ? x.toLocaleString('en-US', { maximumFractionDigits: 2 }) : Math.abs(x) >= 1 ? x.toFixed(2) : x.toPrecision(3)); };
  const pct = (x) => (x >= 0 ? '+' : '−') + Math.abs(x * 100).toFixed(1) + '%';
  const fdate = (t, th) => { const dt = typeof t === 'number' ? new Date(t * 1000) : new Date(String(t) + 'T12:00:00Z'); return dt.toLocaleDateString(th ? 'th-TH' : 'en-US', { month: 'short', day: 'numeric', timeZone: typeof t === 'number' ? undefined : 'UTC' }); };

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

  // ---------- drawing ----------
  const G = 'rgba(34,197,94,', R = 'rgba(244,63,94,', B = 'rgba(56,189,248,', Y = 'rgba(250,204,21,', W = 'rgba(226,232,240,';
  function tag(ctx, x, y, txt, bg, fg, al) {
    ctx.font = '600 10.5px "IBM Plex Sans",system-ui,sans-serif'; const w = ctx.measureText(txt).width + 10, hgt = 16;
    ctx.globalAlpha = al; ctx.fillStyle = bg; const rx = x - w / 2, ry = y - hgt / 2;
    ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(rx, ry, w, hgt, 4); else ctx.rect(rx, ry, w, hgt); ctx.fill();
    ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, x, y + 0.5); ctx.globalAlpha = 1;
  }
  // a little robot helper: round body, two eyes that look around, an antenna
  function bot(ctx, x, y, r, col, a, t) {
    if (a <= 0) return; ctx.globalAlpha = a;
    ctx.shadowColor = col; ctx.shadowBlur = 10; ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(x, y, r * 1.15, r, 0, 0, 6.283); ctx.fill(); ctx.shadowBlur = 0;
    ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + 2, y - r - 5); ctx.stroke(); ctx.beginPath(); ctx.arc(x + 2, y - r - 6, 1.8, 0, 6.283); ctx.fill();
    const lx = Math.cos(t * 1.3) * 1.2, blink = (t % 3) < 0.12 ? 0.25 : 1;
    for (const ex of [-r * 0.45, r * 0.45]) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(x + ex, y - 1, r * 0.3, r * 0.34 * blink, 0, 0, 6.283); ctx.fill(); ctx.fillStyle = '#0b0b0a'; ctx.beginPath(); ctx.arc(x + ex + lx, y - 0.5, r * 0.15, 0, 6.283); ctx.fill(); }
    ctx.globalAlpha = 1;
  }
  const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.pow(1 - t, 3));

  function mount(o) {
    const { cs } = o; let p = o.p, S = calc(p), t0 = 0, raf = 0, prog = 1;
    let ser = null, chart = null, req = () => {};
    const X = (i) => chart.timeScale().logicalToCoordinate(S.s0 + i), Yp = (v) => ser.priceToCoordinate(v);
    const stage = (a, b) => ease((prog - a) / (b - a));
    const drawBottom = (ctx, sz) => {
      if (!S) return; const right = sz.width, x1 = X(S.n - 1) ?? right;
      const box = (i, lo, hi, col, a, label) => { const xa = X(i), ya = Yp(hi), yb = Yp(lo); if (xa == null || ya == null || yb == null || a <= 0) return; ctx.globalAlpha = a; ctx.fillStyle = col + '.14)'; ctx.fillRect(xa, ya, right - xa, yb - ya); ctx.strokeStyle = col + '.45)'; ctx.lineWidth = 1; ctx.strokeRect(xa + 0.5, ya + 0.5, right - xa - 1, yb - ya - 1); ctx.globalAlpha = 1; if (label) tag(ctx, Math.min(right - 30, xa + 26), (ya + yb) / 2, label, col + '.85)', '#0b0b0a', a); };
      const aG = stage(0.54, 0.6); for (const g of S.fvgUp) box(g.i, g.lo, g.hi, G, aG, 'FVG'); for (const g of S.fvgDn) box(g.i, g.lo, g.hi, R, aG, 'FVG');
      const aZ = stage(0.56, 0.62); if (S.zone) box(S.zone.i, S.zone.lo, S.zone.hi, S.zone.dir === 1 ? G : R, aZ, S.zone.dir === 1 ? 'Demand' : 'Supply');
      // plan boxes to the right of the last bar
      const aP = stage(0.74, 0.8);
      if (S.plan && aP > 0) {
        const P = S.plan, xa = Math.min(x1 + 6, right - 60), xb = Math.min(right - 4, xa + Math.max(70, (right - xa) * 0.9)), ye = Yp(P.entry), ys = Yp(P.stop), yt = Yp(P.t1);
        if (ye != null && ys != null && yt != null) {
          ctx.globalAlpha = aP; ctx.fillStyle = R + '.20)'; ctx.fillRect(xa, Math.min(ye, ys), xb - xa, Math.abs(ys - ye)); ctx.fillStyle = G + '.20)'; ctx.fillRect(xa, Math.min(ye, yt), xb - xa, Math.abs(yt - ye));
          ctx.strokeStyle = W + '.7)'; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.moveTo(xa, ye); ctx.lineTo(xb, ye); ctx.stroke(); ctx.setLineDash([]);
          ctx.globalAlpha = 1;
        }
      }
    };
    const drawTop = (ctx, sz) => {
      if (!S) return; const right = sz.width;
      // swing labels
      const aS = stage(0.30, 0.36);
      if (aS > 0) for (const s of S.sw.slice(-7)) { if (!s.lab) continue; const x = X(s.i), y = Yp(s.v); if (x == null || y == null) continue; const up = s.t === 'H'; tag(ctx, x, y + (up ? -12 : 12), s.lab, (s.lab === 'HH' || s.lab === 'HL' ? G : R) + '.9)', '#0b0b0a', aS); }
      // structure breaks
      const aB = stage(0.38, 0.44);
      if (aB > 0) for (const b of S.brk) { const xa = X(b.from), xb = X(b.i), y = Yp(b.v); if (xa == null || xb == null || y == null) continue; const col = b.dir === 1 ? G : R; ctx.globalAlpha = aB; ctx.strokeStyle = col + '.9)'; ctx.lineWidth = 1.2; ctx.setLineDash(b.kind === 'CHoCH' ? [5, 3] : []); ctx.beginPath(); ctx.moveTo(xa, y); ctx.lineTo(xb, y); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; tag(ctx, (xa + xb) / 2, y + (b.dir === 1 ? -10 : 10), b.kind, col + '.9)', '#0b0b0a', aB); }
      // liquidity lines
      const aL = stage(0.46, 0.52);
      const liq = (s, txt, col) => { if (!s || aL <= 0) return; const xa = X(s.i), y = Yp(s.v); if (xa == null || y == null) return; ctx.globalAlpha = aL; ctx.strokeStyle = col + '.8)'; ctx.lineWidth = 1; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(xa, y); ctx.lineTo(right, y); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; tag(ctx, Math.min(right - 22, Math.max(xa + 18, right - 60)), y, txt, col + '.9)', '#0b0b0a', aL); };
      liq(S.bsl, 'BSL', B); liq(S.ssl, 'SSL', B);
      for (const e of [S.eqLast.H, S.eqLast.L]) if (e) { const xa = X(e.a.i), xb = X(e.b.i), y = Yp((e.a.v + e.b.v) / 2); if (xa != null && xb != null && y != null && aL > 0) { ctx.globalAlpha = aL; ctx.strokeStyle = Y + '.9)'; ctx.beginPath(); ctx.moveTo(xa, y); ctx.lineTo(xb, y); ctx.stroke(); ctx.globalAlpha = 1; tag(ctx, (xa + xb) / 2, y + (e.t === 'H' ? -10 : 10), e.t === 'H' ? 'EQH' : 'EQL', Y + '.9)', '#0b0b0a', aL); } }
      // Fibonacci
      const aF = stage(0.62, 0.68);
      if (S.fib && aF > 0) { const xa = X(S.fib.i0); if (xa != null) for (const f of S.fib.lv) { const y = Yp(f.v); if (y == null) continue; ctx.globalAlpha = aF * 0.9; ctx.strokeStyle = (f.r === 0.618 ? Y : W) + '.55)'; ctx.setLineDash([1, 3]); ctx.beginPath(); ctx.moveTo(xa, y); ctx.lineTo(right, y); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; tag(ctx, xa + 20, y, String(f.r), (f.r === 0.618 ? Y : W) + '.85)', '#0b0b0a', aF); } }
      // plan labels
      const aP = stage(0.74, 0.8);
      if (S.plan && aP > 0) { const P = S.plan, x1 = X(S.n - 1) ?? right, xa = Math.min(x1 + 6, right - 60), xr = Math.min(right - 40, xa + 50); const lab = (v, txt, col) => { const y = Yp(v); if (y != null) tag(ctx, xr, y, txt, col, '#0b0b0a', aP); }; lab(P.stop, 'Stop ' + usd(P.stop), R + '.95)'); lab(P.entry, 'Entry ' + usd(P.entry), W + '.95)'); lab(P.t1, 'Target ' + usd(P.t1) + ' · 1:' + P.rr.toFixed(1), G + '.95)'); }
      // projected path: from the last close to the entry, then on to the first target, drawn as it goes
      const aA = stage(0.76, 0.95);
      if (S.plan && aA > 0) {
        const P = S.plan, x1 = X(S.n - 1) ?? right, xa = Math.min(x1 + 6, right - 60), xb = Math.min(right - 4, xa + Math.max(70, (right - xa) * 0.9)), yc = Yp(S.price), ye = Yp(P.entry), yt = Yp(P.t1);
        if (yc != null && ye != null && yt != null) {
          const ex = xa + (xb - xa) * 0.32, q = (a, c, b, t) => (1 - t) * (1 - t) * a + 2 * (1 - t) * t * c + t * t * b, pts = [];
          for (let k = 0; k <= 24; k++) { const t = k / 24; pts.push([q(x1, (x1 + ex) / 2, ex, t), q(yc, ye + (P.dir === 1 ? 14 : -14), ye, t)]); }
          // second half: an arch like a thrown ball, lifting toward the stop side first, then falling to the target
          const lift = (P.dir === 1 ? 1 : -1) * Math.min(40, Math.abs(yt - ye) * 0.35);
          for (let k = 1; k <= 30; k++) { const t = k / 30; pts.push([ex + (xb - 10 - ex) * t, ye + (yt - ye) * t * t + Math.sin(t * Math.PI) * lift]); }
          const m = Math.max(2, Math.round(pts.length * aA));
          const lightBg = (() => { try { const m = getComputedStyle(document.body).backgroundColor.match(/\d+/g); return m && (+m[0] * 0.3 + +m[1] * 0.59 + +m[2] * 0.11) > 140; } catch { return false; } })(), ink = lightBg ? 'rgba(15,23,42,.9)' : 'rgba(255,255,255,.95)';
          ctx.strokeStyle = ink; ctx.lineWidth = 2; ctx.shadowColor = (P.dir === 1 ? G : R) + '.9)'; ctx.shadowBlur = 8; ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let k = 1; k < m; k++) ctx.lineTo(pts[k][0], pts[k][1]); ctx.stroke(); ctx.shadowBlur = 0;
          const [hx, hy] = pts[m - 1], [px, py] = pts[Math.max(0, m - 3)], an = Math.atan2(hy - py, hx - px);
          ctx.fillStyle = ink; ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx - 9 * Math.cos(an - 0.45), hy - 9 * Math.sin(an - 0.45)); ctx.lineTo(hx - 9 * Math.cos(an + 0.45), hy - 9 * Math.sin(an + 0.45)); ctx.closePath(); ctx.fill();
        }
      }
      // summary pill once the scan has finished
      const aD = stage(0.9, 1);
      if (aD > 0) { const txt = 'CHART SCAN · ' + (S.trend === 1 ? 'UPTREND' : S.trend === -1 ? 'DOWNTREND' : 'NO CLEAR TREND') + (S.plan ? ' · EXAMPLE ' + (S.plan.dir === 1 ? 'LONG' : 'SHORT') + ' 1:' + S.plan.rr.toFixed(1) : ''); ctx.font = '600 10.5px "IBM Plex Sans",system-ui,sans-serif'; const w = ctx.measureText(txt).width + 18; tag(ctx, 10 + w / 2, 14, txt, 'rgba(15,17,21,.85)', S.trend === 1 ? '#4ade80' : S.trend === -1 ? '#fb7185' : '#e5e7eb', aD); }
      if (prog >= 1) return;
      // ---------- the scan: an orb of particles with little robot helpers that fly out and place each label ----------
      const now = performance.now() / 1000, ox = sz.width * 0.5, oy = sz.height * 0.45;
      const orbA = Math.min(1, prog / 0.06) * (prog > 0.8 ? Math.max(0, 1 - (prog - 0.8) / 0.1) : 1);
      if (orbA > 0) {
        const gl = ctx.createRadialGradient(ox, oy, 0, ox, oy, 70); gl.addColorStop(0, 'rgba(56,189,248,.28)'); gl.addColorStop(1, 'rgba(56,189,248,0)'); ctx.globalAlpha = orbA; ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(ox, oy, 70, 0, 6.283); ctx.fill();
        for (let k = 0; k < 140; k++) { const a = k * 2.399 + now * (0.4 + (k % 5) * 0.12), r = 6 + ((k * 37) % 60) * (0.75 + 0.25 * Math.sin(now * 1.7 + k)); ctx.globalAlpha = (0.2 + ((k * 13) % 10) / 13) * orbA; ctx.fillStyle = k % 7 === 0 ? 'rgba(244,114,182,1)' : k % 3 === 0 ? 'rgba(167,139,250,1)' : 'rgba(125,211,252,1)'; ctx.beginPath(); ctx.arc(ox + Math.cos(a) * r, oy + Math.sin(a) * r * 0.85, k % 9 === 0 ? 1.9 : 1.1, 0, 6.283); ctx.fill(); }
        ctx.globalAlpha = orbA; ctx.font = '800 22px "IBM Plex Sans",system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(196,181,253,1)'; ctx.shadowColor = 'rgba(139,92,246,.95)'; ctx.shadowBlur = 16; ctx.fillText('SCAN', ox, oy); ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      }
      // where each helper goes (the first label of its group)
      const at = (fn) => { try { const r = fn(); return r && r[0] != null && r[1] != null ? r : null; } catch { return null; } };
      const lastSw = S.sw.slice(-7).filter((x) => x.lab).pop(), lastB = S.brk[S.brk.length - 1], g0 = S.fvgUp[0] || S.fvgDn[0], P0 = S.plan;
      const x1 = X(S.n - 1) ?? right, pxa = Math.min(x1 + 6, right - 60);
      const goals = [
        [0.22, 0.30, at(() => lastSw && [X(lastSw.i), Yp(lastSw.v) + (lastSw.t === 'H' ? -26 : 26)])],
        [0.30, 0.38, at(() => lastB && [(X(lastB.from) + X(lastB.i)) / 2, Yp(lastB.v) + (lastB.dir === 1 ? -24 : 24)])],
        [0.38, 0.46, at(() => (S.bsl || S.ssl) && [right - 60, Yp((S.bsl || S.ssl).v) - 14])],
        [0.46, 0.54, at(() => (g0 || S.zone) && [X((g0 || S.zone).i) + 26, Yp(((g0 || S.zone).lo + (g0 || S.zone).hi) / 2) - 16])],
        [0.54, 0.62, at(() => S.fib && [X(S.fib.i0) + 20, Yp(S.fib.lv[1].v) - 16])],
        [0.66, 0.74, at(() => P0 && [Math.min(right - 40, pxa + 50), Yp(P0.entry) - 16])],
      ];
      const COLS = ['#34d399', '#a78bfa', '#60a5fa', '#f472b6', '#fbbf24', '#fb923c'];
      goals.forEach(([go, arrive, goal], k) => {
        const orbit = [ox + Math.cos(now * 1.6 + k * 1.047) * 46, oy + Math.sin(now * 1.6 + k * 1.047) * 34];
        if (prog < 0.04 || !goal && prog > go) return;
        let x = orbit[0], y = orbit[1];
        if (goal && prog >= go) { const t = ease(Math.min(1, (prog - go) / (arrive - go))); x = orbit[0] + (goal[0] - orbit[0]) * t; y = orbit[1] + (goal[1] - orbit[1]) * t - Math.sin(t * Math.PI) * 40; if (t >= 1) y += Math.sin(now * 4 + k) * 2.5;
          if (t > 0 && t < 1) for (let j = 1; j <= 5; j++) { const tt = Math.max(0, t - j * 0.05), xx = orbit[0] + (goal[0] - orbit[0]) * tt, yy = orbit[1] + (goal[1] - orbit[1]) * tt - Math.sin(tt * Math.PI) * 40; ctx.globalAlpha = 0.35 - j * 0.06; ctx.fillStyle = COLS[k]; ctx.beginPath(); ctx.arc(xx, yy, 3.5 - j * 0.5, 0, 6.283); ctx.fill(); } }
        const a = Math.min(1, prog / 0.08) * (prog > 0.9 ? Math.max(0, 1 - (prog - 0.9) / 0.1) : 1);
        bot(ctx, x, y, 7.5, COLS[k], a, now + k);
      });
    };
    const view = (z, fn) => ({ zOrder: () => z, renderer: () => ({ draw(t) { t.useMediaCoordinateSpace(({ context, mediaSize }) => { try { fn(context, mediaSize); } catch (e) { /* ignore a bad frame */ } }); } }) });
    const PR = { attached(a) { ser = a.series; chart = a.chart; req = a.requestUpdate; }, detached() {}, updateAllViews() {}, paneViews() { return [view('bottom', drawBottom), view('top', drawTop)]; } };
    cs.attachPrimitive(PR);
    const tick = () => { prog = Math.min(1, (performance.now() - t0) / 5200); req(); if (prog < 1) raf = requestAnimationFrame(tick); };
    const replay = () => { cancelAnimationFrame(raf); t0 = performance.now(); prog = 0; raf = requestAnimationFrame(tick); card.classList.add('scanning'); setTimeout(() => card.classList.remove('scanning'), 5200); };

    // ---------- the card under the chart ----------
    const card = document.createElement('section'); card.className = 'scanbox'; card.setAttribute('aria-label', 'Chart scan');
    if (o.after && o.after.parentNode) o.after.after(card);
    const bi = (en, th) => `<span class="mn-en">${en}</span><span class="mn-th" lang="th">${th}</span>`;
    const paint = () => {
      if (!S) { card.innerHTML = `<div class="sc-head"><span class="sc-kick">CHART SCAN</span></div><p>${bi('Not enough bars on this chart to scan.', 'จำนวนแท่งเทียนบนกราฟน้อยเกินไปที่จะสแกน')}</p>`; return; }
      const L = S.last, tr = S.trend;
      const trEn = tr === 1 ? 'Up (bullish): the latest break was above a swing high.' : tr === -1 ? 'Down (bearish): the latest break was below a swing low.' : 'No clear structure yet.';
      const trTh = tr === 1 ? 'ขาขึ้น: การทะลุล่าสุดเกิดเหนือจุดสูงของสวิง' : tr === -1 ? 'ขาลง: การทะลุล่าสุดเกิดใต้จุดต่ำของสวิง' : 'ยังไม่มีโครงสร้างชัดเจน';
      const row = (k, en, th) => `<div class="sc-r"><span class="sc-k">${k}</span><span>${bi(en, th)}</span></div>`;
      const rows = [];
      rows.push(row(bi('Trend', 'แนวโน้ม'), trEn, trTh));
      if (L) rows.push(row(bi('Last break', 'การทะลุล่าสุด'), `${L.kind} ${L.dir === 1 ? 'up' : 'down'} on ${fdate(S.d[L.i])} through ${usd(L.v)}${L.kind === 'CHoCH' ? ' (first sign the trend may be turning)' : ' (the trend continued)'}.`, `${L.kind} ${L.dir === 1 ? 'ขึ้น' : 'ลง'} วันที่ ${fdate(S.d[L.i], 1)} ผ่าน ${usd(L.v)}${L.kind === 'CHoCH' ? ' (สัญญาณแรกว่าแนวโน้มอาจเปลี่ยน)' : ' (แนวโน้มเดิมดำเนินต่อ)'}`));
      rows.push(row(bi('Liquidity', 'สภาพคล่อง'), `Above: ${S.bsl ? usd(S.bsl.v) + ' (' + pct(S.bsl.v / S.price - 1) + ')' : 'none (at a new high)'} · Below: ${S.ssl ? usd(S.ssl.v) + ' (' + pct(S.ssl.v / S.price - 1) + ')' : 'none (at a new low)'}${S.eqLast.H ? ' · equal highs near ' + usd(S.eqLast.H.b.v) : ''}${S.eqLast.L ? ' · equal lows near ' + usd(S.eqLast.L.b.v) : ''}.`, `ด้านบน: ${S.bsl ? usd(S.bsl.v) + ' (' + pct(S.bsl.v / S.price - 1) + ')' : 'ไม่มี (อยู่ที่จุดสูงใหม่)'} · ด้านล่าง: ${S.ssl ? usd(S.ssl.v) + ' (' + pct(S.ssl.v / S.price - 1) + ')' : 'ไม่มี (อยู่ที่จุดต่ำใหม่)'}${S.eqLast.H ? ' · จุดสูงเท่ากันใกล้ ' + usd(S.eqLast.H.b.v) : ''}${S.eqLast.L ? ' · จุดต่ำเท่ากันใกล้ ' + usd(S.eqLast.L.b.v) : ''}`));
      const gEn = [...S.fvgUp.map((g) => 'below ' + usd(g.lo) + '–' + usd(g.hi)), ...S.fvgDn.map((g) => 'above ' + usd(g.lo) + '–' + usd(g.hi))], gTh = [...S.fvgUp.map((g) => 'ด้านล่าง ' + usd(g.lo) + '–' + usd(g.hi)), ...S.fvgDn.map((g) => 'ด้านบน ' + usd(g.lo) + '–' + usd(g.hi))];
      rows.push(row(bi('Open gaps (FVG)', 'ช่องว่างราคา (FVG)'), gEn.length ? gEn.join('; ') + '.' : 'None unfilled nearby.', gTh.length ? gTh.join('; ') : 'ไม่มีช่องว่างที่ยังไม่ถูกเติมใกล้ๆ'));
      if (S.zone) rows.push(row(bi(S.zone.dir === 1 ? 'Demand zone' : 'Supply zone', S.zone.dir === 1 ? 'โซนอุปสงค์' : 'โซนอุปทาน'), `${usd(S.zone.lo)}–${usd(S.zone.hi)}, the last ${S.zone.dir === 1 ? 'down' : 'up'} candle before the move that made the break.`, `${usd(S.zone.lo)}–${usd(S.zone.hi)} แท่งเทียน${S.zone.dir === 1 ? 'ขาลง' : 'ขาขึ้น'}สุดท้ายก่อนการเคลื่อนไหวที่ทำให้เกิดการทะลุ`));
      if (S.fib) rows.push(row(bi('Fibonacci', 'ฟีโบนัชชี'), `Latest leg ${usd(S.fib.a)} → ${usd(S.fib.b)}: 0.5 at ${usd(S.fib.lv[0].v)}, 0.618 at ${usd(S.fib.lv[1].v)}, 0.786 at ${usd(S.fib.lv[2].v)}.`, `ขาล่าสุด ${usd(S.fib.a)} → ${usd(S.fib.b)}: 0.5 ที่ ${usd(S.fib.lv[0].v)} 0.618 ที่ ${usd(S.fib.lv[1].v)} 0.786 ที่ ${usd(S.fib.lv[2].v)}`));
      const P = S.plan;
      const planHtml = P ? `<div class="sc-plan ${P.dir === 1 ? 'up' : 'dn'}"><div class="sc-pk">${bi('Example plan (' + (P.dir === 1 ? 'with the uptrend' : 'with the downtrend') + ')', 'แผนตัวอย่าง (' + (P.dir === 1 ? 'ตามแนวโน้มขาขึ้น' : 'ตามแนวโน้มขาลง') + ')')}</div>
        <div class="sc-pg"><div><small>${bi('Entry', 'จุดเข้า')}</small><b>${usd(P.entry)}</b><small>${P.now ? bi('near the price now', 'ใกล้ราคาปัจจุบัน') : bi('a pullback to ' + pct(P.entry / S.price - 1), 'รอราคาย่อ ' + pct(P.entry / S.price - 1))}</small></div><div><small>${bi('Stop (wrong if hit)', 'จุดตัดขาดทุน')}</small><b class="dn">${usd(P.stop)}</b><small>${pct(P.stop / P.entry - 1)}</small></div><div><small>${bi('Target 1', 'เป้าหมาย 1')}</small><b class="up">${usd(P.t1)}</b><small>${bi('reward/risk 1:' + P.rr.toFixed(1), 'ผลตอบแทนต่อความเสี่ยง 1:' + P.rr.toFixed(1))}</small></div><div><small>${bi('Target 2 (1.618)', 'เป้าหมาย 2 (1.618)')}</small><b class="up">${usd(P.t2)}</b><small>1:${P.rr2.toFixed(1)}</small></div></div></div>`
        : `<p class="sc-none">${bi('No example plan: the levels on this chart do not give at least 1:1 reward to risk right now.', 'ไม่มีแผนตัวอย่าง: ระดับราคาบนกราฟนี้ยังให้ผลตอบแทนต่อความเสี่ยงไม่ถึง 1:1')}</p>`;
      card.innerHTML = `<div class="sc-head"><span class="sc-kick">CHART SCAN · ${bi('RULE-BASED', 'ตามกฎ')}</span><button type="button" class="sc-again" data-scan-again>${bi('Scan again', 'สแกนอีกครั้ง')}</button></div>
        <div class="sc-rows">${rows.join('')}</div>${planHtml}
        <details class="sc-help"><summary>${bi('What the labels mean', 'ความหมายของป้ายบนกราฟ')}</summary><p>${bi('HH/HL: higher high / higher low (uptrend). LH/LL: lower high / lower low (downtrend). BOS: break of structure, the trend continues. CHoCH: change of character, the first break against the trend. BSL/SSL: buy-side / sell-side liquidity, swing highs and lows where many stop orders tend to sit. EQH/EQL: equal highs or lows. FVG: fair value gap, a fast move that left a price gap price often revisits. Demand/Supply: the last opposite candle before a strong move. 0.5/0.618/0.786: Fibonacci pullback levels of the latest leg.', 'HH/HL: จุดสูงที่สูงขึ้น / จุดต่ำที่สูงขึ้น (ขาขึ้น) LH/LL: จุดสูงที่ต่ำลง / จุดต่ำที่ต่ำลง (ขาลง) BOS: การทะลุโครงสร้าง แนวโน้มเดิมต่อ CHoCH: การเปลี่ยนลักษณะ การทะลุสวนแนวโน้มครั้งแรก BSL/SSL: สภาพคล่องฝั่งซื้อ/ขาย จุดสูงและต่ำของสวิงที่มักมีคำสั่งตัดขาดทุนรออยู่ EQH/EQL: จุดสูงหรือต่ำที่เท่ากัน FVG: ช่องว่างราคาจากการเคลื่อนไหวเร็ว ซึ่งราคามักกลับมาเติม Demand/Supply: แท่งเทียนสวนทางสุดท้ายก่อนการเคลื่อนไหวแรง 0.5/0.618/0.786: ระดับย่อตัวฟีโบนัชชีของขาล่าสุด')}</p></details>
        <p class="sc-foot">${bi('Worked out by fixed rules from the prices on this chart, not by an AI and not a forecast. The example plan shows how such levels are often used; it is not a recommendation to buy or sell.', 'คำนวณด้วยกฎตายตัวจากราคาบนกราฟนี้ ไม่ใช่ AI และไม่ใช่การพยากรณ์ แผนตัวอย่างแสดงวิธีที่มักใช้ระดับราคาเหล่านี้ ไม่ใช่คำแนะนำให้ซื้อหรือขาย')}</p>`;
    };
    card.addEventListener('click', (e) => { if (e.target.closest('[data-scan-again]')) { focus(); replay(); } });
    paint();
    // like the video: zoom to the last few months with room on the right for the example plan
    const focus = () => { try { const N = p.c.length, sm = window.innerWidth < 600, span = Math.min(N, sm ? 55 : 120); o.ch.timeScale().setVisibleLogicalRange({ from: N - span, to: N - 1 + Math.round(span * (sm ? 0.45 : 0.18)) }); } catch {} };
    if (o.play) { focus(); replay(); } else { prog = 1; }
    return {
      update(np) { p = np; S = calc(p); paint(); req(); },
      replay,
      destroy() { cancelAnimationFrame(raf); try { cs.detachPrimitive(PR); } catch {} card.remove(); },
    };
  }
  window.RDScan = { mount, calc };
})();
