// Writes <dir>/chain.json for "Who depends on whom" (reports/chain.html): which Research Deck companies name
// each other in their latest annual report (10-K, 20-F or 40-F; the latest 10-Q when there is no annual report),
// and in what role: customer, supplier, competitor or partner, decided from the words in the same sentence.
// Each link keeps the sentence it came from and the filing. Filings already read are not downloaded again.
// Usage: node scripts/chain.mjs data
import { readFile, writeFile } from 'node:fs/promises';
const dir = process.argv[2] || 'data';
const UA = process.env.SEC_UA || 'ResearchDesk-filing-reader/1.0 (research@example.org)', sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url) { for (let t = 0; t < 4; t++) { try { const r = await fetch(url, { headers: { 'User-Agent': UA } }); if (r.ok) return await r.text(); if (r.status === 404) return null; } catch {} await sleep(1500 * (t + 1)); } return null; }
// how each company is written in other companies' filings (case-sensitive, whole words)
export const ALIAS = {
  AAOI: ['Applied Optoelectronics'], AAON: ['AAON'], AAPL: ['Apple Inc', 'Apple'], ABBV: ['AbbVie'], ABCL: ['AbCellera'], AEHR: ['Aehr'], AEVA: ['Aeva'], AGLT: ['Agility Robotics'],
  ALB: ['Albemarle'], AMD: ['Advanced Micro Devices', 'AMD'], AMKR: ['Amkor'], AMPX: ['Amprius'], AMTM: ['Amentum'], AMZN: ['Amazon', 'AWS'], APLD: ['Applied Digital'], APP: ['AppLovin'],
  ARM: ['Arm Holdings', 'Arm Limited'], ASTS: ['AST SpaceMobile'], ATEN: ['A10 Networks'], AVAV: ['AeroVironment'], AVGO: ['Broadcom'], AVPT: ['AvePoint'], AXTI: ['AXT Inc', 'AXT, Inc'],
  BAC: ['Bank of America'], BAH: ['Booz Allen'], BB: ['BlackBerry'], BE: ['Bloom Energy'], BFLY: ['Butterfly Network'], BLDP: ['Ballard Power', 'Ballard'], BLZE: ['Backblaze'], BMNR: ['Bitmine'],
  'BRK-B': ['Berkshire Hathaway'], BWEN: ['Broadwind'], CARR: ['Carrier Global'], CBRS: ['Cerebras'], CIFR: ['Cipher Digital', 'Cipher Mining'], COHR: ['Coherent Corp'], COST: ['Costco'],
  CRDO: ['Credo Technology', 'Credo'], CRWD: ['CrowdStrike'], CSCO: ['Cisco'], CVX: ['Chevron'], D: ['Dominion Energy'], ERII: ['Energy Recovery'], ETN: ['Eaton'], ETR: ['Entergy'],
  FCEL: ['FuelCell Energy'], FFIV: ['F5, Inc', 'F5 Networks'], FLNC: ['Fluence Energy', 'Fluence'], FLY: ['Firefly Aerospace'], FRMI: ['Fermi America', 'Fermi Inc'], GD: ['General Dynamics'],
  GE: ['GE Aerospace'], GEV: ['GE Vernova'], GLW: ['Corning'], GOOGL: ['Alphabet', 'Google'], HBAN: ['Huntington Bancshares'], HD: ['Home Depot'], HOOD: ['Robinhood'], HTZ: ['Hertz'],
  HYLN: ['Hyliion'], IBRX: ['ImmunityBio'], INDI: ['indie Semiconductor'], INFQ: ['Infleqtion'], INOD: ['Innodata'], IREN: ['IREN'], JNJ: ['Johnson & Johnson'], JPM: ['JPMorgan'],
  KO: ['Coca-Cola'], KODK: ['Eastman Kodak', 'Kodak'], LEU: ['Centrus'], LLY: ['Eli Lilly', 'Lilly'], LMT: ['Lockheed Martin', 'Lockheed'], LPTH: ['LightPath'], LRCX: ['Lam Research'],
  LSCC: ['Lattice Semiconductor'], LUNR: ['Intuitive Machines'], LWLG: ['Lightwave Logic'], MA: ['Mastercard'], MCHP: ['Microchip Technology', 'Microchip'], META: ['Meta Platforms', 'Facebook'],
  MNTS: ['Momentus'], MOG_A: [], 'MOG-A': ['Moog'], MP: ['MP Materials'], MRAM: ['Everspin'], MRK: ['Merck'], MRVL: ['Marvell'], MSFT: ['Microsoft', 'Azure'], MU: ['Micron'], MXL: ['MaxLinear'],
  NBIS: ['Nebius'], NET: ['Cloudflare'], NOK: ['Nokia'], NOW: ['ServiceNow'], NTAP: ['NetApp'], NVDA: ['NVIDIA', 'Nvidia'], NVO: ['Novo Nordisk'], NVTS: ['Navitas'], ONDS: ['Ondas'], ORCL: ['Oracle'],
  OSCR: ['Oscar Health'], OSS: ['One Stop Systems'], OUST: ['Ouster'], PANW: ['Palo Alto Networks'], PCG: ['PG&E'], PENG: ['Penguin Solutions', 'SMART Global'], PG: ['Procter & Gamble'],
  PL: ['Planet Labs'], PLTR: ['Palantir'], POET: ['POET Technologies'], POWI: ['Power Integrations'], PUMP: ['ProPetro'], QMCO: ['Quantum Corporation'], QSI: ['Quantum-Si'], RBRK: ['Rubrik'],
  RKLB: ['Rocket Lab'], SATL: ['Satellogic'], SCCO: ['Southern Copper'], SE: ['Sea Limited', 'Shopee'], SNOW: ['Snowflake'], STX: ['Seagate'], TE: ['T1 Energy'], TLN: ['Talen Energy', 'Talen'],
  TMC: ['The Metals Company', 'TMC the metals'], TSLA: ['Tesla'], UAMY: ['United States Antimony'], USAR: ['USA Rare Earth'], UUUU: ['Energy Fuels'], V: ['Visa'], VELO: ['Velo3D'], VICR: ['Vicor'],
  VOYG: ['Voyager Technologies'], VPG: ['Vishay Precision'], VRT: ['Vertiv'], VST: ['Vistra'], WMT: ['Walmart'], WULF: ['TeraWulf'], WYFI: ['WhiteFiber'], XE: ['X-energy', 'X-Energy'], XOM: ['ExxonMobil', 'Exxon Mobil'],
  ZETA: ['Zeta Global'], TKR: ['Timken'], ANT: ['Anthropic'], ADTN: ['Adtran', 'ADTRAN'], SILC: ['Silicom'], LAES: ['SEALSQ'], MOD: ['Modexus', 'Modine'], P: ['Everpure', 'Pure Storage'], SHAZ: ['SharonAI'],
};
const ROLE = [['lender', /\b(credit agreement|credit facility|revolving|administrative agent|collateral agent|lenders?|loans?|indenture|trustee|underwriters?|bookrunners?|arrangers?|notes due|term loan|custodian|depositary|letters? of credit)\b/i], ['investment', /\b(investments? in|shares of|equity securities|common stock of|stake in|ownership interest)\b/i], ['competitor', /\b(compet(e|es|ed|ing|itor|itors|ition)|rivals?)\b/i], ['customer', /\b(customer|customers|purchased from us|sales to|revenue from|accounted for (approximately )?\d+%|largest)\b/i], ['supplier', /\b(supplier|suppliers|supply|supplies|supplied|vendor|vendors|foundry|manufactur|purchase[sd]? from|sourced?)\b/i], ['partner', /\b(partner|partners|partnership|collaborat|alliance|joint venture|agreement with|strategic)\b/i]];
function sentences(html) {
  let t = html.replace(/<ix:header>[\s\S]*?<\/ix:header>/gi, ' ').replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<\/(p|div|li|h\d|tr|br|td)>/gi, '\n').replace(/<[^>]+>/g, ' ');
  t = t.replace(/&nbsp;|&#160;|&#xa0;/gi, ' ').replace(/&amp;/g, '&').replace(/&#8217;|&rsquo;/g, "'").replace(/&#8220;|&#8221;|&ldquo;|&rdquo;/g, '"').replace(/&#8212;|&mdash;/g, '—').replace(/&#8211;|&ndash;/g, '–').replace(/&#\d+;|&\w+;/g, ' ');
  const out = []; for (const para of t.split(/\n+/)) for (const s of para.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+(?=[A-Z"(])/)) { const x = s.trim(); if (x.length >= 40 && x.length <= 900) out.push(x); } return out;
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const RX = Object.entries(ALIAS).filter(([, a]) => a.length).map(([sym, a]) => [sym, new RegExp('(?<![A-Za-z0-9])(' + a.map(esc).join('|') + ')(?![A-Za-z0-9])')]);
async function primary(href, forms) {
  const idx = await get(href); await sleep(130); if (!idx) return null;
  for (const r of [...idx.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => m[1])) { const u = (r.match(/href="([^"]+\.htm)"/) || [])[1], ty = (r.match(/<td[^>]*>\s*(10-K|10-Q|20-F|40-F)\s*<\/td>/) || [])[1]; if (u && ty && forms.includes(ty)) return 'https://www.sec.gov' + u.replace(/^\/ix\?doc=/, ''); }
  return null;
}
let old = { cos: [] }; try { old = JSON.parse(await readFile(`${dir}/chain.json`, 'utf8')); } catch {}
const oldBy = new Map((old.cos || []).map((c) => [c.sym, c]));
const lib = JSON.parse(await readFile(`${dir}/library.json`, 'utf8').catch(() => readFile(`${dir}/index.json`, 'utf8')));
const tk = JSON.parse((await get('https://www.sec.gov/files/company_tickers.json')) || '{}'), cik = {}; for (const v of Object.values(tk)) cik[v.ticker.toUpperCase()] = v.cik_str;
const cos = [];
for (const t of lib.tickers) {
  const sym = t.sym; if (/\.(BK|T)$/.test(sym) || /^ETF/.test(t.sector || '')) continue;
  const c = cik[sym.replace('-', '.')] || cik[sym]; if (!c) continue;
  let e = null, failed = false;
  for (const ty of ['10-K', '20-F', '40-F', '10-Q']) {
    const atom = await get(`https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${c}&type=${ty}&dateb=&owner=include&count=10&output=atom`); await sleep(130);
    if (!atom) { failed = true; break; }
    const ents = [...atom.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map((m) => ({ form: (m[1].match(/term="([^"]+)"/) || [])[1], acc: (m[1].match(/<accession-number>([^<]+)/) || [])[1], filed: (m[1].match(/<filing-date>([^<]+)/) || [])[1], href: (m[1].match(/<filing-href>([^<]+)/) || [])[1] }));
    e = ents.find((x) => x.form === ty && x.filed >= '2025-06-01'); if (e) break;
  }
  if (failed && oldBy.has(sym)) { cos.push(oldBy.get(sym)); continue; }
  if (!e) continue;
  const prev = oldBy.get(sym); if (prev && prev.acc === e.acc && prev.v === 4) { cos.push(prev); continue; }
  const url = await primary(e.href, [e.form]); if (!url) continue; const html = await get(url); await sleep(130); if (!html) continue;
  const links = new Map();
  const SS = sentences(html);
  for (let si = 0; si < SS.length; si++) { const s = SS[si], prev = SS.slice(Math.max(0, si - 8), si).join(' '); for (const [to, rx] of RX) { if (to === sym) continue; const m = s.match(rx); if (!m) continue;
    let role = 'mention'; for (const [r, re] of ROLE) if (re.test(s)) { role = r; break; }
    // lists of rivals often start in the sentence before ("Our competitors include ...")
    if (role !== 'competitor' && role !== 'lender' && /\b(competitors include|compete with|compete against|competition from|competitors are|our competitors|primary competitors|principal competitors|we compete)\b/i.test(prev) && !/\b(customers?|sales to|revenue from|accounted for)\b/i.test(s)) role = 'competitor';
    const k = to + '|' + role, L = links.get(k) || { to, role, n: 0, q: [] }; L.n++; if (L.q.length < 2) { const i = Math.max(0, m.index - 170); L.q.push((i ? '…' : '') + s.slice(i, i + 360) + (s.length > i + 360 ? '…' : '')); } links.set(k, L); } }
  cos.push({ v: 4, sym, name: t.name, form: e.form, acc: e.acc, filed: e.filed, url, links: [...links.values()] });
  console.log(sym, e.form, e.filed, [...links.values()].map((l) => l.to + ':' + l.role[0] + l.n).join(' '));
}
await writeFile(`${dir}/chain.json`, JSON.stringify({ asof: new Date().toISOString(), cos }));
console.log(`Who depends on whom: ${cos.length} filings read, ${cos.reduce((a, c) => a + c.links.length, 0)} links.`);
