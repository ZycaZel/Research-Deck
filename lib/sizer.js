/* Research Deck position size calculator.
   You choose how much of your account you are willing to lose if the stop is hit; it works out how many
   shares that allows, in dollars and baht. Entry, stop and target can be typed or dragged on the chart,
   and saved as your plan for the stock (with alerts when signed in). Exposes window.RDSizer. */
(function () {
  'use strict';
  let fxP = null;
  const fx = () => fxP || (fxP = fetch('data/latest-prices.json').then((r) => (r.ok ? r.json() : {})).then((j) => (j && j['THB=X'] ? { rate: +j['THB=X'][1], date: j['THB=X'][0] } : null)).catch(() => null));
  const n = (v) => { const x = parseFloat(String(v ?? '').replace(/[,\s$฿]/g, '')); return isFinite(x) && x > 0 ? x : null; };
  const usd = (x) => '$' + x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const thb = (x) => '฿' + Math.round(x).toLocaleString('en-US');
  const pr = (x) => (x == null ? '' : x >= 1 ? x.toFixed(2) : String(+x.toPrecision(3)));

  // o: {el, sym, last, plan (saved or from profile), saved (bool), drw (drawing tools, for chart lines), onSaved(plan)}
  function mount(o) {
    const { el, sym } = o, RDA = window.RDA;
    const local = /[.-]BK$/i.test(String(sym || '')), C = local ? '฿' : '$';   // Thai (SET) stocks are priced in baht
    const acct = (RDA && RDA.account()) || { size: null, ccy: 'USD', risk: 1 };
    let plan = { entry: o.plan?.entry || o.last || null, stop: o.plan?.stop || null, target: o.plan?.target || null }, saved = !!o.saved, rate = null;
    let show = (() => { try { return localStorage.getItem('rd-plan-show') !== '0'; } catch { return true; } })();
    el.innerHTML = `<h3>Position size</h3>
      <p class="muted sz-lede">How many shares to buy so that, if the price falls to your stop, you lose only the share of your account you choose. Type the prices, or drag the <b>Entry</b>, <b>Stop</b> and <b>Target</b> lines on the chart.</p>
      <div class="sz-grid">
        <label>Account size<span class="sz-pair"><input data-k="size" inputmode="decimal" placeholder="e.g. 10000" value="${acct.size || ''}"><select data-k="ccy" aria-label="Currency"><option value="USD">USD</option><option value="THB"${acct.ccy === 'THB' ? ' selected' : ''}>THB</option></select></span></label>
        <label>Risk per trade (%)<input data-k="risk" inputmode="decimal" value="${acct.risk || 1}"></label>
        <label>Entry (${C})<input data-k="entry" inputmode="decimal" value="${pr(plan.entry)}"></label>
        <label>Stop loss (${C})<input data-k="stop" inputmode="decimal" placeholder="where you'd sell" value="${pr(plan.stop)}"></label>
        <label>Target (${C})<input data-k="target" inputmode="decimal" placeholder="optional" value="${pr(plan.target)}"></label>
      </div>
      <div class="sz-out" aria-live="polite"></div>
      <div class="sz-btns"><label class="chk"><input type="checkbox" data-k="show" ${show ? 'checked' : ''}> Show on chart</label><button type="button" class="pri" data-sz="save">Save as my plan</button><button type="button" data-sz="clear">Clear plan</button><span class="sz-msg muted"></span></div>`;
    const $ = (s) => el.querySelector(s), out = $('.sz-out'), msg = $('.sz-msg');
    const val = (k) => n($(`[data-k=${k}]`).value);
    function chart() { if (o.drw) o.drw.setPlan(show && (saved || plan.stop || plan.target) ? plan : null); }
    function calc() {
      const size = val('size'), ccy = $('[data-k=ccy]').value, risk = val('risk'), E = plan.entry, S = plan.stop, T = plan.target;
      // the account in the stock's currency (dollars for US stocks, baht for Thai ones)
      const sizeUsd = size ? (local ? (ccy === 'THB' ? size : rate ? size * rate : null) : ccy === 'THB' ? (rate ? size / rate : null) : size) : null;
      const px = (x) => (local ? '฿' + x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : usd(x));
      const both = (x) => (local ? thb(x) + (rate ? ' (' + usd(x / rate) + ')' : '') : usd(x) + (rate ? ' (' + thb(x * rate) + ')' : ''));
      let h = '';
      if (!E) h = '<p>Enter your entry price.</p>';
      else if (!S) h = '<p>Add a <b>stop loss</b>: the price where you would sell to limit the loss. A common choice is just below a recent low or support line.</p>';
      else if (S >= E) h = '<p class="warn">The stop must be below the entry for a buy.</p>';
      else if (!sizeUsd || !risk) h = `<p>Per share you risk ${px(E - S)} (${((1 - S / E) * 100).toFixed(1)}%). Add your account size${(ccy === 'THB') !== local && !rate ? ' (the baht rate is still loading)' : ''} to see how many shares.</p>`;
      else {
        const per = E - S, riskAmt = (sizeUsd * risk) / 100; let sh = Math.floor(riskAmt / per); const capped = sh * E > sizeUsd; if (capped) sh = Math.floor(sizeUsd / E);
        const cost = sh * E, loss = sh * per, pct = (cost / sizeUsd) * 100;
        if (sh < 1) h = `<p class="sz-big">Not even 1 share fits this plan.</p><p>One share risks ${both(per)} (entry to stop), which is more than ${risk}% of your account (${both(riskAmt)}). A closer stop, a higher risk %, or a cheaper stock would fit.</p>`; else
        h = `<p class="sz-big">Buy up to <b>${sh.toLocaleString('en-US')} share${sh === 1 ? '' : 's'}</b> = ${both(cost)}, ${pct.toFixed(0)}% of your account.</p>
          <ul><li>If the stop at ${px(S)} is hit you lose about <b>${both(loss)}</b>: ${((loss / sizeUsd) * 100).toFixed(2)}% of your account (${((1 - S / E) * 100).toFixed(1)}% below the entry).</li>
          ${T && T > E ? `<li>If the target at ${px(T)} is reached you gain about <b>${both(sh * (T - E))}</b>: ${((T - E) / per).toFixed(1)} times what you risk${(T - E) / per < 1.5 ? ' (many traders look for at least 2 times)' : ''}.</li>` : T ? '<li class="warn">The target should be above the entry.</li>' : ''}
          ${capped ? '<li class="warn">Your account is too small for the full size at this stop, so this is the most you could buy; the loss at the stop is then smaller than your risk limit.</li>' : ''}
          ${risk > 2 ? '<li class="warn">Risking more than 1–2% of an account on one trade is more than most traders use: a few losses in a row add up quickly.</li>' : ''}
          ${pct > 25 && !capped ? '<li>This puts over a quarter of your account in one stock. A wider stop or a lower risk % gives a smaller position.</li>' : ''}</ul>`;
      }
      h += `<p class="tiny muted">${rate ? `Baht at ${rate.toFixed(2)} per dollar (close ${o.fdate ? o.fdate(fxDate) : fxDate}).` : ''} Not a recommendation to buy or sell; it only does the arithmetic for the plan you set.</p>`;
      out.innerHTML = h;
    }
    let fxDate = '';
    fx().then((f) => { if (f) { rate = f.rate; fxDate = f.date; } calc(); });
    const saveAcct = () => RDA && RDA.saveAccount({ size: val('size'), ccy: $('[data-k=ccy]').value, risk: val('risk') || 1 });
    el.addEventListener('input', (e) => {
      const k = e.target.dataset.k; if (!k) return;
      if (['entry', 'stop', 'target'].includes(k)) { plan = { ...plan, [k]: val(k) }; dirty(); chart(); }
      else if (k === 'show') { show = e.target.checked; try { localStorage.setItem('rd-plan-show', show ? '1' : '0'); } catch {} chart(); }
      else saveAcct();
      calc();
    });
    el.addEventListener('change', (e) => { if (e.target.dataset.k === 'ccy') { saveAcct(); calc(); } });
    function dirty() { saved = false; msg.textContent = 'Not saved yet.'; }
    el.addEventListener('click', async (e) => {
      const a = e.target.closest("[data-sz]")?.dataset.sz; if (!a || !RDA) return;
      if (a === 'save') {
        if (!plan.entry && !plan.stop && !plan.target) { msg.textContent = 'Add at least one price first.'; return; }
        const r = await RDA.savePlan(sym, { entry: plan.entry, stop: plan.stop, target: plan.target, alert: true });
        saved = true; msg.textContent = r.error ? 'Saved on this device only (' + r.error + ').' : r.local ? 'Saved on this device. Sign in to get alerts when the price reaches these levels.' : 'Saved. You get an alert when the price reaches your entry, stop or target.';
        o.onSaved && o.onSaved(plan);
      }
      if (a === 'clear') { await RDA.savePlan(sym, null); plan = { entry: o.last || null, stop: null, target: null }; ['entry', 'stop', 'target'].forEach((k) => { $(`[data-k=${k}]`).value = pr(plan[k]); }); saved = false; msg.textContent = 'Plan cleared.'; chart(); calc(); o.onSaved && o.onSaved(null); }
    });
    if (o.saved) msg.textContent = 'This is your saved plan.';
    chart(); calc();
    return {
      // called while you drag a plan line on the chart
      fromChart(p, done) { plan = { entry: p.entry || null, stop: p.stop || null, target: p.target || null }; ['entry', 'stop', 'target'].forEach((k) => { const i = $(`[data-k=${k}]`); if (document.activeElement !== i) i.value = pr(plan[k]); }); calc(); if (done) dirty(); },
    };
  }
  window.RDSizer = { mount };
})();
