// Daily price history for one ticker from Yahoo Finance's chart API.
// Shared by api/prices.js (Vercel) and scripts/fetch-prices.mjs (GitHub Pages build).

export const RANGES = new Set(['1y', '2y', '5y', '10y', 'max']);

export class PriceError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

export async function getPrices(symbol, range = '5y') {
  const sym = String(symbol || '').toUpperCase().trim();
  if (!/^[A-Z0-9.^=-]{1,15}$/.test(sym)) throw new PriceError('Bad ticker symbol', 400);
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=${RANGES.has(range) ? range : '5y'}&interval=1d`;

  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (research-deck)' } });
  if (!r.ok) throw new PriceError(`Price source answered ${r.status}`, r.status === 404 ? 404 : 502);
  const json = await r.json();
  const x = json?.chart?.result?.[0];
  const q = x?.indicators?.quote?.[0];
  if (!x?.timestamp || !q) throw new PriceError('No price data for this symbol', 404);

  // each bar's date in the exchange's own time zone (a fixed offset would put summer bars of futures and
  // currencies, stamped at local midnight, on the day before)
  const off = x.meta?.gmtoffset || 0, tz = x.meta?.exchangeTimezoneName;
  let fmtDay = null; try { if (tz) fmtDay = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }); } catch {}
  const day = (t) => (fmtDay ? fmtDay.format(new Date(t * 1000)) : new Date((t + off) * 1000).toISOString().slice(0, 10));
  const rows = new Map();
  x.timestamp.forEach((t, i) => {
    const o = q.open[i], h = q.high[i], l = q.low[i], c = q.close[i];
    if ([o, h, l, c].some((v) => v == null) || c <= 0) return;
    rows.set(day(t), [o, Math.max(h, o, c), Math.min(l, o, c), c, q.volume?.[i] || 0]);
  });
  // Right after the close, long ranges often hold the session's bar without its close (null). Once the
  // regular session has ended, fill it from the quote summary (regularMarketPrice and the day's range).
  const per = x.meta?.currentTradingPeriod?.regular, m = x.meta || {};
  if (per && Date.now() / 1000 >= per.end + 120 && m.regularMarketPrice > 0 && !rows.has(day(per.start))) {
    const k = x.timestamp.findIndex((t) => day(t) === day(per.start));
    if (k >= 0) {
      const c = m.regularMarketPrice, o = q.open[k] ?? c, h = Math.max(q.high[k] ?? 0, m.regularMarketDayHigh ?? 0, o, c), l = Math.min(q.low[k] ?? Infinity, m.regularMarketDayLow ?? Infinity, o, c);
      rows.set(day(per.start), [o, h, l, c, q.volume?.[k] || m.regularMarketVolume || 0]);
    }
  }
  // Crypto trades around the clock and the source sometimes leaves a whole past day without prices: fill
  // that day from its neighbours (open = previous close, close = next day's open), never today's bar.
  if (/-USD$/.test(sym)) {
    x.timestamp.forEach((t, i) => {
      const k = day(t); if (rows.has(k) || i === 0 || i >= x.timestamp.length - 1) return;
      const pc = q.close[i - 1], no = q.open[i + 1]; if (!(pc > 0) || !(no > 0)) return;
      const o = q.open[i] ?? pc, c = q.close[i] ?? no;
      rows.set(k, [o, Math.max(q.high[i] ?? 0, o, c), Math.min(q.low[i] ?? Infinity, o, c), c, q.volume?.[i] || 0]);
    });
  }
  // Today's bar is not a close until the regular session ends: leave it out while the market is open.
  // Futures (=F) report a trading day that runs to midnight, but they settle in the afternoon: once no
  // price has come for 30 minutes after the settlement the bar counts as closed.
  const futuresDone = /=F$/.test(sym) && m.regularMarketTime && Date.now() / 1000 - m.regularMarketTime > 1800 && day(m.regularMarketTime) === day(per?.start ?? 0);
  if (per && Date.now() / 1000 < per.end + 120 && !futuresDone) rows.delete(day(per.start));
  // the long range's last bar can hold a stale close (seen on futures): once that day's trading is over, its
  // close is the final quoted price
  if (m.regularMarketPrice > 0 && m.regularMarketTime && rows.has(day(m.regularMarketTime)) && (!per || Date.now() / 1000 >= per.end + 120 || futuresDone)) {
    const k = day(m.regularMarketTime), r = rows.get(k), c = m.regularMarketPrice;
    if (k === [...rows.keys()].sort().at(-1) && Math.abs(c / r[3] - 1) > 1e-6) rows.set(k, [r[0], Math.max(r[1], c), Math.min(r[2], c), c, r[4]]);
  }
  // only crypto trades at weekends: a Saturday or Sunday bar anywhere else is a stray quote
  if (!/-USD$/.test(sym)) for (const k of [...rows.keys()]) { const w = new Date(k + 'T12:00:00Z').getUTCDay(); if (w === 0 || w === 6) rows.delete(k); }
  const d = [...rows.keys()].sort().slice(-1500);
  if (d.length < 2) throw new PriceError('Not enough price data', 404);

  const col = (j) => d.map((k) => +rows.get(k)[j].toFixed(4));
  return {
    sym,
    d,
    o: col(0),
    h: col(1),
    l: col(2),
    c: col(3),
    v: d.map((k) => Math.round(rows.get(k)[4])),
    updated: new Date().toISOString().slice(0, 10),
    source: 'Yahoo Finance',
  };
}
