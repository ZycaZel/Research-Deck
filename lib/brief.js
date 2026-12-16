/* Research Deck morning brief (#brief): the 7:00 am Bangkok summary, also sent as a phone notification. */
(function () {
  'use strict';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pc = (x) => (x >= 0 ? '+' : '−') + Math.abs(x * 100).toFixed(1) + '%';
  const nice = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
  const row = ([s, ch, p]) => `<li><a href="#${encodeURIComponent(s)}"><b>${esc(s)}</b></a> <span class="${ch >= 0 ? 'up' : 'dn'}">${pc(ch)}</span> <span class="muted">$${(+p).toFixed(2)}</span></li>`;
  let pick = 0;
  async function render(v) {
    const RDA = window.RDA;
    v.innerHTML = '<h2 class="jh">Morning brief</h2><p class="muted">Loading…</p>';
    if (!RDA || !RDA.signedIn) {
      v.innerHTML = `<h2 class="jh">Morning brief</h2><p>Every Tuesday to Saturday at 7:00 am Bangkok time: your stocks' biggest moves overnight, who reports results today, the latest Zyca pick and any alerts. It arrives as a phone notification and is kept here.</p><p><button type="button" class="pri" data-b="in">Sign in</button></p>`;
      v.querySelector('[data-b=in]').onclick = () => RDA && RDA.open(); return;
    }
    let j; try { j = await RDA.api('brief'); } catch (e) { v.innerHTML = `<h2 class="jh">Morning brief</h2><p>Could not load: ${esc(e.message)}</p>`; return; }
    const H = j.history && j.history.length ? j.history : j.brief ? [j.brief] : [];
    if (!H.length) {
      v.innerHTML = `<h2 class="jh">Morning brief</h2><p>The first brief arrives at 7:00 am Bangkok time after the next US trading day.</p><p><button type="button" class="pri" data-b="now">Make one now</button></p>`;
      v.querySelector('[data-b=now]').onclick = async () => { await RDA.api('brief/now', { method: 'POST', body: { send: false } }).catch(() => {}); render(v); }; return;
    }
    const b = H[Math.min(pick, H.length - 1)];
    v.innerHTML = `<h2 class="jh">Morning brief</h2>
      <p class="lede">After the US close on ${esc(nice(b.session))}. ${b.avg != null ? `Your ${b.count} stocks moved <b class="${b.avg >= 0 ? 'up' : 'dn'}">${pc(b.avg)}</b> on average.` : ''}</p>
      ${H.length > 1 ? `<div class="seg" role="group" aria-label="Day">${H.slice(0, 7).map((x, i) => `<button type="button" data-i="${i}" aria-pressed="${i === Math.min(pick, H.length - 1)}">${esc(new Date(x.session + 'T12:00:00Z').toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' }))}</button>`).join('')}</div>` : ''}
      <div class="sgrid">
        <div><h3>Biggest gains</h3>${b.up.length ? `<ul class="blist">${b.up.map(row).join('')}</ul>` : '<p class="muted">None.</p>'}</div>
        <div><h3>Biggest falls</h3>${b.down.length ? `<ul class="blist">${b.down.map(row).join('')}</ul>` : '<p class="muted">None.</p>'}</div>
        <div><h3>Results on ${esc(nice(b.next))}</h3>${b.earnings.length ? `<ul class="blist">${b.earnings.map((s) => `<li><a href="#${encodeURIComponent(s)}"><b>${esc(s)}</b></a></li>`).join('')}</ul><p class="tiny muted">Dates from our catalyst calendar; some are estimates.</p>` : '<p class="muted">None of your stocks report that day.</p>'}</div>
        <div><h3>Buy signals at the close</h3>${(b.signals||[]).length ? `<ul class="blist">${b.signals.map(([s, r, n]) => `<li><a href="#${encodeURIComponent(s)}"><b>${esc(s)}</b></a> <span class="muted">${esc(n)}</span></li>`).join('')}</ul><p class="tiny muted">Rule-based signals from the stock-page chart, not recommendations.</p>` : '<p class="muted">None.</p>'}</div>
        <div><h3>Latest Zyca pick</h3>${b.pick ? `<p><a href="#${encodeURIComponent(b.pick.sym)}"><b>${esc(b.pick.sym)}</b></a> ${esc(b.pick.name || '')}</p><p class="muted">${esc(b.pick.one || '')}</p><p><a href="reports/shortlist.html">Shortlist →</a></p>` : '<p class="muted">No pick yet.</p>'}</div>
        <div><h3>Alerts in the last 24 hours</h3>${b.alerts.length ? `<ul class="blist">${b.alerts.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : '<p class="muted">None.</p>'}</div>
      </div>
      <p class="tiny muted">Sent at 7:00 am Bangkok time, Tuesday to Saturday. Turn it on or off in Account. Not investment advice.</p>`;
    v.querySelectorAll('[data-i]').forEach((x) => (x.onclick = () => { pick = +x.dataset.i; render(v); }));
  }
  window.RDBrief = { render };
})();
