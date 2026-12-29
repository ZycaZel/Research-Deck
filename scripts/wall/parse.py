"""One SEC Form 13F bulk file -> pickle with every manager's holdings for that file's main quarter.
Keeps shares (SH) and options apart, fixes filers that report thousands, applies amendments.
The next bulk file is read too: lists and corrections that came in late for this quarter are in there."""
import csv, io, sys, gc, zipfile, pickle, statistics as st, datetime as D
from collections import defaultdict, Counter
csv.field_size_limit(10**9)
dt = lambda x: D.datetime.strptime(x.title(), '%d-%b-%Y').date().isoformat()

def parse(src, out, later=None):
    gc.disable()
    z = zipfile.ZipFile(src)
    def tab(n, z=z):
        m = [x for x in z.namelist() if x.endswith(n)][0]
        return csv.reader(io.TextIOWrapper(z.open(m), encoding='utf8', errors='ignore'), delimiter='\t', quoting=csv.QUOTE_NONE)
    def rows(n, z=z):
        r = tab(n, z); h = next(r)
        for x in r: yield dict(zip(h, x))
    S = {r['ACCESSION_NUMBER']: r for r in rows('SUBMISSION.tsv')}; C = {r['ACCESSION_NUMBER']: r for r in rows('COVERPAGE.tsv')}
    per = Counter(s['PERIODOFREPORT'].upper() for s in S.values()).most_common(1)[0][0]
    use = {a for a, s in S.items() if s['PERIODOFREPORT'].upper() == per and s['SUBMISSIONTYPE'].upper().startswith('13F-HR')}
    src_ = [z]
    if later:
        z2 = zipfile.ZipFile(later); L2 = {r['ACCESSION_NUMBER']: r for r in rows('SUBMISSION.tsv', z2) if r['PERIODOFREPORT'].upper() == per and r['SUBMISSIONTYPE'].upper().startswith('13F-HR') and r['ACCESSION_NUMBER'] not in S}
        S.update(L2); C.update({r['ACCESSION_NUMBER']: r for r in rows('COVERPAGE.tsv', z2) if r['ACCESSION_NUMBER'] in L2}); use |= set(L2); src_.append(z2)
    def lines():
        for zz in src_:
            r = tab('INFOTABLE.tsv', zz); h = next(r); yield h; yield from r
    r = lines(); h = next(r); I = {k: i for i, k in enumerate(h)}
    COL = ('ACCESSION_NUMBER', 'NAMEOFISSUER', 'CUSIP', 'VALUE', 'SSHPRNAMT', 'SSHPRNAMTTYPE', 'PUTCALL'); a_, n_, c_, v_, s_, y_, p_ = [I[k] for k in COL]
    t_ = I['TITLEOFCLASS']
    H = defaultdict(dict); O = defaultdict(dict); N = defaultdict(Counter); T = defaultdict(Counter)
    for x in r:
        a = x[a_]
        if a == 'ACCESSION_NUMBER': I = {k: i for i, k in enumerate(x)}; a_, n_, c_, v_, s_, y_, p_ = [I[k] for k in COL]; t_ = I['TITLEOFCLASS']; continue   # second file
        if a not in use or x[y_].upper() != 'SH': continue
        c = x[c_].strip().upper().zfill(9)
        try: v = float(x[v_] or 0); s = float(x[s_] or 0)
        except ValueError: continue
        if s <= 0: continue
        d, k = (O[a], (c, x[p_][0].upper())) if x[p_] else (H[a], c)
        g = d.get(k)
        if g: g[0] += s; g[1] += v
        else: d[k] = [s, v]
        if not x[p_]: N[c][x[n_].strip().upper()] += 1; T[c][x[t_].strip().upper()] += 1
    def prices():
        P = defaultdict(list)
        for d in H.values():
            for c, (s, v) in d.items():
                if v > 0: P[c].append(v / s)
        return P
    P = prices(); med = {c: st.median(p) for c, p in P.items()}
    # until the end of 2022 the form asked for thousands of dollars, so the usual price of a share comes out 1,000 times too low
    era = 1000 if dt(per) < '2022-12-01' else 1
    for a, d in H.items():
        q = [v / s / med[c] for c, (s, v) in d.items() if v > 0 and len(P[c]) >= 20] or [v / s / med[c] for c, (s, v) in d.items() if v > 0]
        m = st.median(q) if q else 1; k = era * (1000 if m < .02 else .001 if m > 200 else 1)
        if k != 1:
            for g in d.values(): g[1] *= k
            for g in O.get(a, {}).values(): g[1] *= k
    P = prices(); med = {c: (st.median(p), len(p)) for c, p in P.items()}
    by = defaultdict(list)
    for a in use: by[int(S[a]['CIK'])].append(a)
    M = {}
    for k, L in by.items():
        L.sort(key=lambda a: (dt(S[a]['FILING_DATE']), a)); base = {}; op = {}; acc = L[-1]
        for a in L:
            am = (C[a].get('AMENDMENTTYPE') or '').upper(); d = H.get(a, {})
            same = sum(1 for c, g in d.items() if c in base and base[c][0] == g[0])
            over = sum(c in base for c in d)
            if S[a]['SUBMISSIONTYPE'].upper() == '13F-HR/A' and 'NEW' in am and same < .3 * len(d) and not (over >= .5 * len(d) and len(d) >= .3 * len(base)):   # an "added holdings" report that repeats the old list is really a new full list
                for src_, dst in ((d, base), (O.get(a, {}), op)):
                    for c, (s, v) in src_.items(): g = dst.setdefault(c, [0, 0]); g[0] += s; g[1] += v
            elif d or not base: base = {c: list(g) for c, g in d.items()}; op = {c: list(g) for c, g in O.get(a, {}).items()}; acc = a
        tot = sum(g[1] for g in base.values())
        for c, g in base.items():   # a value more than 3x away from everyone else's price is a typing error, in the value or in the number of shares
            p, n = med.get(c, (0, 0))
            if n >= 10 and p > 0 and not (1 / 3 < g[1] / g[0] / p < 3):
                if 0 < g[1] < g[0] * p and g[0] * p > .02 * tot: g[0] = g[1] / p   # trusting the shares would create a big position nobody reported
                else: g[1] = g[0] * p
        M[k] = dict(name=C[acc]['FILINGMANAGER_NAME'].strip(), acc=acc, filed=dt(S[acc]['FILING_DATE']), h=base, o=op)
    pickle.dump(dict(period=dt(per), M=M, med=med, names={c: x.most_common(3) for c, x in N.items()}, cls={c: x.most_common(1)[0][0] for c, x in T.items()}), open(out, 'wb'), -1)
    print(dt(per), len(M), 'managers', flush=True)

if __name__ == '__main__': parse(*sys.argv[1:4])
