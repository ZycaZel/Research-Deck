// Splits data/library.json into a small index (no note bodies) plus one file per note body,
// so the site can show the library quickly on slow mobile connections.
import fs from 'node:fs';
import path from 'node:path';
const out = process.argv[2] || '_site/data';
const lib = JSON.parse(fs.readFileSync('data/library.json', 'utf8'));
fs.mkdirSync(path.join(out, 'notes'), { recursive: true });
const notes = [];
for (const n of lib.notes || []) {
  if (!n || !n.id) continue;
  const { body, bodyTh, ...rest } = n;
  if (bodyTh) rest.thb = true;
  rest.lazy = true;
  notes.push(rest);
  fs.writeFileSync(path.join(out, 'notes', encodeURIComponent(n.id) + '.json'), JSON.stringify({ body: body || '', bodyTh: bodyTh || '' }));
}
fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify({ ...lib, notes }));
// Full-text search file (loaded only when someone searches inside notes).
const plain = (s) => String(s || '').replace(/https?:\/\/\S+/g, ' ').replace(/[*#|>`_]+/g, ' ').replace(/\[(\d+)\]/g, ' ').replace(/-{3,}/g, ' ').replace(/\s+/g, ' ').trim();
const search = (lib.notes || []).filter((n) => n && n.id).map((n) => ({ i: n.id, t: n.title || '', d: n.date || '', k: n.tickers || [],
  x: plain([n.title, n.summary, n.body, n.summaryTh, n.bodyTh, (n.takes || []).map((t) => t.t + ' ' + (t.tTh || '')).join(' ')].join(' \n ')) }));
fs.writeFileSync(path.join(out, 'search.json'), JSON.stringify(search));
console.log(`Split ${notes.length} notes; index ${(fs.statSync(path.join(out, 'index.json')).size / 1024).toFixed(0)} KB; search ${(fs.statSync(path.join(out, 'search.json')).size / 1024).toFixed(0)} KB`);
