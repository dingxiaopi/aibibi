/**
 * Builds web/maps/world.json, the small pre-projected world map behind /map,
 * from Natural Earth's public-domain 1:10m Admin 0 countries (China worldview):
 *
 *   curl -LO https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_0_countries_chn.geojson
 *   node scripts/build-world-map.mjs ne_10m_admin_0_countries_chn.geojson
 *
 * Not part of the build: the output is committed, so the site needs no map
 * dependency and no download. Shapes are projected (Natural Earth I), simplified
 * and rounded to whole units of a 1000-unit-wide view box. Regions registered in
 * config/app-store.json keep their own path; every other country is merged into
 * one background path. Regions too small to see or tap get a point as well.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const input = process.argv[2];
if (!input) {
  console.error("usage: node scripts/build-world-map.mjs <ne_10m_admin_0_countries_chn.geojson>");
  process.exit(1);
}
const root = new URL("../../", import.meta.url);
const config = JSON.parse(readFileSync(new URL("config/app-store.json", root), "utf8"));
const registered = new Set(config.regions.map((r) => r.code));
const geo = JSON.parse(readFileSync(input, "utf8"));

const WIDTH = 1000;
const TOLERANCE = 0.6; // view box units
const MIN_AREA = 1.5; // drop islands smaller than this (square units) unless they are all there is
const SOUTH = -57; // below Cape Horn: no Antarctica
const NORTH = 84;
const SMALL = 40; // regions smaller than this also get a point

/** Natural Earth I projection (Šavrič, Jenny, Patterson, Petrovič, Hurni 2011), radians in, unit sphere out. */
function project(lon, lat) {
  const l = (lon * Math.PI) / 180;
  const p = (Math.max(SOUTH, Math.min(NORTH, lat)) * Math.PI) / 180;
  const p2 = p * p;
  const p4 = p2 * p2;
  return [
    l * (0.8707 - 0.131979 * p2 + p4 * (-0.013791 + p4 * (0.003971 * p2 - 0.001529 * p4))),
    p * (1.007226 + p2 * (0.015085 + p4 * (-0.044475 + 0.028874 * p2 - 0.005916 * p4))),
  ];
}
const [maxX] = project(180, 0);
const [, top] = project(0, NORTH);
const [, bottom] = project(0, SOUTH);
const SCALE = WIDTH / (2 * maxX);
const HEIGHT = Math.ceil((top - bottom) * SCALE);
const toView = ([lon, lat]) => {
  const [x, y] = project(lon, lat);
  return [(x + maxX) * SCALE, (top - y) * SCALE];
};

function simplify(points, tolerance) {
  if (points.length < 4) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = points[a];
    const [bx, by] = points[b];
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy) || 1;
    let best = -1;
    let far = tolerance;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = points[i];
      const d =
        len === 1 && !dx && !dy ? Math.hypot(px - ax, py - ay) : Math.abs(dy * px - dx * py + bx * ay - by * ax) / len;
      if (d > far) {
        far = d;
        best = i;
      }
    }
    if (best > 0) {
      keep[best] = 1;
      stack.push([a, best], [best, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

const area = (ring) => {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++)
    sum += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1]);
  return Math.abs(sum / 2);
};

/** Projected, simplified, rounded outer rings and holes of one geometry, small islands dropped. */
function rings(geometry) {
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  const out = [];
  for (const polygon of polygons)
    for (const ring of polygon) {
      if (ring.every(([, lat]) => lat < SOUTH)) continue;
      const projected = simplify(ring.map(toView), TOLERANCE).map(([x, y]) => [Math.round(x), Math.round(y)]);
      const deduped = projected.filter((p, i) => !i || p[0] !== projected[i - 1][0] || p[1] !== projected[i - 1][1]);
      if (deduped.length > 3) out.push(deduped);
    }
  const largest = Math.max(0, ...out.map(area));
  return out.filter((r) => area(r) >= MIN_AREA || area(r) === largest);
}

/** Compact SVG path: absolute first point, then relative steps. */
function path(list) {
  return list
    .map((ring) => {
      const closed = ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1] ? ring.slice(0, -1) : ring;
      let d = `M${closed[0][0]} ${closed[0][1]}`;
      for (let i = 1; i < closed.length; i++) {
        const dx = closed[i][0] - closed[i - 1][0];
        const dy = closed[i][1] - closed[i - 1][1];
        d += i === 1 ? `l${dx} ${dy}` : `${dx < 0 ? "" : " "}${dx}${dy < 0 ? "" : " "}${dy}`;
      }
      return `${d}z`;
    })
    .join("");
}

const centroid = (list) => {
  let x = 0;
  let y = 0;
  let total = 0;
  for (const ring of list) {
    const a = area(ring);
    const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
    const cy = ring.reduce((s, p) => s + p[1], 0) / ring.length;
    x += cx * a;
    y += cy * a;
    total += a;
  }
  return [Math.round(x / total), Math.round(y / total)];
};

/** Taiwan is part of China in this worldview; its island is drawn separately for the tw storefront. */
const TAIWAN = { west: 119.2, east: 122.2, south: 21.8, north: 25.4 };
const inTaiwan = (ring) =>
  ring.every(([lon, lat]) => lon >= TAIWAN.west && lon <= TAIWAN.east && lat >= TAIWAN.south && lat <= TAIWAN.north);

const code = (props) => {
  const a2 = props.ISO_A2_EH && props.ISO_A2_EH !== "-99" ? props.ISO_A2_EH : props.ISO_A2;
  return typeof a2 === "string" ? a2.toLowerCase() : "";
};

/** Geometries per registered region; overseas parts listed separately (e.g. Coral Sea Is.) join their country. */
const parts = new Map();
const labels = new Map();
const background = [];
for (const feature of geo.features) {
  const props = feature.properties;
  if (props.ADM0_A3 === "ATA" || !feature.geometry) continue;
  const id = code(props);
  let geometry = feature.geometry;
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  if (id === "cn" && registered.has("tw")) {
    const taiwan = polygons.filter((p) => inTaiwan(p[0]));
    if (!taiwan.length) throw new Error("Taiwan island not found in the China feature");
    parts.set("tw", taiwan);
    parts.set("cn", [...(parts.get("cn") ?? []), ...polygons.filter((p) => !inTaiwan(p[0]))]);
  } else if (registered.has(id)) parts.set(id, [...(parts.get(id) ?? []), ...polygons]);
  else background.push(...rings(geometry));
  if (registered.has(id) && props.ISO_A2 !== "-99") labels.set(id, [props.LABEL_X, props.LABEL_Y]);
}
const regions = {};
const points = {};
for (const [id, polygons] of parts) {
  const list = rings({ type: "MultiPolygon", coordinates: polygons });
  regions[id] = list;
  if (id !== "tw" && (!list.length || list.reduce((s, r) => s + area(r), 0) < SMALL)) {
    const [x, y] = toView(labels.get(id));
    points[id] = [Math.round(x), Math.round(y)];
  }
}
if (regions.tw && regions.tw.reduce((s, r) => s + area(r), 0) < SMALL) points.tw = centroid(regions.tw);

const missing = [...registered].filter((c) => !regions[c]?.length && !points[c]);
if (missing.length) throw new Error(`No shape for registered regions: ${missing.join(", ")}`);

const out = {
  source:
    "Natural Earth 1:10m Admin 0 – Countries, China worldview (public domain); projected and simplified by scripts/build-world-map.mjs",
  width: WIDTH,
  height: HEIGHT,
  background: path(background),
  regions: Object.fromEntries(
    Object.keys(regions)
      .sort()
      .filter((c) => regions[c].length)
      .map((c) => [c, path(regions[c])]),
  ),
  points: Object.fromEntries(
    Object.keys(points)
      .sort()
      .map((c) => [c, points[c]]),
  ),
};
const target = fileURLToPath(new URL("web/maps/world.json", new URL("../", import.meta.url)));
writeFileSync(target, JSON.stringify(out) + "\n");
console.log(
  `${target}: ${Buffer.byteLength(JSON.stringify(out))} bytes, ${Object.keys(out.regions).length} regions, points: ${Object.keys(out.points).join(", ")}`,
);
