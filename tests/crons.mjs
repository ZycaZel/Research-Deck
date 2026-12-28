// Every timer in wrangler.jsonc must start something, and every job in worker.js must have its timer.
// (On 19 Dec 2026 the alert timer's text changed in one place only, and the breakout scan silently stopped.)
// Usage: node tests/crons.mjs
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { pathToFileURL } from 'node:url';
const root = new URL('../', import.meta.url), read = (f) => readFileSync(new URL(f, root), 'utf8');
const cfg = JSON.parse(read('wrangler.jsonc').replace(/^\s*\/\/.*$/gm, '')), crons = cfg.triggers.crons, dir = mkdtempSync(join(tmpdir(), 'crons-'));
writeFileSync(join(dir, 'package.json'), '{"type":"module"}'); writeFileSync(join(dir, 'push.js'), read('push.js'));
writeFileSync(join(dir, 'worker.js'), read('worker.js').replace(/import \{ DurableObject \} from 'cloudflare:workers';/, 'class DurableObject {}') + '\nexport { JOBS as __JOBS };\n');
const W = await import(pathToFileURL(join(dir, 'worker.js'))); rmSync(dir, { recursive: true });
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.error('FAIL ' + m); } };
const run = async (cron, at) => {
  const jobs = [], calls = [], wait = [];
  globalThis.fetch = async (u) => { jobs.push(String(u).match(/workflows\/([^/]+)\//)?.[1] || String(u)); return new Response(null, { status: 204 }); };
  const stub = new Proxy({}, { get: (_, k) => (k === 'then' ? undefined : async () => { calls.push(k); return {}; }) });
  await W.default.scheduled({ cron, scheduledTime: Date.parse(at) }, { GH_DISPATCH_TOKEN: 'x', STORE: { idFromName: () => 1, get: () => stub, getByName: () => stub } }, { waitUntil: (p) => wait.push(p) });
  await Promise.all(wait); return { jobs, calls };
};
const log = console.log; console.log = () => {};
const all = {}; for (const c of crons) { all[c] = await run(c, '2026-12-28T16:40:00Z'); ok(all[c].jobs.length + all[c].calls.length > 0, `timer "${c}" starts nothing`); }
const night = await run(crons[0], '2026-12-28T04:40:00Z'); console.log = log;
for (const k of Object.keys(W.__JOBS)) ok(crons.includes(k), `worker.js has a job for "${k}", but wrangler.jsonc has no such timer`);
const us = Object.values(all), has = (f) => us.some((x) => x.jobs.includes(f)), does = (f) => us.some((x) => x.calls.includes(f));
for (const f of ['breakouts.yml', 'nightly.yml', 'pages.yml', 'research_alerts.yml', 'weekly.yml']) ok(has(f), `nothing starts ${f}`);
for (const f of ['checkAlerts', 'rotationAlerts', 'signalAlerts', 'earningsAlerts', 'morningBrief']) ok(does(f), `nothing runs ${f}`);
ok(night.calls.includes('checkAlerts') && !night.jobs.length, 'in Bangkok hours: alerts should be checked, and no US scan started');
console.log(bad ? `Timers: ${bad} problem(s).` : `Timers: all ${crons.length} start what they should.`); process.exit(bad ? 1 : 0);
