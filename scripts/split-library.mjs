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
console.log(`Split ${notes.length} notes; index ${(fs.statSync(path.join(out, 'index.json')).size / 1024).toFixed(0)} KB`);
