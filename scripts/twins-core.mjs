// Chart twins engine, shared by scripts/twins.mjs (nightly) and its backtest.
// A "window" is W daily closes. Its shape is the z-scored log price; two windows are twins when their shapes
// correlate highly and their size (high-to-low range in log terms) is within a factor of 1.5.
export const W = 60, H = 20, STEP = 2;

// Build the search library: every W-day window (every STEP days) whose next H days are known.
export function buildLib(series) {
  let total = 0; for (const s of series) if (s.c.length >= W + H + 5) total += Math.floor((s.c.length - W - H) / STEP) + 1;
  const Z = new Float32Array(total * W), meta = []; let k = 0;
  for (let si = 0; si < series.length; si++) {
    const s = series[si], n = s.c.length; if (n < W + H + 5) continue;
    const lg = s.c.map((x) => Math.log(x));
    for (let e = W - 1; e + H < n; e += STEP) {
      const z = zwin(lg, e); if (!z) continue;
      Z.set(z.v, k * W); meta.push({ si, e, end: s.d[e], rng: z.rng, ret: s.c[e + H] / s.c[e] - 1 }); k++;
    }
  }
  return { Z, meta, n: k };
}
export function zwin(lg, e) {
  let m = 0, lo = Infinity, hi = -Infinity; for (let i = e - W + 1; i <= e; i++) { m += lg[i]; if (lg[i] < lo) lo = lg[i]; if (lg[i] > hi) hi = lg[i]; }
  m /= W; let v = 0; for (let i = e - W + 1; i <= e; i++) v += (lg[i] - m) ** 2; const sd = Math.sqrt(v / W); if (!(sd > 1e-6)) return null;
  const out = new Float32Array(W); for (let i = 0; i < W; i++) out[i] = (lg[e - W + 1 + i] - m) / sd;
  return { v: out, rng: hi - lo };
}
// Find the best twins for a query window, using only library windows that ended before `before` (a date string).
export function findTwins(lib, q, before, opt = {}) {
  const K = opt.k || 10, perSym = opt.perSym || 2, top = [];
  const { Z, meta, n } = lib;
  for (let j = 0; j < n; j++) {
    const mj = meta[j]; if (mj.end >= before) continue;
    const r = mj.rng / q.rng; if (r < 0.667 || r > 1.5) continue;
    let dot = 0; const o = j * W; for (let i = 0; i < W; i++) dot += q.v[i] * Z[o + i];
    const c = dot / W; if (top.length >= K * 8 && c <= top[top.length - 1].c) continue;
    top.push({ j, c }); top.sort((a, b) => b.c - a.c); if (top.length > K * 8) top.pop();
  }
  // keep them varied: at most perSym per stock, and windows of one stock at least W/2 days apart
  const pick = [], cnt = {};
  for (const t of top) {
    const m = meta[t.j]; if ((cnt[m.si] || 0) >= perSym) continue;
    if (pick.some((p) => meta[p.j].si === m.si && Math.abs(meta[p.j].e - m.e) < W / 2)) continue;
    pick.push(t); cnt[m.si] = (cnt[m.si] || 0) + 1; if (pick.length >= K) break;
  }
  return pick.map((t) => ({ ...meta[t.j], c: t.c }));
}
