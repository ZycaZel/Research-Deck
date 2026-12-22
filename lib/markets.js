/* Research Deck "Markets": futures, indexes, metals, energy, crypto, rates and currencies.
   - LIST is the one list of markets: the build (scripts/fetch-prices.mjs, scripts/suite-signals.mjs) reads it too.
     id is the clean name used in page links and price files (ES-F); y is the price source's symbol (ES=F).
   - strip(el): the scrolling ticker bar at the top of the app, with live prices every minute.
   - render(v): the #markets page: every market with its change, Trend suite and Trend gate state, latest
     signal and a 60-day line. Tapping a market opens its full chart with the Trend suite on.
   - clock(): the US stock market's session (pre-market, open, after-hours, closed) in the viewer's own time.
   - weather(el): the market weather light (green, yellow or red) from the S&P 500 and Nasdaq trends, the VIX and
     how many Research Deck stocks are above their 50-day line (worked out nightly in scripts/suite-signals.mjs).
   - drivers(el, id): "What moves this stock": how closely its daily moves followed the S&P 500, Nasdaq,
     Bitcoin, oil, gold and the 10-year yield over the past year (data/drivers.json).
   A market with syn has no price of its own: it is worked out from two others (gold in baht = gold futures x
   USD/THB x k).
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
    { id: 'TDEX', y: 'TDEX.BK', short: 'Thai SET50', name: 'Thai SET50 index fund (TDEX), in baht', g: 'World indexes', top: 1, tz: 'Asia/Bangkok' },
    { id: 'N225', y: '^N225', short: 'Nikkei 225', name: "Japan's Nikkei 225 index", g: 'World indexes', tz: 'Asia/Tokyo' },
    { id: 'HSI', y: '^HSI', short: 'Hang Seng', name: "Hong Kong's Hang Seng index", g: 'World indexes', tz: 'Asia/Hong_Kong' },
    { id: 'DAX', y: '^GDAXI', short: 'DAX', name: "Germany's DAX index", g: 'World indexes', tz: 'Europe/Berlin' },
    { id: 'GC-F', y: 'GC=F', short: 'Gold', name: 'Gold futures', g: 'Metals and energy', top: 1 },
    { id: 'GOLD-THB', y: null, syn: ['GC-F', 'THB-X'], k: (15.244 * 0.965) / 31.1035, short: 'Gold (baht)', name: 'Gold in Thai baht per baht-weight (96.5%), worked out from gold futures and USD/THB; shop prices add a premium', g: 'Metals and energy', top: 1 },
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
  const BYY = new Map(LIST.filter((m) => m.y).map((m) => [m.y, m]));
  const api = { LIST, get: (id) => BY.get(id) || null, y: (id) => BY.get(id)?.y || null, byY: (y) => BYY.get(y) || null };
  if (typeof document === 'undefined' || !document.createElement) { window.RDMk = api; return; }

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const BASE = (() => { const s = document.currentScript?.src || ''; return s ? s.replace(/lib\/markets\.js.*$/, '') : ''; })();
  const fmt = (x, m) => (x == null ? '–' : m?.pct ? x.toFixed(3) + '%' : Math.abs(x) >= 1000 ? x.toLocaleString('en-US', { maximumFractionDigits: 2 }) : Math.abs(x) >= 10 ? x.toFixed(2) : Math.abs(x) >= 1 ? x.toFixed(3) : x.toFixed(4));
  const pc = (x) => (x == null ? '–' : (x >= 0 ? '+' : '−') + Math.abs(x * 100).toFixed(2) + '%');
  const cls = (x) => (x == null ? '' : x > 0 ? 'up' : x < 0 ? 'dn' : '');
  let snap = null, snapP = null, live = {}, liveAt = 0, timer = null, liveP = null;

  function loadSnap() {
    if (!snapP) snapP = fetch(BASE + 'data/markets-now.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((j) => { snap = new Map((j?.rows || []).map((r) => [r.id, r])); snap.asof = j?.asof; snap.json = j || {}; return snap; });
    return snapP;
  }
  // live quotes from the worker's /api/quotes (a copy of the site without the worker just keeps the daily data)
  function loadLive(force) {
    if (!force && Date.now() - liveAt < 55000) return liveP || Promise.resolve(live);
    liveAt = Date.now();
    liveP = fetch('/api/quotes?syms=' + LIST.filter((m) => m.y).map((m) => encodeURIComponent(m.y)).join(','), { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null)).then((j) => { if (j?.quotes) live = j.quotes; return live; }).catch(() => live);
    return liveP;
  }
  // the price and change to show: live when it is newer than the last saved close
  function now(m) {
    const s = snap?.get(m.id);
    if (m.syn) {
      const a = BY.get(m.syn[0]), b = BY.get(m.syn[1]), qa = live[a.y], qb = live[b.y];
      if (qa?.price > 0 && qb?.price > 0) {
        const na = now(a), nb = now(b);
        if (na?.live || nb?.live) { const price = na.price * nb.price * m.k; return { price, chg: s?.price > 0 ? price / s.price - 1 : null, live: true }; }
      }
      return s ? { price: s.price, chg: s.chg, live: false } : null;
    }
    const q = live[m.y];
    if (q && q.price > 0 && q.prev > 0) {
      // the quote's trading day in New York; on the day the saved data already closed, keep the saved
      // close-to-close change (the quick quote's "previous close" can differ for futures)
      const qd = q.time ? new Date(q.time).toLocaleDateString('en-CA', { timeZone: m.id.endsWith('-USD') ? 'UTC' : m.tz || 'America/New_York' }) : '';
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
      const k = clock();
      el.innerHTML = `<div class="mk-row" role="list"><a role="listitem" class="mk-t mk-clock" href="#markets" title="US stock market hours in ${esc(k.city)} time"><span class="mk-dot ${k.state}"></span><span class="mk-n">${esc(k.short)}</span><span class="mk-p">${esc(k.when)}</span></a>${newsChip()}${LIST.filter((m) => m.top).map((m) => {
        const n = now(m), c = n?.chg;
        return `<a role="listitem" class="mk-t" href="#${esc(m.id)}" data-mk="${esc(m.id)}" title="${esc(m.name)}"><span class="mk-n">${esc(m.short)}</span><span class="mk-p">${n ? esc(fmt(n.price, m)) : '…'}</span><span class="mk-c ${cls(c)}">${n ? esc(pc(c)) : ''}</span></a>`;
      }).join('')}<a class="mk-t mk-all" href="#markets">All markets →</a></div>`;
    };
    el.addEventListener('click', (e) => { const a = e.target.closest('[data-mk]'); if (a) { e.preventDefault(); go(a.dataset.mk); } });
    paint();
    loadSnap().then(paint); loadCal().then(paint);
    const tick = () => { if (document.hidden) return; loadLive().then(() => { paint(); if (location.hash === '#markets') refreshPage(); }); };
    tick();
    clearInterval(timer); timer = setInterval(tick, 60000);
    setInterval(() => { if (!document.hidden) { paint(); const c = document.getElementById('mkClock'); if (c) c.innerHTML = clockBox(); } }, 20000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
  }

  /* ---------- the Markets page ---------- */
  const STATE = { strong: ['Strong', 'above the 50-day line, momentum rising'], fading: ['Fading', 'above the 50-day line, momentum falling'], recovering: ['Recovering', 'below the 50-day line, momentum rising'], weak: ['Weak', 'below the 50-day line, momentum falling'] };
  const GATE = { 1: ['Long only', 'up'], '-1': ['Short only', 'dn'], 0: ['Stay out', 'mid'] };
  const SIG = { buy: 'Green arrow', sell: 'Red arrow', tup: 'Trend turned up', tdown: 'Trend turned down' };
  const ago = (b) => (b === 0 ? 'at the last close' : b === 1 ? '1 day ago' : b + ' days ago');
  let pageV = null;
  function row(m) {
    const s = snap?.get(m.id), n = now(m), c = n?.chg;
    const up = s?.spark ? s.spark[s.spark.length - 1] >= s.spark[0] : (c || 0) >= 0;
    const st = STATE[s?.state], gt = GATE[String(s?.gate ?? 0)];
    const sig = s?.last ? `${SIG[s.last.type] || s.last.type} ${ago(s.last.back)}` : '';
    return `<tr data-mk="${esc(m.id)}" title="${esc(m.name)}">
      <td class="nm"><a href="#${esc(m.id)}">${esc(m.short)}</a><small>${esc(m.name)}</small></td>
      <td class="n big">${n ? esc(fmt(n.price, m)) : '–'}${n?.live ? '<span class="lv" title="Live price">●</span>' : ''}</td>
      <td class="n ${cls(c)}">${esc(pc(c))}</td>
      <td class="n w2 ${cls(s?.w1)}">${esc(pc(s?.w1))}</td>
      <td class="n w2 ${cls(s?.m1)}">${esc(pc(s?.m1))}</td>
      <td class="n w1 ${cls(s?.ytd)}">${esc(pc(s?.ytd))}</td>
      <td class="sp">${spark(s?.spark, 100, 26, up)}</td>
      <td class="w1">${st ? `<span class="st" title="${esc(st[1])}"><i class="${esc(s.state)}"></i>${esc(st[0])}</span>` : ''}<span class="gt">Gate: ${esc(gt[0])}${sig ? ` · ${esc(sig)}` : ''}</span></td>
    </tr>`;
  }
  function refreshPage() {
    if (!pageV || !pageV.isConnected) return;
    const groups = [...new Set(LIST.map((m) => m.g))];
    const box = pageV.querySelector('#mkGroups'); if (!box) return;
    const c = pageV.querySelector('#mkClock'); if (c) c.innerHTML = clockBox();
    if (snap === null) return;   // still loading
    if (!snap.size && !Object.keys(live).length) { box.innerHTML = '<p class="mk-err">Market data could not load. Check your connection, then reload the page.</p>'; return; }
    box.innerHTML = `<table class="mkt"><thead><tr><th>Market</th><th class="n">Last</th><th class="n">Day</th><th class="n w2">1 week</th><th class="n w2">1 month</th><th class="n w1">This year</th><th>60 days</th><th class="w1">Trend suite</th></tr></thead><tbody>${groups.map((g) => `<tr class="g"><td colspan="8">${esc(g)}</td></tr>${LIST.filter((m) => m.g === g).map(row).join('')}`).join('')}</tbody></table>`;
    const t = pageV.querySelector('#mkAsof');
    if (t) { const d = snap?.asof ? new Date(snap.asof) : null; t.textContent = (d ? 'Daily data from ' + d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '') + (Object.keys(live).length ? ' · live prices update every minute' : ''); }
  }
  function render(v) {
    pageV = v;
    v.innerHTML = `<h1 class="mk-title">Markets</h1>
      <p class="muted mk-lead">Futures, world indexes, metals, energy, crypto, rates and currencies. Tap a row for its chart with the Trend suite. <span id="mkAsof"></span></p>
      <div class="mk-top"><div id="mkWx"></div><section class="mk-clockbox" id="mkClock">${clockBox()}</section></div>
      <section class="mk-calbox" id="mkCal" hidden></section>
      <div id="mkGroups"><p class="muted">Loading markets…</p></div>
      <details class="mk-help"><summary>How to read this page</summary>
        <p><b>Trend suite</b>: <b>Strong</b> = above the 50-day line with momentum rising; <b>Fading</b> = above it, momentum falling; <b>Recovering</b> = below it, momentum rising; <b>Weak</b> = below it and falling. A <b>green arrow</b> is momentum turning up through −20 after a deep dip; a <b>red arrow</b> is momentum turning down through +20 after a big run.</p>
        <p><b>Gate</b>: the 13-day line above the 34-day line and the price above the 50-day line = <b>Long only</b>; both below = <b>Short only</b>; they disagree = <b>Stay out</b>.</p>
        <p><b>Futures</b> trade almost around the clock, so S&amp;P 500 and Nasdaq futures hint at how stocks may open. The <b>VIX</b> rises when investors are scared. A higher <b>10-year yield</b> often weighs on growth stocks. Rule-based and educational, not a recommendation.</p>
      </details>`;
    v.addEventListener('click', (e) => { const a = e.target.closest('[data-mk]'); if (a) { e.preventDefault(); go(a.dataset.mk); } });
    weather(v.querySelector('#mkWx'));
    calendar(v.querySelector('#mkCal'));
    Promise.all([loadSnap(), loadLive()]).then(refreshPage);
    refreshPage();
  }
  // one line for a market's chart page
  function head(id) {
    const m = BY.get(id); if (!m) return '';
    return `<p class="mk-about">${esc(m.g)} · <a href="#markets">All markets →</a></p>`;
  }

  /* ---------- US market clock ---------- */
  // NYSE full-day holidays and 1 pm early closes (update once a year)
  const HOL = new Set(['2026-01-01', '2026-01-19', '2026-02-16', '2026-04-03', '2026-05-25', '2026-06-19', '2026-07-03', '2026-09-07', '2026-11-26', '2026-12-25',
    '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31', '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24']);
  const EARLY = new Set(['2026-11-27', '2026-12-24', '2027-11-26']);
  const NYF = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const nyWall = (t) => { const o = {}; for (const p of NYF.formatToParts(new Date(t))) o[p.type] = p.value; return { ymd: `${o.year}-${o.month}-${o.day}`, mins: (+o.hour % 24) * 60 + +o.minute, utc: Date.UTC(+o.year, o.month - 1, +o.day, +o.hour % 24, +o.minute) }; };
  // the moment it is hh:mm in New York on day ymd
  const nyAt = (ymd, mins) => { const [y, m, d] = ymd.split('-').map(Number), g = Date.UTC(y, m - 1, d, 0, mins); let t = g - (nyWall(g).utc - g); t -= nyWall(t).utc - g; return t; };
  const addDay = (ymd, n) => new Date(Date.parse(ymd + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const trading = (ymd) => { const w = new Date(ymd + 'T12:00:00Z').getUTCDay(); return w > 0 && w < 6 && !HOL.has(ymd); };
  const TZ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } })();
  const CITY = TZ.split('/').pop().replace(/_/g, ' ');
  const hm = (t, wd) => new Date(t).toLocaleString('en-GB', { hour: '2-digit', minute: '2-digit', ...(wd ? { weekday: 'short' } : {}) });
  const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
  const left = (ms) => { const m = Math.max(0, Math.round(ms / 60000)), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60; return d ? `${d}d ${h}h` : h ? `${h}h ${mm}m` : `${mm}m`; };
  function session(ymd) { const close = EARLY.has(ymd) ? 13 * 60 : 16 * 60; return { ymd, pre: nyAt(ymd, 240), open: nyAt(ymd, 570), close: nyAt(ymd, close), post: nyAt(ymd, close === 960 ? 1200 : 1020), early: close !== 960 }; }
  function nextSession(t) { let d = nyWall(t).ymd; for (let i = 0; i < 10; i++, d = addDay(d, 1)) { if (!trading(d)) continue; const s = session(d); if (t < s.post) return s; } return null; }
  function clock(t = Date.now()) {
    const s = nextSession(t); if (!s) return { state: 'closed', short: 'US market', when: '', city: CITY };
    const at = (x) => (sameDay(x, t) ? hm(x) : hm(x, true));
    let state, short, when, ev;
    if (t >= s.open && t < s.close) { state = 'open'; short = 'US market open'; ev = s.close; when = `closes ${at(s.close)} · ${left(s.close - t)}`; }
    else if (t >= s.pre && t < s.open) { state = 'pre'; short = 'Pre-market'; ev = s.open; when = `opens ${at(s.open)} · ${left(s.open - t)}`; }
    else if (t >= s.close && t < s.post) { state = 'after'; short = 'After-hours'; const n = nextSession(s.post + 60000); ev = n?.open; when = n ? `opens ${at(n.open)} · ${left(n.open - t)}` : ''; }
    else { state = 'closed'; short = 'US market closed'; ev = s.open; when = `opens ${at(s.open)} · ${left(s.open - t)}`; }
    return { state, short, when, ev, s, city: CITY };
  }
  function clockBox() {
    const t = Date.now(), k = clock(t), s = k.s;
    if (!s) return '';
    const day = new Date(s.open).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' });
    const row = (lab, a, b, on) => `<tr class="${on ? 'on' : ''}"><td>${lab}</td><td>${esc(hm(a, !sameDay(a, s.open)))} – ${esc(hm(b, !sameDay(b, s.open)))}</td></tr>`;
    const fut = ['ES-F', 'NQ-F', 'YM-F'].map((id) => { const m = BY.get(id), n = now(m); return n?.live ? `${esc(m.short)} futures <b class="${cls(n.chg)}">${esc(pc(n.chg))}</b>` : ''; }).filter(Boolean);
    let hol = ''; { let d = nyWall(t).ymd; for (let i = 0; i < 40; i++, d = addDay(d, 1)) { const w = new Date(d + 'T12:00:00Z').getUTCDay(); if (HOL.has(d) && w > 0 && w < 6) { hol = `Next US market holiday: ${new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}.`; break; } if (EARLY.has(d)) { hol = `Early close (1 pm New York) on ${new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}.`; break; } } }
    return `<h2><span class="mk-dot ${k.state}"></span>${esc(k.short)}</h2><p class="mk-when">${esc(k.when)}</p>
      <p class="muted mk-sm">US trading day ${esc(day)}, in ${esc(CITY)} time:</p>
      <table class="mk-sess"><tbody>${row('Pre-market', s.pre, s.open, k.state === 'pre')}${row('Regular session', s.open, s.close, k.state === 'open')}${row('After-hours', s.close, s.post, k.state === 'after')}</tbody></table>
      ${(k.state === 'pre' || k.state === 'closed') && fut.length ? `<p class="mk-sm">Since the last close: ${fut.join(' · ')}. Futures trade overnight, so they hint at how stocks may open.</p>` : ''}
      ${s.early ? '<p class="mk-sm">Early close today: the regular session ends at 1 pm New York time.</p>' : ''}${hol ? `<p class="muted mk-sm">${esc(hol)}</p>` : ''}`;
  }

  /* ---------- why the market moved (data/market-news.json, written daily by scripts/market-news.mjs) ---------- */
  let mnP = null;
  function news(el) {
    if (!el) return;
    if (!mnP) mnP = fetch(BASE + 'data/market-news.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    mnP.then((j) => {
      if (!j?.headline || !el.isConnected) return;
      const bi = (en, th) => (th ? `<span class="mn-en">${esc(en)}</span><span class="mn-th" lang="th">${esc(th)}</span>` : esc(en));
      const fd = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
      const sess = j.session === 'pre-market' ? 'before the US open' : 'at the US close';
      const age = (Date.now() - new Date(j.date + 'T23:59:00Z')) / 864e5;
      const mv = (j.moves || []).map((m) => `<a class="mn-mv" href="#${esc(m.id)}"><span>${esc(m.name)}</span><b class="${m.id === 'VIX' ? (m.chg > 0 ? 'dn' : m.chg < 0 ? 'up' : '') : cls(m.chg)}">${pc(m.chg)}</b></a>`).join('');
      el.innerHTML = `<section class="mn mn-${esc(j.mood)}">
        <div class="wx-head"><h2>Why the market moved</h2><span class="muted mk-sm">${esc(fd(j.date))}, ${esc(sess)}${age > 4 ? ' · older news' : ''}</span></div>
        <p class="mn-h">${bi(j.headline, j.headlineTh)}</p>
        ${mv ? `<div class="mn-mvs">${mv}</div>` : ''}
        <ul class="mn-pts">${(j.points || []).map((p) => `<li>${bi(p.t, p.tTh)}</li>`).join('')}</ul>
        ${j.watch ? `<p class="mn-w"><b>Watch:</b> ${bi(j.watch, j.watchTh)}</p>` : ''}
        <details class="mn-more"><summary>Sources${(j.past || []).length ? ' and earlier days' : ''}</summary>
          <ol class="mn-src">${(j.sources || []).map(([t, u]) => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a></li>`).join('')}</ol>
          ${(j.past || []).length ? `<ul class="mn-past">${j.past.map((x) => `<li><span class="muted">${esc(fd(x.date))}</span> <i class="mn-dot ${esc(x.mood)}"></i> ${bi(x.headline, x.headlineTh)}</li>`).join('')}</ul>` : ''}
        </details>
        <p class="muted mk-sm">A daily summary of the news behind the moves, from the sources listed. Not a recommendation.</p>
      </section>`;
    });
  }

  /* ---------- market weather ---------- */
  let wxP = null;
  const WX = {
    green: ['Green: tailwind', 'The big indexes are trending up, fear is low and most stocks are above their 50-day line. Buy signals have tended to work better in markets like this.'],
    yellow: ['Yellow: mixed', 'Some readings are good and some are not. A time to be choosier, and many traders use smaller positions.'],
    red: ['Red: headwind', 'The indexes are trending down, fear is high or most stocks are falling. Many buy setups fail in markets like this, so extra care helps.'],
  };
  function weather(el) {
    if (!el) return;
    loadSnap().then((sn) => {
      const j = sn.json;
      const w = j?.weather; if (!w || !el.isConnected) return;
      const mark = (v) => `<span class="wx-m ${v > 0 ? 'g' : v < 0 ? 'r' : 'y'}">${v > 0 ? '✓' : v < 0 ? '✗' : '–'}</span>`;
      const idx = (x, nm) => (x ? `${nm}: ${x.up ? 'above' : 'below'} its 50-day line, Trend gate ${x.g === 1 ? 'Long only' : x.g === -1 ? 'Short only' : 'Stay out'}` : `${nm}: no data`);
      const vx = w.vix == null ? 'VIX: no data' : `VIX ${w.vix.toFixed(1)}: ${w.vix < 18 ? 'calm (under 18)' : w.vix > 25 ? 'fearful (over 25)' : 'normal (18 to 25)'}`;
      const br = w.br == null ? 'Breadth: no data' : `${Math.round(w.br * 100)}% of Research Deck stocks are above their 50-day line`;
      const H = j.wxh || [];
      const fd = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
      el.innerHTML = `<section class="wx wx-${w.light}">
        <div class="wx-head"><h2>${esc(WX[w.light][0])}</h2><span class="muted mk-sm">Market weather · ${esc(fd(w.d))} close</span></div>
        <p>${esc(WX[w.light][1])}</p>
        <ul class="wx-parts"><li>${mark(w.parts.spy)}<a href="#SPY">${esc(idx(w.spy, 'S&P 500 (SPY)'))}</a></li><li>${mark(w.parts.qqq)}<a href="#QQQ">${esc(idx(w.qqq, 'Nasdaq 100 (QQQ)'))}</a></li><li>${mark(w.parts.vix)}<a href="#VIX">${esc(vx)}</a></li><li>${mark(w.parts.br)}<span>${esc(br)}</span></li></ul>
        ${H.length ? `<div class="wx-hist" title="The last ${H.length} trading days">${H.map(([d, l]) => `<i class="${l}" title="${esc(fd(d))}: ${l}"></i>`).join('')}</div><p class="muted mk-sm">${esc(w.light[0].toUpperCase() + w.light.slice(1))} since ${esc(fd(w.since))} (${w.days} trading day${w.days === 1 ? '' : 's'}). Each dot is one day, oldest on the left. Rule-based, not a recommendation.</p>` : ''}
      </section>`;
    });
  }

  /* ---------- what moves this stock ---------- */
  let drvP = null;
  const FAC = [['spy', 'S&P 500', 'SPY'], ['qqq', 'Nasdaq 100', 'QQQ'], ['btc', 'Bitcoin', 'BTC-USD'], ['oil', 'Crude oil', 'CL-F'], ['gold', 'Gold', 'GC-F'], ['tnx', '10-year yield', 'TNX']];
  const word = (c) => { const a = Math.abs(c); return a >= 0.7 ? 'Very strong' : a >= 0.5 ? 'Strong' : a >= 0.3 ? 'Moderate' : a >= 0.15 ? 'Weak' : 'Little or none'; };
  function drivers(el, id, sym) {
    if (!el) return;
    if (!drvP) drvP = fetch(BASE + 'data/drivers.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    drvP.then((j) => {
      const r = j?.rows?.[id]; if (!r || !el.isConnected) return;
      const nm = sym || id;
      const side = FAC.filter(([k]) => k !== 'spy' && k !== 'qqq' && r[k] != null).sort((a, b) => Math.abs(r[b[0]]) - Math.abs(r[a[0]]))[0];
      let lead = '';
      if (side && Math.abs(r[side[0]]) >= 0.4) lead = `${nm} has tended to move ${r[side[0]] > 0 ? 'with' : 'against'} ${({ btc: 'Bitcoin', oil: 'oil prices', gold: 'gold', tnx: 'the 10-year yield' })[side[0]]}.`;
      else if (Math.max(r.spy ?? 0, r.qqq ?? 0) >= 0.5) lead = `${nm} has mostly moved with the overall stock market.`;
      else lead = `${nm} has mostly moved on its own news rather than with these markets.`;
      const beta = r.beta == null ? '' : `When the S&P 500 moved 1% in a day, ${nm} moved about ${Math.abs(r.beta).toFixed(1)}% on average${r.beta < 0 ? ', in the opposite direction' : ''}.`;
      el.innerHTML = `<h2>What moves ${esc(nm)}</h2><p><span>${esc(lead)}</span> <span>${esc(beta)}</span></p>
        <div class="drv">${FAC.filter(([k]) => r[k] != null).map(([k, lab, mid]) => { const c = r[k], w = Math.min(50, Math.abs(c) * 50); return `<a class="drv-r" href="#${esc(mid)}"><span class="drv-l">${esc(lab)}</span><span class="drv-b"><i class="${c >= 0 ? 'p' : 'n'}" style="${c >= 0 ? 'left:50%' : `left:${50 - w}%`};width:${w}%"></i></span><span class="drv-v">${c >= 0 ? '+' : '−'}${Math.abs(c).toFixed(2)}</span><span class="drv-w">${esc(word(c))}</span></a>`; }).join('')}</div>
        <p class="muted mk-sm">How closely ${esc(nm)}'s daily moves followed each market over the past ${r.n} trading days: +1 = always moved together, 0 = no link, −1 = always moved opposite. Links like these change over time.</p>`;
      el.hidden = false;
    });
  }

  /* ---------- economic calendar (data/calendar.json: Forex Factory weekly feed, BLS results, Fed dates) ---------- */
  let cal = null, calP = null, calAll = false;
  function loadCal() {
    if (!calP) calP = fetch(BASE + 'data/calendar.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((j) => (cal = j));
    return calP;
  }
  const fedEvents = () => (cal?.fomc || []).map((m) => ({ t: nyAt(m.end, 14 * 60), c: 'USD', title: 'Fed interest rate decision', impact: 'High', fed: true, sep: m.sep }));
  const evTime = (e) => (typeof e.t === 'number' ? e.t : Date.parse(e.t));
  // the next big US event (a high-impact release or a Fed decision) after time t
  function nextBig(t = Date.now()) {
    const evs = [...(cal?.events || []).filter((e) => e.c === 'USD' && e.impact === 'High'), ...fedEvents()].map((e) => ({ ...e, ms: evTime(e) })).filter((e) => e.ms > t).sort((a, b) => a.ms - b.ms);
    return evs[0] || null;
  }
  const whenTxt = (ms, t = Date.now()) => (sameDay(ms, t) ? 'today ' + hm(ms) : ms - t > 6 * 864e5 ? new Date(ms).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) + ' ' + hm(ms) : hm(ms, true)) + ' · ' + left(ms - t);
  function newsChip() {
    const e = nextBig(); if (!e || e.ms - Date.now() > 7 * 864e5) return '';
    return `<a role="listitem" class="mk-t mk-news" href="#markets" title="Next big US news, in ${esc(CITY)} time"><span class="mk-n">Next news</span><span class="mk-p">${esc(e.title)} · ${esc(whenTxt(e.ms))}</span></a>`;
  }
  // a note above a chart when big US news is less than a day away
  function newsWarn(el) {
    if (!el) return;
    loadCal().then(() => {
      const e = nextBig(); if (!el.isConnected) return;
      if (!e || e.ms - Date.now() > 864e5) { el.hidden = true; return; }
      el.innerHTML = `<b>Big US news ${esc(left(e.ms - Date.now()))} away:</b> ${esc(e.title)} at ${esc(hm(e.ms, !sameDay(e.ms, Date.now())))} (${esc(CITY)} time). Prices often jump both ways around it. <a href="#markets">Calendar →</a>`;
      el.hidden = false;
    });
  }
  const num = (x) => { const m = String(x || '').replace(/,/g, '').match(/-?\d+(\.\d+)?/); if (!m) return null; let v = +m[0]; if (/K\b/i.test(x)) v *= 1e3; if (/M\b/.test(x)) v *= 1e6; if (/B\b/.test(x)) v *= 1e9; return v; };
  function calendar(el) {
    if (!el) return;
    loadCal().then(() => {
      if (!el.isConnected) return;
      if (!cal) { el.hidden = false; el.innerHTML = '<p class="muted">The economic calendar could not load.</p>'; return; }
      const t = Date.now();
      const draw = () => {
        const list = [...(cal.events || []).filter((e) => calAll || e.c === 'USD'), ...fedEvents().filter((e) => { const ms = evTime(e); return ms > t - 7 * 864e5 && ms < t + 8 * 864e5; })]
          .map((e) => ({ ...e, ms: evTime(e) })).sort((a, b) => a.ms - b.ms);
        const nx = nextBig(t);
        let rows = '', day = '';
        for (const e of list) {
          const d = new Date(e.ms).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
          if (d !== day) { day = d; rows += `<tr class="cal-d"><td colspan="6">${esc(d)}</td></tr>`; }
          const past = e.ms < t; if (!past) e.actual = '';   // a result can only exist after its release time
          const a = num(e.actual), f = num(e.forecast);
          const surprise = e.actual && a != null && f != null && a !== f ? `<small class="cal-s">${a > f ? 'above' : 'below'} forecast</small>` : '';
          rows += `<tr class="${past ? 'past' : ''}${nx && e.ms === nx.ms && e.title === nx.title ? ' next' : ''}"><td class="n">${e.impact === 'Holiday' ? 'All day' : esc(hm(e.ms))}</td><td><span class="cal-c">${esc(e.c)}</span></td>
            <td><i class="cal-i ${esc(String(e.impact).toLowerCase())}" title="${esc(e.impact)} impact"></i>${esc(e.title)}</td>
            <td class="n cal-a">${e.actual ? esc(e.actual) + surprise : e.fed ? '' : past ? '<span class="muted">–</span>' : ''}</td><td class="n">${esc(e.forecast || '')}</td><td class="n muted">${esc(e.previous || '')}</td></tr>`;
        }
        const allPast = !list.some((e) => e.ms > t);
        const fedNext = fedEvents().map((e) => ({ ...e, ms: evTime(e) })).find((e) => e.ms > t);
        const wk = cal.week ? `${new Date(cal.week[0] + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })} to ${new Date(cal.week[1] + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })}` : '';
        el.innerHTML = `<div class="cal-h"><div><h2>Big news this week</h2><p class="muted mk-sm">${esc(wk)} · times in ${esc(CITY)} time${nx ? ` · next: <b>${esc(nx.title)}</b>, ${esc(whenTxt(nx.ms, t))}` : ''}</p></div>
          <span class="seg cal-seg" role="group" aria-label="Countries"><button type="button" data-ca="0" aria-pressed="${!calAll}">US</button><button type="button" data-ca="1" aria-pressed="${calAll}">All countries</button></span></div>
          ${list.length ? `<div class="tw"><table class="mkt cal"><thead><tr><th class="n">Time</th><th></th><th>Event</th><th class="n">Actual</th><th class="n">Forecast</th><th class="n">Previous</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="muted">No big events listed.</p>'}
          ${allPast ? `<p class="muted mk-sm">This week's releases are done. Next week's list appears by Monday morning (${esc(CITY)} time).</p>` : ''}
          ${fedNext ? `<p class="mk-sm"><b>Next Fed decision:</b> ${esc(whenTxt(fedNext.ms, t))}${fedNext.sep ? ', with new economic projections' : ''}.</p>` : ''}
          <p class="muted mk-sm">The forecast and previous numbers are public days before a release, so they are already in prices. Markets move on the actual result against the forecast, which nobody knows in advance. Actual US jobs, CPI and PPI results come from the Bureau of Labor Statistics after the release. Sources: Forex Factory weekly calendar, BLS, Federal Reserve.</p>`;
        el.hidden = false;
      };
      draw();
      el.onclick = (ev) => { const b = ev.target.closest('[data-ca]'); if (b) { calAll = b.dataset.ca === '1'; draw(); } };
    });
  }
  window.RDMk = Object.assign(api, { strip, render, head, now, loadSnap, loadLive, clock, weather, news, drivers, calendar, newsWarn, loadCal });
})();
