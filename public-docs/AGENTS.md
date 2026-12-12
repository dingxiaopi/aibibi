# aibibi contributor instructions

- Read `README.md` and `public-docs/architecture.md` first.
- Keep site configuration, private instance data and source code separate.
- Do not expose `.local`, credentials, captures or actual operator datasets.
- Collect only public App Store pages for the apps, plans and regions registered
  in `config/app-store.json`. Do not import competitor price lists or datasets.
- Preserve original observation times. Never guess a price: unavailable, failed,
  missing and ambiguous plans are recorded as such and excluded from rankings.
- Existing database migrations are immutable. Add new migrations when needed.
- Use the existing shadcn/ui components for interactive UI controls.
- Use fixed fixtures and isolated databases in tests; no live collection in CI.
- Collection is manual by default. Do not add scheduled production jobs implicitly.
- Run Python tests, Worker tests, type checking and build for relevant changes.
- Deployment and publication are separate from local development; inspect the
  selected instance configuration before performing either.
