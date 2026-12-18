# World map source

`world.json` holds the outlines drawn on the region price map (`/map`).

- Source: Natural Earth, 1:10m Cultural Vectors, Admin 0 – Countries, China
  worldview (`ne_10m_admin_0_countries_chn.geojson` from
  <https://github.com/nvkelso/natural-earth-vector>, version 5.x).
- License: public domain. "All versions of Natural Earth raster + vector map data
  found on this website are in the public domain."
  (<https://www.naturalearthdata.com/about/terms-of-use/>). Made with Natural Earth.
- Changes: projected with the Natural Earth I projection, cropped to 57°S–84°N
  (no Antarctica), simplified (Douglas–Peucker, 0.6 of 1000 units) and rounded to
  whole units by `cloudflare/scripts/build-world-map.mjs`. Regions registered in
  `config/app-store.json` keep their own outline; every other country is merged
  into one background shape. The island of Taiwan is drawn separately from the
  rest of China only because the App Store has a separate storefront (中国台湾)
  there. Very small regions also get a point so they can be seen and tapped.

To rebuild after the region list changes:

```sh
curl -LO https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_0_countries_chn.geojson
node scripts/build-world-map.mjs ne_10m_admin_0_countries_chn.geojson
```
