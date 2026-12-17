/* Research Deck "Trend gate": a three-step trading framework drawn on the chart.
   1. Direction (the gate): the 13-period EMA above the 34-period EMA AND the price above the daily
      50-day EMA -> green (look for longs only); both below -> red (shorts only); they disagree -> stay out.
   2. Entry: the ATR trailing line (10 periods x 3) turns in the gate's direction, or the gate opens while
      it already points that way. "Strong" (★) when volume is at least 1.2x its 20-bar average.
   3. Exit: the first stop is 2 x ATR(14) from the entry; that distance is 1R. The trade closes at the stop,
      or when the trailing line turns against it. Each closed trade is labelled with its result in R.
   A trade-manager card under the chart shows the open trade, position size from your account and risk %,
   and what a losing streak would cost. Rule-based and educational: not a recommendation.
   Usage: RDGate.mount({L, ch, cs, bars:{d,o,h,l,c,v,dk?}, daily?:{d,c}, intraday?, after}) -> {update(bars), destroy()} */
(function () {
  'use strict';
  const ema = (a, n) => { const k = 2 / (n + 1); let p = null, s = 0; return a.map((x, i) => { if (i < n - 1) { s += x; return null; } if (p == null) { s += x; p = s / n; return p; } p = x * k + p * (1 - k); return p; }); };
  const atr = (h, l, c, n) => { const o = []; let a = null; for (let i = 0; i < c.length; i++) { const tr = i ? Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1])) : h[i] - l[i]; a = a == null ? tr : (a * (n - 1) + tr) / n; o.push(i < n - 1 ? null : a); } return o; };
  const fmt = (x) => (x == null ? '–' : Math.abs(x) >= 1000 ? x.toLocaleString('en-US', { maximumFractionDigits: 2 }) : Math.abs(x) >= 1 ? x.toFixed(2) : x.toPrecision(3));
  const R = (x) => (x >= 0 ? '+' : '') + x.toFixed(1) + 'R';
  const GREEN = '#22c55e', RED = '#f43f5e';

  // the daily 50-day EMA to compare each bar with: on daily charts the bar's own value; on intraday charts
  // the value from the previous completed day (no peeking at today's close)
  function daily50(bars, daily, intraday) {
    if (!intraday) return ema(bars.c, 50);
    if (!daily || !daily.c || daily.c.length < 50) return bars.c.map(() => null);
    const e = ema(daily.c, 50), out = []; let j = -1;
    for (let i = 0; i < bars.c.length; i++) { const dk = bars.dk[i]; while (j + 1 < daily.d.length && daily.d[j + 1] < dk) j++; out.push(j >= 0 ? e[j] : null); }
    return out;
  }

  function compute(b, d50) {
    const { o, h, l, c, v } = b, n = c.length;
    const e13 = ema(c, 13), e34 = ema(c, 34), A = atr(h, l, c, 14), A10 = atr(h, l, c, 10);
    const gate = c.map((x, i) => (e13[i] == null || e34[i] == null || d50[i] == null ? 0 : e13[i] > e34[i] && x > d50[i] ? 1 : e13[i] < e34[i] && x < d50[i] ? -1 : 0));
    // ATR trailing line (supertrend style)
    const up = [], dn = [], dir = [], line = [];
    for (let i = 0; i < n; i++) {
      if (A10[i] == null) { up.push(null); dn.push(null); dir.push(0); line.push(null); continue; }
      const m = (h[i] + l[i]) / 2, bu = m - 3 * A10[i], bd = m + 3 * A10[i];
      const pu = up[i - 1], pd = dn[i - 1];
      const u = pu != null && c[i - 1] > pu ? Math.max(bu, pu) : bu, dd = pd != null && c[i - 1] < pd ? Math.min(bd, pd) : bd;
      let dr = dir[i - 1] || 1; if (pd != null && c[i] > pd) dr = 1; else if (pu != null && c[i] < pu) dr = -1;
      up.push(u); dn.push(dd); dir.push(dr); line.push(dr === 1 ? u : dd);
    }
    // average volume of the previous 20 bars
    const vavg = c.map((_, i) => { if (i < 20) return null; let s = 0; for (let k = i - 20; k < i; k++) s += v[k] || 0; return s / 20; });
    const trades = []; let pos = null;
    for (let i = 1; i < n; i++) {
      if (pos) {
        const s = pos.side, hit = s > 0 ? l[i] <= pos.stop : h[i] >= pos.stop;
        let px = null, why = '';
        if (hit) { px = s > 0 ? Math.min(o[i], pos.stop) : Math.max(o[i], pos.stop); why = 'stop'; }
        else if (dir[i] === -s) { px = c[i]; why = 'trail'; }
        if (px != null) { pos.exit = i; pos.px = px; pos.why = why; pos.r = ((px - pos.entry) * s) / pos.risk; trades.push(pos); pos = null; }  // a flip can open the other side on the same bar
      }
      if (!pos && A[i]) {
        for (const s of [1, -1]) {
          if (gate[i] === s && dir[i] === s && (dir[i - 1] !== s || gate[i - 1] !== s)) {
            const risk = 2 * A[i];
            pos = { side: s, i, entry: c[i], stop: c[i] - s * risk, risk, strong: !!(vavg[i] && v[i] >= 1.2 * vavg[i]), vol: vavg[i] ? v[i] / vavg[i] : null };
            break;
          }
        }
      }
    }
    if (pos) pos.r = ((c[n - 1] - pos.entry) * pos.side) / pos.risk;
    return { n, e13, e34, d50, gate, line, dir, trades, open: pos, A };
  }

  function prim(draw) { let ser = null, chart = null, req = () => {}; return { attached(a) { ser = a.series; chart = a.chart; req = a.requestUpdate; }, detached() {}, updateAllViews() {}, update() { req(); }, paneViews() { return [{ zOrder: () => 'bottom', renderer: () => ({ draw(t) { t.useMediaCoordinateSpace(({ context, mediaSize }) => draw(context, mediaSize, ser, chart)); } }) }]; } }; }
  // labels never pile up: a label that would overlap one already drawn becomes a small dot
  function pill(ctx, txt, x, y, bg, fg, used) { ctx.font = '700 11px system-ui,-apple-system,sans-serif'; const w = ctx.measureText(txt).width + 10;
    if (used) { const rc = [x - w / 2 - 2, y - 11, x + w / 2 + 2, y + 11]; if (used.some((u) => rc[0] < u[2] && rc[2] > u[0] && rc[1] < u[3] && rc[3] > u[1])) { ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(x, y, 3.5, 0, 7); ctx.fill(); return; } used.push(rc); }
    ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - w / 2, y - 9, w, 18, 4) : ctx.rect(x - w / 2, y - 9, w, 18); ctx.fill(); ctx.fillStyle = fg; ctx.textBaseline = 'middle'; ctx.textAlign = 'center'; ctx.fillText(txt, x, y + 0.5); ctx.textAlign = 'left'; }

  function mount(o) {
    const { ch, cs } = o; let b = o.bars, S = compute(b, daily50(b, o.daily, o.intraday));
    const dark = () => (document.documentElement.dataset.theme === 'dark') || (document.documentElement.dataset.theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
    const P = prim((ctx, sz, ser, chart) => {
      const ts = chart.timeScale(), r = ts.getVisibleLogicalRange(); if (!r) return;
      const i0 = Math.max(0, Math.floor(r.from) - 1), i1 = Math.min(S.n - 1, Math.ceil(r.to) + 1), X = (i) => ts.logicalToCoordinate(i), Y = (v) => (v == null ? null : ser.priceToCoordinate(v));
      const bw = Math.max(1, ts.width() / Math.max(1, r.to - r.from)), dk = dark();
      // 1. the gate as a background band: green, red, or nothing (stay out)
      for (let i = i0; i <= i1; i++) { const g = S.gate[i]; if (!g) continue; const x = X(i); if (x == null) continue; ctx.fillStyle = g > 0 ? (dk ? 'rgba(34,197,94,.10)' : 'rgba(34,197,94,.09)') : (dk ? 'rgba(244,63,94,.10)' : 'rgba(244,63,94,.08)'); ctx.fillRect(x - bw / 2, 0, bw + 0.5, sz.height); }
      // ribbon: 13 vs 34 EMA, filled
      for (let i = i0; i < i1; i++) {
        const a1 = Y(S.e13[i]), a2 = Y(S.e13[i + 1]), b1 = Y(S.e34[i]), b2 = Y(S.e34[i + 1]), x1 = X(i), x2 = X(i + 1);
        if ([a1, a2, b1, b2, x1, x2].some((q) => q == null)) continue;
        ctx.beginPath(); ctx.moveTo(x1, a1); ctx.lineTo(x2, a2); ctx.lineTo(x2, b2); ctx.lineTo(x1, b1); ctx.closePath();
        ctx.fillStyle = S.e13[i] >= S.e34[i] ? 'rgba(34,197,94,.28)' : 'rgba(244,63,94,.26)'; ctx.fill();
      }
      const path = (arr, col, w) => { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); let st = false; for (let i = i0; i <= i1; i++) { const x = X(i), y = Y(arr[i]); if (x == null || y == null) { st = false; continue; } st ? ctx.lineTo(x, y) : (ctx.moveTo(x, y), (st = true)); } ctx.stroke(); };
      path(S.e13, dk ? 'rgba(240,242,248,.85)' : 'rgba(40,44,56,.8)', 1.3);
      path(S.e34, dk ? 'rgba(160,200,180,.9)' : 'rgba(30,120,80,.85)', 1.6);
      // 2. ATR trailing line as steps: green below price in an up-move, red above it in a down-move
      ctx.lineWidth = 2;
      for (let i = Math.max(i0, 1); i <= i1; i++) {
        const a = S.line[i - 1], c2 = S.line[i]; if (a == null || c2 == null) continue;
        const xa = X(i - 1), xb = X(i), ya = Y(a), yb = Y(c2); if ([xa, xb, ya, yb].some((q) => q == null)) continue;
        if (S.dir[i] !== S.dir[i - 1]) continue;   // break the line where it flips side
        ctx.strokeStyle = S.dir[i] > 0 ? GREEN : RED; ctx.beginPath(); ctx.moveTo(xa, ya); ctx.lineTo(xb, ya); ctx.lineTo(xb, yb); ctx.stroke();
      }
      // 3. entries and results
      const all = S.trades.concat(S.open ? [S.open] : []), used = [];
      for (const t of all) {
        const up = t.side > 0, ib = t.i;
        if (ib >= i0 && ib <= i1) { const x = X(ib), y = Y(up ? b.l[ib] : b.h[ib]); if (x != null && y != null) pill(ctx, (up ? 'B' : 'S') + (t.strong ? '★' : ''), x, up ? y + 16 : y - 16, up ? GREEN : RED, '#0b0d12', used); }
        const ie = t.exit; if (ie == null || ie < i0 || ie > i1) continue;
        const x = X(ie), y = Y(up ? b.h[ie] : b.l[ie]); if (x == null || y == null) continue;
        pill(ctx, R(t.r), x, up ? y - 16 : y + 16, t.r >= 0 ? GREEN : RED, '#0b0d12', used);
      }
      // the open trade's stop (1R) as a dashed line from the entry
      if (S.open) { const t = S.open, x = X(t.i), y = Y(t.stop); if (x != null && y != null) { ctx.setLineDash([5, 4]); ctx.strokeStyle = RED; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(sz.width, y); ctx.stroke(); ctx.setLineDash([]); ctx.font = '700 11px system-ui,-apple-system,sans-serif'; ctx.fillStyle = RED; ctx.textBaseline = 'bottom'; ctx.fillText('Stop · 2×ATR = 1R', Math.min(x + 6, sz.width - 120), y - 3); } }
    });
    cs.attachPrimitive(P);

    // trade manager card under the chart
    const box = document.createElement('section'); box.className = 'gatebox'; box.setAttribute('aria-label', 'Trend gate trade manager');
    if (o.after && o.after.parentNode) o.after.after(box);
    const paint = () => {
      const n = S.n, g = S.gate[n - 1], c = b.c[n - 1], up13 = S.e13[n - 1] != null && S.e13[n - 1] > S.e34[n - 1], above = S.d50[n - 1] != null && c > S.d50[n - 1];
      const acct = (window.RDA && RDA.account && RDA.account()) || {}, risk = +acct.risk || 1, size = +acct.size || 0, thb = acct.ccy === 'THB';
      const t = S.open, tr = S.trades, wins = tr.filter((x) => x.r > 0), tot = tr.reduce((s, x) => s + x.r, 0);
      let streak = 0, cur = 0; for (const x of tr) { cur = x.r <= 0 ? cur + 1 : 0; streak = Math.max(streak, cur); }
      const best = tr.reduce((m, x) => Math.max(m, x.r), -Infinity);
      const dd = (k) => '−' + ((1 - Math.pow(1 - risk / 100, k)) * 100).toFixed(1) + '%';
      const gateTxt = g > 0 ? '<b style="color:' + GREEN + '">Green: long side only</b>' : g < 0 ? '<b style="color:' + RED + '">Red: short side only</b>' : '<b>Stay out: the two checks disagree</b>';
      const row = (k, v2, cls) => '<tr><th>' + k + '</th><td' + (cls ? ' class="' + cls + '"' : '') + '>' + v2 + '</td></tr>';
      let rows = '';
      if (t) {
        const per = t.risk, riskAmt = size ? (size * risk) / 100 : null;
        rows += row('Trade', (t.side > 0 ? 'Long' : 'Short') + ' · open' + (t.strong ? ' (Strong)' : ''), t.side > 0 ? 'g' : 'r');
        rows += row('Entry', fmt(t.entry) + (o.intraday ? '' : ' on ' + b.d[t.i]));
        rows += row('Stop (1R)', fmt(t.stop) + ' (' + ((per / t.entry) * 100).toFixed(2) + '%)', 'r');
        if (riskAmt && !thb) { const sh = Math.floor(riskAmt / per); rows += row('Risk in money', fmt(riskAmt) + ' (' + risk + '%)') + row('Position size', sh + ' shares') + row('Position value', fmt(sh * t.entry)); }
        else rows += row('Position size', thb ? 'Use Position size below (your account is in baht)' : 'Add your account size in Position size below');
        rows += row('Result now', R(t.r), t.r >= 0 ? 'g' : 'r');
      } else rows += row('Trade', 'None open. The next one starts when the trailing line turns ' + (g < 0 ? 'down' : 'up') + ' while the gate is ' + (g < 0 ? 'red' : 'green') + '.');
      rows += row('Losses in a row at ' + risk + '% risk', '5: ' + dd(5) + ' · 10: ' + dd(10) + ' · 15: ' + dd(15));
      const hist = tr.length ? tr.length + ' closed trades: ' + wins.length + ' wins (' + Math.round((wins.length / tr.length) * 100) + '%), total ' + R(tot) + ', best ' + R(best) + ', longest losing run ' + streak + '.' : 'No closed trades on this chart yet.';
      const chk = (ok) => (ok ? '<span class="g">↑</span>' : '<span class="r">↓</span>');
      box.innerHTML = '<h3>Trend gate · trade manager</h3><p class="gate-now">' + gateTxt + '</p><p class="gate-chk">' + chk(up13) + ' 13 EMA ' + (up13 ? 'above' : 'below') + ' the 34 EMA &nbsp; ' + chk(above) + ' Price ' + (above ? 'above' : 'below') + ' the daily 50-day EMA (' + fmt(S.d50[n - 1]) + ')</p><table>' + rows + '</table><p class="muted">On this chart: ' + hist + ' Most trades in a system like this are small losses; a few large wins carry it. Rule-based, not a recommendation, and past results do not predict future ones.</p>';
    };
    paint();
    const onAcct = () => paint(); if (window.RDA && RDA.on) RDA.on(onAcct);
    return {
      update(nb) { b = nb; S = compute(b, daily50(b, o.daily, o.intraday)); paint(); try { P.update(); } catch {} },
      destroy() { try { cs.detachPrimitive(P); } catch {} box.remove(); if (window.RDA && RDA.off) RDA.off(onAcct); },
      get state() { return S; }
    };
  }
  window.RDGate = { mount, compute: (b, daily, intraday) => compute(b, daily50(b, daily, intraday)) };
})();
