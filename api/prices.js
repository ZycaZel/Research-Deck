// Daily price history for one ticker, fetched from Yahoo Finance's chart API.
// GET /api/prices?sym=SILC&range=5y  ->  { sym, d:[dates], o, h, l, c, v, updated, source }

const RANGES = new Set(['1y', '2y', '5y', '10y', 'max']);

export default async function handler(req, res) {
  const sym = String(req.query.sym || '').toUpperCase().trim();
  if (!/^[A-Z0-9.^=-]{1,15}$/.test(sym)) {
    return res.status(400).json({ error: 'Bad ticker symbol' });
  }
  const range = RANGES.has(req.query.range) ? req.query.range : '5y';
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=${range}&interval=1d`;

  try {
    const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (research-deck)' } });
    if (!r.ok) {
      return res.status(r.status === 404 ? 404 : 502).json({ error: `Price source answered ${r.status}` });
    }
    const json = await r.json();
    const x = json?.chart?.result?.[0];
    const q = x?.indicators?.quote?.[0];
    if (!x?.timestamp || !q) return res.status(404).json({ error: 'No price data for this symbol' });

    const off = x.meta?.gmtoffset || 0;
    const day = (t) => new Date((t + off) * 1000).toISOString().slice(0, 10);
    const rows = new Map();
    x.timestamp.forEach((t, i) => {
      const o = q.open[i], h = q.high[i], l = q.low[i], c = q.close[i];
      if ([o, h, l, c].some((v) => v == null) || c <= 0) return;
      rows.set(day(t), [o, Math.max(h, o, c), Math.min(l, o, c), c, q.volume?.[i] || 0]);
    });
    const d = [...rows.keys()].sort().slice(-1500);
    if (d.length < 2) return res.status(404).json({ error: 'Not enough price data' });

    const col = (j) => d.map((k) => +rows.get(k)[j].toFixed(4));
    res.setHeader('Cache-Control', 's-maxage=900, stale-while-revalidate=3600');
    return res.status(200).json({
      sym,
      d,
      o: col(0),
      h: col(1),
      l: col(2),
      c: col(3),
      v: d.map((k) => Math.round(rows.get(k)[4])),
      updated: new Date().toISOString().slice(0, 10),
      source: 'Yahoo Finance',
    });
  } catch (e) {
    return res.status(502).json({ error: 'Could not reach the price source' });
  }
}
