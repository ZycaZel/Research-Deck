// research-deck Worker: serves the static site from _site/ and, on a schedule,
// starts ZycaScan's GitHub Actions workflows on time (GitHub's own schedules
// often start late or get skipped).
//
// Needs the secret GH_DISPATCH_TOKEN (Cloudflare: Workers & Pages -> research-deck ->
// Settings -> Variables and Secrets): a fine-grained GitHub token for ZycaZel/ZycaScan
// with "Actions: Read and write". Without it the scheduled runs log a note and do nothing.

const REPO = 'ZycaZel/ZycaScan';
// cron expression (UTC, must match wrangler.jsonc) -> workflow files to start
const JOBS = {
  '*/5 13-21 * * MON-FRI': ['breakouts.yml'],   // every 5 minutes through the New York session
  '45 21 * * MON-FRI': ['nightly.yml'],          // after the close (summer and winter)
  '10 23 * * MON-FRI': ['research_alerts.yml'],  // after Research Deck saves closing prices
  '0 13 * * SUN': ['weekly.yml'],                // Sunday recap (8 pm Thailand)
};

async function dispatch(env, file) {
  const r = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${file}/dispatches`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${env.GH_DISPATCH_TOKEN}`,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      'user-agent': 'research-deck-worker',
      'content-type': 'application/json',
    },
    body: JSON.stringify({ ref: 'main' }),
  });
  if (r.status !== 204) console.log(`dispatch ${file}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
  else console.log(`dispatch ${file}: started`);
}

export default {
  // Static files are served before this runs; anything else gets the site's 404 page.
  async fetch(request, env) {
    return env.ASSETS.fetch(request);
  },
  async scheduled(event, env, ctx) {
    const files = JOBS[event.cron] || [];
    if (!files.length) return console.log(`no job for cron "${event.cron}"`);
    if (!env.GH_DISPATCH_TOKEN) return console.log('GH_DISPATCH_TOKEN is not set; skipping ' + files.join(', '));
    ctx.waitUntil(Promise.all(files.map((f) => dispatch(env, f))));
  },
};
