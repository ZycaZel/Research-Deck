// Writes <dir>/calendar.json: this week's economic events (Forex Factory's public weekly feed: time,
// country, impact, forecast, previous), actual results for the big US releases once the Bureau of Labor
// Statistics publishes them (CPI, PPI, jobs), and the Federal Reserve's meeting dates.
// Each source is optional: if one cannot be reached, its part of the previous file is kept.
// Usage: node scripts/calendar.mjs data
import { readFile, writeFile } from 'node:fs/promises';

const dir = process.argv[2] || 'data';
const OUT = `${dir}/calendar.json`;
const UA = { 'user-agent': 'Mozilla/5.0 (research-deck calendar)' };
let prev = {};
try { prev = JSON.parse(await readFile(OUT, 'utf8')); } catch {}
const out = { asof: new Date().toISOString(), events: prev.events || [], week: prev.week || null, fomc: prev.fomc || [], actuals: prev.actuals || {}, sources: {} };

// 1. this week's events; once every one of them is over (the weekend), next week's list if the feed has it
const ffKeep = (j) => j.filter((e) => e && e.date && (e.impact === 'High' || (e.country === 'USD' && (e.impact === 'Medium' || e.impact === 'Holiday'))))
  .map((e) => ({ t: e.date, c: e.country, title: e.title, impact: e.impact, forecast: e.forecast || '', previous: e.previous || '' }));
const ffGet = async (which) => {
  const r = await fetch(`https://nfs.faireconomy.media/ff_calendar_${which}.json`, { headers: UA });
  if (!r.ok) throw new Error(which + ' HTTP ' + r.status);
  const j = await r.json();
  if (!Array.isArray(j) || !j.length) throw new Error(which + ' empty');
  const ds = j.map((e) => e.date.slice(0, 10)).sort();
  return { events: ffKeep(j), week: [ds[0], ds[ds.length - 1]] };
};
try {
  let w = await ffGet('thisweek');
  out.sources.events = 'ok';
  if (!w.events.some((e) => Date.parse(e.t) > Date.now())) {
    try { w = await ffGet('nextweek'); out.sources.events = 'ok (next week)'; } catch (e) { out.sources.events = 'ok (next week not out yet: ' + e.message + ')'; }
  }
  out.events = w.events; out.week = w.week;
} catch (e) { out.sources.events = 'kept previous (' + e.message + ')'; }

// 2. Fed meeting dates (decision on the last day, 2 pm New York)
try {
  const r = await fetch('https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm', { headers: UA });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const text = (await r.text()).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
  const M = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const list = [];
  for (const m of text.matchAll(/(\d{4}) FOMC Meetings(.*?)(?=\d{4} FOMC Meetings|Note:|$)/g)) {
    const y = +m[1];
    for (const x of m[2].matchAll(new RegExp(`(${M.join('|')})(?:/(${M.join('|')}))?\\s+(\\d{1,2})(?:-(\\d{1,2}))?(\\*)?`, 'g'))) {
      const m1 = M.indexOf(x[1]) + 1, m2 = x[2] ? M.indexOf(x[2]) + 1 : m1, d1 = +x[3], d2 = x[4] ? +x[4] : d1;
      const iso = (mm, dd) => `${y}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
      list.push({ start: iso(m1, d1), end: iso(m2, d2), sep: !!x[5] });
    }
  }
  const from = new Date(Date.now() - 200 * 864e5).toISOString().slice(0, 10);   // recent and upcoming meetings only
  if (list.length >= 6) { out.fomc = [...new Map(list.filter((x) => x.end >= from).map((x) => [x.end, x])).values()].sort((a, b) => a.end.localeCompare(b.end)); out.sources.fomc = 'ok'; }
  else throw new Error('no meetings found');
} catch (e) { out.sources.fomc = 'kept previous (' + e.message + ')'; }

// 3. actual results for the big US releases (BLS, no key: a few calls a day are allowed)
const SERIES = {
  CUSR0000SA0: 'CPI index (seasonally adjusted)', CUSR0000SA0L1E: 'core CPI index', CUUR0000SA0: 'CPI index (not adjusted, for y/y)',
  WPSFD4: 'PPI final demand', WPSFD4131: 'PPI final demand less foods and energy',
  CES0000000001: 'nonfarm payrolls (thousands)', LNS14000000: 'unemployment rate', CES0500000003: 'average hourly earnings',
};
try {
  const r = await fetch('https://api.bls.gov/publicAPI/v1/timeseries/data/', { method: 'POST', headers: { ...UA, 'content-type': 'application/json' }, body: JSON.stringify({ seriesid: Object.keys(SERIES) }) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  if (j.status !== 'REQUEST_SUCCEEDED') throw new Error(j.status + ' ' + (j.message || []).join(' '));
  const S = {};
  for (const s of j.Results.series) S[s.seriesID] = s.data.filter((d) => /^M(0[1-9]|1[0-2])$/.test(d.period)).map((d) => ({ p: `${d.year}-${d.period.slice(1)}`, v: +d.value })).sort((a, b) => a.p.localeCompare(b.p));
  const last = (id) => S[id]?.at(-1), back = (id, k) => S[id]?.at(-1 - k);
  const pct = (a, b) => (a && b && b.v ? ((a.v / b.v - 1) * 100).toFixed(1) + '%' : null);
  const A = {};
  const put = (title, id, val) => { const l = last(id); if (l && val != null) A[title] = { month: l.p, value: val }; };
  put('CPI m/m', 'CUSR0000SA0', pct(last('CUSR0000SA0'), back('CUSR0000SA0', 1)));
  put('Core CPI m/m', 'CUSR0000SA0L1E', pct(last('CUSR0000SA0L1E'), back('CUSR0000SA0L1E', 1)));
  put('CPI y/y', 'CUUR0000SA0', pct(last('CUUR0000SA0'), back('CUUR0000SA0', 12)));
  put('PPI m/m', 'WPSFD4', pct(last('WPSFD4'), back('WPSFD4', 1)));
  put('Core PPI m/m', 'WPSFD4131', pct(last('WPSFD4131'), back('WPSFD4131', 1)));
  const nfp = last('CES0000000001'), nfp0 = back('CES0000000001', 1);
  put('Non-Farm Employment Change', 'CES0000000001', nfp && nfp0 ? Math.round(nfp.v - nfp0.v) + 'K' : null);
  put('Unemployment Rate', 'LNS14000000', last('LNS14000000') ? last('LNS14000000').v.toFixed(1) + '%' : null);
  put('Average Hourly Earnings m/m', 'CES0500000003', pct(last('CES0500000003'), back('CES0500000003', 1)));
  out.actuals = A; out.sources.actuals = 'ok';
  for (const [k, v] of Object.entries(A)) console.log(`  ${k}: ${v.value} (${v.month})`);
} catch (e) { out.sources.actuals = 'kept previous (' + e.message + ')'; }

// an actual belongs to a release when its data month is the month before the release (all of these report the previous month)
const ym = (iso) => { const d = new Date(iso); const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit' }).formatToParts(d); const y = +p.find((x) => x.type === 'year').value, m = +p.find((x) => x.type === 'month').value; return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };
for (const e of out.events) {
  const a = e.c === 'USD' && out.actuals[e.title];
  if (a && a.month === ym(e.t) && Date.parse(e.t) <= Date.now()) e.actual = a.value;
}
await writeFile(OUT, JSON.stringify(out));
console.log(`calendar.json: ${out.events.length} events (${out.week?.join(' to ') || 'no week'}), ${out.fomc.length} Fed meetings, ${Object.keys(out.actuals).length} BLS actuals; ` + JSON.stringify(out.sources));
