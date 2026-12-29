"""CUSIP -> ticker. A 13F has no tickers, so: match the issuer name to the SEC's company list, then keep the match only if
Yahoo's close on the quarter's last day is within 1.5% of the price in the filings (this also picks the right share class).
Popular funds (ETFs) are listed by hand below and checked the same way."""
import json, os, re, time, urllib.request, urllib.parse, datetime as D
from concurrent.futures import ThreadPoolExecutor
UA = os.environ.get('SEC_UA') or 'ResearchDesk-filing-reader/1.0 (research@example.org)'
ETF = {l.split('|')[0]: l.split('|')[1:] for l in '''78462F103|SPY|SPDR S&P 500 ETF
464287200|IVV|iShares Core S&P 500 ETF
922908363|VOO|Vanguard S&P 500 ETF
46090E103|QQQ|Invesco QQQ (Nasdaq 100)
922908769|VTI|Vanguard Total Stock Market ETF
78463V107|GLD|SPDR Gold
921943858|VEA|Vanguard Developed Markets ETF
922908736|VUG|Vanguard Growth ETF
922908744|VTV|Vanguard Value ETF
464287804|IJR|iShares Core S&P Small-Cap ETF
464287507|IJH|iShares Core S&P Mid-Cap ETF
81369Y803|XLK|Technology Sector SPDR
464287655|IWM|iShares Russell 2000 ETF
922042858|VWO|Vanguard Emerging Markets ETF
921908844|VIG|Vanguard Dividend Appreciation ETF
464287614|IWF|iShares Russell 1000 Growth ETF
46432F842|IEFA|iShares Core MSCI EAFE ETF
922908629|VO|Vanguard Mid-Cap ETF
922908751|VB|Vanguard Small-Cap ETF
46434G103|IEMG|iShares Core Emerging Markets ETF
46137V357|RSP|Invesco S&P 500 Equal Weight ETF
464287465|EFA|iShares MSCI EAFE ETF
92204A702|VGT|Vanguard Information Technology ETF
808524797|SCHD|Schwab US Dividend Equity ETF
464287309|IVW|iShares S&P 500 Growth ETF
81369Y506|XLE|Energy Sector SPDR
921946406|VYM|Vanguard High Dividend Yield ETF
464287226|AGG|iShares Core US Bond ETF
464287598|IWD|iShares Russell 1000 Value ETF
81369Y209|XLV|Health Care Sector SPDR
464285204|IAU|iShares Gold Trust
921909768|VXUS|Vanguard Total International Stock ETF
81369Y605|XLF|Financial Sector SPDR
921937835|BND|Vanguard Total Bond Market ETF
922908611|VBR|Vanguard Small-Cap Value ETF
922908553|VNQ|Vanguard Real Estate ETF
464287408|IVE|iShares S&P 500 Value ETF
464287150|ITOT|iShares Core Total US Stock ETF
808524300|SCHG|Schwab US Large-Cap Growth ETF
808524805|SCHF|Schwab International Equity ETF
46438F101|IBIT|iShares Bitcoin Trust
922042775|VEU|Vanguard All-World ex-US ETF
464287234|EEM|iShares MSCI Emerging Markets ETF
808524201|SCHX|Schwab US Large-Cap ETF
46432F339|QUAL|iShares US Quality ETF
464288414|MUB|iShares National Muni Bond ETF
81369Y704|XLI|Industrial Sector SPDR
464287499|IWR|iShares Russell Mid-Cap ETF
92189F676|SMH|VanEck Semiconductor ETF
464287622|IWB|iShares Russell 1000 ETF
81369Y886|XLU|Utilities Sector SPDR
92206C409|VCSH|Vanguard Short-Term Corporate Bond ETF
78467Y107|MDY|SPDR S&P MidCap 400 ETF
78467X109|DIA|SPDR Dow Jones ETF
46138G649|QQQM|Invesco Nasdaq 100 ETF
46428Q109|SLV|iShares Silver Trust
46436E718|SGOV|iShares 0-3 Month Treasury ETF
808524102|SCHB|Schwab US Broad Market ETF
464287168|DVY|iShares Select Dividend ETF
46641Q332|JEPI|JPMorgan Equity Premium Income ETF
922908637|VV|Vanguard Large-Cap ETF
46434V621|DGRO|iShares Core Dividend Growth ETF
46429B697|USMV|iShares US Minimum Volatility ETF
922042742|VT|Vanguard Total World Stock ETF
92206C870|VCIT|Vanguard Intermediate Corporate Bond ETF
921937827|BSV|Vanguard Short-Term Bond ETF
464287721|IYW|iShares US Technology ETF
464288877|EFV|iShares EAFE Value ETF
78468R663|BIL|SPDR 1-3 Month T-Bill ETF
922908595|VBK|Vanguard Small-Cap Growth ETF
81369Y407|XLY|Consumer Discretionary SPDR
922908512|VOE|Vanguard Mid-Cap Value ETF
81369Y308|XLP|Consumer Staples SPDR
78464A763|SDY|SPDR S&P Dividend ETF
464287523|SOXX|iShares Semiconductor ETF
464287457|SHY|iShares 1-3 Year Treasury ETF
92189F106|GDX|VanEck Gold Miners ETF
92204A504|VHT|Vanguard Health Care ETF
46432F396|MTUM|iShares US Momentum ETF
81369Y852|XLC|Communication Services SPDR
464287440|IEF|iShares 7-10 Year Treasury ETF
922908652|VXF|Vanguard Extended Market ETF
46432F834|IXUS|iShares Core Total International ETF
464287432|TLT|iShares 20+ Year Treasury ETF
464287242|LQD|iShares Investment Grade Bond ETF
464288513|HYG|iShares High Yield Bond ETF
464287176|TIP|iShares TIPS Bond ETF
464287556|IBB|iShares Biotechnology ETF
464288760|ITA|iShares US Aerospace & Defense ETF
78464A870|XBI|SPDR S&P Biotech ETF
33734X846|CIBR|First Trust Cybersecurity ETF
81369Y100|XLB|Materials Sector SPDR
46434V613|IUSB|iShares Core Universal Bond ETF
78464A854|SPYM|SPDR Portfolio S&P 500 ETF
81369Y860|XLRE|Real Estate Sector SPDR
46434G822|EWJ|iShares MSCI Japan ETF
464287184|FXI|iShares China Large-Cap ETF
500767306|KWEB|KraneShares China Internet ETF
464286400|EWZ|iShares MSCI Brazil ETF
78464A698|KRE|SPDR S&P Regional Banking ETF
464286772|EWY|iShares MSCI South Korea ETF
92203J407|BNDX|Vanguard Total International Bond ETF
46429B267|GOVT|iShares US Treasury Bond ETF
92206C680|VONG|Vanguard Russell 1000 Growth ETF
09290C103|DYNF|iShares US Equity Factor Rotation ETF
464287671|IUSG|iShares Core S&P US Growth ETF
464287663|IUSV|iShares Core S&P US Value ETF
922907746|VTEB|Vanguard Tax-Exempt Bond ETF
464288588|MBB|iShares MBS ETF
78464A409|SPYG|SPDR S&P 500 Growth ETF
78464A508|SPYV|SPDR S&P 500 Value ETF
14020W106|CGDV|Capital Group Dividend Value ETF
46641Q837|JPST|JPMorgan Ultra-Short Income ETF
46435U853|USHY|iShares Broad High Yield Bond ETF
92206C706|VGIT|Vanguard Intermediate Treasury ETF
92206C102|VGSH|Vanguard Short-Term Treasury ETF
78463X889|SPDW|SPDR Developed World ex-US ETF
78463X509|SPEM|SPDR Emerging Markets ETF
808524771|FNDX|Schwab Fundamental US Large ETF
46434G764|EMXC|iShares Emerging Markets ex China ETF
025072604|AVEM|Avantis Emerging Markets ETF
025072877|AVUV|Avantis US Small Cap Value ETF
46654Q203|JEPQ|JPMorgan Nasdaq Equity Premium ETF
46435G425|ESGU|iShares ESG Aware MSCI USA ETF
92206C714|VONV|Vanguard Russell 1000 Value ETF
025072349|AVDE|Avantis International Equity ETF
46435G326|IDEV|iShares Core Developed Markets ETF
98149E303|GLDM|SPDR Gold MiniShares
464287481|IWP|iShares Russell Mid-Cap Growth ETF
464287630|IWN|iShares Russell 2000 Value ETF
464287648|IWO|iShares Russell 2000 Growth ETF
464287473|IWS|iShares Russell Mid-Cap Value ETF
464288885|EFG|iShares EAFE Growth ETF
808524607|SCHA|Schwab US Small-Cap ETF
808524508|SCHM|Schwab US Mid-Cap ETF
808524409|SCHV|Schwab US Large-Cap Value ETF
921910816|MGK|Vanguard Mega Cap Growth ETF
25434V708|DFAC|Dimensional US Core Equity 2 ETF
464288646|IGSB|iShares 1-5 Year Corporate Bond ETF
464287101|OEF|iShares S&P 100 ETF
464287606|IJK|iShares S&P Mid-Cap 400 Growth ETF
464287515|IGV|iShares Software ETF
464288687|PFF|iShares Preferred Stock ETF
922042874|VGK|Vanguard FTSE Europe ETF
922908538|VOT|Vanguard Mid-Cap Growth ETF
921937819|BIV|Vanguard Intermediate-Term Bond ETF
922020805|VTIP|Vanguard Short-Term TIPS ETF'''.split('\n')}
NICE = {'AMZN': 'Amazon', 'KO': 'Coca-Cola', 'MCO': "Moody's", 'MELI': 'MercadoLibre', 'UNH': 'UnitedHealth', 'TSM': 'TSMC', 'SPCX': 'SpaceX', 'BSP': 'Bending Spoons', 'META': 'Meta', 'AMD': 'AMD', 'TMO': 'Thermo Fisher',
        'IBM': 'IBM', 'JPM': 'JPMorgan Chase', 'MCD': "McDonald's", 'WMT': 'Walmart', 'PG': 'Procter & Gamble', 'JNJ': 'Johnson & Johnson', 'XOM': 'Exxon Mobil', 'LLY': 'Eli Lilly', 'GEV': 'GE Vernova', 'ASML': 'ASML', 'SAP': 'SAP',
        'QCOM': 'Qualcomm', 'CMG': 'Chipotle', 'PYPL': 'PayPal', 'TMUS': 'T-Mobile US', 'T': 'AT&T', 'SPGI': 'S&P Global', 'MSCI': 'MSCI', 'CRWD': 'CrowdStrike', 'TTD': 'The Trade Desk', 'KKR': 'KKR', 'CRWV': 'CoreWeave'}
HAND = {l.split('|')[0]: l.split('|')[1:] for l in '''80004C200|SNDK|Sandisk
808513105|SCHW|Charles Schwab
254687106|DIS|Walt Disney
872540109|TJX|TJX Companies
G0593M107|AZN|AstraZeneca
548661107|LOW|Lowe's
064058100|BNY|Bank of New York Mellon
891160509|TD|Toronto-Dominion Bank
969457100|WMB|Williams Companies
136385101|CNQ|Canadian Natural Resources
828806109|SPG|Simon Property
934423104|WBD|Warner Bros. Discovery
67103H107|ORLY|O'Reilly Automotive
363576109|AJG|Arthur J. Gallagher
911312106|UPS|UPS
22052L104|CTVA|Corteva
655844108|NSC|Norfolk Southern
G25508105|CRH|CRH
929740108|WAB|Wabtec
06849F108|B|Barrick Mining
23331A109|DHI|D.R. Horton
345370860|F|Ford
49177J102|KVUE|Kenvue
46284V101|IRM|Iron Mountain
030420103|AWK|American Water Works
12503M108|CBOE|Cboe Global Markets
955306105|WST|West Pharmaceutical
745867101|PHM|PulteGroup
518439104|EL|Estee Lauder
G2004J103|CCL|Carnival
37940X102|GPN|Global Payments
110448107|BTI|British American Tobacco
31620M106|FIS|Fidelity National Information
297178105|ESS|Essex Property
159864107|CRL|Charles River Laboratories
82982T106|SITM|SiTime
445658107|JBHT|J.B. Hunt
77543R102|ROKU|Roku
74736K101|QRVO|Qorvo
369604301|GE|GE Aerospace
37045V100|GM|General Motors'''.split('\n')}
ABB = {'HLDGS': 'HOLDINGS', 'HLDG': 'HOLDING', 'HLDNG': 'HOLDING', 'INTL': 'INTERNATIONAL', 'INTERNATNAL': 'INTERNATIONAL', 'TECHNOLOGIE': 'TECHNOLOGIES', 'TECHN': 'TECHNOLOGIES', 'TECH': 'TECHNOLOGIES', 'TECHNOLOGY': 'TECHNOLOGIES', 'CMNTYS': 'COMMUNITIES', 'FINL': 'FINANCIAL', 'PHARMACEUTICA': 'PHARMACEUTICALS', 'PHARMACEUTICAL': 'PHARMACEUTICALS', 'PHARMA': 'PHARMACEUTICALS', 'MATLS': 'MATERIALS', 'INSTRS': 'INSTRUMENTS', 'INDS': 'INDUSTRIES', 'SVCS': 'SERVICES', 'SVC': 'SERVICE', 'SYS': 'SYSTEMS', 'GRP': 'GROUP', 'MGMT': 'MANAGEMENT', 'MACHS': 'MACHINES', 'PETE': 'PETROLEUM', 'NATL': 'NATIONAL', 'AMER': 'AMERICA', 'PAC': 'PACIFIC', 'RES': 'RESOURCES', 'MTRS': 'MOTORS', 'LABS': 'LABORATORIES', 'ELEC': 'ELECTRIC', 'PWR': 'POWER', 'PPTYS': 'PROPERTIES', 'PRODS': 'PRODUCTS', 'CHEMS': 'CHEMICALS', 'COMMUNICATIO': 'COMMUNICATIONS', 'BANCORPORATION': 'BANCORP', 'HEALTHCAR': 'HEALTHCARE', 'MANUFAC': 'MANUFACTURING', 'MFG': 'MANUFACTURING', 'ENTMT': 'ENTERTAINMENT', 'RLTY': 'REALTY', 'TR': 'TRUST', 'BK': 'BANK', 'GEN': 'GENERAL', 'STL': 'STEEL', 'AIRLS': 'AIRLINES', 'LTG': 'LIGHTING', 'WKS': 'WORKS', 'RY': 'RAILWAY', 'CDA': 'CANADA', 'ENERGIES': 'ENERGY', 'THERAPEUTIC': 'THERAPEUTICS', 'EXPLORATI': 'EXPLORATION', 'CTLS': 'CONTROLS', 'SEMICONDUCTO': 'SEMICONDUCTOR', 'SEMICONDUCTORS': 'SEMICONDUCTOR', 'MNG': 'MINING', 'CTZNS': 'CITIZENS', 'CTRS': 'CENTERS', 'MKTS': 'MARKETS', 'ELECTRS': 'ELECTRONICS', 'INVS': 'INVESTORS', 'INVESTORS': 'INVESTORS', 'PPTY': 'PROPERTY', 'RESH': 'RESEARCH', 'TRANSN': 'TRANSPORTATION', 'HLTH': 'HEALTH', 'INDL': 'INDUSTRIAL', 'WHSL': 'WHOLESALE', 'APT': 'APARTMENT', 'INVT': 'INVESTMENT', 'ASSOC': 'ASSOCIATES', 'MANAGMT': 'MANAGEMENT', 'INVTS': 'INVESTMENTS', 'FGHT': 'FREIGHT', 'IND': 'INDUSTRIES', 'ENMT': 'ENTERTAINMENT', 'BANCSHARES': 'BANCSHARES', 'SOUTHN': 'SOUTHERN', 'EXPL': 'EXPLORATION', 'PLTFMS': 'PLATFORMS', 'LEARNIN': 'LEARNING', 'DIAGNO': 'DIAGNOSTICS'}
DROP = set('CORP CORPORATION INC INCORPORATED CO COS COMPANY LTD LIMITED PLC SA NV AG SE LP LLC THE NEW DEL OF AND COM CL A B C CLASS SHS ADR ADS SPONSORED HOLDINGS HOLDING GROUP N V S P L DE MD PA NY FI CN ORD REIT TRUST'.split())
def norm(s, soft=False):
    s = re.sub(r'/[A-Z ]+/?$', '', s.upper()).replace("'", '').replace('.COM', ' ').replace('.', '')
    w = [ABB.get(x, x) for x in re.sub(r'[^A-Z0-9 ]', ' ', s).split()]
    return ' '.join(x for x in w if x not in DROP) or ' '.join(w)
def get(url, head=None):
    for t in range(4):
        try: return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': head or UA}), timeout=30).read()
        except Exception: time.sleep(1 + 2 * t)
    return None
KEEP = set('AI AMD ASML AT&T BHP BP CBRE CF CGI CME CNH CSX CVS DHT DTE EOG EQT FMC GE GXO HCA HP HSBC IBM IDEXX ING ITT KBR KKR KLA LKQ LVMH MGM MP MSC MSCI NCR NIO NRG NVR NXP ONEOK PDD PG&E PNC PPG PPL PTC PVH QXO RH RTX SBA SEI SK SLM SM SAP TC TD TE TJX TKO TPG UBS UGI US USA UWM VF VICI WEC WEX XPO YPF ZTO ETF II III IV'.split())
def pretty(s):
    s = re.sub(r'\s+(DEL|NEW|MD|N Y)$', '', re.sub(r'/[A-Z ]+/?$', '', s.strip())); out = []
    for w in s.split():
        b = w.strip('.,'); up = b.upper() in KEEP or (len(b) <= 3 and not re.search('[AEIOUY]', b.upper()) and b.upper() not in ('LTD', 'SVC', 'TR', 'MTR'))
        out.append(w.upper() if up else (w if not w.isupper() and not w.islower() else w[:1].upper() + w[1:].lower()))
    s = re.sub(r'(?<=\w )(Of|And|The|For|In|De)(?= \w)', lambda m: m[1].lower(), ' '.join(out))
    return re.sub(r'\b(Inc|Corp|Ltd|Co)\b\.?$', '', re.sub(r',?\s+(Inc|Corp|Corporation|Ltd|Limited|Co|Company|Plc|N\.?V\.?|S\.?A\.?|Holdings|Hldgs)\.?$', '', s, flags=re.I)).strip(' ,&') or s

def official(asof, cache):
    # The SEC's failed-delivery files (twice a month) pair every traded CUSIP with its ticker: {cusip: [tickers, newest first]}
    import io, zipfile
    f = f'{cache}/cusip-{asof}.json'
    if os.path.exists(f): return json.load(open(f))
    L = re.findall(r'href="([^"]*cnsfails(\d{6}[ab])[^"]*\.zip)"', get('https://www.sec.gov/data-research/sec-markets-data/fails-deliver-data').decode('utf8', 'ignore')); o = {}
    for u, d in sorted(set(L), key=lambda x: x[1], reverse=True):
        if d < asof[:7].replace('-', ''): break
        z = zipfile.ZipFile(io.BytesIO(urllib.request.urlopen(urllib.request.Request('https://www.sec.gov' + u, headers={'User-Agent': UA}), timeout=120).read()))
        for r in z.read(z.namelist()[0]).decode('latin1').split('\n')[1:]:
            r = r.split('|')
            if len(r) > 4 and re.fullmatch(r'[A-Z]{1,5}', r[2]) and r[2] not in o.setdefault(r[1], []): o[r[1]].append(r[2])
    if o: json.dump(o, open(f, 'w'))
    return o
def tickers(ids, name, cls, price, asof, cache):
    ct = json.loads(get('https://www.sec.gov/files/company_tickers.json')).values(); by = {}; byc = {}; title = {}
    for r in ct: by.setdefault(norm(r['title']), []).append(r['cik_str']); byc.setdefault(r['cik_str'], []).append(r['ticker']); title[r['cik_str']] = r['title']
    try: known = json.load(open('data/cusip-map.json'))['map']
    except Exception: known = {}
    try: sec = official(asof, cache)
    except Exception as e: print('no CUSIP list:', e); sec = {}
    tt = {r['ticker']: r['title'] for r in ct}; keys = sorted(by); cand = {}; alone = {}; bag = {}; exact = set()
    for k, c in by.items(): bag.setdefault(' '.join(sorted(k.split())), []).extend(c)
    import bisect
    for i in ids:
        if i in ETF or i in HAND: cand[i] = [tuple(ETF.get(i) or HAND[i])]; continue
        k = norm(name[i]); L = list(by.get(k, []) or bag.get(' '.join(sorted(k.split())), []))   # second try: same words in another order ("DISNEY WALT")
        if L: exact.add(i)
        if not L and len(k) >= 6:   # names are cut off in filings: accept a single company whose name starts the same way
            j = bisect.bisect_left(keys, k); near = {c for x in keys[j:j + 6] if x.startswith(k) for c in by[x]}
            if len(near) == 1: L = list(near)
            elif not near:
                q = k
                while ' ' in q and not L:
                    q = q.rsplit(' ', 1)[0]
                    if len(q) >= 7 and q in by and len(by[q]) == 1: L = by[q]
        c = [(t, title[x]) for x in dict.fromkeys(L) for t in byc[x]]
        if i in known: c.insert(0, (known[i], next((title[r['cik_str']] for r in ct if r['ticker'] == known[i]), name[i])))
        alone[i] = c[0] if len(c) == 1 and i in exact else None
        for t in sec.get(i, []):
            for x in [t] + ([t[:-1] + '-' + t[-1]] if len(t) > 2 and t[-1] in 'ABCK' else []):
                if x not in [y for y, _ in c]: c.append((x, tt.get(x, '')))
        if c: cand[i] = c[:12]
    need = sorted({t for c in cand.values() for t, _ in c}); f = f'{cache}/px-{asof}.json'
    try: px = json.load(open(f))
    except Exception: px = {}
    miss = [t for t in need if t not in px]; end = D.datetime.fromisoformat(asof + 'T23:59:00+00:00').timestamp()
    def spark(b):
        r = get('https://query1.finance.yahoo.com/v8/finance/spark?symbols=' + urllib.parse.quote(','.join(b)) + '&range=6mo&interval=1d', 'Mozilla/5.0'); o = {t: None for t in b}
        try:
            for t, d in json.loads(r).items():
                z = [c for s, c in zip(d.get('timestamp') or [], d.get('close') or []) if c and s <= end]
                if z: o[t] = z[-1]
        except Exception: return {}
        return o
    with ThreadPoolExecutor(4) as P:
        for o in P.map(spark, [miss[i:i + 20] for i in range(0, len(miss), 20)]): px.update(o)
    json.dump(px, open(f, 'w'))
    TK, NM = {}, {}; full = lambda i: pretty(name[i]) + ((' (' + cls[i].title() + ')') if re.search(r'\b(TR|TRUST|FDS?|FUNDS?|ETFS?)\b', name[i]) and i not in ETF else '')
    for i in ids:
        p = price.get(i, (None,))[0]; best = None
        for t, ti in cand.get(i, []):
            y = px.get(t)
            if p and y:
                e = abs(y / p - 1)
                if e < .015 and (best is None or e < best[0] - .0005): best = (e, t, ti)
                r = p / y   # a split after the quarter ended: Yahoo's old prices are already divided by it
                if best is None and r > 1.4 and min(abs(r / f - 1) for f in (1.5, 2, 3, 4, 5, 6, 7, 8, 10, 15, 20, 25, 30, 50)) < .012: best = (.5, t, ti)
        c = cand.get(i, [])
        if not best and c and (i in ETF or i in HAND or (alone.get(i) and all(px.get(t) is None for t, _ in c))): best = (1, *(alone.get(i) or c[0]))   # bought out or renamed since: no price to compare with
        if best: TK[i] = best[1]; NM[i] = best[2] if i in ETF or i in HAND else NICE.get(best[1]) or (pretty(best[2]) if best[2] else full(i))
        else: NM[i] = full(i)
    used = {}   # two securities can't share one ticker: keep the one most funds hold (the other is usually a mistyped code)
    for i, t in list(TK.items()):
        e = -price[i][1]
        if t in used and used[t][0] <= e: del TK[i]
        else:
            if t in used: del TK[used[t][1]]
            used[t] = (e, i)
    return TK, NM
