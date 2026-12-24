/* Research Desk "Stock DNA": one generative picture per stock, drawn from 12 real traits (data/dna.json).
   Petals (clockwise from the top): trend, 1-year return, swing size, link to the market, nearness to the
   1-year high, upside to fair value, moat, clean books, leadership, insider buying, results-day shock,
   price against peers. A petal's length is the trait (0 to 1 against the other desk stocks); a dotted stub
   means no data. The helix in the middle twists with the trend and widens with the swing size; the orbiting
   sparks are insider buying; the outer ring's spikes are results-day shocks; the colour is the stock's
   group in the correlation galaxy. Same stock, same picture: the shape is seeded by the ticker.
   Usage: RDDNA.draw(ctx, w, h, {sym, t:[12], cl}, grow 0..1, time seconds) */
(function () {
  'use strict';
  const PAL = ['#f2b23a', '#38bdf8', '#34d399', '#fb7185', '#a78bfa', '#f472b6', '#fde047', '#2dd4bf', '#fb923c', '#818cf8', '#a3e635', '#e879f9', '#5eead4', '#fca5a5', '#c4b5fd', '#93c5fd'];
  const LABELS = [['Trend', 'แนวโน้ม'], ['1-year return', 'ผลตอบแทน 1 ปี'], ['Swing size', 'ขนาดการแกว่ง'], ['Link to market', 'ความผูกกับตลาด'], ['Near 1-year high', 'ใกล้จุดสูงรอบปี'], ['Upside to fair value', 'ส่วนเผื่อถึงมูลค่าเหมาะสม'], ['Moat', 'คูเมือง'], ['Clean books', 'บัญชีสะอาด'], ['Leadership', 'ผู้บริหาร'], ['Insider buying', 'ผู้บริหารซื้อหุ้น'], ['Results-day shock', 'แรงกระแทกวันประกาศผล'], ['Cheap vs peers', 'ถูกเมื่อเทียบคู่แข่ง']];
  const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
  const rng = (seed) => () => ((seed = Math.imul(seed ^ (seed >>> 15), 2246822507) ^ Math.imul(seed ^ (seed >>> 13), 3266489909)) >>> 0) / 4294967296;
  const hex = (c, a) => { const n = parseInt(c.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
  function draw(ctx, w, h, s, grow = 1, time = 0, opt = {}) {
    const t = s.t, R = rng(hash(s.sym)), base = s.cl >= 0 ? PAL[s.cl % PAL.length] : '#9ca3af', cx = opt.cx ?? w / 2, cy = opt.cy ?? h / 2, M = opt.r ?? Math.min(w, h) * 0.42;
    const jitter = Array.from({ length: 12 }, () => R()), hueShift = hash(s.sym) % 360;
    if (!opt.noBg) { const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, M * 1.25); g.addColorStop(0, hex(base, 0.22)); g.addColorStop(1, 'rgba(11,12,15,0)'); ctx.fillStyle = g; ctx.fillRect(cx - M * 1.3, cy - M * 1.3, M * 2.6, M * 2.6); }
    const r0 = M * 0.24, spin = time * (0.05 + 0.1 * (t[3] ?? 0.5));
    // outer ring: results-day shocks as spikes
    const sh = t[10] ?? 0.2, ring = M * 1.0;
    ctx.beginPath(); for (let k = 0; k <= 180; k++) { const a = (k / 180) * Math.PI * 2 + spin * 0.3, sp = Math.pow(Math.abs(Math.sin(a * (5 + Math.floor(R() * 0) + 6) + hueShift)), 6) * sh * M * 0.12 * grow, rr = ring + sp; const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr; k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.strokeStyle = hex(base, 0.35); ctx.lineWidth = 1.2; ctx.stroke();
    // petals
    for (let i = 0; i < 12; i++) {
      const v = t[i], gi = Math.max(0, Math.min(1, grow * 12 - i)), a = -Math.PI / 2 + (i / 12) * Math.PI * 2 + spin * 0.15, wdt = (Math.PI / 12) * (0.62 + jitter[i] * 0.25);
      if (v == null) { ctx.setLineDash([2, 4]); ctx.strokeStyle = hex(base, 0.3); ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.lineTo(cx + Math.cos(a) * (r0 + M * 0.18 * gi), cy + Math.sin(a) * (r0 + M * 0.18 * gi)); ctx.stroke(); ctx.setLineDash([]); continue; }
      const len = r0 + (M * 0.92 - r0) * (0.12 + 0.88 * v) * gi, hue = (hueShift + i * 30) % 360;
      const tip = [cx + Math.cos(a) * len, cy + Math.sin(a) * len], l1 = [cx + Math.cos(a - wdt) * r0 * 1.05, cy + Math.sin(a - wdt) * r0 * 1.05], l2 = [cx + Math.cos(a + wdt) * r0 * 1.05, cy + Math.sin(a + wdt) * r0 * 1.05];
      const c1 = [cx + Math.cos(a - wdt * 0.9) * len * 0.7, cy + Math.sin(a - wdt * 0.9) * len * 0.7], c2 = [cx + Math.cos(a + wdt * 0.9) * len * 0.7, cy + Math.sin(a + wdt * 0.9) * len * 0.7];
      const g = ctx.createLinearGradient(cx, cy, tip[0], tip[1]); g.addColorStop(0, hex(base, 0.15)); g.addColorStop(0.55, `hsla(${hue},80%,62%,0.55)`); g.addColorStop(1, `hsla(${hue},90%,70%,0.95)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(l1[0], l1[1]); ctx.quadraticCurveTo(c1[0], c1[1], tip[0], tip[1]); ctx.quadraticCurveTo(c2[0], c2[1], l2[0], l2[1]); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = `hsla(${hue},90%,75%,0.8)`; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = `hsla(${hue},95%,80%,${0.9 * gi})`; ctx.beginPath(); ctx.arc(tip[0], tip[1], 2.2 + v * 2.5, 0, 7); ctx.fill();
    }
    // helix core: twists with the trend, widens with the swing size
    const tw = 2 + Math.round((t[0] ?? 0.5) * 4), amp = r0 * (0.25 + 0.55 * (t[2] ?? 0.5));
    for (const ph of [0, Math.PI]) { ctx.beginPath(); for (let k = 0; k <= 120; k++) { const a = (k / 120) * Math.PI * 2, rr = r0 * 0.55 + Math.sin(a * tw + ph + time * 0.8) * amp * 0.45 * grow, x = cx + Math.cos(a + spin) * rr, y = cy + Math.sin(a + spin) * rr; k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.strokeStyle = ph ? hex(base, 0.9) : 'rgba(236,232,223,0.75)'; ctx.lineWidth = 1.6; ctx.stroke(); }
    const mo = t[6] ?? 0; ctx.fillStyle = hex(base, 0.25 + 0.6 * mo); ctx.beginPath(); ctx.arc(cx, cy, r0 * (0.18 + 0.22 * mo) * grow, 0, 7); ctx.fill();
    // sparks: insider buying
    const n = 3 + Math.round((t[9] ?? 0) * 22);
    for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2 + time * (0.25 + 0.4 * (t[3] ?? 0.5)) * (k % 2 ? 1 : -1), rr = M * (0.78 + 0.16 * Math.sin(k * 1.7 + time)); ctx.fillStyle = k < 3 && !(t[9] > 0) ? 'rgba(236,232,223,0.25)' : 'rgba(253,230,138,0.9)'; ctx.beginPath(); ctx.arc(cx + Math.cos(a) * rr * grow, cy + Math.sin(a) * rr * grow, 1.6, 0, 7); ctx.fill(); }
  }
  // the 12 traits as plain words for a stock, using its raw values
  function words(s, th) {
    const r = s.raw, pc = (x) => (x >= 0 ? '+' : '−') + Math.abs(x * 100).toFixed(0) + '%';
    const tr = r[0] == null ? '–' : ({ 1: th ? 'เขียว (แข็งแรง)' : 'Green (strong)', 0.7: th ? 'น้ำเงิน (ฟื้นตัว)' : 'Blue (recovering)', 0.4: th ? 'ทอง (อ่อนแรง)' : 'Gold (fading)', 0.1: th ? 'ชมพูแดง (อ่อนแอ)' : 'Rose (weak)' })[r[0]];
    return [tr, pc(r[1]), (r[2] * 100).toFixed(0) + (th ? '% ต่อปี' : '% a year'), 'beta ' + r[3], pc(r[4] - 1) + (th ? ' จากจุดสูง' : ' from high'), r[5] == null ? '–' : pc(r[5]), r[6] == null ? '–' : r[6] + '/5', r[7] == null ? '–' : (th ? 'ธงแดง ' : 'red flags ') + (10 - r[7]).toFixed(0) + '/10', r[8] == null ? '–' : r[8] + '/5', r[9] ? '$' + (r[9] >= 1e6 ? (r[9] / 1e6).toFixed(1) + 'M' : Math.round(r[9] / 1e3) + 'K') : (th ? 'ไม่มี' : 'none'), r[10] == null ? '–' : '±' + (r[10] * 100).toFixed(1) + '%', r[11] == null ? '–' : r[11] >= 0.9 ? (th ? 'ถูก' : 'Cheap') : r[11] >= 0.5 ? (th ? 'เหมาะสม' : 'Fair') : (th ? 'แพง' : 'Expensive')];
  }
  const hue = (sym, i) => (hash(sym) % 360 + i * 30) % 360;
  window.RDDNA = { draw, LABELS, PAL, words, hue };
})();
