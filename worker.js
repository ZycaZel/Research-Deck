// research-deck Worker.
// 1. Serves the static site from _site/ (Cloudflare serves files before this code runs).
// 2. /api/*: your private data. Drawings, price plans, the trade journal, settings and phone
//    notification subscriptions, kept in one Durable Object (SQLite). You sign in on each device
//    with your private-site password: it is checked by asking the research-deck-private Worker
//    (service binding PRIVATE), so no extra secret is needed here. Each device then gets its own
//    sign-in token; only a hash of it is stored.
// 3. On a schedule: starts ZycaScan's GitHub Actions workflows, and Research Deck's own price update,
//    on time (GitHub's own schedule often runs hours late). Needs the secret GH_DISPATCH_TOKEN: a
//    fine-grained GitHub token with "Actions: Read and write" for ZycaZel/ZycaScan and ZycaZel/Research-Deck, and every 5 minutes during the US session checks your drawing alerts, price plans and
//    ZycaScan breakouts, and sends phone notifications and Discord messages.
import { DurableObject } from 'cloudflare:workers';
import { b64u, encryptPush, vapidHeader } from './push.js';

const REPO = 'ZycaZel/ZycaScan';
// cron expressions (UTC). They must match wrangler.jsonc exactly: tests/crons.mjs checks every one of them.
const ALERT_CRON = '*/5 3-9,13-21 * * MON-FRI';   // Bangkok session (Thai stocks) and the US session
// cron expression -> workflow files to start
const JOBS = {
  [ALERT_CRON]: ['breakouts.yml'],               // every 5 minutes, New York session only (see scheduled())
  '45 21 * * MON-FRI': ['nightly.yml', 'ZycaZel/Research-Deck:pages.yml'],  // after the close: scan, and save closing prices
  '10 23 * * MON-FRI': ['research_alerts.yml'],  // after Research Deck saves closing prices
  '0 13 * * SUN': ['weekly.yml'],                // Sunday recap (8 pm Thailand)
};
const BRIEF_CRON = '0 0 * * TUE-SAT';   // 7:00 am Bangkok, after each US trading day

// file is a workflow in ZycaScan, or "owner/repo:file.yml" for another repository
async function dispatch(env, job) {
  const [repo, file] = job.includes(':') ? job.split(':') : [REPO, job];
  const r = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/${file}/dispatches`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${env.GH_DISPATCH_TOKEN}`,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      'user-agent': 'research-deck-worker',
      'content-type': 'application/json',
    },
    body: JSON.stringify({ ref: 'main' }),
  });
  if (r.status !== 204) console.log(`dispatch ${job}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
  else console.log(`dispatch ${job}: started`);
}

// Latest prices for many stocks at once (public, for the heatmap; cached 60 seconds, open to other origins).
// VIX alert steps. state.side: 'calm' (under 25, or back under 23 after a spike), 'high' (over 25), 'extreme' (over 30).
// A spike alerts once on the way up through 25 and again through 30; the all-clear comes under 23, so a VIX
// wobbling around 25 does not send an alert every few minutes.
function vixStep(prev, v, prevClose, now) {
  const side = prev?.side || 'calm', f = (x) => x.toFixed(1), was = prevClose > 0 ? ` (${f(prevClose)} at yesterday's close)` : '';
  const ev = (title, body) => ({ kind: 'fear', sym: 'VIX', title, body, url: '/#markets', tag: 'vix' + now });
  if (v > 30 && side !== 'extreme') return { state: { side: 'extreme', at: now, peak: Math.max(v, prev?.peak || 0) }, event: ev(`VIX above 30: high fear`, `The VIX is at ${f(v)}${was}. Readings this high came with the sharpest sell-offs of recent years; swings can be big both ways. Check the market weather and your stops. Rule-based alert, not a recommendation.`) };
  if (v > 25 && side === 'calm') return { state: { side: 'high', at: now, peak: v }, event: ev(`VIX above 25: fear is rising`, `The VIX is at ${f(v)}${was}. Above 25, markets have tended to be choppy and many buy setups fail. Check the market weather and your position sizes. Rule-based alert, not a recommendation.`) };
  if (v < 23 && side !== 'calm') return { state: { side: 'calm', at: now }, event: ev(`VIX back under 23: fear easing`, `The VIX is at ${f(v)}, down from a peak of ${f(prev?.peak || v)}. Rule-based alert, not a recommendation.`) };
  return { state: { ...(prev || { side: 'calm', at: now }), side, peak: side === 'calm' ? undefined : Math.max(v, prev?.peak || 0) } };
}

async function quotes(url, ctx) {
  const syms = [...new Set((url.searchParams.get('syms') || '').toUpperCase().split(',').map((x) => x.trim()).filter((x) => /^\^?[A-Z0-9][A-Z0-9.\-=]{0,14}$/.test(x)))].sort().slice(0, 200);
  const hdr = { 'content-type': 'application/json', 'cache-control': 'public, max-age=60', 'access-control-allow-origin': '*' };
  if (!syms.length) return new Response(JSON.stringify({ error: 'No tickers.' }), { status: 400, headers: hdr });
  const key = new Request('https://quotes.cache/' + encodeURIComponent(syms.join(','))), cache = caches.default;
  const hit = await cache.match(key); if (hit) return hit;
  const out = {}, chunks = [];
  for (let i = 0; i < syms.length; i += 20) chunks.push(syms.slice(i, i + 20));
  await Promise.all(chunks.map(async (c) => {
    try {
      const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/spark?symbols=${c.map(encodeURIComponent).join(',')}&range=1d&interval=5m`, { headers: { 'user-agent': 'Mozilla/5.0' } });
      if (!r.ok) return;
      for (const [k, v] of Object.entries((await r.json()) || {})) {
        const cl = (v?.close || []).filter((x) => x != null), ts = v?.timestamp || [];
        if (cl.length && v.chartPreviousClose) out[k] = { price: cl[cl.length - 1], prev: v.chartPreviousClose, time: (ts[ts.length - 1] || 0) * 1000 };
      }
    } catch {}
  }));
  const resp = new Response(JSON.stringify({ ok: true, at: Date.now(), quotes: out }), { headers: hdr });
  if (Object.keys(out).length) ctx.waitUntil(cache.put(key, resp.clone()));
  return resp;
}

// Today's candle for one stock (public, cached 30 seconds so many viewers cost one Yahoo request).
async function live(url, ctx) {
  const sym = (url.searchParams.get('sym') || '').toUpperCase();
  if (!/^\^?[A-Z0-9][A-Z0-9.\-=]{0,14}$/.test(sym)) return json({ error: 'Bad ticker.' }, 400);
  const key = new Request('https://live.cache/' + sym), cache = caches.default;
  const hit = await cache.match(key); if (hit) return hit;
  let out = { sym, ok: false };
  try {
    const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=5d&interval=1d`, { headers: { 'user-agent': 'Mozilla/5.0' } });
    const res = (await r.json())?.chart?.result?.[0], m = res?.meta, q = res?.indicators?.quote?.[0] || {};
    if (m?.regularMarketPrice) {
      const ny = (s) => new Date(s * 1000).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
      const bars = (res.timestamp || []).map((s, k) => ({ date: ny(s), open: q.open?.[k], high: q.high?.[k], low: q.low?.[k], close: q.close?.[k], volume: q.volume?.[k] || 0 })).filter((b) => b.close != null && b.open != null);
      const t = (m.regularMarketTime || 0) * 1000, today = ny(t / 1000), per = m.currentTradingPeriod?.regular;
      const last = bars[bars.length - 1];
      if (last && last.date === today) { last.close = m.regularMarketPrice; last.high = Math.max(last.high, m.regularMarketDayHigh || 0, last.close); last.low = Math.min(last.low, m.regularMarketDayLow || Infinity, last.close); if (m.regularMarketVolume) last.volume = m.regularMarketVolume; }
      const prevBar = bars.length > 1 ? bars[bars.length - 2] : null;
      out = { sym, ok: true, bars, date: today, time: t, close: m.regularMarketPrice, prev: prevBar ? prevBar.close : m.chartPreviousClose, marketOpen: !!(per && Date.now() / 1000 >= per.start && Date.now() / 1000 < per.end) };
    }
  } catch (e) { out.error = 'Price service did not answer.'; }
  const resp = new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=30' } });
  if (out.ok) ctx.waitUntil(cache.put(key, resp.clone()));
  return resp;
}

// Intraday candles for the 1D (5-minute) and 5D (15-minute) chart views, cached 60 seconds.
async function intraday(url, ctx) {
  const sym = (url.searchParams.get('sym') || '').toUpperCase(), IV = { '5m': ['5m', '5d'], '15m': ['15m', '1mo'], '1h': ['60m', '3mo'] }, r = IV[url.searchParams.get('iv')] ? url.searchParams.get('iv') : '5m', [yi, yr] = IV[r];
  const ext = url.searchParams.get('ext') === '1';   // include pre-market (4:00-9:30) and after-hours (16:00-20:00) New York
  if (!/^\^?[A-Z0-9][A-Z0-9.\-=]{0,14}$/.test(sym)) return json({ error: 'Bad ticker.' }, 400);
  const key = new Request(`https://intraday.cache/${sym}/${r}${ext ? '/ext' : ''}`), cache = caches.default;
  const hit = await cache.match(key); if (hit) return hit;
  let out = { sym, ok: false };
  try {
    const res = (await (await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=${yr}&interval=${yi}&includePrePost=${ext}`, { headers: { 'user-agent': 'Mozilla/5.0' } })).json())?.chart?.result?.[0];
    const m = res?.meta, q = res?.indicators?.quote?.[0] || {}, per = m?.currentTradingPeriod?.regular;
    if (m && res.timestamp) {
      const bars = res.timestamp.map((t, k) => [t, q.open?.[k], q.high?.[k], q.low?.[k], q.close?.[k], q.volume?.[k] || 0]).filter((b) => b[1] != null && b[4] != null);
      out = { sym, ok: true, r, bars, off: m.gmtoffset || 0, prev: m.chartPreviousClose ?? m.previousClose, price: m.regularMarketPrice, time: (m.regularMarketTime || 0) * 1000, marketOpen: !!(per && Date.now() / 1000 >= per.start && Date.now() / 1000 < per.end) };
      if (ext) {
        // session of each candle by New York clock time: p = pre-market, r = regular, a = after hours (US listings only)
        const tp = m.currentTradingPeriod || {}, now = Date.now() / 1000, inP = (x) => !!(x && now >= x.start && now < x.end);
        out.ext = true; out.session = inP(tp.pre) ? 'pre' : inP(tp.regular) ? 'regular' : inP(tp.post) ? 'post' : 'closed';
        if (m.exchangeTimezoneName === 'America/New_York') {
          const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' });
          out.sess = bars.map((b) => { const [h, mi] = fmt.format(new Date(b[0] * 1000)).split(':').map(Number), t = h * 60 + mi; return t < 570 ? 'p' : t < 960 ? 'r' : 'a'; });
          // the last trade price outside regular hours (Yahoo's regular price stops at 4 pm)
          const lb = bars[bars.length - 1]; if (lb && out.session !== 'regular') out.extPrice = lb[4];
        }
      }
    }
  } catch (e) { out.error = 'Price service did not answer.'; }
  const resp = new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=60' } });
  if (out.ok) ctx.waitUntil(cache.put(key, resp.clone()));
  return resp;
}

const store = (env) => env.STORE.get(env.STORE.idFromName('main'));

// Smart money radar (reports/flows.html): where money is moving between sectors today, estimated from
// 5-minute prices and volume of sector and theme funds. Nothing here is real order data: "flow" is price x volume
// on up bars minus down bars, and "relative volume" compares today's volume so far with the same point of the
// previous four sessions.
export const FLOW_U = [['XLK', 'Technology'], ['XLF', 'Financials'], ['XLE', 'Energy'], ['XLV', 'Health care'], ['XLI', 'Industrials'], ['XLY', 'Consumer discretionary'], ['XLP', 'Consumer staples'], ['XLU', 'Utilities'], ['XLB', 'Materials'], ['XLRE', 'Real estate'], ['XLC', 'Communication'], ['SMH', 'Semiconductors'], ['IGV', 'Software'], ['XBI', 'Biotech'], ['KRE', 'Regional banks'], ['IWM', 'Small caps'], ['GLD', 'Gold'], ['TLT', 'Long bonds']];
const nyDay = (t) => new Date(t * 1000).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
async function chart5(sym) {
  try { const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${sym}?range=5d&interval=5m`, { headers: { 'user-agent': 'Mozilla/5.0' } }); if (!r.ok) return null; const res = (await r.json())?.chart?.result?.[0]; if (!res?.timestamp) return null;
    const q = res.indicators.quote[0], bars = res.timestamp.map((t, k) => [t, q.open[k], q.high[k], q.low[k], q.close[k], q.volume[k] || 0]).filter((b) => b[4] != null && b[1] != null);
    const days = new Map(); for (const b of bars) { const d = nyDay(b[0]); if (!days.has(d)) days.set(d, []); days.get(d).push(b); }
    return { days: [...days.entries()], meta: res.meta };
  } catch { return null; }
}
export async function computeFlows() {
  const all = await Promise.all([['SPY', 'S&P 500'], ...FLOW_U].map(async ([s, n]) => [s, n, await chart5(s)]));
  const spy = all[0][2]; if (!spy || spy.days.length < 2) return { ok: false, error: 'Price service did not answer.' };
  const per = spy.meta?.currentTradingPeriod?.regular, now = Date.now() / 1000, open = !!(per && now >= per.start && now < per.end);
  const [date, sb] = spy.days[spy.days.length - 1], sPrev = spy.days[spy.days.length - 2][1].slice(-1)[0][4], sNow = sb[sb.length - 1][4], spyChg = sNow / sPrev - 1;
  const sT = sb.map((b) => b[0]), sC = sb.map((b) => b[4]);
  const sByT = { get: (t) => { let lo = 0, hi = sT.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (sT[m] <= t) { r = m; lo = m + 1; } else hi = m - 1; } return r >= 0 ? sC[r] : null; } };
  const rows = [];
  for (const [s, name, c] of all.slice(1)) {
    if (!c || c.days.length < 2) continue; const di = c.days.findIndex(([d]) => d === date); if (di < 1) continue;
    const bars = c.days[di][1], prev = c.days[di - 1][1].slice(-1)[0][4], last = bars[bars.length - 1][4], k = bars.length, chg = last / prev - 1;
    const cum = (bb, n) => bb.slice(0, n).reduce((a, b) => a + b[5], 0), past = c.days.slice(0, di).map(([, bb]) => bb).filter((bb) => bb.length >= k).slice(-4);
    const base = past.length ? past.reduce((a, bb) => a + cum(bb, k), 0) / past.length : 0, rvol = base > 0 ? cum(bars, k) / base : null;
    let flow = 0; for (let i = 0; i < k; i++) { const pc = i ? bars[i - 1][4] : prev, tp = (bars[i][2] + bars[i][3] + bars[i][4]) / 3; flow += Math.sign(bars[i][4] - pc) * tp * bars[i][5]; }
    const j = Math.max(0, k - 7), sj = sByT.get(bars[j][0]), sl = sByT.get(bars[k - 1][0]);
    const rel30 = sj && sl ? (last / bars[j][4] - 1) - (sl / sj - 1) : null;
    const path = bars.filter((_, i) => i % 3 === 0 || i === k - 1).map((b) => { const sp = sByT.get(b[0]); return sp ? Math.round(((b[4] / prev - 1) - (sp / sPrev - 1)) * 1e4) / 1e4 : null; });
    const rel = chg - spyChg, state = rel >= 0.004 && rvol >= 1.3 && flow > 0 ? 'in' : rel <= -0.004 && rvol >= 1.3 && flow < 0 ? 'out' : 'flat';
    rows.push({ s, name, chg: +chg.toFixed(4), rel: +rel.toFixed(4), rvol: rvol != null ? +rvol.toFixed(2) : null, flow: Math.round(flow), rel30: rel30 != null ? +rel30.toFixed(4) : null, state, path });
  }
  const score = (r) => Math.abs(r.rel) * (r.rvol || 1);
  const to = rows.filter((r) => r.state === 'in').sort((a, b) => score(b) - score(a)), from = rows.filter((r) => r.state === 'out').sort((a, b) => score(b) - score(a));
  return { ok: true, at: Date.now(), date, open, bars: sb.length, spy: { chg: +spyChg.toFixed(4) }, rows, to: to.map((r) => r.s), from: from.map((r) => r.s) };
}
async function flows(env, ctx) {
  const key = new Request('https://flows.cache/v1'), cache = caches.default, hit = await cache.match(key); if (hit) return hit;
  const out = await computeFlows();
  if (env.STORE) { try { out.events = await store(env).flowEvents(); } catch { out.events = []; } }
  const resp = new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=60' } });
  if (out.ok) ctx.waitUntil(cache.put(key, resp.clone()));
  return resp;
}

// Share links: /s/NVDA shows the stock's DNA card as the link preview (LINE, Facebook, X read these tags),
// then sends people straight on to the stock's page in the app.
const escH = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
async function shareStock(url, env) {
  const raw = decodeURIComponent(url.pathname.slice(3)).replace(/\/+$/, '').toUpperCase(), sym = raw.replace(/\./g, '-');
  if (!/^[A-Z0-9-]{1,12}$/.test(sym)) return Response.redirect(url.origin + '/', 302);
  let t = null; try { const r = await env.ASSETS.fetch(new Request(url.origin + '/data/index.json')); if (r.ok) t = (await r.json()).tickers.find((x) => String(x.sym).replace(/\./g, '-') === sym); } catch {}
  let img = url.origin + '/og/stocks/' + sym + '.jpg'; try { const r = await env.ASSETS.fetch(new Request(img, { method: 'HEAD' })); if (!r.ok) img = url.origin + '/og/home.jpg'; } catch { img = url.origin + '/og/home.jpg'; }
  const show = sym.replace(/-BK$/, '.BK').replace(/^(\d{4})-T$/, '$1.T'), title = show + (t ? ' · ' + t.name : '') + ' | Research Desk', desc = (t && t.one) || 'Research, charts and honest tests for every stock on the desk.', dest = url.origin + '/#' + (t ? t.id || sym : sym);
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escH(title)}</title>
<meta name="description" content="${escH(desc)}"><meta property="og:type" content="website"><meta property="og:site_name" content="Research Desk"><meta property="og:title" content="${escH(title)}"><meta property="og:description" content="${escH(desc)}">
<meta property="og:url" content="${escH(url.origin + '/s/' + show)}"><meta property="og:image" content="${escH(img)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${escH(title)}"><meta name="twitter:description" content="${escH(desc)}"><meta name="twitter:image" content="${escH(img)}">
<meta http-equiv="refresh" content="0;url=${escH(dest)}"></head><body style="background:#0b0c0f;color:#ece8df;font-family:sans-serif"><p><a style="color:#f2b23a" href="${escH(dest)}">Open ${escH(show)} on Research Desk</a></p><script>location.replace(${JSON.stringify(dest)})</script></body></html>`;
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/api/live') return live(url, ctx);
    if (url.pathname === '/api/quotes') return quotes(url, ctx);
    if (url.pathname === '/api/intraday') return intraday(url, ctx);
    if (url.pathname === '/api/flows') return flows(env, ctx);
    if (url.pathname.startsWith('/s/')) return shareStock(url, env);
    if (url.pathname.startsWith('/api/')) {
      if (!env.STORE) return json({ error: 'Storage is not set up on this copy of the site.' }, 501);
      return store(env).fetch(request);
    }
    return env.ASSETS.fetch(request);
  },
  async scheduled(event, env, ctx) {
    // the alert timer also runs in Bangkok hours, when there is no US breakout scan to start
    const bangkok = event.cron === ALERT_CRON && new Date(event.scheduledTime || Date.now()).getUTCHours() < 13;
    const files = bangkok ? [] : JOBS[event.cron] || [];
    if (files.length) {
      if (!env.GH_DISPATCH_TOKEN) console.log('GH_DISPATCH_TOKEN is not set; skipping ' + files.join(', '));
      else ctx.waitUntil(Promise.all(files.map((f) => dispatch(env, f))));
    }
    if (event.cron === '45 21 * * MON-FRI' && env.STORE) ctx.waitUntil(store(env).earningsAlerts().then((r) => console.log('earnings: ' + JSON.stringify(r))).catch((e) => console.log('earnings failed: ' + e.message)));
    if (event.cron === BRIEF_CRON && env.STORE) ctx.waitUntil(store(env).signalAlerts().catch((e) => console.log('signals failed: ' + e.message)).then(() => store(env).morningBrief()).then((r) => console.log('brief: ' + JSON.stringify(r).slice(0, 300))).catch((e) => console.log('brief failed: ' + e.message)));
    if (event.cron === ALERT_CRON && env.STORE) ctx.waitUntil(store(env).checkAlerts().then((r) => console.log('alerts: ' + JSON.stringify(r))).catch((e) => console.log('alerts failed: ' + e.message)));
    if (event.cron === ALERT_CRON && env.STORE) ctx.waitUntil(store(env).rotationAlerts().then((r) => console.log('rotation: ' + JSON.stringify(r))).catch((e) => console.log('rotation failed: ' + e.message)));
  },
};

// ---------------------------------------------------------------- helpers
const te = new TextEncoder();
function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}
const sha256 = async (s) => b64u(await crypto.subtle.digest('SHA-256', te.encode(s)));
const SYM = /^\^?[A-Z0-9][A-Z0-9.\-=]{0,14}$/;
const RATIO = { 'RSP-SPY': ['RSP', 'SPY'] };   // markets worked out as one price divided by another (lib/markets.js)
const fmt = (p) => '$' + (Math.abs(p) >= 1 ? p.toFixed(2) : p.toPrecision(3)), money = fmt;

// NYSE trading days: weekdays minus exchange holidays (2025-2028).
const HOLIDAYS = new Set(['2025-01-01', '2025-01-09', '2025-01-20', '2025-02-17', '2025-04-18', '2025-05-26', '2025-06-19', '2025-07-04', '2025-09-01', '2025-11-27', '2025-12-25',
  '2026-01-01', '2026-01-19', '2026-02-16', '2026-04-03', '2026-05-25', '2026-06-19', '2026-07-03', '2026-09-07', '2026-11-26', '2026-12-25',
  '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31', '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24',
  '2028-01-17', '2028-02-21', '2028-04-14', '2028-05-29', '2028-06-19', '2028-07-04', '2028-09-04', '2028-11-23', '2028-12-25']);
const isTradingDay = (d) => { const w = new Date(d + 'T12:00:00Z').getUTCDay(); return w > 0 && w < 6 && !HOLIDAYS.has(d); };
function tradingDaysBetween(a, b) { // bars after a up to and including b (b >= a)
  if (!a || !b || b <= a) return 0;
  let n = 0; const t = new Date(a + 'T12:00:00Z'); const end = new Date(b + 'T12:00:00Z');
  for (let i = 0; i < 4000 && t < end; i++) { t.setUTCDate(t.getUTCDate() + 1); if (isTradingDay(t.toISOString().slice(0, 10))) n++; }
  return n;
}
const nyDate = (ms) => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });

// ---------------------------------------------------------------- the store
export class Store extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT);
      CREATE TABLE IF NOT EXISTS sessions (h TEXT PRIMARY KEY, device TEXT, created INTEGER, seen INTEGER);
      CREATE TABLE IF NOT EXISTS drawings (sym TEXT PRIMARY KEY, data TEXT, updated INTEGER);
      CREATE TABLE IF NOT EXISTS plans (sym TEXT PRIMARY KEY, data TEXT, updated INTEGER);
      CREATE TABLE IF NOT EXISTS journal (id TEXT PRIMARY KEY, data TEXT, updated INTEGER);
      CREATE TABLE IF NOT EXISTS subs (endpoint TEXT PRIMARY KEY, data TEXT, created INTEGER, device TEXT);
      CREATE TABLE IF NOT EXISTS alertlog (ts INTEGER, kind TEXT, sym TEXT, title TEXT, body TEXT);
      CREATE TABLE IF NOT EXISTS hits (day TEXT, kind TEXT, k TEXT, n INTEGER, PRIMARY KEY (day, kind, k));
      CREATE TABLE IF NOT EXISTS visitors (day TEXT, v TEXT, PRIMARY KEY (day, v));`);
  }
  get(k, d = null) { const r = this.sql.exec('SELECT v FROM kv WHERE k=?', k).toArray()[0]; return r ? JSON.parse(r.v) : d; }
  put(k, v) { this.sql.exec('INSERT INTO kv (k,v) VALUES (?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', k, JSON.stringify(v)); }
  settings() { const s = { discord: '', account: null, movePct: 5, ...this.get('settings', {}) }; s.push = { drawings: true, plans: true, breakouts: true, moves: true, fair: true, brief: true, signals: true, zones: true, earnings: true, insiders: true, fear: true, god: true, rotation: true, ...(s.push || {}) }; return s; }

  async vapid() {
    let v = this.get('vapid');
    if (!v) {
      const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
      v = { priv: await crypto.subtle.exportKey('jwk', k.privateKey), pub: b64u(await crypto.subtle.exportKey('raw', k.publicKey)) };
      this.put('vapid', v);
    }
    return v;
  }

  async checkPassword(pw) {
    if (!this.env.PRIVATE) return { ok: false, why: 'This site is not linked to the private site.' };
    const r = await this.env.PRIVATE.fetch('https://private.internal/index.html', { headers: { Authorization: 'Basic ' + btoa('rd:' + unescape(encodeURIComponent(pw))) } });
    if (r.status === 401) return { ok: false, why: 'Wrong password.' };
    if (r.status >= 500) return { ok: false, why: 'The private site is not set up (no password secret).' };
    return { ok: true };
  }
  async session(request) {
    const m = (request.headers.get('authorization') || '').match(/^Bearer ([\w-]{20,})$/);
    if (!m) return null;
    const h = await sha256(m[1]);
    const s = this.sql.exec('SELECT * FROM sessions WHERE h=?', h).toArray()[0];
    if (!s) return null;
    if (Date.now() - s.seen > 3600e3) this.sql.exec('UPDATE sessions SET seen=? WHERE h=?', Date.now(), h);
    return s;
  }

  async fetch(request) {
    const url = new URL(request.url), path = url.pathname.replace(/^\/api\//, ''), method = request.method;
    let body = null;
    if (method === 'POST' || method === 'PUT') {
      const t = await request.text();
      if (t.length > 300000) return json({ error: 'Too much data in one request.' }, 413);
      try { body = t ? JSON.parse(t) : {}; } catch { return json({ error: 'Bad JSON.' }, 400); }
    }
    if (path === 'hit' && method === 'POST') return json(await this.hit(request, url, body));
    if (path === 'login' && method === 'POST') {
      const now = Date.now(), fails = (this.get('fails', []) || []).filter((t) => now - t < 15 * 60e3);
      if (fails.length >= 5) return json({ error: 'Too many wrong passwords. Try again in 15 minutes.' }, 429);
      const pw = String(body?.password || '');
      const r = pw ? await this.checkPassword(pw) : { ok: false, why: 'Enter the password.' };
      if (!r.ok) { fails.push(now); this.put('fails', fails); return json({ error: r.why }, 401); }
      this.put('fails', []);
      const token = b64u(crypto.getRandomValues(new Uint8Array(32)));
      this.sql.exec('INSERT INTO sessions (h,device,created,seen) VALUES (?,?,?,?)', await sha256(token), String(body?.device || 'device').slice(0, 80), now, now);
      return json({ token });
    }
    const s = await this.session(request);
    if (!s) return json({ error: 'Not signed in.' }, 401);

    if (path === 'me' && method === 'GET') {
      const st = this.settings();
      return json({ device: s.device, devices: this.sql.exec('SELECT COUNT(*) n FROM sessions').one().n, subs: this.sql.exec('SELECT COUNT(*) n FROM subs').one().n,
        vapid: (await this.vapid()).pub, settings: { ...st, discord: st.discord ? 'set' : '' } });
    }
    if (path === 'logout' && method === 'POST') { this.sql.exec('DELETE FROM sessions WHERE h=?', s.h); return json({ ok: true }); }
    if (path === 'logout-all' && method === 'POST') { this.sql.exec('DELETE FROM sessions'); return json({ ok: true }); }

    if (path === 'sync' && method === 'GET') {
      const D = {}, P = {};
      for (const r of this.sql.exec('SELECT * FROM drawings')) D[r.sym] = { list: JSON.parse(r.data), updated: r.updated };
      for (const r of this.sql.exec('SELECT * FROM plans')) P[r.sym] = { ...JSON.parse(r.data), updated: r.updated };
      const st = this.settings();
      return json({ drawings: D, plans: P, settings: { ...st, discord: st.discord ? 'set' : '' } });
    }
    let m;
    if ((m = path.match(/^drawings\/([^/]+)$/)) && method === 'PUT') {
      const sym = decodeURIComponent(m[1]).toUpperCase(); if (!SYM.test(sym)) return json({ error: 'Bad ticker.' }, 400);
      const list = Array.isArray(body?.list) ? body.list.slice(0, 300) : null; if (!list) return json({ error: 'Missing list.' }, 400);
      const updated = Number(body.updated) || Date.now();
      const cur = this.sql.exec('SELECT updated FROM drawings WHERE sym=?', sym).toArray()[0];
      if (cur && cur.updated > updated) return json({ ok: false, stale: true, updated: cur.updated }, 409);
      if (!list.length) this.sql.exec('DELETE FROM drawings WHERE sym=?', sym);
      else this.sql.exec('INSERT INTO drawings (sym,data,updated) VALUES (?,?,?) ON CONFLICT(sym) DO UPDATE SET data=excluded.data, updated=excluded.updated', sym, JSON.stringify(list), updated);
      return json({ ok: true, updated });
    }
    if ((m = path.match(/^plans\/([^/]+)$/)) && method === 'PUT') {
      const sym = decodeURIComponent(m[1]).toUpperCase(); if (!SYM.test(sym)) return json({ error: 'Bad ticker.' }, 400);
      const n = (x) => (x == null || x === '' || !isFinite(+x) || +x <= 0 ? null : +x);
      const p = { entry: n(body?.entry), stop: n(body?.stop), target: n(body?.target), alert: body?.alert !== false };
      if (p.entry == null && p.stop == null && p.target == null) this.sql.exec('DELETE FROM plans WHERE sym=?', sym);
      else this.sql.exec('INSERT INTO plans (sym,data,updated) VALUES (?,?,?) ON CONFLICT(sym) DO UPDATE SET data=excluded.data, updated=excluded.updated', sym, JSON.stringify(p), Date.now());
      return json({ ok: true, plan: p });
    }
    if (path === 'settings' && method === 'PUT') {
      const st = this.settings();
      if (typeof body.discord === 'string') {
        const d = body.discord.trim();
        if (d && !/^https:\/\/(discord\.com|discordapp\.com|ptb\.discord\.com|canary\.discord\.com)\/api\/webhooks\/\d+\/[\w-]+$/.test(d)) return json({ error: 'That is not a Discord webhook link (it starts with https://discord.com/api/webhooks/).' }, 400);
        st.discord = d;
      }
      if (body.push && typeof body.push === 'object') for (const k of ['drawings', 'plans', 'breakouts', 'moves', 'fair', 'brief', 'signals', 'zones', 'earnings', 'insiders', 'fear', 'god']) if (k in body.push) st.push[k] = !!body.push[k];
      if (body.movePct !== undefined) st.movePct = Math.min(Math.max(+body.movePct || 5, 2), 30);
      if (body.account !== undefined) st.account = body.account && typeof body.account === 'object' ? { size: +body.account.size || null, ccy: body.account.ccy === 'THB' ? 'THB' : 'USD', risk: Math.min(Math.max(+body.account.risk || 1, 0.1), 10) } : null;
      this.put('settings', st);
      return json({ ok: true, settings: { ...st, discord: st.discord ? 'set' : '' } });
    }
    if (path === 'journal' && method === 'GET') {
      return json({ entries: this.sql.exec('SELECT data FROM journal ORDER BY id').toArray().map((r) => JSON.parse(r.data)) });
    }
    if ((m = path.match(/^journal\/([\w-]{4,40})$/))) {
      if (method === 'DELETE') { this.sql.exec('DELETE FROM journal WHERE id=?', m[1]); return json({ ok: true }); }
      if (method === 'PUT') {
        const e = body || {}, sym = String(e.sym || '').toUpperCase().trim();
        if (!SYM.test(sym) || !['buy', 'sell'].includes(e.side) || !(+e.qty > 0) || !(+e.price > 0) || !/^\d{4}-\d\d-\d\d$/.test(e.date || '')) return json({ error: 'A trade needs a date, ticker, buy or sell, shares and price.' }, 400);
        const clean = { id: m[1], date: e.date, sym, side: e.side, qty: +e.qty, price: +e.price, fees: Math.max(+e.fees || 0, 0), reason: String(e.reason || '').slice(0, 60), note: String(e.note || '').slice(0, 2000) };
        this.sql.exec('INSERT INTO journal (id,data,updated) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data, updated=excluded.updated', m[1], JSON.stringify(clean), Date.now());
        return json({ ok: true, entry: clean });
      }
    }
    if (path === 'push/subscribe' && method === 'POST') {
      const sub = body?.sub;
      if (!sub?.endpoint || !/^https:\/\//.test(sub.endpoint) || !sub.keys?.p256dh || !sub.keys?.auth) return json({ error: 'Bad subscription.' }, 400);
      this.sql.exec('INSERT INTO subs (endpoint,data,created,device) VALUES (?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET data=excluded.data, device=excluded.device', sub.endpoint, JSON.stringify({ endpoint: sub.endpoint, keys: sub.keys }), Date.now(), s.device);
      const st = this.settings(); st.origin = url.origin; this.put('settings', st);
      return json({ ok: true });
    }
    if (path === 'push/unsubscribe' && method === 'POST') { this.sql.exec('DELETE FROM subs WHERE endpoint=?', String(body?.endpoint || '')); return json({ ok: true }); }
    if (path === 'push/test' && method === 'POST') {
      const r = await this.notify([{ kind: 'test', sym: '', title: 'Research Deck notifications are on', body: 'You will get alerts here when the price crosses a line you set an alert on.', url: '/' }], { discord: !!body?.discord, log: false });
      return json(r);
    }
    if (path === 'brief' && method === 'GET') return json({ brief: this.get('brief'), history: this.get('briefs', []) });
    if (path === 'brief/now' && method === 'POST') return json(await this.morningBrief({ send: !!body?.send }));
    if (path === 'stats' && method === 'GET') return json(this.stats(Math.min(Math.max(+url.searchParams.get('days') || 30, 1), 365)));
    if (path === 'alerts' && method === 'GET') {
      return json({ log: this.sql.exec('SELECT * FROM alertlog ORDER BY ts DESC LIMIT 60').toArray(), last: this.get('lastCheck') });
    }
    if (path === 'alerts/check' && method === 'POST') return json(await this.checkAlerts({ force: true }));
    return json({ error: 'Not found.' }, 404);
  }

  // ---- visitor counting (no cookies, no stored IP addresses)
  // A page view is counted when a page loads. A visitor is a hash of the IP address, browser and a
  // random salt that changes every day, so the same person counts once a day and cannot be traced.
  async hit(request, url, body) {
    const ua = request.headers.get('user-agent') || '';
    if (/bot|crawl|spider|slurp|preview|headless|lighthouse|monitor|curl|wget|python|node-fetch/i.test(ua)) return { ok: true, skipped: 'bot' };
    const owner = !!(await this.session(request));
    const day = new Date().toISOString().slice(0, 10);
    let salt = this.get('salt');
    if (!salt || salt.day !== day) { salt = { day, v: b64u(crypto.getRandomValues(new Uint8Array(16))) }; this.put('salt', salt); this.sql.exec('DELETE FROM visitors WHERE day < ?', new Date(Date.now() - 400 * 864e5).toISOString().slice(0, 10)); }
    const ip = request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || '';
    const v = (await sha256(salt.v + ip + ua)).slice(0, 22);
    const p = String(body?.p || '/').replace(/[?].*$/, '').slice(0, 80) || '/';
    let ref = ''; try { const r = new URL(String(body?.r || '')); if (r.host && r.host !== url.host) ref = r.host.replace(/^www\./, '').slice(0, 60); } catch {}
    const country = request.cf?.country || '??';
    const dev = /iPad|Tablet/i.test(ua) ? 'Tablet' : /Mobi|iPhone|Android/i.test(ua) ? 'Phone' : 'Computer';
    const app = body?.app ? 'Home Screen app' : 'Browser';
    const inc = (kind, k) => this.sql.exec('INSERT INTO hits (day,kind,k,n) VALUES (?,?,?,1) ON CONFLICT(day,kind,k) DO UPDATE SET n=n+1', day, kind, k);
    if (!this.get('statsSince')) this.put('statsSince', day);
    if (owner) { inc('owner', 'views'); return { ok: true, owner: true }; }
    inc('views', 'all'); inc('page', p);
    const isNew = this.sql.exec('INSERT OR IGNORE INTO visitors (day,v) VALUES (?,?)', day, v).rowsWritten > 0;
    if (isNew) { inc('visitors', 'all'); inc('country', country); inc('device', dev); inc('app', app); if (ref) inc('ref', ref); }
    return { ok: true };
  }
  stats(days) {
    const from = new Date(Date.now() - (days - 1) * 864e5).toISOString().slice(0, 10);
    const rows = this.sql.exec('SELECT day, kind, k, n FROM hits WHERE day >= ?', from).toArray();
    const daily = {}, sum = (kind) => { const m = {}; for (const r of rows) if (r.kind === kind) m[r.k] = (m[r.k] || 0) + r.n; return Object.entries(m).sort((a, b) => b[1] - a[1]); };
    for (let i = 0; i < days; i++) { const d = new Date(Date.now() - (days - 1 - i) * 864e5).toISOString().slice(0, 10); daily[d] = { views: 0, visitors: 0, owner: 0 }; }
    for (const r of rows) { if (!daily[r.day]) continue; if (r.kind === 'views') daily[r.day].views += r.n; if (r.kind === 'visitors') daily[r.day].visitors += r.n; if (r.kind === 'owner') daily[r.day].owner += r.n; }
    const uniq = this.sql.exec('SELECT COUNT(DISTINCT v) n FROM visitors WHERE day >= ?', from).one().n;
    return { days, from, daily: Object.entries(daily).map(([d, x]) => ({ d, ...x })), uniqueDaily: uniq, pages: sum('page').slice(0, 25), countries: sum('country').slice(0, 25), devices: sum('device'), apps: sum('app'), refs: sum('ref').slice(0, 20), since: this.get('statsSince') || (this.put('statsSince', new Date().toISOString().slice(0, 10)), new Date().toISOString().slice(0, 10)) };
  }

  // ---- morning brief: 7:00 am Bangkok after each US trading day
  async morningBrief(opt = {}) {
    const [lp, scores, cats, sl] = await Promise.all([this.asset('data/latest-prices.json'), this.asset('data/scores.json'), this.asset('data/catalysts.json'), this.asset('data/shortlist.json')]);
    const rows = scores?.rows || {}, mine = Object.keys(rows);
    const live = await this.spark(mine);   // fresh closes (the saved price files can be late)
    const ch = mine.map((s) => { const q = live[s]; if (q && q.prev) return { s, ch: q.price / q.prev - 1, price: q.price, d: nyDate(q.time || Date.now()) }; const x = lp?.[s]; return x && x[1] && x[2] ? { s, ch: x[1] / x[2] - 1, price: x[1], d: x[0] } : null; }).filter(Boolean);
    const dates = ch.map((x) => x.d).sort(); const last = dates[dates.length - 1] || nyDate(Date.now());
    const fresh = ch.filter((x) => x.d === last).sort((a, b) => b.ch - a.ch);
    const up = fresh.filter((x) => x.ch > 0).slice(0, 3), down = fresh.filter((x) => x.ch < 0).slice(-3).reverse();
    let next = last; const t = new Date(last + 'T12:00:00Z'); for (let i = 0; i < 10; i++) { t.setUTCDate(t.getUTCDate() + 1); const d = t.toISOString().slice(0, 10); if (isTradingDay(d)) { next = d; break; } }
    const earn = Object.entries(cats?.stocks || {}).filter(([s, v]) => (v.events || []).some((e) => e.type === 'Earnings' && e.when === next)).map(([s]) => s);
    const picks = sl?.picks || []; const pick = picks.slice().sort((a, b) => b.date.localeCompare(a.date))[0] || null;
    const since = Date.now() - 24 * 3600e3, alerts = this.sql.exec('SELECT title FROM alertlog WHERE ts > ? AND kind != ? ORDER BY ts DESC', since, 'brief').toArray().map((r) => r.title);
    const avg = fresh.length ? fresh.reduce((n, x) => n + x.ch, 0) / fresh.length : null;
    const pc = (x) => (x >= 0 ? '+' : '−') + Math.abs(x * 100).toFixed(1) + '%';
    const nice = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
    const brief = { at: Date.now(), session: last, next, up: up.map((x) => [x.s, x.ch, x.price]), down: down.map((x) => [x.s, x.ch, x.price]), avg, count: fresh.length, earnings: earn, pick: pick ? { sym: pick.sym, name: pick.name, date: pick.date, one: pick.one } : null, alerts: alerts.slice(0, 10) };
    const parts = [];
    if (up.length) parts.push('▲ ' + up.map((x) => `${x.s} ${pc(x.ch)}`).join(', '));
    if (down.length) parts.push('▼ ' + down.map((x) => `${x.s} ${pc(x.ch)}`).join(', '));
    if (earn.length) parts.push(`Results ${nice(next)}: ${earn.slice(0, 5).join(', ')}${earn.length > 5 ? ' +' + (earn.length - 5) : ''}`);
    const sl2 = this.get('sigLast'); const sigs = sl2 && sl2.date >= last ? sl2.buys : [];
    brief.signals = sigs;
    if (sigs.length) parts.push('Buy signals: ' + [...new Set(sigs.map((x) => x[0]))].join(', '));
    if (pick) parts.push(`Pick: ${pick.sym}`);
    if (alerts.length) parts.push(`${alerts.length} alert${alerts.length === 1 ? '' : 's'} yesterday`);
    brief.title = `Morning brief · ${nice(last)} close`; brief.body = parts.join(' · ') || 'No price data yet.';
    this.put('brief', brief);
    const hist = this.get('briefs', []).filter((b) => b.session !== brief.session); hist.unshift(brief); this.put('briefs', hist.slice(0, 14));
    if (opt.send === false) return { brief };
    const r = await this.notify([{ kind: 'brief', title: brief.title, body: brief.body.slice(0, 230), url: '/#brief', tag: 'brief' }], { log: false });
    return { brief, ...r };
  }

  // Send to every phone subscription and, if set, Discord. Expired subscriptions are removed.
  async notify(events, opt = {}) {
    if (!events.length) return { sent: 0 };
    const st = this.settings(), vapid = await this.vapid(), subject = st.origin || 'https://research-deck.zycaresearch.workers.dev';
    // Thai (SET) stocks are priced in baht
    for (const e of events) if (/[.-]BK$/i.test(e.sym || '')) { e.title = String(e.title).replace(/\$/g, '฿'); e.body = String(e.body || '').replace(/\$/g, '฿'); }
      else if (/[.-]T$/.test(e.sym || '')) { e.title = String(e.title).replace(/\$/g, '¥'); e.body = String(e.body || '').replace(/\$/g, '¥'); }   // Tokyo stocks in yen
    const want = events.filter((e) => e.kind === 'test' || st.push[e.kind] !== false);
    let sent = 0, failed = 0, removed = 0;
    if (want.length) {
      const msg = want.length <= 3 ? want : [{ title: want.length + ' Research Deck alerts', body: want.map((e) => e.title).join(' · ').slice(0, 300), url: '/' }];
      for (const r of this.sql.exec('SELECT * FROM subs').toArray()) {
        const sub = JSON.parse(r.data);
        for (const e of msg) {
          try {
            const res = await fetch(sub.endpoint, { method: 'POST', headers: { TTL: '43200', Urgency: 'high', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', Authorization: await vapidHeader(vapid, sub.endpoint, subject) },
              body: await encryptPush(sub, JSON.stringify({ title: e.title, body: e.body, url: e.url || '/', tag: e.tag || undefined })) });
            if (res.status === 404 || res.status === 410) { this.sql.exec('DELETE FROM subs WHERE endpoint=?', r.endpoint); removed++; break; }
            if (res.ok) sent++; else { failed++; console.log('push ' + res.status + ' ' + (await res.text()).slice(0, 200)); }
          } catch (err) { failed++; console.log('push error ' + err.message); }
        }
      }
    }
    let discord = false;
    if (st.discord && opt.discord !== false) {
      const lines = events.map((e) => `**${e.title}**${e.body ? ' — ' + e.body : ''}`);
      try { const r = await fetch(st.discord, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'Research Deck', content: ('🔔 ' + lines.join('\n')).slice(0, 1900) }) }); discord = r.ok; } catch {}
    }
    if (opt.log !== false) for (const e of events) this.sql.exec('INSERT INTO alertlog (ts,kind,sym,title,body) VALUES (?,?,?,?,?)', Date.now(), e.kind, e.sym || '', e.title, e.body || '');
    this.sql.exec('DELETE FROM alertlog WHERE ts < ?', Date.now() - 60 * 864e5);
    return { sent, failed, removed, discord, events: events.length };
  }

  async quote(sym) {
    const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=1d&interval=1d`, { headers: { 'user-agent': 'Mozilla/5.0' } });
    if (!r.ok) return null;
    const m = (await r.json())?.chart?.result?.[0]?.meta;
    return m?.regularMarketPrice ? { price: m.regularMarketPrice, time: (m.regularMarketTime || 0) * 1000 } : null;
  }

  async spark(syms) {
    // worked-out ratios (RSP/SPY) have no price of their own: ask for both halves and divide
    const ratios = syms.filter((x) => RATIO[x]); syms = [...new Set([...syms.filter((x) => !RATIO[x]), ...ratios.flatMap((x) => RATIO[x])])];
    // saved symbols may use '-' before an exchange suffix (GLOBAL-BK); Yahoo wants a dot (GLOBAL.BK)
    const ysym = (x) => x.replace(/-(BK|T|L|HK|TO|AX|SI|KS|NS)$/, '.$1'), back = new Map(syms.map((x) => [ysym(x), x]));
    syms = [...back.keys()];
    const out = {}, chunks = [];
    for (let i = 0; i < syms.length; i += 20) chunks.push(syms.slice(i, i + 20));
    await Promise.all(chunks.map(async (c) => {
      try {
        const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/spark?symbols=${c.map(encodeURIComponent).join(',')}&range=1d&interval=5m`, { headers: { 'user-agent': 'Mozilla/5.0' } });
        if (!r.ok) return;
        const j = await r.json();
        for (const [s, v] of Object.entries(j || {})) {
          const cl = (v?.close || []).filter((x) => x != null), ts = v?.timestamp || [];
          if (cl.length && v.chartPreviousClose) out[back.get(s) || s] = { price: cl[cl.length - 1], prev: v.chartPreviousClose, time: (ts[ts.length - 1] || 0) * 1000 };
        }
      } catch {}
    }));
    for (const x of ratios) { const [a, b] = RATIO[x].map((s) => out[s]); if (a?.price > 0 && b?.price > 0 && a.prev > 0 && b.prev > 0) out[x] = { price: a.price / b.price, prev: a.prev / b.prev, time: Math.min(a.time, b.time) }; }
    return out;
  }
  // Buy signals from the stock-page rules, computed each evening after the close by ZycaScan (fresh prices)
  async signalsFile() {
    try { const r = await fetch(`https://raw.githubusercontent.com/${REPO}/main/data/research/signals.json?t=${Math.floor(Date.now() / 300e3)}`); if (r.ok) return await r.json(); } catch {}
    return null;
  }
  async signalAlerts() {
    const s = await this.signalsFile(); if (!s || !s.date || this.get('sigDone') === s.date) return { skipped: true };
    const fmt2 = (x) => '$' + (+x).toFixed(2), buys = s.buys || [];
    const ev = buys.length <= 3 ? buys.map((b) => ({ kind: 'signals', sym: b.sym, title: `Buy signal: ${b.sym}`, body: `${b.ruleName}: ${b.why}, at the close of ${fmt2(b.price)}. A rule-based signal, not a recommendation.`, url: '/#' + b.sym, tag: 'sg' + b.sym }))
      : [{ kind: 'signals', sym: buys[0].sym, title: `${buys.length} buy signals at the close`, body: buys.map((b) => `${b.sym} (${b.rule})`).join(', '), url: '/#brief', tag: 'sg' + s.date }];
    this.put('sigDone', s.date); this.put('sigLast', { date: s.date, buys: buys.map((b) => [b.sym, b.rule, b.ruleName]) });
    // god candles at the same close (Trend suite: a huge green day on heavy volume), from suite.json
    try {
      const su = await this.asset('data/suite.json');
      if (su?.date && this.get('godDone') !== su.date) {
        this.put('godDone', su.date);
        const g = (su.rows || []).filter((r) => (r.events || []).some((e) => e.type === 'god' && e.back === 0 && e.date === su.date));
        if (g.length === 1) ev.push({ kind: 'god', sym: g[0].sym, title: `God candle: ${g[0].sym}`, body: `${g[0].name} closed at ${fmt2(g[0].price)}, ${g[0].chg >= 0 ? '+' : ''}${((g[0].chg || 0) * 100).toFixed(1)}% on heavy volume: a huge green day closing near the high. Dramatic, but on its own not a predictor; check the Pattern checker.`, url: '/#' + g[0].sym, tag: 'god' + su.date });
        else if (g.length > 1) ev.push({ kind: 'god', sym: g[0].sym, title: `${g.length} god candles at the close`, body: g.map((r) => `${r.sym} ${r.chg >= 0 ? '+' : ''}${((r.chg || 0) * 100).toFixed(1)}%`).join(', '), url: '/reports/suite.html#god', tag: 'god' + su.date });
      }
    } catch (e) { console.log('god candles: ' + e.message); }
    return ev.length ? await this.notify(ev) : { sent: 0, none: true };
  }
  // Results due on the next trading day (catalyst calendar), sent after the close; once per date
  async earningsAlerts() {
    if (this.settings().push.earnings === false || !this.sql.exec('SELECT COUNT(*) n FROM subs').one().n) return { skipped: true };
    const cats = (await this.asset('data/catalysts.json'))?.stocks || {};
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map((x) => [x.type, x.value]));
    const d = new Date(Date.UTC(+p.year, +p.month - 1, +p.day)); do d.setUTCDate(d.getUTCDate() + 1); while (d.getUTCDay() === 0 || d.getUTCDay() === 6);
    const next = d.toISOString().slice(0, 10);
    if (this.get('earnDone') === next) return { done: next };
    const list = Object.entries(cats).flatMap(([sym, v]) => (v.events || []).filter((e) => e.type === 'Earnings' && e.when === next).map((e) => ({ sym, e })));
    this.put('earnDone', next);
    if (!list.length) return { none: next };
    const est = (e) => (/estimat/i.test(e.confidence || '') ? ' (date estimated)' : '');
    const ev = list.length === 1
      ? { kind: 'earnings', sym: list[0].sym, title: `${list[0].sym} reports results tomorrow`, body: `${list[0].e.title}${est(list[0].e)}. Watch: ${list[0].e.up || 'guidance and margins'}`.slice(0, 220), url: '/#' + list[0].sym, tag: 'er' + next }
      : { kind: 'earnings', sym: list[0].sym, title: `${list.length} of your stocks report results tomorrow`, body: list.map((x) => x.sym + est(x.e)).join(', '), url: '/#brief', tag: 'er' + next };
    return { next, n: list.length, ...(await this.notify([ev])) };
  }
  async asset(path) { try { const r = await this.env.ASSETS.fetch('https://assets.local/' + path); return r.ok ? await r.json() : null; } catch { return null; } }

  // Checks every drawing with an alert, every price plan, big daily moves, fair-value levels and today's ZycaScan breakouts.
  // Sector rotation alerts (kind "rotation"): during the US session, once at least 45 minutes have traded, when one
  // fund group is clearly taking money (beating the S&P 500 on heavy volume) while another is losing it.
  // At most one alert per pair a day and three a day in all. Events are kept for the Smart money radar page.
  async rotationAlerts() {
    const f = await computeFlows(); if (!f.ok || !f.open || f.bars < 9 || !f.to.length || !f.from.length) return { sent: 0, why: f.ok ? 'no rotation' : f.error };
    const ev = this.get('flowEvents', { date: '', list: [] }); if (ev.date !== f.date) { ev.date = f.date; ev.list = []; }
    const R = Object.fromEntries(f.rows.map((r) => [r.s, r])), a = R[f.from[0]], b = R[f.to[0]], key = a.s + '>' + b.s;
    if (ev.list.some((e) => e.key === key) || ev.list.length >= 3) return { sent: 0, why: 'already sent' };
    const pc = (x) => (x >= 0 ? '+' : '−') + Math.abs(x * 100).toFixed(1) + '%';
    const e = { key, at: Date.now(), from: a.s, to: b.s, fromName: a.name, toName: b.name, fromRel: a.rel, toRel: b.rel, fromRv: a.rvol, toRv: b.rvol };
    ev.list.push(e); this.put('flowEvents', ev);
    const r = await this.notify([{ kind: 'rotation', title: `Money rotating: ${a.name} → ${b.name}`, body: `${b.s} ${pc(b.rel)} vs the S&P 500 on ${b.rvol}x usual volume; ${a.s} ${pc(a.rel)} on ${a.rvol}x. Estimated from prices and volume.`, url: '/reports/flows.html', tag: 'rotation-' + key }]);
    return { sent: r.sent, event: e };
  }
  async flowEvents() { const ev = this.get('flowEvents', { date: '', list: [] }); return ev.list.map((e) => ({ ...e, date: ev.date })); }

  async checkAlerts(opt = {}) {
    const now = Date.now(), state = this.get('alertState', {}), events = [];
    const drawings = this.sql.exec('SELECT * FROM drawings').toArray().map((r) => ({ sym: r.sym, list: JSON.parse(r.data).filter((d) => d.alert && ['trend', 'ray', 'hline', 'rect'].includes(d.type)) })).filter((x) => x.list.length);
    const plans = this.sql.exec('SELECT * FROM plans').toArray().map((r) => ({ sym: r.sym, ...JSON.parse(r.data) })).filter((p) => p.alert !== false);
    const sj = await this.asset('data/scores.json'), scores = sj?.rows || {}, fvm = sj?.model ? sj.model + ':' : ''; // new fair values start fresh, so a model change never looks like a price crossing
    // big-move alerts cover every stock in the library, not only the ones with the ten reports
    const all = [...new Set([...Object.keys(scores), ...((await this.asset('data/index.json'))?.tickers || []).map((t) => String(t.sym).replace(/\./g, '-'))])];
    const syms = [...new Set([...drawings.map((x) => x.sym), ...plans.map((x) => x.sym), ...all])].slice(0, 500);
    const quotes = await this.spark(syms);
    const cross = (key, side, ev) => { // fire on a change of side, at most once an hour per line
      const prev = state[key], fired = prev?.fired || 0;
      state[key] = { side, at: prev?.side === side ? prev.at : now, fired };
      if (prev && prev.side !== side && ev && now - fired > 60 * 60e3) { events.push(ev); state[key].fired = now; }
    };
    for (const { sym: key, list } of drawings) {
      const q = quotes[key]; if (!q) continue;
      const sym = RATIO[key] ? RATIO[key].join('/') : key, fmt = RATIO[key] ? (p) => p.toFixed(4) : money;
      const today = nyDate(q.time || now), price = q.price;
      for (const d of list) {
        const name = { trend: 'trend line', ray: 'ray', hline: 'line', rect: 'zone' }[d.type];
        if (d.type === 'rect') {
          const lo = Math.min(d.pts[0].p, d.pts[1].p), hi = Math.max(d.pts[0].p, d.pts[1].p), side = price < lo ? 'below' : price > hi ? 'above' : 'in';
          cross('d:' + d.id, side, side === 'in' ? { kind: 'drawings', sym, title: `${sym} entered your zone ${fmt(lo)}–${fmt(hi)}`, body: `Now ${fmt(price)}.`, url: '/#' + key, tag: 'd' + d.id } : { kind: 'drawings', sym, title: `${sym} left your zone ${side === 'above' ? 'upward' : 'downward'}`, body: `Now ${fmt(price)}; zone ${fmt(lo)}–${fmt(hi)}.`, url: '/#' + key, tag: 'd' + d.id });
          continue;
        }
        let level;
        if (d.type === 'hline') level = d.pts[0].p;
        else {
          const x = tradingDaysBetween(d.ref, today), [a, b] = d.pts;
          if (a.r == null || b.r == null || a.r === b.r) continue;
          level = a.p + ((b.p - a.p) * (x - a.r)) / (b.r - a.r);
          if (!(level > 0)) continue;
        }
        const side = price >= level ? 'above' : 'below';
        cross('d:' + d.id, side, { kind: 'drawings', sym, title: `${sym} crossed ${side} your ${name}`, body: `Now ${fmt(price)}; ${name} at ${fmt(level)}${d.label ? ' (' + d.label + ')' : ''}.`, url: '/#' + key, tag: 'd' + d.id });
      }
    }
    for (const p of plans) {
      const q = quotes[p.sym]; if (!q) continue; const price = q.price;
      if (p.entry) cross('p:' + p.sym + ':entry', price <= p.entry ? 'in' : 'out', price <= p.entry ? { kind: 'plans', sym: p.sym, title: `${p.sym} is in your buy zone`, body: `Now ${fmt(price)}; your entry is ${fmt(p.entry)}.`, url: '/#' + p.sym } : null);
      if (p.stop) cross('p:' + p.sym + ':stop', price <= p.stop ? 'hit' : 'ok', price <= p.stop ? { kind: 'plans', sym: p.sym, title: `${p.sym} reached your stop`, body: `Now ${fmt(price)}; your stop is ${fmt(p.stop)}.`, url: '/#' + p.sym } : null);
      if (p.target) cross('p:' + p.sym + ':target', price >= p.target ? 'hit' : 'ok', price >= p.target ? { kind: 'plans', sym: p.sym, title: `${p.sym} reached your target`, body: `Now ${fmt(price)}; your target is ${fmt(p.target)}.`, url: '/#' + p.sym } : null);
    }
    // big daily moves and fair-value levels for every stock in Research Deck
    const st0 = this.settings(), thr = (st0.movePct || 5) / 100;
    const moves = [];
    for (const s of all) {
      const q = quotes[s]; if (!q || !q.prev) continue;
      const day = nyDate(q.time || now), ch = q.price / q.prev - 1, key = 'mv:' + s + ':' + day;
      if (Math.abs(ch) >= thr && !state[key]) { state[key] = { side: 'fired', at: now }; moves.push({ s, ch, price: q.price }); }
      const fv = scores[s]?.dcf?.base;
      if (fv > 0) { const near = q.price <= fv * 1.10; cross('fv:' + fvm + s, near ? 'near' : 'far', near ? { kind: 'fair', sym: s, title: `${s} is ${q.price <= fv ? 'below' : 'within 10% of'} our fair value`, body: `Now ${fmt(q.price)}; base-case fair value ${fmt(fv)} (DCF scenarios).`, url: '/#' + s, tag: 'fv' + s } : null); }
    }
    moves.sort((a, b) => Math.abs(b.ch) - Math.abs(a.ch));
    const pc = (x) => (x >= 0 ? '+' : '−') + Math.abs(x * 100).toFixed(1) + '%';
    if (moves.length === 1) { const m = moves[0]; events.push({ kind: 'moves', sym: m.s, title: `${m.s} ${m.ch >= 0 ? 'up' : 'down'} ${pc(m.ch).slice(1)} today`, body: `Now ${fmt(m.price)}; a move of ${pc(m.ch)} since yesterday's close.`, url: '/#' + m.s, tag: 'mv' + m.s }); }
    else if (moves.length > 1) events.push({ kind: 'moves', sym: moves[0].s, title: `${moves.length} big moves today`, body: moves.slice(0, 8).map((m) => `${m.s} ${pc(m.ch)}`).join(', '), url: '/#' + moves[0].s, tag: 'mv' + now });
    // buy signals forming during the session: the price passes the level that would trigger a stock-page rule at the close
    const sg = await this.signalsFile();
    if (sg && sg.date && sg.watch) {
      let nxt = sg.date; const tt = new Date(sg.date + 'T12:00:00Z'); for (let i = 0; i < 10; i++) { tt.setUTCDate(tt.getUTCDate() + 1); const d = tt.toISOString().slice(0, 10); if (isTradingDay(d)) { nxt = d; break; } }
      for (const w of sg.watch) {
        const q = quotes[w.sym]; if (!q) continue;
        const day = nyDate(q.time || now); if (day !== nxt) continue;
        const key = 'sg:' + w.sym + ':' + w.rule + ':' + day;
        if (q.price >= w.level && !state[key]) { state[key] = { side: 'fired', at: now }; events.push({ kind: 'signals', sym: w.sym, title: `${w.sym} buy signal forming`, body: `${w.ruleName}: now ${fmt(q.price)}, above the ${fmt(w.level)} trigger. Confirmed if it closes above it.`, url: '/#' + w.sym, tag: 'sgf' + w.sym }); }
      }
    }
    // Pivot levels: the price moves into a support or resistance zone (levels from several timeframes meet)
    const suite = (await this.asset('data/suite.json'))?.rows || [];
    for (const r of suite) {
      const q = quotes[r.sym]; if (!q) continue;
      for (const [z, kind] of [[r.zres, 'resistance'], [r.zsup, 'support']]) {
        if (!z) continue;
        const inz = q.price >= z.lo * 0.998 && q.price <= z.hi * 1.002, rng = fmt(z.lo) + (z.hi - z.lo > 0.005 ? '–' + fmt(z.hi) : '');
        cross('pz:' + r.sym + ':' + z.lo.toFixed(2), inz ? 'in' : 'out', inz ? { kind: 'zones', sym: r.sym, title: `${r.sym} reached its ${kind} zone ${rng}`, body: `Now ${fmt(q.price)}. Pivot levels meet here: ${z.lab}.`, url: '/#' + r.sym, tag: 'pz' + r.sym } : null);
      }
    }
    // fear gauge: the VIX rises above 25, then above 30; an all-clear once it falls back under 23
    try {
      const vq = (await this.spark(['^VIX']))['^VIX'];
      if (vq?.price > 0) { const r = vixStep(state.vix, vq.price, vq.prev, now); state.vix = r.state; if (r.event) events.push(r.event); }
    } catch (e) { console.log('vix: ' + e.message); }
    // insider buying in Research Deck stocks, from ZycaAlgo's daily scan of SEC Form 4 filings (once per new scan)
    if (this.settings().push.insiders !== false) {
      try {
        const r = await fetch(`https://raw.githubusercontent.com/ZycaZel/ZycaAlgo/main/data/latest.json?t=${Math.floor(now / 600e3)}`);
        if (r.ok) {
          const j = await r.json(), done = this.get('insDone');
          if (j.date && done !== j.date) {
            this.put('insDone', j.date);
            const hits = done ? (j.qualifying_buys || []).filter((b) => scores[b.ticker]) : [];   // the first scan only sets the starting point
            const by = {}; for (const b of hits) (by[b.ticker] = by[b.ticker] || []).push(b);
            const usd = (x) => (x >= 1e6 ? '$' + (x / 1e6).toFixed(1) + 'M' : '$' + Math.round(x / 1e3) + 'K');
            const list = Object.entries(by).map(([t, bs]) => ({ t, total: bs.reduce((a, b) => a + b.total, 0), who: bs[0].insider, role: bs[0].title, n: bs.length, d: bs[0].txn_date }));
            if (list.length === 1) { const x = list[0]; events.push({ kind: 'insiders', sym: x.t, title: `Insider buying: ${x.t}`, body: `${x.role} ${x.who} bought ${usd(x.total)} on ${x.d}${x.n > 1 ? ` (${x.n} purchases)` : ''}. Open-market buy, not a planned trade (SEC Form 4).`, url: '/reports/insiders.html', tag: 'ins' + x.t } ); }
            else if (list.length > 1) events.push({ kind: 'insiders', sym: list[0].t, title: `Insider buying in ${list.length} of your stocks`, body: list.map((x) => `${x.t} ${usd(x.total)}`).join(', '), url: '/reports/insiders.html', tag: 'ins' + j.date });
          }
        }
      } catch (e) { console.log('insiders: ' + e.message); }
    }
    // ZycaScan intraday breakouts for stocks in Research Deck
    let breakouts = 0;
    if (this.settings().push.breakouts !== false && this.sql.exec('SELECT COUNT(*) n FROM subs').one().n) {
      try {
        const [r, lp] = await Promise.all([fetch(`https://raw.githubusercontent.com/${REPO}/main/data/alerts/today.json?t=${Math.floor(now / 60e3)}`), this.env.ASSETS.fetch('https://assets.local/data/latest-prices.json')]);
        const mine = lp.ok ? new Set(Object.keys(await lp.json())) : null, seen = new Set(this.get('seenBreakouts', []));
        if (r.ok) {
          const t = await r.json();
          for (const a of t.alerts || []) {
            if (seen.has(a.id)) continue; seen.add(a.id);
            if (a.stale || (mine && !mine.has(a.s)) || now - Date.parse(a.at_utc || 0) > 3 * 3600e3) continue;
            events.push({ kind: 'breakouts', sym: a.s, title: `${a.s} breakout: ${a.why}`, body: `${a.n || a.s} at ${fmt(a.last || a.close)}, above ${fmt(a.level)} on ${a.vol ? a.vol + '× usual volume' : 'strong volume'} (ZycaScan).`, url: '/#' + a.s, tag: 'b' + a.id });
            breakouts++;
          }
          this.put('seenBreakouts', [...seen].slice(-400));
        }
      } catch (e) { console.log('breakouts: ' + e.message); }
    }
    for (const k of Object.keys(state)) if (now - (state[k].at || 0) > 120 * 864e5) delete state[k];
    this.put('alertState', state);
    this.put('lastCheck', { at: now, symbols: syms.length, quotes: Object.keys(quotes).filter((s) => quotes[s]).length, events: events.length });
    const r = events.length ? await this.notify(events) : { sent: 0 };
    return { symbols: syms.length, events: events.length, breakouts, ...r, list: opt.force ? events.map((e) => e.title) : undefined };
  }
}
