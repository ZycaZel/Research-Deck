# Research Deck

A personal stock research library. Type a ticker, company or sector and everything you've written about it shows up: stance, conviction, bull and bear case, what to watch, and every note that mentions it. Notes can be in English and Thai.

Each ticker page also has a candlestick chart (TradingView Lightweight Charts) with buy and sell signals from three simple rules, a backtest of each rule against buy and hold, and your own buy zone, stop loss and target drawn on the chart.

Signals come from fixed rules applied to past prices. They are a timing aid, not investment advice.

## Free hosting on GitHub Pages (recommended)

1. On GitHub, open this repository's **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Open the **Actions** tab, choose **Deploy to GitHub Pages → Run workflow**. Pushing to `main` runs it as well.

The site is then live at `https://<your-username>.github.io/research-deck/`.

- **Prices** refresh every weekday after the US market closes (22:17 UTC) and on every push. Every ticker in your profiles and notes is included. To chart more tickers, add them to `data/watchlist.txt`.
- **Research** comes from `data/library.json`. To add or change research, edit that file on GitHub (or ask Claude to) and commit. The site redeploys by itself.
- **The website is read-only** on GitHub Pages, because Pages can't run the server functions that saving needs. For editing on the site and live prices, deploy on Vercel instead (below). The same repo works for both.
- GitHub pauses scheduled workflows after 60 days without commits to the repo. If prices stop updating, run the workflow by hand from the Actions tab.

## Deploy on Vercel (free Hobby plan, live prices and editing)

1. On vercel.com choose **Add New → Project** and import this GitHub repository.
2. Leave the framework preset on **Other**. There is no build step, so leave the build settings empty.
3. Click **Deploy**.

The site works straight away, read-only. Your research comes from `data/library.json`, and prices load live from Yahoo Finance through `api/prices`. Every push to `main` redeploys the site.

### Turn on editing (optional)

To add and edit research from the website itself:

1. In the Vercel project, open **Storage** (or **Integrations → Marketplace**), add **Upstash Redis** on the free plan and connect it to this project. This sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
2. Under **Settings → Environment Variables**, add `ADMIN_PASSWORD` with a password of your choice.
3. Redeploy: open **Deployments**, then on the latest deployment choose **⋯ → Redeploy**.

Anyone with the link can read the site. Only someone with the password can save. The password is asked for on your first save and remembered in that browser.

Edits made on the website are stored in Redis on top of `data/library.json`. Use **Backup → Copy** to download everything as JSON, for example to commit it back into `data/library.json`.

## How it fits together

| Path | What it is |
| --- | --- |
| `index.html` | The whole app: search, ticker, sector and note pages, editors, chart and signals |
| `lib/lightweight-charts.js` | TradingView Lightweight Charts 5.1.0 (Apache-2.0, see `lib/LICENSE.txt`) |
| `data/library.json` | Ticker profiles and research notes that ship with the site |
| `data/prices/*.json` | Price snapshots, used when live prices can't be loaded |
| `api/prices.js` | Fetches five years of daily prices for any ticker from Yahoo Finance, cached for 15 minutes |
| `scripts/yahoo.mjs` | Shared code that fetches daily prices from Yahoo Finance |
| `scripts/wall/dated.py` | Trades with exact dates (SEC Form 4 and Schedule 13D/13G) for the funds on The Wall Street 100; `.github/workflows/dated.yml` runs it on weekdays |
| `scripts/who.mjs` | "Famous investors" box on stock pages: one small file per stock, made at build time from `data/wall/` and `data/dated.json` |
| `scripts/fetch-prices.mjs` | Refreshes `data/prices/` for every ticker in the library and watchlist |
| `.github/workflows/pages.yml` | Builds and deploys GitHub Pages, refreshes prices every weekday |
| `api/library.js` | Reads edits from Upstash Redis and saves them after checking `ADMIN_PASSWORD` |

### Price sources

For each ticker the chart uses whichever of these is newest:

- live prices from `api/prices`
- a CSV you imported on the site (needs the database)
- the snapshot in `data/prices/`

### Signal rules

- **Trend:** buy when the 20-day average crosses above the 50-day average, sell when it crosses back below.
- **Dip buy:** buy when RSI(14) climbs back above 30 while the price is above its 200-day average. Sell when RSI reaches 70, or when the price falls 10% below the buy price.
- **Breakout:** buy on a close above the previous 20-day high, sell on a close below the previous 10-day low.

## Run locally

To refresh the price snapshots: `node scripts/fetch-prices.mjs`. Install the Vercel CLI and run `vercel dev`, so that the `api/` functions run too. Opening `index.html` through any static server also works, with snapshot prices and read-only data.

## Cloudflare Pages

The same static site deploys to Cloudflare Pages straight from this repository.

1. In the Cloudflare dashboard: **Create app → Import a repository** (or **Workers & Pages → Create**), and pick this repository.
2. Build command: `bash scripts/build-site.sh`. Deploy command: `npx wrangler deploy` (uses `wrangler.jsonc`, which serves `_site`). On the classic Pages flow instead, use build output directory `_site` and no deploy command.
3. Environment variable: `NODE_VERSION` = `22`.
4. Deploy. Every push to `main` redeploys automatically.

Daily prices: on weekdays at 22:17 UTC (after the US close), `.github/workflows/pages.yml` refreshes `data/prices` and commits the change. That commit redeploys GitHub Pages and triggers the Cloudflare build, so both sites get fresh prices with no extra secrets. You can also run it by hand from the Actions tab (**Deploy to GitHub Pages → Run workflow**).

The `api/` folder holds Vercel serverless functions; Cloudflare Pages ignores it, and the site falls back to the saved data in `data/`.

## Reports

`reports/` holds public versions of the stock research report, earnings call review, forensic red-flag review and competitive moat analysis. They contain no position sizes, values or profit and loss.

## Cloudflare Worker extras

`worker.js` serves the static site and, on cron triggers set in `wrangler.jsonc`, starts the
[ZycaScan](https://github.com/ZycaZel/ZycaScan) workflows on time (breakout alerts every 5 minutes
in the New York session, the nightly scan after the close, and the Research Deck digest after prices
update). Add the secret `GH_DISPATCH_TOKEN` in Cloudflare (Workers & Pages → research-deck →
Settings → Variables and Secrets): a fine-grained GitHub token limited to ZycaZel/ZycaScan and ZycaZel/Research-Deck with
**Actions: Read and write**. Without it the triggers do nothing.

## Data files other tools read

| File | Used by |
| --- | --- |
| `data/scores.json` | Scorecard page, ticker-page research scores, ZycaScan digest (DCF values) |
| `data/theses.json` | Thesis tracker page and ticker-page summary |
| `data/catalysts.json` | ZycaScan digest (next day's events) |
| `data/latest-prices.json` | Scorecard, thesis tracker, ZycaScan digest (fair-value crossings) |


## Sign in (private data)

The Cloudflare copy of the site has a small API in `worker.js` (`/api/*`) backed by one SQLite Durable Object (`Store`):
chart drawings and price plans synced between devices, the trade journal (`#journal`), alert settings and phone
notification subscriptions. You sign in once per device with the **private-site password**: the Worker checks it by asking
the `research-deck-private` Worker through the `PRIVATE` service binding, so no extra secret is needed. Each device gets
its own token (only a hash is stored); "Sign out everywhere" revokes them all.

Every 5 minutes during the US session the cron in `worker.js` checks drawings with the bell turned on, saved price plans
(entry, stop, target) and ZycaScan's intraday breakouts, and sends Web Push notifications (VAPID keys are created and kept
inside the Durable Object; payloads are encrypted in `push.js`) and, if you saved a webhook in Account, a Discord message.
On iPhone, notifications need the Home Screen app (iOS 16.4 or later).
