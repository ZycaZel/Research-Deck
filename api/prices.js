// GET /api/prices?sym=SILC&range=5y  ->  { sym, d:[dates], o, h, l, c, v, updated, source }
// Used when the site runs on Vercel. On GitHub Pages, prices come from data/prices/ instead.

import { getPrices } from '../scripts/yahoo.mjs';

export default async function handler(req, res) {
  try {
    const data = await getPrices(req.query.sym, req.query.range);
    res.setHeader('Cache-Control', 's-maxage=900, stale-while-revalidate=3600');
    return res.status(200).json(data);
  } catch (e) {
    return res.status(e.status || 502).json({ error: e.status ? e.message : 'Could not reach the price source' });
  }
}
