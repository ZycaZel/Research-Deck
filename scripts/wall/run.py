"""Rebuilds data/wall/ (reports/wall.html, "The Wall Street 100") when the SEC posts a newer Form 13F bulk file, about every three months.
Usage: python3 scripts/wall/run.py [work dir] [--force]      Needs about 3 GB of disk and 8 GB of memory; run from the repo root.
Files already in the work dir are used again. The old data stays in place if the new data looks wrong."""
import glob, json, os, re, shutil, subprocess, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
HERE = os.path.dirname(os.path.abspath(__file__)); UA = os.environ.get('SEC_UA') or 'ResearchDesk-filing-reader/1.0 (research@example.org)'
arg = [a for a in sys.argv[1:] if not a.startswith('--')]; W = arg[0] if arg else '/tmp/wall'; LIVE = 'data/wall'
PAGE = 'https://www.sec.gov/data-research/sec-markets-data/form-13f-data-sets'; KEEP = 21   # 21 quarter ends = five years
MON = dict(jan=1, feb=2, mar=3, apr=4, may=5, jun=6, jul=7, aug=8, sep=9, oct=10, nov=11, dec=12)

def get(url, out=None):
    for i in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=120) as r:
                if not out: return r.read().decode('utf8', 'ignore')
                with open(out + '.part', 'wb') as f: shutil.copyfileobj(r, f, 1 << 20)
                os.replace(out + '.part', out); return out
        except Exception as e:
            print('retry', url.split('/')[-1], e, flush=True); time.sleep(5 * (i + 1))
    raise SystemExit('could not download ' + url)
def key(name):   # both naming styles: 2023q4_form13f.zip and 01sep2026-30nov2026_form13f.zip
    m = re.match(r'(\d{4})q(\d)_', name)
    if m: return int(m[1]), int(m[2]) * 3 - 2
    m = re.match(r'\d\d([a-z]{3})(\d{4})-', name)
    return (int(m[2]), MON[m[1]]) if m else None
def sh(*a): subprocess.run([sys.executable, *map(str, a)], check=True)
def many(jobs, n):
    with ThreadPoolExecutor(n) as x: list(x.map(lambda j: sh(*j), jobs))

z = {u.split('/')[-1]: 'https://www.sec.gov' + u for u in re.findall(r'href="(/files/[^"]*form13f\.zip)"', get(PAGE))}
L = sorted((f for f in z if key(f)), key=key)[-KEEP:]
if len(L) < KEEP: raise SystemExit(f'only {len(L)} files on the SEC page; it may have changed')
try: have = json.load(open(LIVE + '/source.json'))['file']
except Exception: have = ''
if L[-1] == have and '--force' not in sys.argv: print('No newer 13F file than', have); raise SystemExit(0)
print('New 13F file:', L[-1], '(had', have or 'none', ')', flush=True)
for d in ('zip', 'pk', 'lk', 'out', 'cache'): os.makedirs(f'{W}/{d}', exist_ok=True)
for f in L:   # one at a time, the SEC asks for gentle use
    if not os.path.exists(f'{W}/zip/{f}'): get(z[f], f'{W}/zip/{f}')
many([(HERE + '/parse.py', f'{W}/zip/{f}', f'{W}/pk/{f[:-4]}.pkl', *([f'{W}/zip/{L[i + 1]}'] if i + 1 < len(L) else [])) for i, f in enumerate(L) if not os.path.exists(f'{W}/pk/{f[:-4]}.pkl')], 4)
want = {f[:-4] + '.pkl' for f in L}
for p in glob.glob(f'{W}/pk/*.pkl'):
    if os.path.basename(p) not in want: os.remove(p)
for p in glob.glob(f'{W}/lk/*.pkl') + glob.glob(f'{W}/out/*.json'): os.remove(p)
many([(HERE + '/link.py', f'{W}/pk/{a[:-4]}.pkl', f'{W}/pk/{b[:-4]}.pkl', f'{W}/lk/{b[:-4]}.pkl') for a, b in zip(L, L[1:])], 3)
sh(HERE + '/build.py', f'{W}/pk', f'{W}/lk', f'{W}/out', f'{W}/cache'); sh(HERE + '/test_copy.py', f'{W}/cache', f'{W}/out')

I = json.load(open(f'{W}/out/index.json')); old = json.load(open(LIVE + '/index.json')) if os.path.exists(LIVE + '/index.json') else {'asof': ''}
famous = sum(bool(c['f']) for c in I['funds']); big = sum(bool(c['b']) for c in I['funds']); stocks = len(json.load(open(f'{W}/out/stocks.json')))
print(I['asof'], 'famous', famous, 'biggest', big, 'stocks', stocks)
if I['asof'] < old['asof'] or famous < 85 or big < 100 or stocks < 1500 or len(I['quarters']) != KEEP: raise SystemExit('The new data looks wrong; kept the old one.')
json.dump({'file': L[-1], 'built': time.strftime('%Y-%m-%d')}, open(f'{W}/out/source.json', 'w'))
os.makedirs(LIVE, exist_ok=True)
for p in glob.glob(LIVE + '/*.json'): os.remove(p)
for p in glob.glob(f'{W}/out/*.json'): shutil.copy(p, LIVE)
print('data/wall updated:', len(os.listdir(LIVE)), 'files')
