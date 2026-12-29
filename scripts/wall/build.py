"""Build data/wall/*.json for reports/wall.html from the parsed SEC 13F quarters (parse.py) and the quarter links (link.py).
Usage: python3 build.py <pickle dir> <link dir> <out dir> <cache dir>"""
import gc, glob, json, os, pickle, sys
from collections import defaultdict
from multiprocessing import Pool
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from funds import FAMOUS, FAMILY, BEFORE, BIG
from tickers import tickers, pretty
PK, LK, OUT, CACHE = sys.argv[1:5]
FAM = {int(f[0]): f[1:] for f in FAMOUS}
PARENT = {c: p for p, L in FAMILY.items() for c in L}

def period(p):
    gc.disable(); d = pickle.load(open(p, 'rb'))
    v = {k: (sum(g[1] for g in m['h'].values()), len(m['h'])) for k, m in d['M'].items()}
    return p, d['period'], v
def slim(a):
    p, want = a; gc.disable(); d = pickle.load(open(p, 'rb'))
    return d['period'], {k: m for k, m in d['M'].items() if k in want}, d['med'], {c: n[0][0] for c, n in d['names'].items()}, d['cls']

def main():
    with Pool(4) as P: T = sorted(P.map(period, glob.glob(PK + '/*.pkl'), chunksize=1), key=lambda t: t[1])
    Q = [t[1] for t in T]; n = len(Q); last, prev = T[-1][2], T[-2][2]
    size = defaultdict(float); before = defaultdict(float)
    for k, (v, c) in last.items(): size[PARENT.get(k, k)] += v
    for k, (v, c) in prev.items(): before[PARENT.get(k, k)] += v
    big = []
    for k, v in sorted(size.items(), key=lambda x: -x[1]):
        if before.get(k) and not .4 < v / before[k] < 2.5: print('left out, size jumped:', k, round(before[k] / 1e9, 1), '->', round(v / 1e9, 1)); continue
        big.append(k)
        if len(big) == 100: break
    ids = list(dict.fromkeys([*FAM, *big])); want = set(ids) | {c for k in ids for c in FAMILY.get(k, []) + BEFORE.get(k, [])}
    with Pool(4) as P: S = {r[0]: r[1:] for r in P.map(slim, [(t[0], want) for t in T], chunksize=1)}
    # ---- one id per security, all share counts on today's basis
    L = {}
    for f in glob.glob(LK + '/*.pkl'): d = pickle.load(open(f, 'rb')); L[d['b']] = d
    fwd = [None] * n; fwd[-1] = {}
    for t in range(n - 2, -1, -1):
        d, nx, m = L[Q[t + 1]], fwd[t + 1], dict(fwd[t + 1])
        for c, f in d['split'].items(): i, g = nx.get(c, (c, 1)); m[c] = (i, f * g)
        for c, (c2, f) in d['to'].items(): i, g = nx.get(c2, (c2, 1)); m[c] = (i, f * g)
        fwd[t] = m
    canon = lambda t, c: fwd[t].get(c, (c, 1))
    price = [dict() for _ in Q]; name = {}; cls = {}
    for t, q in enumerate(Q):
        best = {}
        for c, (p, k) in S[q][1].items():
            i, f = canon(t, c)
            if k >= 3 and k > best.get(i, 0): best[i] = k; price[t][i] = p / f
        for c, x in S[q][2].items(): i, f = canon(t, c); name[i] = x if f == 1 or i not in name else name[i]; cls[i] = S[q][3].get(c, '')
    for c, x in S[Q[-1]][2].items(): name[c] = x; cls[c] = S[Q[-1]][3].get(c, '')
    # option lines sometimes carry the option's own CUSIP (issuer code + 90x/95x): use the issuer's most-held share instead
    iss = [dict() for _ in Q]
    for t, q in enumerate(Q):
        for c, (p, k) in S[q][1].items():
            if k > iss[t].get(c[:6], ('', 0))[1]: iss[t][c[:6]] = (c, k)
    under = lambda t, c: c if c in S[Q[t]][1] else iss[t].get(c[:6], (None,))[0]
    gone = [set()] + [{canon(t - 1, c)[0] for c in L[Q[t]]['gone']} for t in range(1, n)]
    # ---- holdings of every fund on the wall, quarter by quarter
    def hold(k, t):
        M = S[Q[t]][0]; parts = [M[c] for c in [k] + FAMILY.get(k, []) if c in M and M[c]['h']]
        parts += [M[c] for c in BEFORE.get(k, []) if c in M and M[c]['h']]   # for a few quarters a fund can file under its old and new number at once
        if not parts: return None
        h, o = {}, {}
        for m in parts:
            for c, (s, v) in m['h'].items(): i, f = canon(t, c); g = h.setdefault(i, [0, 0]); g[0] += s * f; g[1] += v
            for (c, pc), (s, v) in m['o'].items():
                u = under(t, c)
                if not u: continue
                i, f = canon(t, u); g = o.setdefault((i, pc), [0, 0]); g[0] += s * f; g[1] += v
        return h, o, max(m['filed'] for m in parts), parts[0]['acc'], parts[0]['name']
    A = {k: [hold(k, t) for t in range(n)] for k in ids}
    A = {k: a for k, a in A.items() if a[-1]}; ids = [k for k in ids if k in A]; big = [k for k in big if k in A]
    dead = lambda i, t: t < n and i in gone[t]
    def kind(a, b, i, t):   # a = shares now, b = shares a quarter ago
        if not b: return 'n' if a else None
        if not a: return 'x' if dead(i, t) else 's'
        r = a / b; return 'a' if r > 1.02 else 'c' if r < .98 else '='
    def ret(k, t):   # price change of what was held at quarter end t, to t+1; bought-out stocks count as flat
        x = A[k][t]
        if not x: return None
        tot = got = 0
        for i, (s, v) in x[0].items():
            p, q = price[t].get(i), price[t + 1].get(i)
            if p and q and .02 < q / p < 15: tot += v; got += v * q / p
            elif i in gone[t + 1]: tot += v; got += v
        return got / tot - 1 if tot else None
    R = {k: [ret(k, t) for t in range(n - 1)] for k in ids}
    def chain(k, a, b=n - 1):
        r = R[k][a:b]
        if a < 0 or any(x is None for x in r): return None
        z = 1
        for x in r: z *= 1 + x
        return round((z - 1) * 100, 1)
    yr = int(Q[-1][:4]); ix = {q: t for t, q in enumerate(Q)}; y0 = ix.get(f'{yr - 1}-12-31'); y1 = ix.get(f'{yr - 2}-12-31')
    # ---- tickers for everything that will be shown
    show = set()
    for k in ids:
        for t in range(max(0, n - 5), n):
            if A[k][t]: show |= {i for i, _ in sorted(A[k][t][0].items(), key=lambda x: -x[1][1])[:160]} | {i for (i, _), _ in sorted(A[k][t][1].items(), key=lambda x: -x[1][1])[:60]}
    TK, NM = tickers(show, name, cls, {i: (price[-1][i], S[Q[-1]][1].get(i, (0, 0))[1]) for i in show if i in price[-1]}, Q[-1], CACHE)
    lab = lambda i: [TK.get(i, ""), NM.get(i) or pretty(name.get(i, i))]
    os.makedirs(OUT, exist_ok=True)
    for f in glob.glob(OUT + '/m-*.json'): os.remove(f)
    rnd = lambda x: float(f'{x:.4g}'); cards = []; full = {}
    fr = {k: j + 1 for j, k in enumerate(sorted((k for k in ids if k in FAM), key=lambda k: -sum(v for _, v in A[k][-1][0].values())))}
    br = {k: j + 1 for j, k in enumerate(big)}
    for k in ids:
        h, o, filed, acc, fname = A[k][-1]; tot = sum(v for _, v in h.values()); pt = next((t for t in range(n - 2, n - 4, -1) if A[k][t]), None)
        ph = A[k][pt][0] if pt is not None and pt == n - 2 else None
        top = sorted(h.items(), key=lambda x: -x[1][1]); rows = []
        for i, (s, v) in top[:100]:
            tr = [(A[k][t][0].get(i, [0])[0] if A[k][t] else None) for t in range(n - 5, n)]
            f = n - 1; cost = have = 0; t0 = n - 1
            for t in range(n - 1, -1, -1):
                if A[k][t] is None: continue
                if i in A[k][t][0]: t0 = t
                else: break
            first = next(t for t in range(n) if A[k][t]); known = t0 > first
            if known:
                for t in range(t0, n):
                    if A[k][t] is None: continue
                    x = A[k][t][0][i][0]; p1 = price[t].get(i) or A[k][t][0][i][1] / x; p0 = price[t - 1].get(i) or p1
                    if x > have: cost = (cost * have + (x - have) * (p0 + p1) / 2) / x
                    have = x
            m = max([x for x in tr if x] or [1])
            rows.append(lab(i) + [rnd(s), round(v / 1e3), round(v / tot * 100, 2), [None if x is None else round(x / m * 100) for x in tr], rnd(cost) if known else None, Q[t0] if known else None, kind(s, ph.get(i, [0])[0], i, n - 1) if ph is not None else None])
        opt = [lab(i) + [pc, rnd(s), round(v / 1e3), (kind(s, A[k][-2][1].get((i, pc), [0])[0], i, n - 1) if A[k][-2] else None)] for (i, pc), (s, v) in sorted(o.items(), key=lambda x: -x[1][1])[:60]]
        act = []
        for t in range(n - 1, n - 5, -1):
            if not (A[k][t] and A[k][t - 1]): continue
            a, b = A[k][t][0], A[k][t - 1][0]; z = []; cnt = defaultdict(int); tb = sum(v for _, v in b.values())
            for i in set(a) | set(b):
                x, y = a.get(i, [0, 0]), b.get(i, [0, 0]); kd = kind(x[0], y[0], i, t)
                cnt[kd] += 1
                if kd in ('=', None): continue
                p = price[t].get(i) or price[t - 1].get(i) or (x[1] / x[0] if x[0] else y[1] / y[0]); dv = (x[0] - y[0]) * p
                z.append((abs(dv), i, kd, dv, None if not y[0] else x[0] / y[0] - 1))
            z.sort(key=lambda x: -x[0]); act.append(dict(q=Q[t], c={c: cnt[c] for c in 'nacsx' if cnt[c]}, rows=[lab(i) + [kd, round(dv / 1e3), None if r is None else round(r * 100, 1)] for _, i, kd, dv, r in z[:40]]))
        hist = [None if a is None else [round(sum(v for _, v in a[0].values()) / 1e6), len(a[0])] for a in A[k]]
        rt = dict(q4=chain(k, n - 5), ytd=chain(k, y0), ly=chain(k, y1, y0), y3=chain(k, n - 13), y5=chain(k, n - 21))
        nm, who, ty = FAM.get(k) or [*(BIG.get(k) or [fname.title(), 'manager'])[:1], '', (BIG.get(k) or ['', 'manager'])[1]]
        c0 = act[0]['c'] if act and act[0]['q'] == Q[-1] else {}
        card = dict(id=k, name=nm, who=who, type=ty, f=fr.get(k), b=br.get(k), v=round(tot / 1e6), n=len(h), t10=round(sum(v for _, (_, v) in top[:10]) / tot * 100, 1), bar=[[TK.get(i) or lab(i)[1], round(v / tot * 100, 1), r[8]] for (i, (s, v)), r in list(zip(top, rows))[:10]], h=[None if x is None else x[0] for x in hist], r=rt, c=c0, o=round(sum(v for _, v in o.values()) / 1e6))
        if k in BIG: card['bt'] = BIG[k][1]; card['bn'] = BIG[k][0]
        cards.append(card); full[k] = tot
        json.dump(dict(id=k, legal=fname, acc=acc, filed=filed, units=1 + sum(1 for c in FAMILY.get(k, []) if c in S[Q[-1]][0]), hold=rows, opt=opt, optn=len(o), act=act, hist=hist), open(f'{OUT}/m-{k}.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    # ---- who holds what (for the stock finder) and where the stock pickers agree
    pick = [k for k in ids if k in FAM and FAM[k][2] not in ('quant', 'corp') and len(A[k][-1][0]) <= 250 and A[k][-2]]
    fin = defaultdict(list); pos = {k: j for j, k in enumerate(ids)}
    for k in ids:
        h = A[k][-1][0]; b = A[k][-2][0] if A[k][-2] else None
        for i, (s, v) in h.items():
            w = v / full[k] * 100
            if i in TK and (w >= .1 or (k in FAM and w >= .03 and FAM[k][2] != 'quant')): fin[i].append([pos[k], round(w, 2), kind(s, b.get(i, [0])[0], i, n - 1) if b is not None else None])
        for i, (s, v) in (b or {}).items():
            if i in TK and i not in h and v / sum(x for _, x in b.values()) >= .001: fin[i].append([pos[k], 0, 'x' if i in gone[-1] else 's'])
    stocks = {TK[i]: [NM[i], sorted(r, key=lambda x: -x[1])] for i, r in fin.items() if len(r) >= 1}
    json.dump(stocks, open(OUT + '/stocks.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    def agree(t):
        U, D, H, W = defaultdict(int), defaultdict(int), defaultdict(int), defaultdict(float)
        for k in pick:
            if not (A[k][t] and A[k][t - 1]): continue
            a, b = A[k][t][0], A[k][t - 1][0]; ta = sum(v for _, v in a.values())
            for i in set(a) | set(b):
                kd = kind(a.get(i, [0])[0], b.get(i, [0])[0], i, t)
                if kd in ('n', 'a'): U[i] += 1
                if kd in ('c', 's'): D[i] += 1
                if i in a: H[i] += 1; W[i] += a[i][1] / ta
        return U, D, H, W
    U, D, H, W = agree(n - 1); row = lambda i: lab(i) + [U[i], D[i], H[i], round(W[i] / len(pick) * 100, 2)]
    known = sorted(i for i in set(U) | set(D) if i in TK)
    ag = dict(pickers=len(pick), buy=[row(i) for i in sorted(known, key=lambda i: (-(U[i] - D[i]), -W[i]))[:20]], sell=[row(i) for i in sorted(known, key=lambda i: (U[i] - D[i], -D[i], -W[i]))[:20]], held=[row(i) for i in sorted((i for i in H if i in TK), key=lambda i: (-H[i], -W[i]))[:20]])
    sp = [price[t].get('78462F103') for t in range(n)]
    pc = lambda a, b=n - 1: round((sp[b] / sp[a] - 1) * 100, 1) if a is not None and a >= 0 and sp[a] and sp[b] else None
    spy = dict(q4=pc(n - 5), ytd=pc(y0), ly=pc(y1, y0), y3=pc(n - 13), y5=pc(n - 21))
    json.dump(dict(asof=Q[-1], quarters=Q, managers=len(last), spy=spy, agree=ag, funds=cards), open(OUT + '/index.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    pickle.dump(dict(Q=Q, A=A, price=price, gone=gone, name=name, FAM=FAM, pick=pick, TK=TK, R=R, big=big), open(CACHE + '/state.pkl', 'wb'), -1)
    print(len(cards), 'funds,', len(stocks), 'stocks,', len(pick), 'stock pickers, tickers for', len(TK), 'of', len(show))
if __name__ == '__main__': main()
