/* Research Deck "Markets": futures, indexes, metals, energy, crypto, rates and currencies.
   - LIST is the one list of markets: the build (scripts/fetch-prices.mjs, scripts/suite-signals.mjs) reads it too.
     id is the clean name used in page links and price files (ES-F); y is the price source's symbol (ES=F).
   - strip(el): the scrolling ticker bar at the top of the app, with live prices every minute.
   - render(v): the #markets page: every market with its change, Trend suite and Trend gate state, latest
     signal and a 60-day line. Tapping a market opens its full chart with the Trend suite on.
   Rule-based and educational: not a recommendation. */
(function () {
  'use strict';
  const LIST = [
    { id: 'ES-F', y: 'ES=F', short: 'S&P 500', name: 'S&P 500 futures', g: 'US futures', top: 1 },
    { id: 'NQ-F', y: 'NQ=F', short: 'Nasdaq', name: 'Nasdaq 100 futures', g: 'US futures', top: 1 },
    { id: 'YM-F', y: 'YM=F', short: 'Dow', name: 'Dow Jones futures', g: 'US futures', top: 1 },
    { id: 'RTY-F', y: 'RTY=F', short: 'Russell 2000', name: 'Russell 2000 futures', g: 'US futures', top: 1 },
    { id: 'SPY', y: 'SPY', short: 'SPY', name: 'S&P 500 ETF (SPY)', g: 'Index funds and fear gauge', top: 1 },
    { id: 'QQQ', y: 'QQQ', short: 'QQQ', name: 'Nasdaq 100 ETF (QQQ)', g: 'Index funds and fear gauge' },
    { id: 'VIX', y: '^VIX', short: 'VIX', name: 'VIX volatility index (the "fear gauge")', g: 'Index funds and fear gauge', top: 1, inv: 1 },
    { id: 'GC-F', y: 'GC=F', short: 'Gold', name: 'Gold futures', g: 'Metals and energy', top: 1 },
    { id: 'SI-F', y: 'SI=F', short: 'Silver', name: 'Silver futures', g: 'Metals and energy', top: 1 },
    { id: 'HG-F', y: 'HG=F', short: 'Copper', name: 'Copper futures', g: 'Metals and energy' },
    { id: 'CL-F', y: 'CL=F', short: 'Crude oil', name: 'WTI crude oil futures', g: 'Metals and energy', top: 1 },
    { id: 'NG-F', y: 'NG=F', short: 'Natural gas', name: 'Natural gas futures', g: 'Metals and energy' },
    { id: 'BTC-USD', y: 'BTC-USD', short: 'Bitcoin', name: 'Bitcoin (US dollars)', g: 'Crypto', top: 1 },
    { id: 'ETH-USD', y: 'ETH-USD', short: 'Ethereum', name: 'Ethereum (US dollars)', g: 'Crypto', top: 1 },
    { id: 'SOL-USD', y: 'SOL-USD', short: 'Solana', name: 'Solana (US dollars)', g: 'Crypto' },
    { id: 'TNX', y: '^TNX', short: '10Y yield', name: 'US 10-year Treasury yield (%)', g: 'Rates and currencies', top: 1, pct: 1 },
    { id: 'DXY', y: 'DX-Y.NYB', short: 'US dollar', name: 'US dollar index (DXY)', g: 'Rates and currencies' },
    { id: 'THB-X', y: 'THB=X', short: 'USD/THB', name: 'One US dollar in Thai baht', g: 'Rates and currencies', top: 1 },
    { id: 'JPY-X', y: 'JPY=X', short: 'USD/JPY', name: 'One US dollar in Japanese yen', g: 'Rates and currencies' },
    { id: 'EURUSD-X', y: 'EURUSD=X', short: 'EUR/USD', name: 'One euro in US dollars', g: 'Rates and currencies' },
  ];
  const BY = new Map(LIST.map((m) => [m.id, m]));
  const BYY = new Map(LIST.map((m) => [m.y, m]));
  const api = { LIST, get: (id) => BY.get(id) || null, y: (id) => BY.get(id)?.y || null, byY: (y) => BYY.get(y) || null };
  if (typeof document === 'undefined' || !document.createElement) { window.RDMk = api; return; }

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const BASE = (() => { const s = document.currentScript?.src || ''; return s ? s.replace(/lib\/markets\.js.*$/, '') : ''; })();
  const fmt = (x, m) => (x == null ? '–' : m?.pct ? x.toFixed(3) + '%' : Math.abs(x) >= 1000 ? x.toLocaleString('en-US', { maximumFractionDigits: 2 }) : Math.abs(x) >= 10 ? x.toFixed(2) : Math.abs(x) >= 1 ? x.toFixed(3) : x.toFixed(4));
  const pc = (x) => (x == null ? '–' : (x >= 0 ? '+' : '−') + Math.abs(x * 100).toFixed(2) + '%');
  const cls = (x) => (x == null ? '' : x > 0 ? 'up' : x < 0 ? 'dn' : '');
  let snap = null, snapP = null, live = {}, liveAt = 0, timer = null, liveP = null;

  function loadSnap() {
    if (!snapP) snapP = fetch(BASE + 'data/markets-now.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((j) => { snap = new Map((j?.rows || []).map((r) => [r.id, r])); snap.asof = j?.asof; return snap; });
    return snapP;
  }
  // live quotes from the worker's /api/quotes (a copy of the site without the worker just keeps the daily data)
  function loadLive(force) {
    if (!force && Date.now() - liveAt < 55000) return liveP || Promise.resolve(live);
    liveAt = Date.now();
    liveP = fetch('/api/quotes?syms=' + LIST.map((m) => encodeURIComponent(m.y)).join(','), { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null)).then((j) => { if (j?.quotes) live = j.quotes; return live; }).catch(() => live);
    return liveP;
  }
  // the price and change to show: live when it is newer than the last saved close
  function now(m) {
    const s = snap?.get(m.id), q = live[m.y];
    if (q && q.price > 0 && q.prev > 0) {
      // the quote's trading day in New York; on the day the saved data already closed, keep the saved
      // close-to-close change (the quick quote's "previous close" can differ for futures)
      const qd = q.time ? new Date(q.time).toLocaleDateString('en-CA', { timeZone: m.id.endsWith('-USD') ? 'UTC' : 'America/New_York' }) : '';
      if (s && qd && qd <= s.date) return { price: s.price, chg: s.chg, live: false };
      return { price: q.price, chg: s && s.price > 0 ? q.price / s.price - 1 : q.price / q.prev - 1, live: true, time: q.time };
    }
    return s ? { price: s.price, chg: s.chg, live: false } : null;
  }
  const spark = (a, w, h, up) => {
    const v = (a || []).filter((x) => x != null); if (v.length < 2) return '';
    const lo = Math.min(...v), hi = Math.max(...v), sx = w / (v.length - 1), sy = hi > lo ? (h - 2) / (hi - lo) : 0;
    const pts = v.map((x, i) => (i * sx).toFixed(1) + ',' + (h - 1 - (x - lo) * sy).toFixed(1)).join(' ');
    return `<svg class="mk-sp ${up ? 'up' : 'dn'}" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
  };
  const go = (id) => { try { if (window.RDInd && !RDInd.has('suite')) RDInd.toggle('suite'); } catch {} location.hash = id; };

  /* ---------- the strip ---------- */
  function strip(el) {
    if (!el) return;
    const paint = () => {
      el.innerHTML = `<div class="mk-row" role="list">${LIST.filter((m) => m.top).map((m) => {
        const n = now(m), c = n?.chg;
        return `<a role="listitem" class="mk-t" href="#${esc(m.id)}" data-mk="${esc(m.id)}" title="${esc(m.name)}"><span class="mk-n">${esc(m.short)}</span><span class="mk-p">${n ? esc(fmt(n.price, m)) : '…'}</span><span class="mk-c ${cls(c)}">${n ? esc(pc(c)) : ''}</span></a>`;
      }).join('')}<a class="mk-t mk-all" href="#markets">All markets →</a></div>`;
    };
    el.addEventListener('click', (e) => { const a = e.target.closest('[data-mk]'); if (a) { e.preventDefault(); go(a.dataset.mk); } });
    paint();
    loadSnap().then(paint);
    const tick = () => { if (document.hidden) return; loadLive().then(() => { paint(); if (location.hash === '#markets') refreshPage(); }); };
    tick();
    clearInterval(timer); timer = setInterval(tick, 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
  }

  /* ---------- the Markets page ---------- */
  const STATE = { strong: ['Strong', 'above the 50-day line, momentum rising'], fading: ['Fading', 'above the 50-day line, momentum falling'], recovering: ['Recovering', 'below the 50-day line, momentum rising'], weak: ['Weak', 'below the 50-day line, momentum falling'] };
  const GATE = { 1: ['Long only', 'up'], '-1': ['Short only', 'dn'], 0: ['Stay out', 'mid'] };
  const SIG = { buy: 'Green arrow', sell: 'Red arrow', tup: 'Trend turned up', tdown: 'Trend turned down' };
  const ago = (b) => (b === 0 ? 'at the last close' : b === 1 ? '1 day ago' : b + ' days ago');
  let pageV = null;
  function card(m) {
    const s = snap?.get(m.id), n = now(m), c = n?.chg;
    if (!s && !n) return `<a class="mk-card" href="#${esc(m.id)}" data-mk="${esc(m.id)}"><div class="mk-h"><b>${esc(m.short)}</b><span class="muted">${esc(m.name)}</span></div><p class="muted">No prices yet.</p></a>`;
    const st = STATE[s?.state], gt = GATE[String(s?.gate ?? 0)];
    const up = s?.spark ? s.spark[s.spark.length - 1] >= s.spark[0] : (c || 0) >= 0;
    return `<a class="mk-card" href="#${esc(m.id)}" data-mk="${esc(m.id)}">
      <div class="mk-h"><b>${esc(m.short)}</b><span class="muted">${esc(m.name)}</span></div>
      <div class="mk-q"><span class="mk-big">${n ? esc(fmt(n.price, m)) : '–'}</span><span class="mk-c ${cls(c)}">${esc(pc(c))}</span>${n?.live ? '<span class="mk-live" title="Live price">● live</span>' : ''}</div>
      ${spark(s?.spark, 260, 46, up)}
      <div class="mk-perf"><span>1 week <b class="${cls(s?.w1)}">${esc(pc(s?.w1))}</b></span><span>1 month <b class="${cls(s?.m1)}">${esc(pc(s?.m1))}</b></span><span>This year <b class="${cls(s?.ytd)}">${esc(pc(s?.ytd))}</b></span></div>
      ${s ? `<div class="mk-tags">${st ? `<span class="mk-st ${esc(s.state)}" title="${esc(st[1])}">Trend suite: ${esc(st[0])}</span>` : ''}<span class="mk-g ${gt[1]}">Trend gate: ${esc(gt[0])}</span>${s.ext ? '<span class="mk-st ext">Overextended</span>' : ''}</div>
      <p class="mk-sig">${s.last ? `${esc(SIG[s.last.type] || s.last.type)} ${esc(ago(s.last.back))}` : 'No Trend suite signal in the last 60 days'}${m.inv ? ' · <span class="muted">a rising VIX means more fear in stocks</span>' : ''}</p>` : ''}
    </a>`;
  }
  function refreshPage() {
    if (!pageV || !pageV.isConnected) return;
    const groups = [...new Set(LIST.map((m) => m.g))];
    const box = pageV.querySelector('#mkGroups'); if (!box) return;
    box.innerHTML = groups.map((g) => `<section class="mk-grp"><h2>${esc(g)}</h2><div class="mk-grid">${LIST.filter((m) => m.g === g).map(card).join('')}</div></section>`).join('');
    const t = pageV.querySelector('#mkAsof');
    if (t) { const d = snap?.asof ? new Date(snap.asof) : null; t.textContent = (d ? 'Daily data from ' + d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '') + (Object.keys(live).length ? ' · live prices update every minute'  : ''); }
  }
  function render(v) {
    pageV = v;
    v.innerHTML = `<p class="crumb"><a href="#">Library</a> / Markets</p>
      <h1 class="mk-title">Markets</h1>
      <p class="muted mk-lead">Futures, indexes, gold and silver, oil, crypto, interest rates and currencies on one page. Tap any market to open its chart with the Trend suite on (1D, 1W and intraday all work). <span id="mkAsof"></span></p>
      <details class="mk-help"><summary>How to read the tags</summary>
        <p><b>Trend suite</b> colours each day: <b>Strong</b> = above the 50-day line with momentum rising; <b>Fading</b> = above it but momentum falling; <b>Recovering</b> = below it with momentum rising; <b>Weak</b> = below it and falling. A <b>green arrow</b> is momentum turning up through −20 after a deep dip; a <b>red arrow</b> is momentum turning down through +20 after a big run.</p>
        <p><b>Trend gate</b>: the 13-day line above the 34-day line and the price above the 50-day line = <b>Long only</b>; both below = <b>Short only</b>; they disagree = <b>Stay out</b>.</p>
        <p><b>Futures</b> trade almost 24 hours, so they move before the US stock market opens: S&amp;P 500 and Nasdaq futures are a quick read on how stocks may open. <b>VIX</b> rises when investors are scared. A higher <b>10-year yield</b> often weighs on growth stocks. Rule-based and educational, not a recommendation.</p>
      </details>
      <div id="mkGroups"><p class="muted">Loading markets…</p></div>`;
    v.addEventListener('click', (e) => { const a = e.target.closest('[data-mk]'); if (a) { e.preventDefault(); go(a.dataset.mk); } });
    Promise.all([loadSnap(), loadLive()]).then(refreshPage);
    refreshPage();
  }
  // one line for a market's chart page
  function head(id) {
    const m = BY.get(id); if (!m) return '';
    return `<p class="mk-about">${esc(m.g)} · <a href="#markets">All markets →</a></p>`;
  }
  window.RDMk = Object.assign(api, { strip, render, head, now, loadSnap, loadLive });
})();
