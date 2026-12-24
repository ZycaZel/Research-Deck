/* Research Desk "Save image": turns whatever a showcase demo is drawing right now into a 1200 x 630 picture
   (the size social apps use), with the page title and the site address, and offers it to the phone's share
   sheet (LINE, Instagram, X ...) or downloads it. Only the drawn charts are copied, never page text you typed. */
(function () {
  'use strict';
  const th = () => document.documentElement.lang === 'th';
  const css = '.rd-snap{position:fixed;left:14px;bottom:14px;z-index:50;font:600 13px "IBM Plex Mono",monospace;background:#f2b23a;color:#111;border:0;border-radius:999px;padding:9px 14px;cursor:pointer;box-shadow:0 4px 18px rgba(0,0,0,.4)}.rd-snap:disabled{opacity:.6}';
  function make() {
    const stage = document.querySelector('.stage'); if (!stage) return null;
    const R = stage.getBoundingClientRect(), cvs = [...stage.querySelectorAll('canvas')].filter((c) => { const r = c.getBoundingClientRect(); return r.width * r.height > 20000 && r.width > 0 && getComputedStyle(c).visibility !== 'hidden'; });
    if (!cvs.length) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const c of cvs) { const r = c.getBoundingClientRect(); x0 = Math.min(x0, r.left); y0 = Math.min(y0, r.top); x1 = Math.max(x1, r.right); y1 = Math.max(y1, r.bottom); }
    const W = 1200, H = 630, out = document.createElement('canvas'); out.width = W; out.height = H; const g = out.getContext('2d');
    g.fillStyle = '#0b0c0f'; g.fillRect(0, 0, W, H); const grd = g.createRadialGradient(W / 2, 0, 0, W / 2, 0, 700); grd.addColorStop(0, 'rgba(242,178,58,.10)'); grd.addColorStop(1, 'rgba(242,178,58,0)'); g.fillStyle = grd; g.fillRect(0, 0, W, H);
    const bw = 1140, bh = 470, s = Math.min(bw / (x1 - x0), bh / (y1 - y0)), ox = (W - (x1 - x0) * s) / 2, oy = 108 + (bh - (y1 - y0) * s) / 2;
    g.fillStyle = '#14161b'; g.fillRect(ox - 8, oy - 8, (x1 - x0) * s + 16, (y1 - y0) * s + 16);
    for (const c of cvs) { const r = c.getBoundingClientRect(); try { g.drawImage(c, ox + (r.left - x0) * s, oy + (r.top - y0) * s, r.width * s, r.height * s); } catch {} }
    const h1 = (document.querySelector('h1') || {}).textContent || document.title;
    g.fillStyle = '#f2b23a'; g.font = '600 15px "IBM Plex Mono", monospace'; g.fillText('RESEARCH DESK  ·  ' + document.title.toUpperCase(), 30, 38);
    g.fillStyle = '#ece8df'; g.font = '600 38px "IBM Plex Sans", "IBM Plex Sans Thai", sans-serif'; g.fillText(h1.trim().slice(0, 60), 30, 84);
    g.fillStyle = '#8b8f98'; g.font = '14px "IBM Plex Mono", monospace'; g.fillText(location.host + location.pathname + ' · ' + new Date().toISOString().slice(0, 10), 30, H - 16);
    return out;
  }
  async function snap(btn) {
    btn.disabled = true; try {
      const c = make(); if (!c) return; const blob = await new Promise((r) => c.toBlob(r, 'image/png')); const name = (document.title || 'research-desk').toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.png', file = new File([blob], name, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] }) && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) { try { await navigator.share({ files: [file], title: document.title, url: location.href }); return; } catch {} }
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    } finally { btn.disabled = false; }
  }
  addEventListener('DOMContentLoaded', () => {
    if (window.top !== window || !document.querySelector('.stage')) return;   // not inside the Lab tour
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    const b = document.createElement('button'); b.type = 'button'; b.className = 'rd-snap'; const label = () => (th() ? '📷 บันทึกภาพ' : '📷 Save image'); b.textContent = label();
    new MutationObserver(() => (b.textContent = label())).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    b.onclick = () => snap(b); document.body.appendChild(b);
  });
})();
