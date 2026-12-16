/* Research Deck trade journal (#journal). Stored on the Worker behind your sign-in, never in the
   public files. Buys and sells are matched first-in, first-out to give closed trades, win rate,
   average gain and loss, and results by reason. Exposes window.RDJournal. */
(function () {
  'use strict';
  const REASONS = ['Breakout', 'Dip buy', 'Earnings', 'Long-term thesis', 'ZycaScan signal', 'Zyca pick', 'Insider buying', 'News', 'Take profit', 'Stop loss hit', 'Other'];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const usd = (x) => (x < 0 ? '−$' : '$') + Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pc = (x) => (x == null || !isFinite(x) ? '–' : (x >= 0 ? '+' : '') + (x * 100).toFixed(1) + '%');
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  const fd = (s) => { const m = String(s || '').match(/^(\d{4})-(\d\d)-(\d\d)/); return m ? new Date(+m[1], m[2] - 1, +m[3]).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : ''; };

  // FIFO matching -> {closed: [...], open: {sym: {qty, cost, lots}}}
  function analyse(entries) {
    const E = [...entries].sort((a, b) => (a.date === b.date ? (a.side === b.side ? a.id.localeCompare(b.id) : a.side === 'buy' ? -1 : 1) : a.date.localeCompare(b.date)));
    const lots = {}, closed = [], problems = [];
    for (const e of E) {
      const L = (lots[e.sym] = lots[e.sym] || []);
      if (e.side === 'buy') { L.push({ qty: e.qty, px: e.price + (e.fees || 0) / e.qty, date: e.date, reason: e.reason || 'Other' }); continue; }
      let left = e.qty; const sellPx = e.price - (e.fees || 0) / e.qty, t = { id: e.id, sym: e.sym, sellDate: e.date, sellReason: e.reason, qty: 0, cost: 0, proceeds: 0, buyDate: null, reason: null, hold: 0 };
      while (left > 1e-9 && L.length) {
        const lot = L[0], q = Math.min(lot.qty, left);
        t.qty += q; t.cost += q * lot.px; t.proceeds += q * sellPx; t.hold += q * days(lot.date, e.date);
        if (!t.buyDate) { t.buyDate = lot.date; t.reason = lot.reason; }
        lot.qty -= q; left -= q; if (lot.qty <= 1e-9) L.shift();
      }
      if (left > 1e-9) problems.push(`${e.sym}: sold ${+left.toFixed(4)} more shares on ${fd(e.date)} than the journal shows you owned.`);
      if (t.qty > 0) { t.pnl = t.proceeds - t.cost; t.pct = t.pnl / t.cost; t.hold /= t.qty; closed.push(t); }
    }
    const open = {};
    for (const [s, L] of Object.entries(lots)) { const q = L.reduce((n, l) => n + l.qty, 0); if (q > 1e-9) open[s] = { qty: q, cost: L.reduce((n, l) => n + l.qty * l.px, 0), since: L[0].date }; }
    return { closed, open, problems };
  }
  function stats(closed) {
    const w = closed.filter((t) => t.pnl > 0), l = closed.filter((t) => t.pnl <= 0), gw = w.reduce((n, t) => n + t.pnl, 0), gl = -l.reduce((n, t) => n + t.pnl, 0);
    const avg = (a, f) => (a.length ? a.reduce((n, t) => n + f(t), 0) / a.length : null);
    return { n: closed.length, win: closed.length ? w.length / closed.length : null, avgW: avg(w, (t) => t.pct), avgL: avg(l, (t) => t.pct), pnl: gw - gl, pf: gl ? gw / gl : w.length ? Infinity : null, hold: avg(closed, (t) => t.hold) };
  }

  let entries = [], prices = {}, rate = null, editing = null;
  async function render(v) {
    const RDA = window.RDA;
    v.innerHTML = '<h2 class="jh">Trade journal</h2><p class="muted">Loading…</p>';
    if (!RDA || !(await (RDA.available === null ? fetch('api/me').then((r) => r.status === 200 || r.status === 401).catch(() => false) : RDA.available))) {
      v.innerHTML = '<h2 class="jh">Trade journal</h2><p>The journal works on the Cloudflare copy of the site (research-deck.zycaresearch.workers.dev).</p>'; return;
    }
    if (!RDA.signedIn) {
      v.innerHTML = `<h2 class="jh">Trade journal</h2><p class="lede">Write down every buy and sell with your reason. Over time it shows your win rate, average gain and loss, how long you hold, and which reasons work for you.</p>
        <p>It's private: entries are kept on your site's server and only show after you sign in with your private-site password.</p><p><button type="button" class="pri" data-j="signin">Sign in</button></p>`;
      v.querySelector('[data-j=signin]').onclick = () => RDA.open(); return;
    }
    try {
      const [j, lp] = await Promise.all([RDA.api('journal'), fetch('data/latest-prices.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}))]);
      entries = j.entries || []; prices = lp || {}; rate = prices['THB=X'] ? +prices['THB=X'][1] : null;
    } catch (e) { v.innerHTML = `<h2 class="jh">Trade journal</h2><p>Could not load the journal: ${esc(e.message)}</p>`; return; }
    paint(v);
  }
  function paint(v) {
    const { closed, open, problems } = analyse(entries), S = stats(closed), th = (x) => (rate ? ` <span class="muted">(${x < 0 ? '−' : ''}฿${Math.round(Math.abs(x) * rate).toLocaleString('en-US')})</span>` : '');
    const by = {}; for (const t of closed) (by[t.reason] = by[t.reason] || []).push(t);
    const ed = editing ? entries.find((e) => e.id === editing) : null;
    const openRows = Object.entries(open).sort().map(([s, o]) => { const last = prices[s]?.[1], val = last ? last * o.qty : null, un = val != null ? val - o.cost : null;
      return `<tr><td><a href="#${encodeURIComponent(s)}"><b>${esc(s)}</b></a></td><td class="n">${+o.qty.toFixed(4)}</td><td class="n">${usd(o.cost / o.qty)}</td><td class="n">${last ? usd(last) : '–'}</td><td class="n ${un >= 0 ? 'up' : 'dn'}">${un != null ? usd(un) + th(un) : '–'}</td><td class="n">${un != null ? pc(un / o.cost) : '–'}</td><td>${esc(fd(o.since))}</td></tr>`; }).join('');
    v.innerHTML = `<h2 class="jh">Trade journal</h2>
      <p class="lede">Every buy and sell with your reason. Sells are matched to your earliest buys of the same stock (first in, first out) to work out each closed trade. Private to you.</p>
      ${problems.length ? `<div class="jwarn">${problems.map(esc).join('<br>')}</div>` : ''}
      <div class="jstats">
        <div><span>Closed trades</span><b>${S.n}</b></div>
        <div><span>Win rate</span><b>${S.win == null ? '–' : Math.round(S.win * 100) + '%'}</b></div>
        <div><span>Average win / loss</span><b>${pc(S.avgW)} / ${pc(S.avgL)}</b></div>
        <div><span>Realised profit</span><b class="${S.pnl >= 0 ? 'up' : 'dn'}">${S.n ? usd(S.pnl) : '–'}</b>${S.n ? th(S.pnl) : ''}</div>
        <div><span>Profit factor</span><b>${S.pf == null ? '–' : S.pf === Infinity ? 'no losses' : S.pf.toFixed(2)}</b><small>money won ÷ money lost; above 1 is profitable</small></div>
        <div><span>Average hold</span><b>${S.hold == null ? '–' : Math.round(S.hold) + ' days'}</b></div>
      </div>
      <details class="jform" ${!entries.length || ed ? 'open' : ''}><summary>${ed ? 'Edit trade' : 'Add a trade'}</summary>
      <form id="jF"><div class="row">
        <label>Date<input name="date" type="date" required value="${esc(ed?.date || today())}"></label>
        <label>Ticker<input name="sym" required placeholder="OUST" value="${esc(ed?.sym || '')}" autocapitalize="characters"></label>
        <label>Buy or sell<select name="side"><option value="buy">Buy</option><option value="sell"${ed?.side === 'sell' ? ' selected' : ''}>Sell</option></select></label>
      </div><div class="row">
        <label>Shares<input name="qty" inputmode="decimal" required value="${ed?.qty ?? ''}"></label>
        <label>Price per share ($)<input name="price" inputmode="decimal" required value="${ed?.price ?? ''}"></label>
        <label>Fees ($)<input name="fees" inputmode="decimal" placeholder="0" value="${ed?.fees || ''}"></label>
      </div><div class="row">
        <label>Reason<select name="reason">${REASONS.map((r) => `<option${ed?.reason === r ? ' selected' : ''}>${r}</option>`).join('')}</select></label>
        <label style="grid-column:span 2">Note <span class="hint">what you saw, what would make you sell</span><input name="note" value="${esc(ed?.note || '')}"></label>
      </div>
      <div class="foot" style="position:static">${ed ? '<button type="button" data-j="cancel">Cancel</button>' : ''}<button class="pri">${ed ? 'Save changes' : 'Add trade'}</button></div><p class="muted" id="jMsg" role="status"></p></form></details>
      ${openRows ? `<h3>Open positions</h3><div class="tw"><table class="stack"><thead><tr><th>Stock</th><th class="n">Shares</th><th class="n">Average cost</th><th class="n">Last close</th><th class="n">Unrealised</th><th class="n">Change</th><th>Since</th></tr></thead><tbody>${openRows}</tbody></table></div>` : ''}
      ${closed.length ? `<h3>By reason</h3><div class="tw"><table class="stack"><thead><tr><th>Reason for buying</th><th class="n">Closed trades</th><th class="n">Win rate</th><th class="n">Average return</th><th class="n">Profit</th></tr></thead><tbody>${Object.entries(by).sort((a, b) => b[1].length - a[1].length).map(([r, a]) => { const s = stats(a); return `<tr><td>${esc(r)}</td><td class="n">${s.n}</td><td class="n">${Math.round(s.win * 100)}%</td><td class="n">${pc(a.reduce((n, t) => n + t.pct, 0) / a.length)}</td><td class="n ${s.pnl >= 0 ? 'up' : 'dn'}">${usd(s.pnl)}</td></tr>`; }).join('')}</tbody></table></div>
      <h3>Closed trades</h3><div class="tw"><table class="stack"><thead><tr><th>Stock</th><th>Bought → sold</th><th class="n">Shares</th><th class="n">Bought at</th><th class="n">Sold at</th><th class="n">Profit</th><th class="n">Return</th><th class="n">Days</th><th>Reason</th></tr></thead><tbody>${closed.slice().reverse().map((t) => `<tr><td><b>${esc(t.sym)}</b></td><td>${esc(fd(t.buyDate))} → ${esc(fd(t.sellDate))}</td><td class="n">${+t.qty.toFixed(4)}</td><td class="n">${usd(t.cost / t.qty)}</td><td class="n">${usd(t.proceeds / t.qty)}</td><td class="n ${t.pnl >= 0 ? 'up' : 'dn'}">${usd(t.pnl)}</td><td class="n">${pc(t.pct)}</td><td class="n">${Math.round(t.hold)}</td><td>${esc(t.reason)}${t.sellReason && t.sellReason !== 'Other' ? ' <span class="muted">· sold: ' + esc(t.sellReason) + '</span>' : ''}</td></tr>`).join('')}</tbody></table></div>` : ''}
      ${entries.length ? `<h3>All entries</h3><div class="tw"><table class="stack"><thead><tr><th>Date</th><th>Stock</th><th>Side</th><th class="n">Shares</th><th class="n">Price</th><th>Reason</th><th>Note</th><th></th></tr></thead><tbody>${entries.slice().sort((a, b) => b.date.localeCompare(a.date)).map((e) => `<tr><td>${esc(fd(e.date))}</td><td><b>${esc(e.sym)}</b></td><td>${e.side === 'buy' ? 'Buy' : 'Sell'}</td><td class="n">${e.qty}</td><td class="n">${usd(e.price)}</td><td>${esc(e.reason)}</td><td>${esc(e.note)}</td><td><button type="button" data-j="edit" data-id="${esc(e.id)}">Edit</button> <button type="button" class="dan" data-j="del" data-id="${esc(e.id)}">Delete</button></td></tr>`).join('')}</tbody></table></div>
      <p><button type="button" data-j="csv">Download as CSV</button></p>` : ''}
      <p class="tiny muted">Profits are before tax. Baht amounts use the latest USD/THB close. Not investment advice.</p>`;
    const f = v.querySelector('#jF'), msg = v.querySelector('#jMsg');
    f.onsubmit = async (e) => {
      e.preventDefault(); const d = Object.fromEntries(new FormData(f));
      const id = editing || Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      const body = { date: d.date, sym: d.sym.trim().toUpperCase().replace(/^\$/, ''), side: d.side, qty: +String(d.qty).replace(/,/g, ''), price: +String(d.price).replace(/[,$]/g, ''), fees: +String(d.fees || 0).replace(/[,$]/g, '') || 0, reason: d.reason, note: d.note };
      try { const r = await window.RDA.api('journal/' + id, { method: 'PUT', body }); entries = entries.filter((x) => x.id !== id).concat(r.entry); editing = null; paint(v); }
      catch (err) { msg.textContent = err.message; }
    };
    v.querySelectorAll('[data-j]').forEach((b) => (b.onclick = async () => {
      const a = b.dataset.j, id = b.dataset.id;
      if (a === 'cancel') { editing = null; paint(v); }
      if (a === 'edit') { editing = id; paint(v); v.querySelector('.jform').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      if (a === 'del') { if (!confirm('Delete this entry?')) return; try { await window.RDA.api('journal/' + id, { method: 'DELETE' }); entries = entries.filter((x) => x.id !== id); paint(v); } catch (e) { alert(e.message); } }
      if (a === 'csv') {
        const rows = [['date', 'ticker', 'side', 'shares', 'price', 'fees', 'reason', 'note']].concat(entries.slice().sort((x, y) => x.date.localeCompare(y.date)).map((e) => [e.date, e.sym, e.side, e.qty, e.price, e.fees || 0, e.reason, e.note]));
        const csv = rows.map((r) => r.map((x) => (/[",\n]/.test(String(x)) ? '"' + String(x).replace(/"/g, '""') + '"' : x)).join(',')).join('\n');
        const a2 = document.createElement('a'); a2.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a2.download = 'trade-journal.csv'; a2.click(); setTimeout(() => URL.revokeObjectURL(a2.href), 2000);
      }
    }));
  }
  window.RDJournal = { render, analyse, stats };
})();
