/* Research Deck "Markets": futures, indexes, metals, energy, crypto, rates and currencies.
   - LIST is the one list of markets: the build (scripts/fetch-prices.mjs, scripts/suite-signals.mjs) reads it too.
     id is the clean name used in page links and price files (ES-F); y is the price source's symbol (ES=F).
   - strip(el): the scrolling ticker bar at the top of the app, with live prices every minute.
   - render(v): the #markets page: every market with its change, Trend suite and Trend gate state, latest
     signal and a 60-day line. Tapping a market opens its full chart with the Trend suite on.
   - clock(): the US stock market's session (pre-market, open, after-hours, closed) in the viewer's own time.
   - weather(el): the market weather light (green, yellow or red) from the S&P 500 and Nasdaq trends, the VIX and
     how many Research Deck stocks are above their 50-day line (worked out nightly in scripts/suite-signals.mjs).
     While US stocks trade it is worked out again every minute from live prices (wxLive), with the same rules.
   - news(el): "Why the market moved": the written summary, with today's live moves on top.
   - drivers(el, id): "What moves this stock": how closely its daily moves followed the S&P 500, Nasdaq,
     Bitcoin, oil, gold and the 10-year yield over the past year (data/drivers.json).
   A market with syn has no price of its own: it is worked out from two others (gold in baht = gold futures x
   USD/THB x k). With div it is the first divided by the second (RSP/SPY, the "market heartbeat").
   - heartbeat(el, part): what the RSP/SPY line says now ('now': broadening or narrowing, and where it sits in its
     one-year range) and whether its two popular rules worked since 2003 ('test'), from data/heartbeat.json.
   - ratio(a, b): live or intraday candles of one market divided by another's.
   Rule-based and educational: not a recommendation. */
(function () {
  'use strict';
  const LIST = [
    { id: 'ES-F', y: 'ES=F', short: 'S&P 500', name: 'S&P 500 futures', g: 'US futures', top: 1 },
    { id: 'NQ-F', y: 'NQ=F', short: 'Nasdaq', name: 'Nasdaq 100 futures', g: 'US futures', top: 1 },
    { id: 'YM-F', y: 'YM=F', short: 'Dow', name: 'Dow Jones futures', g: 'US futures', top: 1 },
    { id: 'RTY-F', y: 'RTY=F', short: 'Russell 2000', name: 'Russell 2000 futures', g: 'US futures', top: 1 },
    { id: 'SPY', y: 'SPY', short: 'SPY', name: 'S&P 500 ETF (SPY)', g: 'Index funds and fear gauge', top: 1 },
    { id: 'RSP-SPY', y: null, syn: ['RSP', 'SPY'], div: 1, short: 'RSP/SPY', name: 'Market heartbeat: the equal-weight S&P 500 (RSP) divided by the normal one (SPY)', g: 'Index funds and fear gauge', top: 1 },
    { id: 'RSP', y: 'RSP', short: 'RSP', name: 'Equal-weight S&P 500 ETF (RSP)', g: 'Index funds and fear gauge' },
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
        if (na?.live || nb?.live) { const price = m.div ? na.price / nb.price : na.price * nb.price * m.k; return { price, chg: s?.price > 0 ? price / s.price - 1 : null, live: true }; }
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
  const go = (id) => { try { if (!BY.get(id)?.div && window.RDInd && !RDInd.has('suite')) RDInd.toggle('suite'); } catch {} location.hash = id; };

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
    const tick = () => { if (document.hidden) return; loadLive().then(() => { paint(); if (hbPaint) hbPaint(); if (location.hash === '#markets') refreshPage(); }); };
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
      <div id="mkHb"></div>
      <section class="mk-calbox" id="mkCal" hidden></section>
      <div id="mkGroups"><p class="muted">Loading markets…</p></div>
      <details class="mk-help"><summary>How to read this page</summary>
        <p><b>Trend suite</b>: <b>Strong</b> = above the 50-day line with momentum rising; <b>Fading</b> = above it, momentum falling; <b>Recovering</b> = below it, momentum rising; <b>Weak</b> = below it and falling. A <b>green arrow</b> is momentum turning up through −20 after a deep dip; a <b>red arrow</b> is momentum turning down through +20 after a big run.</p>
        <p><b>Gate</b>: the 13-day line above the 34-day line and the price above the 50-day line = <b>Long only</b>; both below = <b>Short only</b>; they disagree = <b>Stay out</b>.</p>
        <p><b>Futures</b> trade almost around the clock, so S&amp;P 500 and Nasdaq futures hint at how stocks may open. The <b>VIX</b> rises when investors are scared. A higher <b>10-year yield</b> often weighs on growth stocks. Rule-based and educational, not a recommendation.</p>
      </details>`;
    v.addEventListener('click', (e) => { const a = e.target.closest('[data-mk]'); if (a) { e.preventDefault(); go(a.dataset.mk); } });
    weather(v.querySelector('#mkWx'));
    heartbeat(v.querySelector('#mkHb'), 'now', true);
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
      let last = '';
      const draw = () => {
      if (!el.isConnected) return;
      const bi = (en, th) => (th ? `<span class="mn-en">${esc(en)}</span><span class="mn-th" lang="th">${esc(th)}</span>` : esc(en));
      const fd = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
      const sess = j.session === 'pre-market' ? 'before the US open' : j.session === 'midday' ? 'during US trading' : 'at the US close';
      // today's moves so far: shown once US stocks trade on a newer day than the summary (or after a pre-market or midday one)
      const sp = now(BY.get('SPY')), day = sp?.live && sp.time ? nyWall(sp.time).ymd : '', on = day && (day > j.date || (day === j.date && j.session !== 'close'));
      const open = on && Date.now() - sp.time < 20 * 60e3, old = on && day > j.date, at = on ? nyTime(sp.time) : '';
      const list = on ? (j.moves || []).map((m) => { const n = BY.get(m.id) && now(BY.get(m.id)); return n?.live ? { id: m.id, name: m.id === 'QQQ' ? 'Nasdaq 100' : m.name, chg: n.chg } : null; }).filter(Boolean) : j.moves || [];
      const lab = on ? (open ? two(`<b class="up">● Live</b> ${at} New York`, `<b class="up">● สด</b> ${at} นิวยอร์ก`) : two("Today's closing prices", 'ราคาปิดวันนี้')) : `${esc(fd(j.date))}, ${esc(sess)}`;
      const age = (Date.now() - new Date(j.date + 'T23:59:00Z')) / 864e5;
      const mv = list.map((m) => `<a class="mn-mv" href="#${esc(m.id)}"><span>${esc(m.name)}</span><b class="${m.id === 'VIX' ? (m.chg > 0 ? 'dn' : m.chg < 0 ? 'up' : '') : cls(m.chg)}">${pc(m.chg)}</b></a>`).join('');
      const mood = old ? (sp.chg > 0.002 ? 'up' : sp.chg < -0.002 ? 'down' : 'mixed') : j.mood, mvs = mv ? `<div class="mn-mvs">${mv}</div>` : '';
      const note = on ? `<p class="muted mk-sm">${old ? two(`Prices above are from today. Latest written summary: ${esc(fd(j.date))}, ${esc(sess)}. Today's is added after the close.`, `ราคาด้านบนเป็นของวันนี้ สรุปข่าวล่าสุดคือ ${esc(fd(j.date))} สรุปของวันนี้จะเพิ่มหลังตลาดปิด`) : two(`Summary written ${esc(sess)}${j.asof ? ', ' + nyTime(Date.parse(j.asof)) + ' New York' : ''}. The closing one is added after the market shuts.`, `สรุปนี้เขียน${j.session === 'midday' ? 'ระหว่างตลาดสหรัฐฯ เปิด' : 'ก่อนตลาดสหรัฐฯ เปิด'}${j.asof ? ' เวลา ' + nyTime(Date.parse(j.asof)) + ' นิวยอร์ก' : ''} สรุปตอนปิดตลาดจะเพิ่มในภายหลัง`)}</p>` : '';
      const html = `<section class="mn mn-${esc(mood)}">
        <div class="wx-head"><h2>Why the market moved</h2><span class="muted mk-sm">${lab}${!on && age > 4 ? ' · older news' : ''}</span></div>
        ${old ? mvs + note : ''}<p class="mn-h">${bi(j.headline, j.headlineTh)}</p>
        ${old ? '' : mvs + note}
        <ul class="mn-pts">${(j.points || []).map((p) => `<li>${bi(p.t, p.tTh)}</li>`).join('')}</ul>
        ${j.watch ? `<p class="mn-w"><b>Watch:</b> ${bi(j.watch, j.watchTh)}</p>` : ''}
        <details class="mn-more"><summary>Sources${(j.past || []).length ? ' and earlier days' : ''}</summary>
          <ol class="mn-src">${(j.sources || []).map(([t, u]) => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a></li>`).join('')}</ol>
          ${(j.past || []).length ? `<ul class="mn-past">${j.past.map((x) => `<li><span class="muted">${esc(fd(x.date))}</span> <i class="mn-dot ${esc(x.mood)}"></i> ${bi(x.headline, x.headlineTh)}</li>`).join('')}</ul>` : ''}
        </details>
        <p class="muted mk-sm">A daily summary of the news behind the moves, from the sources listed. Not a recommendation.</p>
      </section>`;
      const key = document.documentElement.lang + html; if (key === last) return; last = key;
      const more = el.querySelector('.mn-more')?.open; el.innerHTML = html; if (more) el.querySelector('.mn-more').open = true;
      };
      draw(); every(el, () => Promise.all([loadSnap(), loadLive()]).then(draw));
    });
  }

  const nyTime = (t) => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' });
  // run f now and every minute while el is on the page and the page is visible
  function every(el, f) { const go = () => { if (!el.isConnected) { clearInterval(t); return; } if (!document.hidden) f(); }, t = setInterval(go, 60000); go(); }

  /* ---------- market weather ---------- */
  // Today's reading from live prices: each average is moved on by one day with the latest price, as if today closed there.
  // The rules are the ones in scripts/suite-signals.mjs. Null when US stocks have not traded since the last saved close.
  let wxQ = null, wxAt = 0;
  function wxLive(j) {
    if (!j?.wl?.spy || !j.weather) return Promise.resolve(null);
    if (wxQ && Date.now() - wxAt < 55000) return wxQ;
    wxAt = Date.now();
    const ys = (s) => s.replace(/-(BK|T|L|HK|TO|AX|SI|KS|NS)$/, '.$1'), all = [...new Set(['SPY', 'QQQ', '^VIX', ...j.wl.br.map((x) => ys(x[0]))])], parts = [], Q = {};
    for (let i = 0; i < all.length; i += 120) parts.push(all.slice(i, i + 120));
    return (wxQ = Promise.all(parts.map((p) => fetch('/api/quotes?syms=' + p.map(encodeURIComponent).join(','), { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((k) => Object.assign(Q, k?.quotes || {})).catch(() => {}))).then(() => {
      const sp = Q.SPY, d = sp?.time ? nyWall(sp.time).ymd : ''; if (!d || d <= j.weather.d) return null;
      const on = (s) => { const q = Q[s]; return q?.price > 0 && q.time && nyWall(q.time).ymd === d ? q.price : null; };
      const nx = (x, e, n) => (x * 2 + e * (n - 1)) / (n + 1);
      const tr = (s, l) => { const x = on(s); if (x == null || !l) return null; const e50 = nx(x, l[0], 50), a = nx(x, l[1], 13), b = nx(x, l[2], 34), up = x > e50, g = a > b && up ? 1 : a < b && !up ? -1 : 0; return { up, g, s: up && g === 1 ? 1 : !up && g === -1 ? -1 : 0 }; };
      const spy = tr('SPY', j.wl.spy), qqq = tr('QQQ', j.wl.qqq), vix = Q['^VIX']?.price > 0 ? Q['^VIX'].price : j.weather.vix;
      let n = 0, a = 0; for (const [s, e] of j.wl.br) { const x = on(ys(s)); if (x == null) continue; n++; if (x > nx(x, e, 50)) a++; }
      const br = n >= 50 ? a / n : null, parts = { spy: spy?.s || 0, qqq: qqq?.s || 0, vix: vix == null ? 0 : vix < 18 ? 1 : vix > 25 ? -1 : 0, br: br == null ? 0 : br > 0.6 ? 1 : br < 0.4 ? -1 : 0 };
      const score = parts.spy + parts.qqq + parts.vix + parts.br, light = score >= 2 ? 'green' : score <= -2 ? 'red' : 'yellow', same = light === j.weather.light;
      return { d, score, light, parts, vix, br, spy, qqq, since: same ? j.weather.since : d, days: same ? j.weather.days + 1 : 1, t: sp.time, open: Date.now() - sp.time < 20 * 60e3 };
    }));
  }
  let wxP = null;
  const WX = {
    green: ['Green: tailwind', 'The big indexes are trending up, fear is low and most stocks are above their 50-day line. Buy signals have tended to work better in markets like this.'],
    yellow: ['Yellow: mixed', 'Some readings are good and some are not. A time to be choosier, and many traders use smaller positions.'],
    red: ['Red: headwind', 'The indexes are trending down, fear is high or most stocks are falling. Many buy setups fail in markets like this, so extra care helps.'],
  };
  function weather(el) {
    if (!el) return;
    let last = '';
    loadSnap().then((sn) => { const j = sn.json; if (!j?.weather) return; draw(j, null); every(el, () => wxLive(j).then((w) => { if (w) draw(j, w); })); });
    const draw = (j, lv) => {
      const w = lv || j.weather; if (!el.isConnected) return;
      const mark = (v) => `<span class="wx-m ${v > 0 ? 'g' : v < 0 ? 'r' : 'y'}">${v > 0 ? '✓' : v < 0 ? '✗' : '–'}</span>`;
      const idx = (x, nm) => (x ? `${nm}: ${x.up ? 'above' : 'below'} its 50-day line, Trend gate ${x.g === 1 ? 'Long only' : x.g === -1 ? 'Short only' : 'Stay out'}` : `${nm}: no data`);
      const vx = w.vix == null ? 'VIX: no data' : `VIX ${w.vix.toFixed(1)}: ${w.vix < 18 ? 'calm (under 18)' : w.vix > 25 ? 'fearful (over 25)' : 'normal (18 to 25)'}`;
      const br = w.br == null ? 'Breadth: no data' : `${Math.round(w.br * 100)}% of Research Deck stocks are above their 50-day line`;
      const H = lv ? [...(j.wxh || []), [lv.d, lv.light]].slice(-60) : j.wxh || [];
      const fd = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
      const when = !lv ? `Market weather · ${esc(fd(w.d))} close` : lv.open ? two(`Market weather · <b class="up">● Live</b> ${nyTime(lv.t)} New York`, `สภาพอากาศตลาด · <b class="up">● สด</b> ${nyTime(lv.t)} นิวยอร์ก`) : two("Market weather · today's close", 'สภาพอากาศตลาด · ราคาปิดวันนี้');
      const html = `<section class="wx wx-${w.light}">
        <div class="wx-head"><h2>${esc(WX[w.light][0])}</h2><span class="muted mk-sm">${when}</span></div>
        <p>${esc(WX[w.light][1])}</p>
        <ul class="wx-parts"><li>${mark(w.parts.spy)}<a href="#SPY">${esc(idx(w.spy, 'S&P 500 (SPY)'))}</a></li><li>${mark(w.parts.qqq)}<a href="#QQQ">${esc(idx(w.qqq, 'Nasdaq 100 (QQQ)'))}</a></li><li>${mark(w.parts.vix)}<a href="#VIX">${esc(vx)}</a></li><li>${mark(w.parts.br)}<span>${esc(br)}</span></li></ul>
        ${H.length ? `<div class="wx-hist" title="The last ${H.length} trading days">${H.map(([d, l]) => `<i class="${l}" title="${esc(fd(d))}: ${l}"></i>`).join('')}</div><p class="muted mk-sm">${esc(w.light[0].toUpperCase() + w.light.slice(1))} since ${esc(fd(w.since))} (${w.days} trading day${w.days === 1 ? '' : 's'}). Each dot is one day, oldest on the left. Rule-based, not a recommendation.</p>` : ''}
      </section>`;
      const key = document.documentElement.lang + html; if (key !== last) { last = key; el.innerHTML = html; }
    };
  }

  /* ---------- market heartbeat (RSP/SPY) ---------- */
  let hbP = null, hbPaint = null;
  const loadHb = () => hbP || (hbP = fetch(BASE + 'data/heartbeat.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  // both languages are written out; the language switch shows one of them
  const two = (en, th) => { const T = document.documentElement.lang === 'th'; return `<span class="lang-en"${T ? ' hidden' : ''}>${en}</span><span class="lang-th"${T ? '' : ' hidden'}>${th}</span>`; };
  const hbDay = (d, th, y) => new Date(d + 'T12:00:00Z').toLocaleDateString(th ? 'th-TH-u-ca-gregory' : 'en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC', ...(y ? { year: 'numeric' } : {}) });
  const p0 = (x) => Math.round(x * 100) + '%';
  function hbNow(j, link) {
    const w = j.now, L = now(BY.get('RSP-SPY')), v = L?.live ? L.price : w.r, lo = w.lo[1], hi = w.hi[1];
    const at = Math.max(0, Math.min(1, (v - lo) / (hi - lo))), edge = at >= 0.9 ? 1 : at <= 0.1 ? -1 : 0;
    const en = w.up ? `The average S&amp;P 500 stock has been gaining on the giants. The line has been above its 50-day average since ${hbDay(w.since)} (${w.days} trading day${w.days === 1 ? '' : 's'}).` : `A few giants have been carrying the index. The line has been below its 50-day average since ${hbDay(w.since)} (${w.days} trading day${w.days === 1 ? '' : 's'}).`;
    const th = w.up ? `หุ้นทั่วไปใน S&amp;P 500 กำลังไล่ตามหุ้นยักษ์ใหญ่ เส้นอยู่เหนือค่าเฉลี่ย 50 วันตั้งแต่ ${hbDay(w.since, 1)} (${w.days} วันทำการ)` : `หุ้นยักษ์ใหญ่ไม่กี่ตัวกำลังแบกดัชนี เส้นอยู่ใต้ค่าเฉลี่ย 50 วันตั้งแต่ ${hbDay(w.since, 1)} (${w.days} วันทำการ)`;
    const ud = (x) => (x >= 0 ? 'up ' : 'down ') + Math.abs(x * 100).toFixed(1) + '%', udT = (x) => (x >= 0 ? 'ขึ้น ' : 'ลง ') + Math.abs(x * 100).toFixed(1) + '%';
    const mv = w.m1 != null && w.m3 != null ? [` It is ${ud(w.m1)} over the past month and ${ud(w.m3)} over three months.`, ` หนึ่งเดือนที่ผ่านมา${udT(w.m1)} และสามเดือน${udT(w.m3)}`] : ['', ''];
    return `<section class="wx hb ${w.up ? 'hb-up' : 'hb-dn'}">
      <div class="wx-head"><h2><i class="hb-dot" aria-hidden="true"></i>${two(w.up ? 'Broadening' : 'Narrowing', w.up ? 'ตลาดกำลังกระจายตัว' : 'ตลาดกำลังกระจุกตัว')}</h2><span class="muted mk-sm">${L?.live ? two(`Market heartbeat · <b class="up">● Live</b> line, trend to ${hbDay(w.d)}`, `ชีพจรตลาด · เส้น<b class="up">● สด</b> แนวโน้มถึง ${hbDay(w.d, 1)}`) : two(`Market heartbeat · ${hbDay(w.d)} close`, `ชีพจรตลาด · ราคาปิด ${hbDay(w.d, 1)}`)}</span></div>
      <p>${two(en + mv[0], th + mv[1])}</p>
      <div class="hb-r" role="img" aria-label="${p0(at)} of the way up its one-year range"><i class="hb-e"></i><i class="hb-e r"></i><b style="left:${(at * 100).toFixed(1)}%"><span class="${at > 0.8 ? 'rt' : at < 0.2 ? 'lf' : ''}">${v.toFixed(4)}${L?.live ? ` <em>${two('live', 'สด')}</em>` : ''}</span></b></div>
      <div class="hb-k"><span>${two('One-year low', 'ต่ำสุดในหนึ่งปี')}<br><b>${lo.toFixed(4)}</b> · ${two(hbDay(w.lo[0]), hbDay(w.lo[0], 1))}</span><span>${two('One-year high', 'สูงสุดในหนึ่งปี')}<br><b>${hi.toFixed(4)}</b> · ${two(hbDay(w.hi[0]), hbDay(w.hi[0], 1))}</span></div>
      ${edge ? `<p>${edge > 0 ? two('It is in the top tenth of its one-year range. A popular rule says to expect a turn here; it did not hold up in our test.', 'เส้นอยู่ใน 10% บนของช่วงหนึ่งปี กฎยอดนิยมบอกให้รอการกลับตัวตรงนี้ แต่ผลทดสอบของเราไม่สนับสนุน') : two('It is in the bottom tenth of its one-year range. A popular rule says to expect a turn here; it did not hold up in our test.', 'เส้นอยู่ใน 10% ล่างของช่วงหนึ่งปี กฎยอดนิยมบอกให้รอการกลับตัวตรงนี้ แต่ผลทดสอบของเราไม่สนับสนุน')}</p>` : ''}
      ${link ? `<p class="hb-go"><a href="#RSP-SPY">${two('Open the line, its history since 2003 and our test →', 'เปิดดูเส้น ประวัติตั้งแต่ปี 2003 และผลทดสอบ →')}</a></p>` : ''}
    </section>`;
  }
  function hbTest(j) {
    const H = j.hist, t = j.test, n = H.length, v = H.map((x) => x[1]), lo = Math.min(...v), hi = Math.max(...v), W = 1000, HT = 200, X = (i) => ((i / (n - 1)) * W).toFixed(1), Y = (x) => (HT - 8 - ((x - lo) / (hi - lo)) * (HT - 16)).toFixed(1);
    const path = (s) => { let d = '', on = false; for (let i = 1; i < n; i++) { if ((H[i][2] ?? 1) !== s) { on = false; continue; } d += (on ? '' : `M${X(i - 1)} ${Y(v[i - 1])}`) + `L${X(i)} ${Y(v[i])}`; on = true; } return d; };
    const yrs = []; for (const y of [2005, 2010, 2015, 2020, 2025]) { const i = H.findIndex((x) => x[0].slice(0, 4) === String(y)); if (i > 0) yrs.push(`<span style="left:${((i / (n - 1)) * 100).toFixed(1)}%">${y}</span>`); }
    const a = t.all.rose, mark = (d1, d2) => (d1 >= 0.03 && d2 >= 0.03 ? 'lean' : d1 <= 0 && d2 <= 0 ? 'no' : 'mix');
    const V = { lean: ['y', 'A small lean', 'เอนเอียงเล็กน้อย'], mix: ['y', 'Mixed', 'ผลปนกัน'], no: ['r', 'Did not hold', 'ไม่เป็นจริง'] };
    const w = V[mark(t.up.rose - a, a - t.dn.rose)], e = V[mark(a - t.top.rose, t.bot.rose - a)], pt = (x) => (x >= 0 ? '+' : '−') + Math.abs(x * 100).toFixed(2) + '%', yr = `${t.from.slice(0, 4)}`;
    const cell = (who, whoTh, r, base) => `<li><b>${p0(r)}</b><span>${two(who, whoTh)}</span><small>${two(`any day: ${p0(base)}`, `วันทั่วไป: ${p0(base)}`)}</small></li>`;
    return `<h2>${two('The heartbeat since 2003', 'ชีพจรตลาดตั้งแต่ปี 2003')}</h2>
      <div class="hb-g"><svg viewBox="0 0 ${W} ${HT}" preserveAspectRatio="none" role="img" aria-label="RSP divided by SPY, weekly since 2003"><path class="nr" d="${path(0)}"/><path class="br" d="${path(1)}"/></svg><i class="hb-dot" style="top:${((Y(v[n - 1]) / HT) * 100).toFixed(1)}%" aria-hidden="true"></i></div>
      <div class="hb-y">${yrs.join('')}</div>
      <p class="mk-sm hb-lg"><span><i class="br"></i>${two('Above its 50-day average: broadening', 'เหนือค่าเฉลี่ย 50 วัน: กระจายตัว')}</span><span><i class="nr"></i>${two('Below it: narrowing', 'ใต้ค่าเฉลี่ย: กระจุกตัว')}</span></p>
      <p>${two(`Highest close ${j.ends.hi[1].toFixed(4)} on ${hbDay(j.ends.hi[0], 0, 1)}, lowest ${j.ends.lo[1].toFixed(4)} on ${hbDay(j.ends.lo[0], 0, 1)}.`, `ปิดสูงสุด ${j.ends.hi[1].toFixed(4)} เมื่อ ${hbDay(j.ends.hi[0], 1, 1)} ต่ำสุด ${j.ends.lo[1].toFixed(4)} เมื่อ ${hbDay(j.ends.lo[0], 1, 1)}`)}</p>
      <h2>${two('Do the two popular rules work?', 'กฎยอดนิยมสองข้อใช้ได้จริงไหม')}</h2>
      <p>${two(`We checked every trading day from ${yr} to ${t.to.slice(0, 4)} and looked at what the line did over the next three months, dividends included.`, `เราตรวจทุกวันทำการตั้งแต่ปี ${yr} ถึง ${t.to.slice(0, 4)} แล้วดูว่าเส้นไปทางไหนในสามเดือนถัดมา โดยรวมเงินปันผล`)}</p>
      <div class="hb-t"><div><h3>${two('1. "Stick with the wave"', '1. "ไปตามคลื่น"')}</h3><p class="hb-v ${w[0]}">${two(w[1], w[2])}</p><ul>${cell('kept rising when above its 50-day average', 'ขึ้นต่อ เมื่ออยู่เหนือค่าเฉลี่ย 50 วัน', t.up.rose, a)}${cell('kept falling when below it', 'ลงต่อ เมื่ออยู่ใต้ค่าเฉลี่ย', 1 - t.dn.rose, 1 - a)}</ul>
        <p class="mk-sm">${two(`There was little money in it: the line then moved ${pt(t.up.avg)} on average after "above" and ${pt(t.dn.avg)} after "below".`, `แต่แทบไม่มีกำไร โดยเฉลี่ยเส้นขยับ ${pt(t.up.avg)} หลังอยู่ "เหนือ" และ ${pt(t.dn.avg)} หลังอยู่ "ใต้" ค่าเฉลี่ย`)}</p></div>
      <div><h3>${two('2. "Get ready to turn at the edges"', '2. "เตรียมกลับตัวที่ขอบ"')}</h3><p class="hb-v ${e[0]}">${two(e[1], e[2])}</p><ul>${cell('turned down from the top tenth of its one-year range', 'กลับลงจาก 10% บนของช่วงหนึ่งปี', 1 - t.top.rose, 1 - a)}${cell('turned up from the bottom tenth', 'กลับขึ้นจาก 10% ล่าง', t.bot.rose, a)}</ul>
        <p class="mk-sm">${mark(a - t.top.rose, t.bot.rose - a) === 'no' ? two('At the edges the line turned back less often than on an ordinary day. Moves that far tended to keep going.', 'ที่ขอบ เส้นกลับตัวน้อยกว่าวันทั่วไป การเคลื่อนไหวที่ไปไกลขนาดนั้นมักไปต่อ') : two('Compare each number with an ordinary day before trusting it.', 'เทียบแต่ละตัวเลขกับวันทั่วไปก่อนเชื่อ')}</p></div></div>
      <p class="muted mk-sm">${two(`Three-month windows overlap, so these days cover only about ${t.up.sep} and ${t.dn.sep} separate stretches for rule 1, and ${t.top.sep} and ${t.bot.sep} for rule 2. That is too few to be sure. Past results do not predict future ones.`, `ช่วงสามเดือนซ้อนทับกัน จึงนับเป็นช่วงที่แยกกันจริงเพียงราว ${t.up.sep} และ ${t.dn.sep} ช่วงสำหรับกฎข้อ 1 และ ${t.top.sep} กับ ${t.bot.sep} ช่วงสำหรับกฎข้อ 2 ซึ่งน้อยเกินกว่าจะมั่นใจ ผลในอดีตไม่ได้บอกอนาคต`)}</p>
      <details class="mk-help"><summary>${two('How to read this line', 'วิธีอ่านเส้นนี้')}</summary>
        <p>${two('SPY gives the biggest companies the biggest say. RSP holds the same 500 companies in equal amounts. Dividing one by the other shows who is winning.', 'SPY ให้น้ำหนักบริษัทใหญ่มากที่สุด ส่วน RSP ถือบริษัทชุดเดียวกันในสัดส่วนเท่ากัน เมื่อนำมาหารกันจะเห็นว่าฝั่งไหนกำลังชนะ')}</p>
        <p>${two('<b>Rising</b>: the average stock is beating the giants. <b>Falling</b>: giants such as Nvidia, Microsoft and Apple are doing the work.', '<b>ขึ้น</b>: หุ้นทั่วไปชนะหุ้นยักษ์ใหญ่ <b>ลง</b>: หุ้นยักษ์อย่าง Nvidia, Microsoft และ Apple เป็นตัวแบกตลาด')}</p>
        <p>${two('It says who is leading, not whether the market will rise. Draw trend lines on it with the tools above the chart.', 'เส้นนี้บอกว่าใครเป็นผู้นำ ไม่ได้บอกว่าตลาดจะขึ้นหรือลง คุณลากเส้นแนวโน้มได้ด้วยเครื่องมือเหนือกราฟ')}</p></details>`;
  }
  function heartbeat(el, part, link) {
    if (!el) return;
    loadHb().then((j) => {
      if (!j?.now || !el.isConnected) return;
      if (part === 'test') { el.innerHTML = hbTest(j); return; }
      const paint = () => { if (el.isConnected) el.innerHTML = hbNow(j, link); };
      hbPaint = paint; paint(); Promise.all([loadSnap(), loadLive()]).then(paint);
    });
  }
  // live or intraday candles of one market divided by another's (answers of /api/live or /api/intraday)
  function ratio(a, b) {
    if (!a?.ok || !b?.ok || !a.bars?.length || !b.bars?.length) return null;
    const intra = Array.isArray(a.bars[0]), key = (x) => (intra ? x[0] : x.date), val = (x) => (intra ? x.slice(1, 5) : [x.open, x.high, x.low, x.close]);
    const A = new Set(a.bars.map(key)), B = new Map(b.bars.map((x) => [key(x), x])), la = a.bars[a.bars.length - 1], lb = b.bars[b.bars.length - 1], bars = [], sess = [];
    a.bars.forEach((x, i) => {
      let y = B.get(key(x));
      if (!y && intra && x === la && !A.has(key(lb)) && Math.abs(key(lb) - key(x)) < 900) y = lb;   // the candle being formed is stamped with each fund's own last trade
      if (!y) return;
      const p = val(x), q = val(y), r = p.map((v, k) => v / q[k]); if (!r.every((v) => v > 0 && isFinite(v))) return;
      const o = r[0], c = r[3], h = Math.max(...r), l = Math.min(...r);
      bars.push(intra ? [x[0], o, h, l, c, 0] : { date: x.date, open: o, high: h, low: l, close: c, volume: 0 }); if (a.sess) sess.push(a.sess[i]);
    });
    if (!bars.length) return null;
    const div = (k) => (a[k] > 0 && b[k] > 0 ? a[k] / b[k] : undefined);
    return { ...a, bars, sess: a.sess ? sess : undefined, price: div('price'), close: div('close'), prev: div('prev'), extPrice: div('extPrice') };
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
  window.RDMk = Object.assign(api, { strip, render, head, now, loadSnap, loadLive, clock, weather, news, drivers, calendar, newsWarn, loadCal, heartbeat, ratio });
})();
