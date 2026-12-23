/* Research Deck "Trend fan" and "Trend radar".
   Trend fan: eight exponential averages (20, 25, 30 ... 55 periods) drawn as one shaded fan. It is green when the
   fast end is above the slow end (uptrend) and rose when below (downtrend); the shading is darker where the lines
   bunch together. Signals ("Bounce" in an uptrend, "Reject" in a downtrend) mark a candle that pushed into the fan
   from the far side and closed back out in the trend's direction, at least 5 candles after the last one. Each
   signal leaves a zone (the wick that pushed into the fan) that stays on the chart until a close goes through it.
   Trend radar: a small table on the chart with the trend, RSI (14) and Stochastic %K/%D (14, 3, 3) on several
   timeframes at once (15-minute and 1-hour candles when the live feed is available, daily and weekly).
   Rule-based and educational: not a recommendation.
   Usage: RDFan.mount({ch, cs, p:{d,o,h,l,c}, after, sym, daily:{d,o,h,l,c}, intraday, iv}) -> {update(p), destroy()} */
(function () {
  'use strict';
  const LENS = [20, 25, 30, 35, 40, 45, 50, 55], GAP = 8;
  const ema = (a, n) => { const k = 2 / (n + 1); let p = null; return a.map((x, i) => { p = p == null ? x : x * k + p * (1 - k); return i < n - 1 ? null : p; }); };
  const rsi = (c, n = 14) => { let g = 0, l = 0, out = null; for (let i = 1; i < c.length; i++) { const d = c[i] - c[i - 1], u = Math.max(d, 0), w = Math.max(-d, 0); if (i <= n) { g += u / n; l += w / n; } else { g = (g * (n - 1) + u) / n; l = (l * (n - 1) + w) / n; } if (i >= n) out = l ? 100 - 100 / (1 + g / l) : 100; } return out; };
  const stoch = (h, l, c, n = 14, s = 3, ds = 3) => { const raw = []; for (let i = n - 1; i < c.length; i++) { let hi = -Infinity, lo = Infinity; for (let j = i - n + 1; j <= i; j++) { hi = Math.max(hi, h[j]); lo = Math.min(lo, l[j]); } raw.push(hi > lo ? (c[i] - lo) / (hi - lo) * 100 : 50); } const sm = (a, k) => a.map((_, i) => (i < k - 1 ? null : a.slice(i - k + 1, i + 1).reduce((x, y) => x + y, 0) / k)).filter((x) => x != null); const K = sm(raw, s), D = sm(K, ds); return K.length && D.length ? [K[K.length - 1], D[D.length - 1]] : null; };

  function calc(p) {
    const n = p.c.length; if (n < 60) return null;
    const E = LENS.map((L) => ema(p.c, L)), top = [], bot = [], dir = [], sig = [];
    for (let i = 0; i < n; i++) {
      const v = E.map((e) => e[i]); if (v.some((x) => x == null)) { top.push(null); bot.push(null); dir.push(0); continue; }
      top.push(Math.max(...v)); bot.push(Math.min(...v)); dir.push(v[0] > v[v.length - 1] ? 1 : v[0] < v[v.length - 1] ? -1 : 0);
    }
    let lastSig = -99;
    for (let i = 1; i < n; i++) {
      if (top[i] == null || i - lastSig < GAP) continue;
      const o = p.o[i], h = p.h[i], l = p.l[i], c = p.c[i];
      if (dir[i] === -1 && h >= bot[i] && c < bot[i] && c < o) { sig.push({ i, t: -1, lo: Math.max(o, c), hi: h }); lastSig = i; }
      else if (dir[i] === 1 && l <= top[i] && c > top[i] && c > o) { sig.push({ i, t: 1, lo: l, hi: Math.min(o, c) }); lastSig = i; }
    }
    // zones stay until a close goes through them
    for (const s of sig) { s.end = n - 1; s.open = true; for (let j = s.i + 1; j < n; j++) if (s.t === -1 ? p.c[j] > s.hi : p.c[j] < s.lo) { s.end = j; s.open = false; break; } }
    return { E, top, bot, dir, sig, n };
  }
  // trend label for the radar: fan direction plus where the close sits
  function trendOf(p) {
    const F = calc(p); if (!F) return null; const i = F.n - 1, c = p.c[i];
    const t = F.dir[i] === 1 && c > F.bot[i] ? 1 : F.dir[i] === -1 && c < F.top[i] ? -1 : 0;
    return { t, rsi: rsi(p.c), st: stoch(p.h, p.l, p.c) };
  }
  const weekly = (p) => { const w = { d: [], o: [], h: [], l: [], c: [] }; let key = null; for (let i = 0; i < p.c.length; i++) { const d = new Date(String(p.d[i]) + 'T12:00:00Z'); const k = Math.floor((d.getTime() / 864e5 + 3) / 7); if (k !== key) { key = k; w.d.push(p.d[i]); w.o.push(p.o[i]); w.h.push(p.h[i]); w.l.push(p.l[i]); w.c.push(p.c[i]); } else { const j = w.c.length - 1; w.h[j] = Math.max(w.h[j], p.h[i]); w.l[j] = Math.min(w.l[j], p.l[i]); w.c[j] = p.c[i]; } } return w; };

  function mount(o) {
    const { cs } = o; let p = o.p, F = calc(p), ser = null, chart = null, req = () => {};
    const X = (i) => chart.timeScale().logicalToCoordinate(i), Y = (v) => ser.priceToCoordinate(v);
    const draw = (ctx, sz) => {
      if (!F) return; const ts = chart.timeScale(), r = ts.getVisibleLogicalRange(); if (!r) return;
      const i0 = Math.max(0, Math.floor(r.from) - 2), i1 = Math.min(F.n - 1, Math.ceil(r.to) + 2);
      // the fan: shade between neighbouring averages, colour by direction, darker where the lines are tight
      for (let k = 0; k < LENS.length - 1; k++) {
        const A = F.E[k], B = F.E[k + 1];
        for (let i = i0 + 1; i <= i1; i++) {
          if (A[i - 1] == null || B[i - 1] == null) continue;
          const xa = X(i - 1), xb = X(i); if (xa == null || xb == null) continue;
          const up = F.dir[i] === 1, base = up ? '16,185,129' : F.dir[i] === -1 ? '244,63,94' : '148,163,184';
          const spread = Math.abs(F.top[i] - F.bot[i]) / (p.c[i] || 1), a = Math.max(0.10, Math.min(0.32, 0.012 / Math.max(0.002, spread))) * (1 - k * 0.07);
          ctx.fillStyle = `rgba(${base},${a})`; ctx.beginPath(); ctx.moveTo(xa, Y(A[i - 1])); ctx.lineTo(xb, Y(A[i])); ctx.lineTo(xb, Y(B[i])); ctx.lineTo(xa, Y(B[i - 1])); ctx.closePath(); ctx.fill();
        }
      }
      // every average as a faint line, then the fast and slow edges stronger
      for (let k = 1; k < LENS.length - 1; k++) { ctx.lineWidth = 0.8; let started = false; ctx.beginPath(); for (let i = i0; i <= i1; i++) { const v = F.E[k][i]; if (v == null) continue; const x = X(i), y = Y(v); if (x == null || y == null) continue; ctx.strokeStyle = F.dir[i] === 1 ? 'rgba(16,185,129,.35)' : F.dir[i] === -1 ? 'rgba(244,63,94,.35)' : 'rgba(148,163,184,.3)'; if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y); } ctx.stroke(); }
      for (const [k, w] of [[0, 1.6], [LENS.length - 1, 1]]) { ctx.lineWidth = w; let started = false; ctx.beginPath(); for (let i = i0; i <= i1; i++) { const v = F.E[k][i]; if (v == null) continue; const x = X(i), y = Y(v); if (x == null || y == null) continue; ctx.strokeStyle = F.dir[i] === 1 ? 'rgba(16,185,129,.9)' : F.dir[i] === -1 ? 'rgba(244,63,94,.9)' : 'rgba(148,163,184,.8)'; if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y); } ctx.stroke(); }
      // zones from signals (open ones run to the right edge)
      for (const s of F.sig.slice(-12)) {
        if (s.end < i0) continue; const xa = X(s.i), xb = s.open ? sz.width : X(s.end), ya = Y(s.hi), yb = Y(s.lo); if (xa == null || xb == null || ya == null || yb == null) continue;
        const col = s.t === 1 ? '16,185,129' : '244,63,94';
        ctx.fillStyle = `rgba(${col},${s.open ? 0.16 : 0.07})`; ctx.fillRect(xa, Math.min(ya, yb), xb - xa, Math.max(2, Math.abs(yb - ya)));
        ctx.strokeStyle = `rgba(${col},${s.open ? 0.8 : 0.3})`; ctx.lineWidth = 1; ctx.strokeRect(xa + 0.5, Math.min(ya, yb) + 0.5, xb - xa - 1, Math.max(2, Math.abs(yb - ya)) - 1);
      }
    };
    const drawTop = (ctx) => {
      if (!F) return; const r = chart.timeScale().getVisibleLogicalRange(); if (!r) return;
      ctx.font = '600 10px "IBM Plex Mono",ui-monospace,monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const s of F.sig) {
        if (s.i < r.from - 2 || s.i > r.to + 2) continue; const x = X(s.i), y = Y(s.t === 1 ? p.l[s.i] : p.h[s.i]); if (x == null || y == null) continue;
        const txt = s.t === 1 ? 'Bounce' : 'Reject', w = ctx.measureText(txt).width + 10, yy = s.t === 1 ? y + 18 : y - 18, col = s.t === 1 ? '#10b981' : '#f43f5e';
        ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, y + (s.t === 1 ? 3 : -3)); ctx.lineTo(x, yy + (s.t === 1 ? -7 : 7)); ctx.stroke();
        ctx.fillStyle = col; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x - w / 2, yy - 7, w, 14, 3); else ctx.rect(x - w / 2, yy - 7, w, 14); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.fillText(txt, x, yy + 0.5);
      }
    };
    const view = (z, fn) => ({ zOrder: () => z, renderer: () => ({ draw(t) { t.useMediaCoordinateSpace(({ context, mediaSize }) => { try { fn(context, mediaSize); } catch (e) { /* ignore a bad frame */ } }); } }) });
    const PR = { attached(a) { ser = a.series; chart = a.chart; req = a.requestUpdate; }, detached() {}, updateAllViews() {}, paneViews() { return [view('bottom', draw), view('top', drawTop)]; } };
    cs.attachPrimitive(PR);

    // ---------- Trend radar: a small table over the chart ----------
    const host = o.after; let box = null, alive = true;
    if (host) { if (getComputedStyle(host).position === 'static') host.style.position = 'relative'; box = document.createElement('div'); box.className = 'radar'; box.setAttribute('aria-label', 'Trend radar'); host.appendChild(box); }
    const rows = {};
    const bi = (en, th) => `<span class="mn-en">${en}</span><span class="mn-th" lang="th">${th}</span>`;
    const cell = (r) => {
      if (!r) return `<td class="rd-na">–</td><td class="rd-na">–</td><td class="rd-na">–</td>`;
      const tr = r.t === 1 ? `<td class="rd-up">${bi('Up trend', 'ขาขึ้น')}</td>` : r.t === -1 ? `<td class="rd-dn">${bi('Down trend', 'ขาลง')}</td>` : `<td class="rd-mx">${bi('Mixed', 'ไม่ชัด')}</td>`;
      const rs = r.rsi == null ? '–' : r.rsi.toFixed(1), rc = r.rsi >= 70 ? ' rd-ob' : r.rsi <= 30 ? ' rd-os' : '';
      const st = r.st ? `${r.st[0].toFixed(1)}/${r.st[1].toFixed(1)}${r.st[0] >= 80 ? ' <b class="rd-ob">OB</b>' : r.st[0] <= 20 ? ' <b class="rd-os">OS</b>' : ''}` : '–';
      return `${tr}<td class="num${rc}">${rs}</td><td class="num">${st}</td>`;
    };
    const order = o.intraday ? [['cur', 'This chart'], ['1h', '1 hour'], ['D', 'Daily'], ['W', 'Weekly']] : [['15m', '15 min'], ['1h', '1 hour'], ['D', 'Daily'], ['W', 'Weekly']];
    const TH = { 'This chart': 'กราฟนี้', '15 min': '15 นาที', '1 hour': '1 ชั่วโมง', 'Daily': 'รายวัน', 'Weekly': 'รายสัปดาห์' };
    const paint = () => {
      if (!box) return; const agree = order.map(([k]) => rows[k]).filter(Boolean), ups = agree.filter((r) => r.t === 1).length, dns = agree.filter((r) => r.t === -1).length;
      const head = ups === agree.length && agree.length ? bi('All timeframes up', 'ทุกกรอบเวลาเป็นขาขึ้น') : dns === agree.length && agree.length ? bi('All timeframes down', 'ทุกกรอบเวลาเป็นขาลง') : bi(`${ups} up · ${dns} down`, `ขึ้น ${ups} · ลง ${dns}`);
      box.innerHTML = `<button type="button" class="rd-tg" aria-expanded="${!box.classList.contains('min')}">${bi('Trend radar', 'เรดาร์แนวโน้ม')} · ${head}</button><table><thead><tr><th>${bi('Timeframe', 'กรอบเวลา')}</th><th>${bi('Trend', 'แนวโน้ม')}</th><th class="num">RSI</th><th class="num">Stoch K/D</th></tr></thead><tbody>${order.map(([k, nm]) => `<tr><td>${bi(nm, TH[nm])}</td>${cell(rows[k])}</tr>`).join('')}</tbody></table>`;
    };
    if (box) box.addEventListener('click', (e) => { if (e.target.closest('.rd-tg')) { box.classList.toggle('min'); try { localStorage.setItem('rd-radar-min', box.classList.contains('min') ? '1' : '0'); } catch {} paint(); } });
    try { const m = localStorage.getItem('rd-radar-min'); if (box && (m === '1' || (m == null && window.innerWidth < 600))) box.classList.add('min'); } catch {}
    const D = o.daily || p;
    const fill = () => {
      if (o.intraday) rows.cur = trendOf(p);
      rows.D = trendOf(D); rows.W = trendOf(weekly(D)); paint();
    };
    fill();
    // intraday rows from the live feed (not available on a copy of the site without the worker)
    const ivs = o.intraday ? (o.iv === '1h' ? [] : ['1h']) : ['15m', '1h'];
    if (o.intraday && o.iv === '1h') rows['1h'] = rows.cur;
    for (const iv of ivs) {
      fetch('/api/intraday?sym=' + encodeURIComponent(o.sym || '') + '&iv=' + iv, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((j) => {
        if (!alive || !j || !j.ok || !j.bars || j.bars.length < 60) return;
        const q = { d: j.bars.map((b) => b[0]), o: j.bars.map((b) => b[1]), h: j.bars.map((b) => b[2]), l: j.bars.map((b) => b[3]), c: j.bars.map((b) => b[4]) };
        rows[iv] = trendOf(q); paint();
      }).catch(() => {});
    }
    return {
      update(np) { p = np; F = calc(p); fill(); req(); },
      destroy() { alive = false; try { cs.detachPrimitive(PR); } catch {} if (box) box.remove(); },
    };
  }
  window.RDFan = { mount, calc, trendOf };
})();
