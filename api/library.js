// Your edits (ticker profiles, notes, imported prices), stored in Upstash Redis.
// Without a database the site is read-only and shows data/library.json.
//
// GET  /api/library                      -> { configured, tickers:{id:doc}, notes:{id:doc} }
// GET  /api/library?coll=prices&id=SILC  -> saved price history for one ticker
// POST /api/library  {coll, id, data} or {coll, id, deleted:true}
//      header x-admin-password must match the ADMIN_PASSWORD environment variable.

import { createHash, timingSafeEqual } from 'node:crypto';

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const COLLS = new Set(['tickers', 'notes', 'prices']);

async function redis(cmd) {
  const r = await fetch(URL_, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify(cmd),
  });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}

const toObject = (pairs) => {
  const o = {};
  for (let i = 0; i < (pairs || []).length; i += 2) {
    try { o[pairs[i]] = JSON.parse(pairs[i + 1]); } catch { /* skip bad entry */ }
  }
  return o;
};

const sameSecret = (a, b) => {
  const h = (s) => createHash('sha256').update(String(s)).digest();
  return timingSafeEqual(h(a), h(b));
};

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const configured = Boolean(URL_ && TOKEN);

  try {
    if (req.method === 'GET') {
      if (!configured) return res.status(200).json({ configured: false });
      const { coll, id } = req.query || {};
      if (coll === 'prices' && id) {
        const v = await redis(['HGET', 'rd:prices', String(id)]);
        return v ? res.status(200).json(JSON.parse(v)) : res.status(404).json({ error: 'Not found' });
      }
      const [t, n] = await Promise.all([redis(['HGETALL', 'rd:tickers']), redis(['HGETALL', 'rd:notes'])]);
      return res.status(200).json({ configured: true, tickers: toObject(t), notes: toObject(n) });
    }

    if (req.method === 'POST') {
      if (!configured) return res.status(501).json({ error: 'No database connected' });
      const secret = process.env.ADMIN_PASSWORD;
      if (!secret) return res.status(501).json({ error: 'ADMIN_PASSWORD is not set in Vercel' });
      if (!sameSecret(req.headers['x-admin-password'] || '', secret)) {
        return res.status(401).json({ error: 'Wrong password' });
      }
      const b = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
      const coll = String(b.coll || ''), id = String(b.id || '');
      if (!COLLS.has(coll) || !/^[A-Za-z0-9._-]{1,120}$/.test(id)) {
        return res.status(400).json({ error: 'Bad request' });
      }
      if (b.deleted) {
        // Keep a tombstone for tickers and notes so items that ship in
        // data/library.json stay deleted.
        if (coll === 'prices') await redis(['HDEL', 'rd:prices', id]);
        else await redis(['HSET', `rd:${coll}`, id, JSON.stringify({ deleted: true })]);
      } else {
        if (!b.data || typeof b.data !== 'object') return res.status(400).json({ error: 'Missing data' });
        const s = JSON.stringify(b.data);
        if (s.length > 900000) return res.status(413).json({ error: 'Too large' });
        await redis(['HSET', `rd:${coll}`, id, s]);
      }
      return res.status(200).json({ ok: true });
    }

    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (e) {
    return res.status(500).json({ error: String(e?.message || e) });
  }
}
