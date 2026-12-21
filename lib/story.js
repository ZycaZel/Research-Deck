/* Share a research note as an Instagram story (1080 x 1920 PNG).
   Top: a paper card with the headline in Spectral and the stock's one-year price line as the picture.
   Bottom: dark band with the full title, the summary, ticker chips and the site address.
   Usage: a button with data-story="<note id>"; index.html provides window.RDNoteGet(id). */
(function () {
  const W = 1080, H = 1920;
  const C = { ink: '#0f0e0c', paper: '#f7f5f0', line: '#e2ddd2', mute: '#8a8478', brass: '#b5832f', brassL: '#dcc08a', bull: '#2f7d4f', bear: '#b23b2e', soft: '#c9c3b6' };
  const SITE = 'research-deck.zycaresearch.workers.dev';
  const SANS = '"IBM Plex Sans","IBM Plex Sans Thai",system-ui,sans-serif';
  const SERIF = 'Spectral,Georgia,serif';
  const MONO = '"IBM Plex Mono",ui-monospace,monospace';

  // word segments (Thai has no spaces, so use Intl.Segmenter when there is one)
  const seg = (s) => {
    if (window.Intl && Intl.Segmenter) return [...new Intl.Segmenter(/[\u0E00-\u0E7F]/.test(s) ? 'th' : 'en', { granularity: 'word' }).segment(s)].map((x) => x.segment);
    return s.split(/(\s+)/);
  };
  // wrap text into at most max lines of width w; the last line ends with an ellipsis if cut
  function wrap(ctx, text, w, max) {
    // keep currency signs with their number and closing punctuation with its word
    const parts = seg(String(text || '').replace(/\s+/g, ' ').trim()).reduce((a, p) => {
      if (a.length && /^[%),.;:!?…]+$/.test(p)) a[a.length - 1] += p;
      else if (a.length && /^[$฿€£(\[]$/.test(a[a.length - 1])) a[a.length - 1] += p;
      else a.push(p);
      return a;
    }, []);
    const lines = []; let cur = '';
    for (const p of parts) {
      const t = cur + p;
      if (ctx.measureText(t.trimEnd()).width <= w || !cur.trim()) { cur = t; continue; }
      lines.push(cur.trim()); cur = p.trimStart();
      if (lines.length === max) break;
    }
    if (lines.length < max && cur.trim()) lines.push(cur.trim());
    const used = lines.join(' ').replace(/\s+/g, '').length, all = parts.join('').replace(/\s+/g, '').length;
    if (lines.length === max && used < all) {
      let l = lines[max - 1];
      while (l && ctx.measureText(l + '…').width > w) l = l.slice(0, -1);
      lines[max - 1] = l.replace(/[\s,;:.–-]+$/, '') + '…';
    }
    return lines;
  }
  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

  async function prices(id) {
    try {
      const r = await fetch('data/prices/' + encodeURIComponent(id) + '.json');
      if (!r.ok) return null;
      const j = await r.json();
      const d = j.d || [], c = j.c || [];
      const out = [];
      for (let i = Math.max(0, d.length - 252); i < d.length; i++) if (c[i] != null) out.push([d[i], +c[i]]);
      return out.length > 20 ? out : null;
    } catch { return null; }
  }

  // the picture: one-year price line with a soft fill, last price and one-year change
  function chart(ctx, pts, x, y, w, h, sym, cur) {
    const v = pts.map((p) => p[1]), lo = Math.min(...v), hi = Math.max(...v), rg = hi - lo || 1;
    const X = (i) => x + (i / (pts.length - 1)) * w, Y = (p) => y + h - ((p - lo) / rg) * h;
    // faint guide lines
    ctx.strokeStyle = C.line; ctx.lineWidth = 2;
    for (let k = 0; k <= 3; k++) { const gy = y + (h * k) / 3; ctx.beginPath(); ctx.moveTo(x, gy); ctx.lineTo(x + w, gy); ctx.stroke(); }
    // fill
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, 'rgba(181,131,47,.28)'); g.addColorStop(1, 'rgba(181,131,47,0)');
    ctx.beginPath(); ctx.moveTo(X(0), y + h); pts.forEach((p, i) => ctx.lineTo(X(i), Y(p[1]))); ctx.lineTo(X(pts.length - 1), y + h); ctx.closePath(); ctx.fillStyle = g; ctx.fill();
    // line
    ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(X(i), Y(p[1])) : ctx.moveTo(X(i), Y(p[1])))); ctx.strokeStyle = C.brass; ctx.lineWidth = 6; ctx.lineJoin = 'round'; ctx.stroke();
    // last point
    const lx = X(pts.length - 1), ly = Y(v[v.length - 1]);
    ctx.fillStyle = C.paper; ctx.beginPath(); ctx.arc(lx, ly, 14, 0, 7); ctx.fill();
    ctx.fillStyle = C.brass; ctx.beginPath(); ctx.arc(lx, ly, 9, 0, 7); ctx.fill();
    // label: SYM  last  change
    const last = v[v.length - 1], ch = last / v[0] - 1;
    const fmt = (n) => cur + (n >= 100 ? n.toFixed(0) : n >= 1 ? n.toFixed(2) : n.toPrecision(2));
    ctx.textBaseline = 'alphabetic';
    ctx.font = `600 40px ${MONO}`; ctx.fillStyle = C.ink; ctx.fillText(sym, x, y - 30);
    let tx = x + ctx.measureText(sym).width + 24;
    ctx.font = `500 40px ${MONO}`; ctx.fillStyle = C.mute; ctx.fillText(fmt(last), tx, y - 30);
    tx += ctx.measureText(fmt(last)).width + 24;
    ctx.fillStyle = ch >= 0 ? C.bull : C.bear; ctx.fillText((ch >= 0 ? '+' : '') + (ch * 100).toFixed(0) + '% 1y', tx, y - 30);
  }

  // a quiet pattern when a note has no ticker
  function pattern(ctx, x, y, w, h) {
    ctx.strokeStyle = C.brassL; ctx.lineWidth = 3;
    for (let i = 0; i < 7; i++) { ctx.beginPath(); const yy = y + (h * (i + 1)) / 8; ctx.moveTo(x, yy); ctx.bezierCurveTo(x + w * 0.3, yy - 60 + i * 8, x + w * 0.6, yy + 50 - i * 6, x + w, yy - 20); ctx.stroke(); }
  }

  async function draw(n) {
    await Promise.all([`500 104px ${SERIF}`, `400 italic 52px ${SERIF}`, `600 60px ${SANS}`, `400 40px ${SANS}`, `500 32px ${MONO}`, `400 40px "IBM Plex Sans Thai"`].map((f) => document.fonts?.load(f).catch(() => {}))).catch(() => {});
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = C.ink; ctx.fillRect(0, 0, W, H);

    const title = String(n.title || '').replace(/\s*\((?:[A-Z][a-z]{2} \d{4}|\d{4})\)\s*$/, '');
    const ci = title.indexOf(': ');
    const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
    const head = ci > 0 ? title.slice(0, ci) : title, deck = ci > 0 ? cap(title.slice(ci + 2)) : '';
    const thai = !!n.thai && !!n.summaryTh;
    const summary = thai ? n.summaryTh : n.summary || '';
    const syms = (n.tickers || []).slice(0, 4);

    // paper card
    const M = 56, CW = W - 2 * M, CH = 1040;
    rr(ctx, M, M, CW, CH, 44); ctx.fillStyle = C.paper; ctx.fill();
    const P = M + 64, PW = CW - 128;
    ctx.fillStyle = C.mute; ctx.font = `500 32px ${MONO}`; ctx.textBaseline = 'alphabetic';
    ctx.fillText('Research Desk · ' + (n.dateLabel || ''), P, M + 100);
    // brass rule
    ctx.fillStyle = C.brass; ctx.fillRect(P, M + 128, 72, 6);
    // headline
    ctx.fillStyle = C.ink; let hs = 104; ctx.font = `500 ${hs}px ${SERIF}`;
    let hl = wrap(ctx, head, PW, 3);
    while (hl.length === 3 && hl[2].endsWith('…') && hs > 72) { hs -= 8; ctx.font = `500 ${hs}px ${SERIF}`; hl = wrap(ctx, head, PW, 3); }
    let yy = M + 150 + hs;
    for (const l of hl) { ctx.fillText(l, P, yy); yy += hs * 1.06; }
    if (deck) {
      ctx.font = `400 italic 48px ${SERIF}`; ctx.fillStyle = '#4a463f';
      for (const l of wrap(ctx, deck, PW, 2)) { yy += 6; ctx.fillText(l, P, yy + 18); yy += 58; }
    }
    // picture
    const top = Math.max(yy + 110, M + 560), bottom = M + CH - 70;
    const pts = n.ids && n.ids[0] ? await prices(n.ids[0]) : null;
    if (pts && bottom - top > 160) chart(ctx, pts, P, top, PW, bottom - top, syms[0] || '', /-BK$/.test(n.ids[0]) ? '฿' : '$');
    else pattern(ctx, P, top - 40, PW, bottom - top + 40);

    // dark band
    let y2 = M + CH + 96;
    ctx.fillStyle = C.brassL; ctx.font = `500 34px ${MONO}`; ctx.fillText(n.kindLabel || 'Research note', M + 8, y2);
    y2 += 30;
    ctx.fillStyle = '#ffffff'; let ts = 60; ctx.font = `600 ${ts}px ${SANS}`;
    let tl = wrap(ctx, title, W - 2 * M - 16, 3);
    while (tl.length === 3 && tl[2].endsWith('…') && ts > 48) { ts -= 4; ctx.font = `600 ${ts}px ${SANS}`; tl = wrap(ctx, title, W - 2 * M - 16, 3); }
    for (const l of tl) { y2 += ts * 1.18; ctx.fillText(l, M + 8, y2); }
    y2 += 26;
    ctx.fillStyle = C.soft; ctx.font = `400 38px ${thai ? '"IBM Plex Sans Thai",' : ''}${SANS}`;
    const sl = wrap(ctx, cap(summary.replace(/^(Research from|Daily thesis,)[^:]*:\s*/, '').replace(/^(งานวิจัยวันที่|แนวคิดการลงทุนรายวัน)[^:]*:\s*/, '')), W - 2 * M - 16, 4);
    for (const l of sl) { y2 += 54; ctx.fillText(l, M + 8, y2); }
    // ticker chips
    let cx = M + 8; const cy = H - 210;
    ctx.font = `600 34px ${MONO}`;
    for (const s of syms) {
      const tw = ctx.measureText(s).width + 48;
      rr(ctx, cx, cy, tw, 64, 14); ctx.strokeStyle = C.brass; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = C.brassL; ctx.fillText(s, cx + 24, cy + 44); cx += tw + 16;
    }
    // footer
    ctx.fillStyle = C.mute; ctx.font = `400 30px ${SANS}`;
    ctx.fillText(SITE, M + 8, H - 80);
    const fr = thai ? 'งานวิจัย ไม่ใช่คำแนะนำ' : 'Research, not advice';
    ctx.font = `400 30px ${thai ? '"IBM Plex Sans Thai",' : ''}${SANS}`;
    ctx.fillText(fr, W - M - 8 - ctx.measureText(fr).width, H - 80);
    return cv;
  }

  // preview dialog: share (phone share sheet) or save the PNG
  let dlg;
  function dialog() {
    if (dlg) return dlg;
    const st = document.createElement('style');
    st.textContent = `.story-dlg{border:0;border-radius:8px;padding:16px;max-width:min(420px,94vw);background:var(--bg,#f7f5f0);color:var(--ink,#0f0e0c)}
.story-dlg::backdrop{background:rgba(15,14,12,.6)}.story-dlg img{display:block;width:100%;height:auto;border-radius:6px;background:#0f0e0c}
.story-dlg .row{display:flex;gap:8px;margin-top:12px;flex-wrap:wrap}.story-dlg .row button{flex:1;min-height:44px;font:inherit;border-radius:6px;cursor:pointer}
.story-dlg p{margin:8px 0 0;font-size:13px;color:var(--mute,#8a8478)}`;
    document.head.appendChild(st);
    dlg = document.createElement('dialog'); dlg.className = 'story-dlg'; dlg.setAttribute('aria-label', 'Share as story');
    dlg.innerHTML = '<img alt="Story preview"><div class="row"><button type="button" class="pri" data-s="share">Share</button><button type="button" data-s="save">Save image</button><button type="button" data-s="close">Close</button></div><p></p>';
    document.body.appendChild(dlg);
    dlg.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-s]'); if (!b) { if (e.target === dlg) dlg.close(); return; }
      const f = dlg._file, msg = dlg.querySelector('p');
      if (b.dataset.s === 'close') return dlg.close();
      if (b.dataset.s === 'save' || !(navigator.canShare && navigator.canShare({ files: [f] }))) {
        const a = document.createElement('a'); a.href = dlg._url; a.download = f.name; document.body.appendChild(a); a.click(); a.remove();
        msg.textContent = b.dataset.s === 'save' ? 'Saved. On a phone, open Instagram and add it to your story from your photos.' : 'Sharing is not available in this browser, so the image was saved instead.';
        return;
      }
      try { await navigator.share({ files: [f], title: dlg._title }); msg.textContent = ''; }
      catch (err) { if (err && err.name !== 'AbortError') msg.textContent = 'Could not open the share sheet. Use Save image instead.'; }
    });
    return dlg;
  }

  async function open(id, btn) {
    const n = window.RDNoteGet && window.RDNoteGet(id); if (!n) return;
    const old = btn && btn.textContent; if (btn) { btn.disabled = true; btn.textContent = 'Making story…'; }
    try {
      const cv = await draw(n);
      const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
      const d = dialog();
      if (d._url) URL.revokeObjectURL(d._url);
      d._url = URL.createObjectURL(blob); d._title = n.title;
      d._file = new File([blob], 'research-desk-' + String(id).slice(0, 60) + '.png', { type: 'image/png' });
      d.querySelector('img').src = d._url; d.querySelector('p').textContent = 'Tip: Share opens your phone\'s share sheet, where you can pick Instagram.';
      d.showModal();
    } catch (e) { alert('The story image could not be made.'); }
    finally { if (btn) { btn.disabled = false; btn.textContent = old; } }
  }

  document.addEventListener('click', (e) => { const b = e.target.closest('[data-story]'); if (b) { e.preventDefault(); open(b.dataset.story, b); } });
  window.RDStory = { open, draw };
})();
