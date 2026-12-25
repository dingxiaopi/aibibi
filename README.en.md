# aibibi · AI Subscription App Store Price Comparison

English · [简体中文](README.md)

**Compare before you subscribe.** aibibi compares ChatGPT, Claude, Gemini, Grok, Perplexity, Copilot, Poe, Mistral Vibe and Character.AI subscription prices on the App Store
in 41 regions, ranks them in CNY or USD, and keeps the source link and collection time of every price.

You can deploy it yourself: Python collector (standard library only) · React + Vite frontend · Cloudflare Workers + D1.

[![Quality](https://github.com/dingxiaopi/aibibi/actions/workflows/quality.yml/badge.svg)](https://github.com/dingxiaopi/aibibi/actions/workflows/quality.yml)
[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[Live site aibibi.app](https://aibibi.app) ([English](https://aibibi.app/en/)) · [Deployment](public-docs/deployment.md) · [Price collection](public-docs/official-prices.md) · [Troubleshooting](public-docs/troubleshooting.md)

> The site is in Chinese at its bare URLs and in English under `/en/`. The detailed docs under `public-docs/` are written in Chinese.

## Run the demo

Requires Node.js 22.18+. Collection also needs Python 3.9+ on macOS or Linux.

```sh
git clone https://github.com/dingxiaopi/aibibi.git
cd aibibi/cloudflare
npm ci
npm run demo
```

Open <http://127.0.0.1:8787>. The demo serves the price snapshot bundled with the repository from an isolated
local database. It needs no Cloudflare login and does not contact the App Store.
If the port is taken, use `npm run demo -- --port 8790`.
Add `--plain` to hide the demo notice and see the site as it looks in production (data and database stay local; no analytics).

## What it does

- **Is it worth it?**: the home page says which monthly plans are worth buying in another region and which are not; plan pages show the saving, the break-even margin for gift card premiums and exchange losses, and what to check before changing region. List prices only; the rule is published on `/about`.
- **App pages**: one page per app with a per-region price ranking for every plan (e.g. ChatGPT Plus monthly,
  Claude Max yearly), plus lowest, highest, median and difference from the US price.
- **Overall**: `/regions` lists the five cheapest regions by the middle difference from the US over every comparable plan.
- **Region pages**: every plan of every app in one region, and the apps not offered there; compare with any other region, sharing the choice made on the home and plan pages.
- **Unavailable and stale prices**: regions where the App Store explicitly does not offer an app are listed separately;
  failed, missing and prices older than seven days are excluded from rankings.
- **Out-of-date prices**: when an app has not been collected for more than seven days, pages say when its prices were last observed and pause its ranking; plan and region pages list the last observed local prices, unranked and unconverted.
- **Real cost**: enter your own gift card premium and exchange loss on a plan page to see the real cost, the net saving or loss against the comparison region and the local currency needed for a year; plans with yearly billing say after how many months yearly is cheaper.
- **Price history**: every App Store price change is recorded; plan pages show the last change, a 90-day trend and a change log, and
  rankings mark regions whose price changed in the last 30 days.
- **Same-tier comparison**: `/tiers/{entry|main|top}` puts every app's plans of one tier side by side in one region, monthly and yearly apart, and lists each plan's cheapest region; tiers are assigned in `config/plan-tiers.json`.
- **Region price map**: `/map` is a tile map (one equal square per region, grouped roughly by continent, with no borders or coastlines) coloured by each region's price against the US for one plan; switch apps and plans, hover or tap for the local price, conversions and observation time. Regions where the app is not offered or the price is missing are styled apart.
- **Yearly vs monthly**: yearly plans show, per region, how much they save against twelve monthly payments, from local list prices only.
- **Tax**: US and Canadian list prices exclude tax and are labelled; Canada also shows an estimated checkout range from its published rates.
- **Savings planner**: `/planner` finds each app's cheapest region; since an Apple Account belongs to one region, it also lists the three cheapest regions for buying everything with one account, and can add your own premium and exchange loss.
- **Search**: press `/`; product aliases, nicknames of regions, currency names and common misspellings all work.
- **Since your last visit**: the home page says how many prices changed since you last looked, remembered only in your browser.
- **Price-change feed**: `/feed.xml` is an RSS feed with one item per App Store price change; `?app=claude` narrows it to one app, `?region=tr` to one region and `?dir=down` to cuts.
- **Share cards (OG images)**: plan, app and tier pages preview in social apps with a card drawn by the Worker: cheapest region, price, comparison with the US, observation time and site name; it follows the price snapshot and is edge-cached.
- **Open data**: `/developers` documents the read-only JSON endpoints and terms of use, with CSV downloads (all prices, per plan, per region) and an embeddable price table.
- **CNY / USD toggle**: converted with the public exchange rate at collection time; the local price is kept too.
- **English site**: every page is also served in English under `/en/...` with the same data (English region, tier and plan names, USD by default, times in UTC), `hreflang` alternates on every page, both languages in the sitemap and an English feed at `/en/feed.xml`. The language switch in the header and sidebar keeps the current page.
- **Server-side rendering**: each page has its own title, description and canonical URL; the sitemap follows the data.

## Architecture

```text
apps.apple.com product pages per region (in-app purchase list)
  → Python collector: match plans, convert currency, mark unavailable/failed/missing
  → price snapshot JSON (original observation times preserved)
  → token-authenticated PUT /api/collector/official
  → Worker + D1 (official_snapshot)
  → SSR pages / React frontend / edge cache
```

Price updates push data only; no redeploy is needed. Collection is manual by default and the public repository installs
no schedules. You can also [collect with GitHub Actions](public-docs/official-prices.md#github-采集) in your own private repository.

## Self-hosting

Apps, plans and regions are registered in [`config/app-store.json`](config/app-store.json). The site name and domain are in
[`config/site.json`](config/site.json) and can be overridden by `.local/site.json`.
See [deployment](public-docs/deployment.md) and [configuration](public-docs/configuration.md).

## Development and checks

```sh
python3 -m unittest discover -s tests
cd cloudflare
npm ci
npm run check
npm test
npm run build
```

Tests use fixed fixtures and isolated databases and never contact the App Store. `npm run build` builds the frontend
and runs a deployment dry run; it does not publish the site.

## License and sources

Code is [MIT](LICENSE). See the [data policy](DATA_POLICY.md) and [trademarks](TRADEMARKS.md).
Icons and fonts keep their own [third-party notices](THIRD_PARTY_NOTICES.md).

Prices come from public App Store pages and reflect the time of collection. The App Store checkout is authoritative;
whether listed prices include tax varies by region, and buying in another region is subject to Apple account region,
payment method and terms of service.
