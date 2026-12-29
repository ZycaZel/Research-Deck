"""Honest test for reports/wall.html: does copying the famous investors work once the filings are public?
A filing comes out about 45 days after the quarter ends, so every idea is bought at the NEXT quarter end and held for one quarter.
Prices only (no dividends, no costs). Usage: python3 test_copy.py <cache dir> <out dir>"""
import json, pickle, random, sys, statistics as st
from collections import defaultdict
s = pickle.load(open(sys.argv[1] + '/state.pkl', 'rb')); Q, A, P, G, pick = s['Q'], s['A'], s['price'], s['gone'], s['pick']; n = len(Q); SPY = '78462F103'
def r(i, a):
    x, y = P[a].get(i), P[a + 1].get(i)
    if x and y and .02 < y / x < 15: return y / x - 1
    if x and i in G[a + 1]: return 0.0
    return None
out = defaultdict(list); qs = []; ZN = 1000; zr = random.Random(7); zs = [1.0] * ZN; zb = [1.0] * ZN
for t in range(1, n - 2):
    U, D, H, N = [defaultdict(int) for _ in range(4)]; W = defaultdict(float); C = defaultdict(float); port = []
    for k in pick:
        if not (A[k][t] and A[k][t - 1]): continue
        a, b = A[k][t][0], A[k][t - 1][0]; tot = sum(v for _, v in a.values()); tb = sum(v for _, v in b.values())
        for i in set(a) | set(b):
            x, y = a.get(i, [0])[0], b.get(i, [0])[0]
            if x > 1.02 * y: U[i] += 1
            if not y: N[i] += 1
            if x < .98 * y: D[i] += 1; C[i] += b[i][1] / tb * (1 - x / y)   # how much of the portfolio was sold
            if x: H[i] += 1; W[i] += a[i][1] / tot
        z = [(v, r(i, t + 1)) for i, (_, v) in a.items()]; z = [(v, q) for v, q in z if q is not None]
        if z: port.append(sum(v * q for v, q in z) / sum(v for v, _ in z))
    def top(key, m=20):
        L = [i for i in sorted(sorted(set(U) | set(D) | set(H)), key=key) if r(i, t + 1) is not None][:m]
        return st.mean(r(i, t + 1) for i in L)
    out['bought'].append(top(lambda i: (-(U[i] - D[i]), -W[i]))); out['sold'].append(top(lambda i: (U[i] - D[i], -C[i]))); out['held'].append(top(lambda i: (-H[i], -W[i])))
    # Many stocks tie on "bought (or sold) by N investors". How much does the choice between them matter? Try 1,000 choices.
    R_ = {i: r(i, t + 1) for i in sorted(set(U) | set(D) | set(H))}; R_ = {i: v for i, v in R_.items() if v is not None}
    for box, sg in ((zb, -1), (zs, 1)):
        g = defaultdict(list)
        for i, v in R_.items(): g[sg * (U[i] - D[i])].append(v)
        sure, tie = [], []
        for k in sorted(g):
            if len(sure) + len(g[k]) <= 20: sure += g[k]
            else: tie = g[k]; break
        for j in range(ZN): box[j] *= 1 + (sum(sure) + sum(zr.sample(tie, 20 - len(sure)))) / 20
    out['conv'].append(top(lambda i: -W[i])); out['copy'].append(st.mean(port)); out['spy'].append(r(SPY, t + 1)); qs.append(Q[t + 1])
res = {'from': qs[0], 'to': Q[-1], 'quarters': len(qs)}
for k, L in out.items():
    z = 1
    for x in L: z *= 1 + x
    res[k] = dict(total=round((z - 1) * 100, 1), avg=round(st.mean(L) * 100, 2), beat=sum(x > y for x, y in zip(L, out['spy'])))
    d = [x - y for x, y in zip(L, out['spy'])]
    print(k, res[k], 'edge per quarter %.2f' % (st.mean(d) * 100), 't=%.2f' % (st.mean(d) / (st.stdev(d) / len(d) ** .5) if k != 'spy' else 0))
spz = 1 + res['spy']['total'] / 100
for box, k in ((zs, 'sold'), (zb, 'bought')):
    q = sorted(box); res[k + '_range'] = [round((q[int(ZN * f)] - 1) * 100, 1) for f in (.05, .5, .95)]; res[k + '_wins'] = sum(x > spz for x in q); print(k, 'ties at random, 5%/half/95%:', res[k + '_range'], 'beats the index in', res[k + '_wins'], 'of', ZN)
# what each famous fund's own list did over the last 5 and 3 years, against the S&P 500
def chain(k, m):
    z = 1
    for x in s['R'][k][n - 1 - m:]:
        if x is None: return None
        z *= 1 + x
    return z - 1
for m, nm in ((20, 'y5'), (12, 'y3'), (4, 'y1')):
    sp = P[-1][SPY] / P[-1 - m][SPY] - 1; L = [chain(k, m) for k in s['FAM'] if k in A]; L = [x for x in L if x is not None]
    res['own_' + nm] = dict(spy=round(sp * 100, 1), beat=sum(x > sp for x in L), of=len(L), median=round(st.median(L) * 100, 1)); print(nm, res['own_' + nm])
json.dump(res, open(sys.argv[2] + '/test.json', 'w')); print(res['from'], res['to'], res['quarters'])
