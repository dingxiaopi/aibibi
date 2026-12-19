/**
 * Tile layout of the region price map: one equal square per registered region,
 * placed by hand on a small grid, continents grouped and roughly north to south
 * and west to east. It is deliberately not a geographic map: no borders,
 * coastlines or country shapes are drawn.
 *
 * To add a region, give it a free cell here (`col`, `row`, 0-based); the test in
 * tests/price-map.test.ts checks that every region in config/app-store.json has
 * exactly one tile and that no two tiles share a cell. `short` is only needed
 * when the region's name is too long for a tile.
 */
export type MapTile = { col: number; row: number; short?: string };

export const MAP_TILES: Record<string, MapTile> = {
  // Americas
  ca: { col: 0, row: 0 },
  us: { col: 0, row: 1 },
  mx: { col: 0, row: 2 },
  co: { col: 1, row: 3 },
  pe: { col: 0, row: 4 },
  br: { col: 1, row: 4 },
  cl: { col: 0, row: 5 },
  ar: { col: 1, row: 5 },
  // Europe
  se: { col: 5, row: 0 },
  gb: { col: 3, row: 1 },
  nl: { col: 4, row: 1 },
  de: { col: 5, row: 1 },
  pl: { col: 6, row: 1 },
  ua: { col: 7, row: 1 },
  es: { col: 3, row: 2 },
  fr: { col: 4, row: 2 },
  ch: { col: 5, row: 2 },
  it: { col: 6, row: 2 },
  tr: { col: 7, row: 2 },
  // Middle East and Africa
  eg: { col: 6, row: 3 },
  il: { col: 7, row: 3 },
  sa: { col: 8, row: 3, short: "沙特" },
  ae: { col: 9, row: 3 },
  ng: { col: 5, row: 4 },
  za: { col: 6, row: 5 },
  // Asia
  kz: { col: 9, row: 1, short: "哈萨克" },
  pk: { col: 9, row: 2 },
  cn: { col: 11, row: 1 },
  kr: { col: 12, row: 1 },
  jp: { col: 13, row: 1 },
  hk: { col: 11, row: 2 },
  tw: { col: 12, row: 2 },
  in: { col: 10, row: 3 },
  vn: { col: 11, row: 3 },
  ph: { col: 12, row: 3 },
  th: { col: 10, row: 4 },
  my: { col: 11, row: 4 },
  sg: { col: 11, row: 5 },
  id: { col: 12, row: 5, short: "印尼" },
  // Oceania
  au: { col: 12, row: 6 },
  nz: { col: 13, row: 6 },
};

export const MAP_COLS = Math.max(...Object.values(MAP_TILES).map((t) => t.col)) + 1;
export const MAP_ROWS = Math.max(...Object.values(MAP_TILES).map((t) => t.row)) + 1;
