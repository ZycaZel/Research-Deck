// Adds link-preview tags (Open Graph and X cards) to every page in the built site, pointing at the pictures
// made by scripts/og-cards.cjs (og/<page>.jpg; og/home.jpg when a page has none). Usage: node scripts/og-meta.mjs _site
import { readFile, writeFile, readdir, access } from 'node:fs/promises';
const site = process.argv[2] || '_site', BASE = process.env.SITE_URL || 'https://research-deck.zycaresearch.workers.dev';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const has = async (f) => { try { await access(f); return true; } catch { return false; } };
async function tag(file, urlPath, img) {
  let h = await readFile(file, 'utf8'); if (/property="og:image"/.test(h)) return 0;
  const title = (h.match(/<title>([^<]*)<\/title>/) || [])[1] || 'Research Desk', desc = (h.match(/<meta name="claude:search" content="([^"]*)"/) || [])[1] || 'Research, charts and honest tests for every stock on the desk.';
  const add = [!/property="og:title"/.test(h) && `<meta property="og:title" content="${esc(title)} | Research Desk">`, !/property="og:description"/.test(h) && `<meta property="og:description" content="${esc(desc)}">`,
    `<meta property="og:type" content="website"><meta property="og:site_name" content="Research Desk"><meta property="og:url" content="${BASE}${urlPath}"><meta property="og:image" content="${BASE}/og/${img}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${BASE}/og/${img}">`].filter(Boolean).join('');
  h = h.replace('</head>', add + '</head>'); await writeFile(file, h); return 1;
}
let n = 0;
for (const f of await readdir(`${site}/reports`)) { if (!f.endsWith('.html')) continue; const img = (await has(`${site}/og/${f.replace('.html', '.jpg')}`)) ? f.replace('.html', '.jpg') : 'home.jpg'; n += await tag(`${site}/reports/${f}`, `/reports/${f}`, img); }
n += await tag(`${site}/index.html`, '/', 'home.jpg');
console.log(`Link previews: tags added to ${n} pages.`);
