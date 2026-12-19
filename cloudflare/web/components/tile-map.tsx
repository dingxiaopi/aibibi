/**
 * The tile map behind /map: one equal square per registered region, laid out by
 * shared/map-tiles.ts. No borders, coastlines or country shapes are drawn.
 */
import * as React from "react";
import { MAP_COLS, MAP_ROWS, MAP_TILES } from "../../shared/map-tiles";
import type { MapCell } from "../../shared/price-map";
import { REGION_SHORT_EN } from "../../shared/names-en";
import { EN } from "../lib/i18n";

/** Data attributes that pick the fill in price-map.css. */
function fillOf(cell: MapCell) {
  if (cell.kind !== "priced") return { "data-kind": cell.kind };
  return { "data-kind": "priced", "data-band": cell.band ?? undefined, "data-base": cell.code === "us" || undefined };
}

const nameOf = (cell: MapCell) => (cell.kind === "priced" ? cell.price.name : cell.excluded.name);

type Tip = { code: string; x: number; y: number; below: boolean };

export function TileMap({
  cells,
  selected,
  onSelect,
  label,
  tip,
}: {
  cells: Map<string, MapCell>;
  selected: string | null;
  onSelect: (code: string) => void;
  /** Accessible name of a region: its name and price summary. */
  label: (code: string) => string;
  /** Hover card content. */
  tip: (code: string) => React.ReactNode;
}) {
  const wrap = React.useRef<HTMLDivElement>(null);
  const [hover, setHover] = React.useState<Tip | null>(null);

  /** The card sits above the tile, or below it when there is no room above. */
  const atTile = (code: string, el: Element) => {
    const box = wrap.current?.getBoundingClientRect();
    if (!box) return;
    const r = el.getBoundingClientRect();
    const below = r.top - box.top < 150;
    setHover({ code, x: r.left + r.width / 2 - box.left, y: (below ? r.bottom : r.top) - box.top, below });
  };

  const width = wrap.current?.clientWidth ?? 0;
  return (
    <div className="map-canvas" ref={wrap} onPointerLeave={() => setHover(null)}>
      <div
        className="map-tiles"
        role="group"
        aria-label={EN ? "Tile map of prices by region" : "各地区价格方块图"}
        style={{ gridTemplateColumns: `repeat(${MAP_COLS}, minmax(0, 1fr))`, aspectRatio: `${MAP_COLS} / ${MAP_ROWS}` }}
      >
        {Object.entries(MAP_TILES).map(([code, t]) => {
          const cell = cells.get(code);
          if (!cell) return null;
          return (
            <button
              key={code}
              type="button"
              className="map-tile"
              style={{ gridColumn: t.col + 1, gridRow: t.row + 1 }}
              {...fillOf(cell)}
              aria-label={label(code)}
              aria-pressed={selected === code}
              onPointerEnter={(e) => {
                if (e.pointerType === "mouse") atTile(code, e.currentTarget);
              }}
              onPointerLeave={() => setHover((h) => (h?.code === code ? null : h))}
              onFocus={(e) => atTile(code, e.currentTarget)}
              onBlur={() => setHover((h) => (h?.code === code ? null : h))}
              onClick={() => onSelect(code)}
            >
              <span className="map-tile-code">{code.toUpperCase()}</span>
              <span className="map-tile-name">{(EN ? REGION_SHORT_EN[code] : t.short) ?? nameOf(cell)}</span>
            </button>
          );
        })}
      </div>
      {hover && (
        <div
          className="map-tip"
          role="tooltip"
          data-below={hover.below || undefined}
          style={{ left: Math.min(Math.max(hover.x, 120), Math.max(width - 120, 120)), top: hover.y }}
        >
          {tip(hover.code)}
        </div>
      )}
    </div>
  );
}
