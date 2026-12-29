"""Trades with exact dates for the funds on The Wall Street 100 -> data/dated.json (all) and data/dated-latest.json (newest, for the Smart money radar).
Two kinds of SEC reports carry a date: Form 4 (who owns more than 10% of a company, or sits on its board, reports each trade within two business days)
and Schedule 13D/13G (owning more than 5%). Everything else on the page comes from quarterly lists, which have no trade dates.
Usage: python3 scripts/wall/dated.py            daily: only reports filed since the last run
       python3 scripts/wall/dated.py --full     everything since START (about 15 minutes; also reads the SEC's quarterly Form 4 files)"""
import csv, datetime as D, html, io, json, os, re, statistics, sys, threading, time, urllib.request, zipfile
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from funds import ALSO, BEFORE, FAMILY
START, STAKES = '2025-01-01', '2026-01-01'
OUT, LATEST, FULL = 'data/dated.json', 'data/dated-latest.json', '--full' in sys.argv
CACHE = next((a.split('=')[1] for a in sys.argv if a.startswith('--cache=')), '')
UA = os.environ.get('SEC_UA') or 'ResearchDesk-filing-reader/1.0 (research@example.org)'
SEC = 'https://www.sec.gov'; lock, last, errors = threading.Lock(), [0], []

def get(url, raw=False):
    for i in range(3):
        with lock:
            time.sleep(max(0, last[0] + .14 - time.time())); last[0] = time.time()   # about 7 a second; the SEC allows 10
        try:
            b = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=40).read()
            return b if raw else b.decode('utf8', 'ignore')
        except Exception as e: err = e; time.sleep(2 * (i + 1))
    errors.append(f'{url} {err}'); return b'' if raw else ''
def many(f, L):
    with ThreadPoolExecutor(8) as x: return list(x.map(f, L))
def num(x):
    try: return float(str(x).replace(',', ''))
    except ValueError: return 0.0
def tag(s, k): m = re.search(rf'<{k}(?: [^>]*)?>\s*(?:<value>)?\s*([^<]*)', s); return m[1].strip() if m else ''
def iso(s):
    s = s.strip()
    for f in ('%Y-%m-%d', '%d-%b-%Y', '%m/%d/%Y'):
        try: return D.datetime.strptime(s[:11] if f == '%d-%b-%Y' else s[:10], f).strftime('%Y-%m-%d')
        except ValueError: pass
    return ''
plain = lambda t: not re.search(r'(?i)prefer|note|warrant|debt|debenture|bond|option|munifund|promissory|right|mandatory', t)   # common stock only

I = json.load(open('data/wall/index.json')); OWN = {}
for f in I['funds']:
    for c in [f['id'], *BEFORE.get(f['id'], []), *FAMILY.get(f['id'], [])]: OWN[c] = (f['id'], '')
    for c in ALSO.get(f['id'], []): OWN[c] = (f['id'], 'also')
FAM = {f['id'] for f in I['funds'] if f['f']}
TICK, NAME = defaultdict(list), {}   # today's ticker and company name (filings keep the old ones after a merger)
for r in json.loads(get(SEC + '/files/company_tickers.json') or '{}').values(): TICK[int(r['cik_str'])].append(r['ticker']); NAME[int(r['cik_str'])] = r['title']
WHO = {f['id']: f['who'] for f in I['funds']}; low = lambda t: set(re.findall(r'[a-z]+', t.lower()))
def ticker(cik, given):
    g = re.split(r'[,;/ ]', given.upper().strip())[0].replace('.', '-')
    if g in TICK[cik]: return g
    if TICK[cik]: return TICK[cik][0]
    return g if re.fullmatch(r'[A-Z]{1,5}(-[A-Z])?', g) and g not in ('NONE', 'NA') else ''

old = {} if FULL or not os.path.exists(OUT) else json.load(open(OUT))
since = (D.date.fromisoformat(old['asof']) - D.timedelta(5)).isoformat() if old else START
iss = {int(k): [TICK[int(k)][0] if TICK[int(k)] and v[0] not in TICK[int(k)] else v[0], NAME.get(int(k), v[1])] for k, v in old.get('iss', {}).items()}
lots, stakes = [], [list(x) for x in old.get('k', [])]     # lots: fund, issuer, date, +shares bought / -sold, price, filed, accession, by, form
for g in old.get('t', []):
    for d in g[2]: lots.append([g[0], g[1], d[0], d[1], d[2], d[3], d[4], g[3], '4'])

def lot(owners, icik, name, sym, date, code, title, shares, price, filed, acc, form):
    date, filed = iso(date), iso(filed); t = ticker(icik, sym)
    if code not in ('P', 'S') or not t or not date or date < START or not shares or not price or not plain(title): return
    iss[icik] = [t, NAME.get(icik) or html.unescape(name)]
    best = {}
    for c, who in owners:
        f, how = OWN[c]
        if f not in best or not how: best[f] = '' if not how else WHO[f] if WHO[f] and low(WHO[f]) <= low(who) else html.unescape(who)
    for f, by in best.items():
        if f != icik: lots.append([f, icik, date, shares if code == 'P' else -shares, price, filed, acc, by, form])

if FULL:   # the SEC's quarterly files hold every Form 4 of the quarter
    csv.field_size_limit(10 ** 8)
    zs = re.findall(r'href="(/files/[^"]*/(\d{4})q(\d)_form345\.zip)"', get(SEC + '/data-research/sec-markets-data/insider-transactions-data-sets'))
    zs = sorted((z for z in zs if z[1] >= START[:4]), key=lambda z: z[1:]); y, q = int(zs[-1][1]), int(zs[-1][2]); since = f'{y + q // 4}-{q % 4 * 3 + 1:02d}-01'
    for u, *_ in zs:
        p = f'{CACHE}/{u.split("/")[-1]}'; b = open(p, 'rb').read() if CACHE and os.path.exists(p) else get(SEC + u, True)
        z = zipfile.ZipFile(io.BytesIO(b)); rows = lambda n: csv.DictReader(io.TextIOWrapper(z.open(n), encoding='utf8', errors='replace'), delimiter='\t', quoting=csv.QUOTE_NONE)
        own = defaultdict(list)
        for r in rows('REPORTINGOWNER.tsv'):
            if int(r['RPTOWNERCIK']) in OWN: own[r['ACCESSION_NUMBER']].append((int(r['RPTOWNERCIK']), r['RPTOWNERNAME']))
        sub = {r['ACCESSION_NUMBER']: r for r in rows('SUBMISSION.tsv') if r['ACCESSION_NUMBER'] in own}
        for r in rows('NONDERIV_TRANS.tsv'):
            a = r['ACCESSION_NUMBER']
            if a in own: s = sub[a]; lot(own[a], int(s['ISSUERCIK']), s['ISSUERNAME'], s['ISSUERTRADINGSYMBOL'], r['TRANS_DATE'], r['TRANS_CODE'], r['SECURITY_TITLE'], num(r['TRANS_SHARES']), num(r['TRANS_PRICEPERSHARE']), s['FILING_DATE'], a, s['DOCUMENT_TYPE'])
        print(u.split('/')[-1], len(lots), flush=True)

seen = {x[6] for x in lots} | set(old.get('r', []))   # Form 4s already counted
def feed(a):
    c, t, lo = a; p = f'{CACHE}/feed-{c}-{t[:4]}.xml'; s = open(p).read() if CACHE and os.path.exists(p) else get(f'{SEC}/cgi-bin/browse-edgar?action=getcompany&CIK={c}&type={t}&owner={"only" if t == "4" else "include"}&count=100&output=atom')
    if '<feed' not in s: errors.append(f'feed {c} {t}')
    elif CACHE: open(p, 'w').write(s)
    L = [(tag(e, 'filing-date'), tag(e, 'filing-type'), tag(e, 'filing-href')) for e in re.findall(r'(?s)<entry>.*?</entry>', s) if '<filing-date>' in e]
    return [(c, d, y, u) for d, y, u in L if d >= lo]
hi = STAKES if FULL else since; K = {}
for L in many(feed, [(c, t, lo) for c in OWN for t, lo in (('4', since), ('SCHEDULE%2013', hi))]):
    for c, d, y, u in L:
        a = re.search(r'\d{10}-\d\d-\d{6}', u)[0]
        if y in ('4', '4/A') or y.startswith('SCHEDULE 13D') or (y.startswith('SCHEDULE 13G') and OWN[c][0] in FAM): K.setdefault(a, [d, y, u, set()])[3].add(c)
print('reports to read:', len(K), 'since', since, flush=True)
def doc(a):
    p = f'{CACHE}/{a}.txt'
    if CACHE and os.path.exists(p): return a, open(p, errors='ignore').read()
    d, y, u, _ = K[a]; s = get(u.replace('-index.htm', '.txt') if y.startswith('4') else u.rsplit('/', 1)[0] + '/primary_doc.xml')
    if CACHE and s: open(p, 'w').write(s)
    return a, s
for a, s in many(doc, sorted(K)):
    d, y, u, cs = K[a]
    if y.startswith('4'):
        own = [(int(tag(o, 'rptOwnerCik') or 0), tag(o, 'rptOwnerName')) for o in re.findall(r'(?s)<reportingOwner>.*?</reportingOwner>', s)]; own = [o for o in own if o[0] in OWN]
        if own and a not in seen:
            for t in re.findall(r'(?s)<nonDerivativeTransaction>.*?</nonDerivativeTransaction>', s):
                lot(own, int(tag(s, 'issuerCik')), tag(s, 'issuerName'), tag(s, 'issuerTradingSymbol'), tag(t, 'transactionDate'), tag(t, 'transactionCode'), tag(t, 'securityTitle'), num(tag(t, 'transactionShares')), num(tag(t, 'transactionPricePerShare')), d, a, y)
    else:
        i = int(num(tag(s, 'issuerCIK') or tag(s, 'issuerCik'))); t = ticker(i, ''); ev = iso(tag(s, 'dateOfEvent') or tag(s, 'eventDateRequiresFilingThisStatement'))
        pc = [num(x) for x in re.findall(r'<(?:percentOfClass|classPercent)>([^<]*)', s)]
        cl = tag(s, 'securitiesClassTitle')   # percent of one share class; preferred shares and debt say nothing about owning the company
        if not (t and ev and pc and max(pc) <= 100 and (plain(cl) or re.search('(?i)common|ordinary|subordinate', cl))): continue
        for f in {OWN[c][0] for c in cs} - {i}:
            iss.setdefault(i, [t, NAME.get(i) or html.unescape(tag(s, 'issuerName'))])
            if not any(k[0] == f and k[7] == a for k in stakes): stakes.append([f, i, ev, d, y.replace('SCHEDULE ', ''), round(max(pc), 1), None, a])

# typing slips in the filings: a price a thousand times too high is a missing decimal point; other impossible prices are left out
G = defaultdict(list)
for x in lots: G[x[1], x[2]].append(x[4])
ok = []
for x in lots:
    m = statistics.median(G[x[1], x[2]])
    if m and 900 < x[4] / m < 1100: x[4] = round(x[4] / 1000, 4)
    if x[4] < 20000 and .4 < x[4] / m < 2.5 or iss[x[1]][0].startswith('BRK'): ok.append(x)
print('left out for impossible prices:', len(lots) - len(ok))
# the same trades often appear in two reports (one per related company) or again in a corrected report (4/A): count them once
R = defaultdict(lambda: defaultdict(list))
for x in ok: R[x[0], x[1], x[2], x[3] > 0][x[6]].append(x)
day = defaultdict(list)
for (f, i, d, buy), A in R.items():
    if any(L[0][8] == '4/A' for L in A.values()): L = [max((l for l in A.values() if l[0][8] == '4/A'), key=lambda l: l[0][5])]
    else:
        L, sig = [], set()
        for l in sorted(A.values(), key=lambda l: l[0][5]):
            k = tuple(sorted((round(x[3]), round(x[4], 2)) for x in l))
            if k not in sig: sig.add(k); L.append(l)
    L = [x for l in L for x in l]; n = sum(x[3] for x in L)
    day[f, i, buy, min((x[7] for x in L), key=len)].append([d, round(n), round(sum(x[3] * x[4] for x in L) / n, 4), max(x[5] for x in L), max(L, key=lambda x: x[5])[6]])
T = []   # one line per run of days: gaps of a week at most, and a month in all
for (f, i, buy, by), L in day.items():
    cur = []
    for d in sorted(L):
        dt = D.date.fromisoformat(d[0])
        if cur and ((dt - D.date.fromisoformat(cur[-1][0])).days > 7 or (dt - D.date.fromisoformat(cur[0][0])).days > 31): T.append([f, i, cur, by]); cur = []
        cur.append(d)
    T.append([f, i, cur, by])
T = [g for g in T if g[0] in {f['id'] for f in I['funds']}]
T.sort(key=lambda g: (g[2][-1][0], g[2][-1][3], abs(sum(d[1] * d[2] for d in g[2]))), reverse=True)
stakes = [k for k in stakes if k[0] in {f['id'] for f in I['funds']}]; prev = {}; qend = lambda d: d[5:] in ('03-31', '06-30', '09-30', '12-31')
for k in sorted(stakes, key=lambda k: (k[3], k[7])): k[6] = prev.get((k[0], k[1]), k[6]); prev[k[0], k[1]] = k[5]
stakes.sort(key=lambda k: (k[2], k[3]), reverse=True)
today = time.strftime('%Y-%m-%d'); near = (D.date.today() - D.timedelta(14)).isoformat()
read = sorted(set(old.get('r', [])) & set(K) | {a for a, k in K.items() if k[1].startswith('4') and k[0] >= near})   # so tomorrow's run does not count them twice
used = {g[1] for g in T} | {k[1] for k in stakes}
if errors: print(len(errors), 'requests failed:', *errors[:5], sep='\n  ')
if len(errors) > 20 or old and len(T) < .95 * len(old['t']): raise SystemExit('Too many failures, or data went missing; kept the old files.')
json.dump({'asof': today if not errors else old.get('asof', today), 'from': START, 'iss': {str(i): iss[i] for i in sorted(used)}, 't': T, 'k': stakes, 'r': read}, open(OUT, 'w'), separators=(',', ':'), ensure_ascii=False)
# newest first, for the radar: a trade of $1 million or more, or a stake that is new or moved by half a point, in the last 60 days
F = {f['id']: f for f in I['funds']}; lo = (D.date.today() - D.timedelta(60)).isoformat(); E = []
for f, i, L, by in T:
    v = sum(d[1] * d[2] for d in L)
    if L[-1][0] >= lo and abs(v) >= 1e6: E.append(dict(f=f, n=F[f]['name'], w=F[f]['who'], fam=bool(F[f]['f']), s=iss[i][0], c=iss[i][1], i=i, a=L[0][0], b=L[-1][0], k='b' if v > 0 else 's', v=round(v), sh=abs(sum(d[1] for d in L)), p=round(v / sum(d[1] for d in L), 2), d=L[-1][3], acc=L[-1][4], by=by))
C = {}   # stake changes in the same direction, a month apart at most, become one line
for f, i, ev, d, form, pc, pv, acc in sorted(stakes, key=lambda k: (k[3], k[7])):
    if ev < lo or form.startswith('13G') and qend(ev): continue
    base = dict(f=f, n=F[f]['name'], w=F[f]['who'], fam=bool(F[f]['f']), s=iss[i][0], c=iss[i][1], i=i, a=ev, b=ev, pc=pc, d=d, acc=acc, by='')
    if '/A' not in form and (pv is None or pv < 5):
        if pc >= 5: E.append({**base, 'k': 'n', 'pv': None}); C.pop((f, i), None)
        continue
    if pv is None or abs(pc - pv) < .5: continue
    c = C.get((f, i))
    if c and (pc > pv) == (c['pc'] > c['pv']) and (D.date.fromisoformat(ev) - D.date.fromisoformat(c['b'])).days <= 31: c.update(b=max(ev, c['b']), pc=pc, d=d, acc=acc)
    else: c = C[f, i] = {**base, 'pv': pv}; E.append(c)
for c in [e for e in E if 'pv' in e and e['pv'] is not None]:
    c['k'] = 'o' if c['pc'] < 5 <= c['pv'] else 'u' if c['pc'] > c['pv'] else 'd'
    near = lambda t: (D.date.fromisoformat(c['b']) - D.date.fromisoformat(t['b'])).days <= 1 and c['b'] >= t['a']
    t = next((t for t in E if t.get('k') in ('b', 's') and (t['f'], t['i']) == (c['f'], c['i']) and near(t)), None)
    if t: t.update(pc=c['pc'], pv=c['pv']); E.remove(c)   # the trade itself explains the change
E.sort(key=lambda e: (e['b'], e['d'], abs(e.get('v', 0))), reverse=True)
json.dump({'asof': today, 'from': lo, 'e': E}, open(LATEST, 'w'), separators=(',', ':'), ensure_ascii=False)
print('runs of trades', len(T), 'funds', len({g[0] for g in T}), 'stake reports', len(stakes), 'latest', len(E), 'size', os.path.getsize(OUT), os.path.getsize(LATEST))
