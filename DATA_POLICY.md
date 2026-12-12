# Data and instance boundaries

- Source code, public configuration (`config/site.json`, `config/app-store.json`)
  and a dated, bundled App Store price snapshot are included in this repository.
- Prices are observations of public App Store product pages at the recorded time,
  with source links. They are not live quotations. Whether a listed price includes
  tax varies by region; converted amounts use a public exchange rate and are for
  comparison only. Verify the final price at App Store checkout.
- Collect only public App Store pages for registered apps, plans and regions. Do
  not bypass access controls or import other sites' price lists or datasets.
- Preserve actual observation times. A failed request does not establish that an
  app is unavailable; only an explicit App Store "not available" answer does.
  Failed, missing, ambiguous and stale prices are excluded from rankings.
- Yearly prices are never derived from monthly ones; nothing is estimated.
- Product and company names, icons and App Store content retain their owners'
  rights. No affiliation or endorsement is implied.

Self-hosted instances operate their own data and should publish their own data
and privacy policies. No connection to the original operator's database is needed.
