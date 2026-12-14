# Research Deck

A personal stock research library. Type a ticker, company or sector and everything you've written about it shows up: stance, conviction, bull and bear case, what to watch, and every note that mentions it. Notes can be in English and Thai.

Each ticker page also has a candlestick chart (TradingView Lightweight Charts) with buy and sell signals from three simple rules, a backtest of each rule against buy and hold, and your own buy zone, stop loss and target drawn on the chart.

Signals come from fixed rules applied to past prices. They are a timing aid, not investment advice.

## Deploy on Vercel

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

Install the Vercel CLI and run `vercel dev`, so that the `api/` functions run too. Opening `index.html` through any static server also works, with snapshot prices and read-only data.
