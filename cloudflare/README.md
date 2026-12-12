# aibibi website and Worker

Start with the root [README](../README.md).

```sh
npm ci
npm run demo
```

- `web/`: React frontend; Vite emits `public/`.
- `src/`: Worker routes, snapshot ingest, SSR (`seo/`), cache and auth.
- `shared/`: snapshot types, validation, ranking rules and page metadata shared by
  Worker and frontend; `official-prices.json` is the bundled fallback snapshot.
- `migrations/`: immutable D1 migrations.
- `scripts/`: site configuration preparation, Wrangler wrapper and demo.

See [architecture](../public-docs/architecture.md),
[configuration](../public-docs/configuration.md) and
[deployment](../public-docs/deployment.md).

`npm run dev` starts the ordinary local instance; `npm run demo` uses its own
database and demo settings. Use npm scripts so Worker and frontend receive the
same prepared site configuration. Never commit local overrides.
