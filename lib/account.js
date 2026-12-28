/* Research Deck account: sign in with your private-site password to sync drawings and price plans
   across devices, keep a trade journal and get alerts (phone notifications and Discord).
   Talks to /api/* on the research-deck Worker. Exposes window.RDA. */
(function () {
  'use strict';
  const TK = 'rd-token';
  let token = '', avail = null, me = null, data = { drawings: {}, plans: {}, settings: null }, lastSync = 0, syncing = null;
  try { token = localStorage.getItem(TK) || ''; } catch {}
  const subs = new Set();
  const emit = (what, sym) => subs.forEach((f) => { try { f(what, sym); } catch (e) { console.warn(e); } });
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  async function api(path, opt = {}) {
    const r = await fetch('api/' + path, { method: opt.method || 'GET', cache: 'no-store',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
      body: opt.body !== undefined ? JSON.stringify(opt.body) : undefined });
    let j = null; try { j = await r.json(); } catch {}
    if (r.status === 401 && path !== 'login' && token) { forget(); }
    if (!r.ok) { const e = new Error(j?.error || 'The server answered ' + r.status + '.'); e.status = r.status; e.data = j; throw e; }
    return j;
  }
  function forget() { token = ''; me = null; data = { drawings: {}, plans: {}, settings: null }; try { localStorage.removeItem(TK); } catch {} emit('auth'); paintNav(); }

  // Is there an API here at all? (The GitHub Pages copy of the site has none.)
  async function available() {
    if (avail !== null) return avail;
    try { const r = await fetch('api/me', { cache: 'no-store', headers: token ? { authorization: 'Bearer ' + token } : {} }); avail = r.status === 200 || r.status === 401; if (r.status === 200) me = await r.json(); else if (token && r.status === 401) forget(); }
    catch { avail = false; }
    return avail;
  }
  async function sync(force) {
    if (!token) return null;
    if (!force && Date.now() - lastSync < 30e3) return data;
    if (syncing) return syncing;
    syncing = (async () => {
      try { const j = await api('sync'); data = j; lastSync = Date.now(); emit('sync'); } catch (e) { if (e.status !== 401) console.warn('sync', e.message); }
      syncing = null; return data;
    })();
    return syncing;
  }

  // ---- drawings and plans
  const timers = {};
  function saveDrawings(sym, list, updated) {
    if (!token) return;
    data.drawings[sym] = { list, updated };
    clearTimeout(timers['d' + sym]);
    timers['d' + sym] = setTimeout(async () => {
      try { await api('drawings/' + encodeURIComponent(sym), { method: 'PUT', body: { list, updated } }); }
      catch (e) { if (e.status === 409) { await sync(true); emit('drawings', sym); } else console.warn('save drawings', e.message); }
    }, 700);
  }
  function localPlan(sym) { try { return JSON.parse(localStorage.getItem('rd-plan:' + sym) || 'null'); } catch { return null; } }
  function plan(sym) { return (token && data.plans[sym]) || localPlan(sym); }
  async function savePlan(sym, p) {
    const has = p && (p.entry || p.stop || p.target);
    try { has ? localStorage.setItem('rd-plan:' + sym, JSON.stringify(p)) : localStorage.removeItem('rd-plan:' + sym); } catch {}
    if (!token) return { local: true };
    if (has) data.plans[sym] = { ...p, updated: Date.now() }; else delete data.plans[sym];
    try { await api('plans/' + encodeURIComponent(sym), { method: 'PUT', body: has ? p : {} }); return { ok: true }; } catch (e) { return { error: e.message }; }
  }
  function account() { if (token && data.settings?.account) return data.settings.account; try { return JSON.parse(localStorage.getItem('rd-acct') || 'null'); } catch { return null; } }
  async function saveAccount(a) {
    try { localStorage.setItem('rd-acct', JSON.stringify(a)); } catch {}
    if (!token) return;
    if (data.settings) data.settings.account = a;
    clearTimeout(timers.acct); timers.acct = setTimeout(() => api('settings', { method: 'PUT', body: { account: a } }).catch(() => {}), 800);
  }

  // ---- phone notifications
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const pushOK = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const keyBytes = (s) => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); };
  async function pushState() {
    if (!pushOK) return 'unsupported';
    try { const reg = await navigator.serviceWorker.getRegistration(); const s = reg && (await reg.pushManager.getSubscription()); return s && Notification.permission === 'granted' ? 'on' : Notification.permission === 'denied' ? 'blocked' : 'off'; } catch { return 'off'; }
  }
  async function pushOn() {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error(perm === 'denied' ? 'Notifications are blocked for this site. Allow them in your phone or browser settings, then try again.' : 'Notifications were not allowed.');
    await register();
    try { localStorage.setItem('rd-push', '1'); } catch {}
  }
  // tell the server which phone to send to (safe to repeat)
  async function register() {
    const reg = await navigator.serviceWorker.ready;
    if (!me?.vapid) me = await api('me');
    let s = await reg.pushManager.getSubscription();
    if (s && s.options?.applicationServerKey) { const a = new Uint8Array(s.options.applicationServerKey), b = keyBytes(me.vapid); if (a.length !== b.length || a.some((x, i) => x !== b[i])) { await s.unsubscribe(); s = null; } }
    if (!s) s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(me.vapid) });
    await api('push/subscribe', { method: 'POST', body: { sub: s.toJSON() } });
  }
  // The server forgets a phone once Apple or Google says its sign-up has expired, and the phone is never told. So each
  // time the app opens (at most every 6 hours) sign up again, unless notifications were turned off here.
  let kept = 0;
  async function keepPush() {
    if (!token || !pushOK || Notification.permission !== 'granted' || Date.now() - kept < 6 * 3600e3) return;
    kept = Date.now();
    try {
      const reg = await navigator.serviceWorker.ready, s = await reg.pushManager.getSubscription(); let want = null; try { want = localStorage.getItem('rd-push'); } catch {}
      if (s || want === '1') { await register(); try { localStorage.setItem('rd-push', '1'); } catch {} }
    } catch (e) { kept = 0; console.warn('notifications', e.message); }
  }
  async function pushOff() {
    try { localStorage.setItem('rd-push', '0'); } catch {}
    const reg = await navigator.serviceWorker.getRegistration(); const s = reg && (await reg.pushManager.getSubscription());
    if (s) { await api('push/unsubscribe', { method: 'POST', body: { endpoint: s.endpoint } }).catch(() => {}); await s.unsubscribe(); }
  }

  // ---- dialog
  const deviceName = () => { const u = navigator.userAgent; const d = /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) || isIOS ? 'iPad' : /Android/.test(u) ? 'Android' : /Mac/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows PC' : 'Browser'; return d + (standalone ? ' (Home Screen app)' : ''); };
  let dlg = null;
  function dialog() {
    if (dlg) return dlg;
    dlg = document.createElement('dialog'); dlg.id = 'dAcct'; dlg.setAttribute('aria-labelledby', 'dAcctH');
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    document.body.appendChild(dlg); return dlg;
  }
  const fdt = (ms) => new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  async function open() { const d = dialog(); await paint(); if (!d.open) d.showModal(); }
  async function paint(msg) {
    const d = dialog();
    if (!(await available())) { d.innerHTML = `<form method="dialog"><h2 id="dAcctH">Account</h2><p>Sign-in works on the Cloudflare copy of the site (research-deck.zycaresearch.workers.dev), not this copy.</p><div class="foot"><button>Close</button></div></form>`; return; }
    if (!token) {
      d.innerHTML = `<form id="fAcct"><h2 id="dAcctH">Sign in</h2>
        <p class="muted" style="margin:0">Use your <b>private-site password</b>. Signing in keeps your chart drawings and price plans the same on every device, turns on the trade journal, and lets you get alerts on your phone or in Discord. You sign in once on each device.</p>
        <label>Password<input id="aPw" type="password" autocomplete="current-password" required></label>
        <p id="aMsg" class="muted" role="status" style="margin:0">${esc(msg || '')}</p>
        <div class="foot"><button type="button" data-x>Cancel</button><button class="pri">Sign in</button></div></form>`;
      d.querySelector('[data-x]').onclick = () => d.close();
      d.querySelector('#fAcct').onsubmit = async (e) => {
        e.preventDefault(); const m = d.querySelector('#aMsg'); m.textContent = 'Checking…';
        try {
          const j = await api('login', { method: 'POST', body: { password: d.querySelector('#aPw').value, device: deviceName() } });
          token = j.token; try { localStorage.setItem(TK, token); } catch {}
          me = await api('me'); await sync(true); await pushLocal(); paintNav(); emit('auth'); paint('Signed in.');
        } catch (err) { m.textContent = err.message; }
      };
      setTimeout(() => d.querySelector('#aPw')?.focus(), 50);
      return;
    }
    try { me = await api('me'); } catch (e) { if (!token) return paint(); }
    const st = data.settings || me?.settings || {}, ps = await pushState();
    let log = [], last = null; try { const a = await api('alerts'); log = a.log || []; last = a.last || null; } catch {}
    if (ps === 'on') { kept = 0; await keepPush(); try { me = await api('me'); } catch {} }
    const pushBox = ps === 'unsupported'
      ? (isIOS && !standalone ? `<p>On iPhone, notifications work in the <b>Home Screen app</b>: in Safari tap <b>Share</b> → <b>Add to Home Screen</b>, open Research Deck from the Home Screen, sign in there and turn notifications on.</p>` : `<p>This browser can't receive notifications.</p>`)
      : ps === 'on' ? `<p><b>On for this device.</b> <button type="button" data-ac="test">Send a test</button> <button type="button" data-ac="off">Turn off</button></p>`
      : ps === 'blocked' ? `<p>Notifications are blocked for this site. Allow them in the phone's Settings (Notifications → Research Deck) or the browser's site settings.</p>`
      : `<p><button type="button" class="pri" data-ac="on">Turn on notifications on this device</button></p>`;
    d.innerHTML = `<form id="fAcct" method="dialog"><h2 id="dAcctH">Account</h2>
      <p class="muted" style="margin:0">Signed in on this ${esc(me?.device || 'device')} · ${me?.devices || 1} device${me?.devices === 1 ? '' : 's'} signed in · ${me?.subs || 0} getting notifications.</p>
      <h3 style="margin:10px 0 0;font-size:18px">Phone notifications</h3>${pushBox}
      <fieldset style="border:1px solid var(--line);border-radius:10px;padding:8px 14px"><legend style="font-weight:600;padding:0 4px">Send me</legend>
        <label class="chk"><input type="checkbox" data-p="drawings" ${st.push?.drawings !== false ? 'checked' : ''}> Drawing alerts: the price crosses a line, ray or zone where you turned the bell on</label>
        <label class="chk"><input type="checkbox" data-p="plans" ${st.push?.plans !== false ? 'checked' : ''}> Price plans: the price reaches your entry, stop or target</label>
        <label class="chk"><input type="checkbox" data-p="breakouts" ${st.push?.breakouts !== false ? 'checked' : ''}> ZycaScan breakouts in your stocks (phone only; Discord already gets them)</label>
        <label class="chk"><input type="checkbox" data-p="moves" ${st.push?.moves !== false ? 'checked' : ''}> Big moves: any of your stocks up or down more than <input type="number" data-mp min="2" max="30" step="1" value="${st.movePct || 5}" style="width:4.2em;min-height:30px;padding:2px 6px" aria-label="Percent"> % in a day</label>
        <label class="chk"><input type="checkbox" data-p="fair" ${st.push?.fair !== false ? 'checked' : ''}> Fair value: a stock falls to within 10% of our base-case fair value (DCF)</label>
        <label class="chk"><input type="checkbox" data-p="signals" ${st.push?.signals !== false ? 'checked' : ''}> Buy signals from the chart rules (trend cross, RSI dip, breakout, momentum turn, Trend gate): when one is forming during the session and when it is confirmed at the close</label>
        <label class="chk"><input type="checkbox" data-p="zones" ${st.push?.zones !== false ? 'checked' : ''}> Pivot zones: when a stock moves into its support or resistance zone from Pivot levels</label>
        <label class="chk"><input type="checkbox" data-p="earnings" ${st.push?.earnings !== false ? 'checked' : ''}> Earnings: the evening before one of your stocks reports results</label>
        <label class="chk"><input type="checkbox" data-p="insiders" ${st.push?.insiders !== false ? 'checked' : ''}> Insider buying: when an officer or director buys at least $100,000 of one of your stocks on the open market (SEC Form 4, via ZycaAlgo)</label>
        <label class="chk"><input type="checkbox" data-p="fear" ${st.push?.fear !== false ? 'checked' : ''}> Fear gauge: the VIX rises above 25, then above 30, and an all-clear when it falls back under 23</label>
        <label class="chk"><input type="checkbox" data-p="god" ${st.push?.god !== false ? 'checked' : ''}> God candles: a huge green day on heavy volume in one of your stocks, after the close</label>
        <label class="chk"><input type="checkbox" data-p="rotation" ${st.push?.rotation !== false ? 'checked' : ''}> Sector rotation: during the US session, when one sector or theme fund is clearly taking money from another (price against the S&amp;P 500 on heavy volume; at most three a day)</label>
        <label class="chk"><input type="checkbox" data-p="brief" ${st.push?.brief !== false ? 'checked' : ''}> Morning brief at 7:00 am Bangkok time (Tuesday to Saturday)</label>
        <p class="muted" style="margin:4px 0 0;font-size:13px">Checked every 5 minutes while the US market is open.</p>${last?.at ? `<p class="muted" style="margin:4px 0 0;font-size:13px">Last price check: ${esc(fdt(last.at))}</p>` : ''}</fieldset>
      <label>Also send alerts to Discord <span class="hint">optional: a channel webhook link (Channel settings → Integrations → Webhooks)</span>
        <input id="aDisc" type="url" inputmode="url" placeholder="${st.discord ? 'A webhook is saved. Paste a new one to replace it.' : 'https://discord.com/api/webhooks/…'}"></label>
      <p style="margin:0">${st.discord ? '<button type="button" data-ac="disc-del">Stop sending to Discord</button> ' : ''}<button type="button" data-ac="disc">Save Discord link</button></p>
      <p style="margin:6px 0 0"><a href="#brief" data-ac="brief">Morning brief →</a> · <a href="#stats" data-ac="stats">See visitor numbers →</a> · <a href="#journal" data-ac="journal">Trade journal →</a></p>
      <h3 style="margin:10px 0 0;font-size:18px">Recent alerts</h3>
      ${log.length ? `<ul class="alog">${log.slice(0, 12).map((x) => `<li><b>${esc(x.title)}</b> <span class="muted">${esc(x.body)} · ${esc(fdt(x.ts))}</span></li>`).join('')}</ul>` : '<p class="muted" style="margin:0">None yet. Tap a line on a chart and press the bell to set one.</p>'}
      <p id="aMsg" role="status" class="muted" style="margin:0">${esc(msg || '')}</p>
      <div class="foot"><button type="button" data-ac="out-all" class="dan">Sign out everywhere</button><button type="button" data-ac="out">Sign out</button><button class="pri">Done</button></div></form>`;
    const m = d.querySelector('#aMsg'), say = (t) => { m.textContent = t; };
    const mp = d.querySelector('[data-mp]'); if (mp) mp.onchange = async () => { try { const j = await api('settings', { method: 'PUT', body: { movePct: +mp.value } }); data.settings = j.settings; say('Saved: alerts for moves of ' + j.settings.movePct + '% or more.'); } catch (e) { say(e.message); } };
    d.querySelectorAll('[data-p]').forEach((c) => (c.onchange = async () => { try { const j = await api('settings', { method: 'PUT', body: { push: { [c.dataset.p]: c.checked } } }); data.settings = j.settings; say('Saved.'); } catch (e) { say(e.message); } }));
    d.querySelectorAll('[data-ac]').forEach((b) => (b.onclick = async () => {
      const a = b.dataset.ac; if (a === 'stats' || a === 'journal' || a === 'brief') { d.close(); return; } b.disabled = true;
      try {
        if (a === 'on') { say('Asking for permission…'); await pushOn(); return paint('Notifications are on. Sending a test…').then(() => api('push/test', { method: 'POST', body: { discord: false } })); }
        if (a === 'off') { await pushOff(); return paint('Notifications are off on this device.'); }
        if (a === 'test') { const r = await api('push/test', { method: 'POST', body: { discord: true } }); say(r.sent ? 'Test sent. It should arrive in a few seconds.' : 'Could not send (' + (r.failed || 0) + ' failed). Try turning notifications off and on.'); }
        if (a === 'disc') { const v = d.querySelector('#aDisc').value.trim(); if (!v) { say('Paste the webhook link first.'); return; } const j = await api('settings', { method: 'PUT', body: { discord: v } }); data.settings = j.settings; return paint('Discord link saved. Alerts will also go there.'); }
        if (a === 'disc-del') { const j = await api('settings', { method: 'PUT', body: { discord: '' } }); data.settings = j.settings; return paint('Alerts will no longer go to Discord.'); }
        if (a === 'out') { await pushOff().catch(() => {}); await api('logout', { method: 'POST' }).catch(() => {}); forget(); return paint('Signed out on this device. Your drawings stay saved on this device.'); }
        if (a === 'out-all') { if (!confirm('Sign out on every device?')) return; await api('logout-all', { method: 'POST' }).catch(() => {}); forget(); return paint('Signed out everywhere.'); }
      } catch (e) { say(e.message); } finally { b.disabled = false; }
    }));
  }
  // first sign-in on a device: upload drawings and plans saved before signing in
  async function pushLocal() {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k.startsWith('rd-draw:')) { const sym = k.slice(8), list = JSON.parse(localStorage.getItem(k) || '[]'), up = +localStorage.getItem('rd-draw-u:' + sym) || Date.now(), srv = data.drawings[sym]; if (list.length && (!srv || srv.updated < up)) saveDrawings(sym, list, up); }
        if (k.startsWith('rd-plan:')) { const sym = k.slice(8); if (!data.plans[sym]) savePlan(sym, JSON.parse(localStorage.getItem(k))); }
      }
      const a = JSON.parse(localStorage.getItem('rd-acct') || 'null'); if (a && !data.settings?.account) saveAccount(a);
    } catch (e) { console.warn(e); }
  }
  function paintNav() {
    const b = document.getElementById('bAcct'); if (!b) return;
    b.hidden = avail === false; b.textContent = token ? 'Account' : 'Sign in';
  }
  async function init() {
    await available(); paintNav();
    if (token) { await sync(true); emit('sync'); keepPush(); }
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && token) { sync().then(() => emit('drawings')); keepPush(); } });
  }
  window.RDA = { api, init, open, sync, on: (f) => subs.add(f), off: (f) => subs.delete(f), get signedIn() { return !!token; }, get available() { return avail; },
    drawingsFor: (s) => (token ? data.drawings[s] || null : null), saveDrawings, plan, savePlan, account, saveAccount };
})();
