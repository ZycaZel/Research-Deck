"""Compare two quarters: find share splits, and securities whose CUSIP was replaced (renames, reverse splits, conversions)."""
import gc, sys, pickle, statistics as st
from collections import defaultdict, Counter
FACT = [2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20, 25, 30, 40, 50, 1.5, 1.25]; FACT = FACT + [1 / f for f in FACT]

def link(a, b, out):
    gc.disable(); A = pickle.load(open(a, 'rb')); B = pickle.load(open(b, 'rb'))
    ok = {k for k, m in A['M'].items() if 5 <= len(m['h']) <= 3000 and k in B['M'] and B['M'][k]['h']}
    na, nb = Counter(), Counter(); R = defaultdict(list)
    for k in ok:
        x, y = A['M'][k]['h'], B['M'][k]['h']
        na.update(x.keys()); nb.update(y.keys())
        for c, g in x.items():
            h = y.get(c)
            if h: R[c].append(h[0] / g[0])
    split = {}
    for c, r in R.items():
        if len(r) < 12: continue
        m = st.median(r)
        if .85 < m < 1.18: continue
        f = min(FACT, key=lambda f: abs(m / f - 1)); hit = sum(abs(x / f - 1) < .015 for x in r) / len(r)
        p0, p1 = A['med'].get(c, (0, 0))[0], B['med'].get(c, (0, 0))[0]
        if hit >= .3 and p0 > 0 and .3 < p1 * f / p0 < 3: split[c] = f
    gone = {c for c, n in na.items() if n >= 8 and nb.get(c, 0) < .1 * n}
    came = {c for c, n in nb.items() if n >= 8 and na.get(c, 0) < .1 * n}
    cand = defaultdict(lambda: defaultdict(list)); hold = Counter()
    for k in ok:
        x, y = A['M'][k]['h'], B['M'][k]['h']; new = [c for c in y if c in came and c not in x]
        for c in x:
            if c in gone:
                hold[c] += 1
                for n in new: cand[c][n].append(y[n][0] / x[c][0])
    to = {}
    for c, d in cand.items():
        n, r = max(d.items(), key=lambda t: len(t[1])); m = st.median(r)
        if len(r) >= .45 * hold[c] and sum(abs(x / m - 1) < .02 for x in r) >= .4 * len(r): to[c] = (n, m)
    pickle.dump(dict(a=A['period'], b=B['period'], split=split, to=to, gone=gone - set(to)), open(out, 'wb'))
    print(A['period'], '->', B['period'], 'splits', len(split), 'replaced', len(to), 'gone', len(gone) - len(to), flush=True)

if __name__ == '__main__': link(*sys.argv[1:4])
