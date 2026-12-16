/* Research Deck visitor numbers (#stats), visible only when signed in. Exposes window.RDStats. */
(function () {
  'use strict';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (n) => Number(n || 0).toLocaleString('en-US');
  let region = null; try { region = new Intl.DisplayNames(['en'], { type: 'region' }); } catch {}
  const cname = (c) => (c === '??' || !c ? 'Unknown' : (region && region.of(c)) || c);
  const fd = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const pname = (p) => (p === '/' ? 'Home page' : p.startsWith('/#') ? (p === '/#journal' ? 'Trade journal' : p === '/#stats' ? 'Visitor numbers' : p === '/#note' ? 'A research note' : p === '/#search' ? 'Search results' : p === '/#sector' ? 'A sector page' : 'Stock: ' + p.slice(2)) : p.replace(/^\/reports\/?/, 'Report: ').replace(/\.html$/, '').replace(/^Report: $/, 'Features page') || p);
  let days = 30;

  async function render(v) {
    const RDA = window.RDA;
    v.innerHTML = '<h2 class="jh">Visitor numbers</h2><p class="muted">Loading…</p>';
    if (!RDA || !RDA.signedIn) {
      v.innerHTML = `<h2 class="jh">Visitor numbers</h2><p>See how many people visit your site, which pages and stocks they open, and where they are. Only you can see this: sign in with your private-site password.</p><p><button type="button" class="pri" data-s="in">Sign in</button></p>`;
      const b = v.querySelector('[data-s=in]'); if (b) b.onclick = () => RDA && RDA.open(); return;
    }
    let s; try { s = await RDA.api('stats?days=' + days); } catch (e) { v.innerHTML = `<h2 class="jh">Visitor numbers</h2><p>Could not load the numbers: ${esc(e.message)}</p>`; return; }
    const D = s.daily, last = D[D.length - 1] || { visitors: 0, views: 0 }, wk = D.slice(-7), sumv = (a, k) => a.reduce((n, x) => n + x[k], 0);
    const table = (title, rows, label, fmt) => rows.length ? `<div><h3>${title}</h3><table class="stack"><thead><tr><th>${label}</th><th class="n">${title === 'Top pages' ? 'Views' : 'Visitors'}</th></tr></thead><tbody>${rows.map(([k, n]) => `<tr><td>${esc(fmt ? fmt(k) : k)}</td><td class="n">${num(n)}</td></tr>`).join('')}</tbody></table></div>` : '';
    v.innerHTML = `<h2 class="jh">Visitor numbers</h2>
      <p class="lede">People who opened your public site, counted by your site's own server since ${esc(fd(s.since))}. No cookies and no IP addresses are stored; each visitor is counted once a day. Your own visits while signed in are left out.</p>
      <div class="seg" role="group" aria-label="Period">${[7, 30, 90].map((d) => `<button type="button" data-d="${d}" aria-pressed="${d === days}">${d} days</button>`).join('')}</div>
      <div class="jstats">
        <div><span>Visitors today</span><b>${num(last.visitors)}</b><small>${num(last.views)} page views</small></div>
        <div><span>Last 7 days</span><b>${num(sumv(wk, 'visitors'))}</b><small>${num(sumv(wk, 'views'))} page views</small></div>
        <div><span>Last ${days} days</span><b>${num(sumv(D, 'visitors'))}</b><small>${num(sumv(D, 'views'))} page views</small></div>
        <div><span>Different visitors</span><b>${num(s.uniqueDaily)}</b><small>counted per day, so a regular visitor counts once each day</small></div>
      </div>
      <h3>Visitors per day</h3><div class="sbars" role="img" aria-label="Visitors per day"></div>
      <p class="tiny muted">Your own visits while signed in: ${num(sumv(D, 'owner'))} page views in this period (not included above).</p>
      <div class="sgrid">${table('Top pages', s.pages, 'Page', pname)}${table('Countries', s.countries, 'Country', cname)}${table('Devices', s.devices, 'Device')}${table('How they opened it', s.apps, 'Way')}${table('Came from', s.refs, 'Website')}</div>
      ${!s.pages.length ? '<p class="muted">No visits counted yet. Numbers appear as soon as someone opens the site.</p>' : ''}
      <p class="tiny muted">Counts start from when this feature went live. Automated bots are filtered out where they identify themselves. The private site is not counted.</p>`;
    v.querySelectorAll('[data-d]').forEach((b) => (b.onclick = () => { days = +b.dataset.d; render(v); }));
    bars(v.querySelector('.sbars'), D);
  }
  function bars(box, D) {
    const W = Math.max(300, box.clientWidth || 700), H = 180, m = { l: 34, r: 8, t: 10, b: 22 }, max = Math.max(1, ...D.map((x) => x.visitors));
    const step = Math.ceil(max / 4) || 1, top = step * 4, bw = (W - m.l - m.r) / D.length, y = (n) => m.t + (H - m.t - m.b) * (1 - n / top);
    let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}">`;
    for (let i = 0; i <= 4; i++) { const v = step * i; s += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${m.l - 6}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="var(--mute)">${v}</text>`; }
    D.forEach((x, i) => {
      const h = Math.max(0, y(0) - y(x.visitors)), bx = m.l + i * bw + Math.max(1, bw * 0.12), w = Math.max(1, bw * 0.76);
      s += `<g class="sb" data-t="${esc(fd(x.d))}: ${x.visitors} visitor${x.visitors === 1 ? '' : 's'}, ${x.views} page view${x.views === 1 ? '' : 's'}"><rect x="${m.l + i * bw}" y="${m.t}" width="${bw}" height="${H - m.t - m.b}" fill="transparent"/>${x.visitors ? `<rect x="${bx}" y="${y(x.visitors)}" width="${w}" height="${h}" rx="${Math.min(4, w / 2)}" fill="var(--acc)"/>` : ''}</g>`;
      const every = Math.ceil(D.length / 7);
      if (i % every === 0 || i === D.length - 1) s += `<text x="${m.l + i * bw + bw / 2}" y="${H - 6}" text-anchor="middle" font-size="11" fill="var(--mute)">${esc(fd(x.d))}</text>`;
    });
    box.innerHTML = s + '</svg><div class="stip" hidden></div>';
    const tip = box.querySelector('.stip');
    box.querySelectorAll('.sb').forEach((g) => {
      const show = () => { tip.textContent = g.dataset.t; tip.hidden = false; };
      g.addEventListener('pointerenter', show); g.addEventListener('pointerdown', show); g.addEventListener('pointerleave', () => { tip.hidden = true; });
    });
  }
  window.RDStats = { render };
})();
