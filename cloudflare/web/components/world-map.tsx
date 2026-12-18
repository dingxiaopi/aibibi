/**
 * The SVG world map behind /map. Geometry is the pre-projected, public-domain
 * Natural Earth outline in web/maps/world.json (see scripts/build-world-map.mjs);
 * this module is loaded lazily so other pages never download it.
 */
import * as React from "react";
import world from "../maps/world.json";
import type { MapCell } from "../../shared/price-map";

type Geometry = {
  width: number;
  height: number;
  background: string;
  regions: Record<string, string>;
  points: Record<string, [number, number]>;
};
const MAP = world as unknown as Geometry;

/** Data attributes that pick the fill in price-map.css. */
function fillOf(cell: MapCell | undefined) {
  if (!cell) return { "data-kind": "none" };
  if (cell.kind !== "priced") return { "data-kind": cell.kind };
  return { "data-kind": "priced", "data-band": cell.band ?? undefined, "data-base": cell.code === "us" || undefined };
}

type Tip = { code: string; x: number; y: number; below: boolean };

export default function WorldMap({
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
  const codes = React.useMemo(
    () => [...new Set([...Object.keys(MAP.regions), ...Object.keys(MAP.points)])].filter((c) => cells.has(c)),
    [cells],
  );

  const place = (code: string, clientX: number, clientY: number) => {
    const box = wrap.current?.getBoundingClientRect();
    if (!box) return;
    const y = clientY - box.top;
    setHover({ code, x: clientX - box.left, y, below: y < 150 });
  };
  /** Small regions are reached through their point; their outline is then only a mouse target. */
  const handlers = (code: string, focusable = true) => ({
    ...(focusable
      ? { tabIndex: 0, role: "button", "aria-label": label(code), "aria-pressed": selected === code }
      : { "aria-hidden": true }),
    onPointerMove: (e: React.PointerEvent) => {
      if (e.pointerType === "mouse") place(code, e.clientX, e.clientY);
    },
    onPointerLeave: () => setHover((h) => (h?.code === code ? null : h)),
    onClick: () => onSelect(code),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        onSelect(code);
      }
    },
    onFocus: (e: React.FocusEvent<SVGElement>) => {
      const r = e.currentTarget.getBoundingClientRect();
      place(code, r.left + r.width / 2, r.top + r.height / 2);
    },
    onBlur: () => setHover((h) => (h?.code === code ? null : h)),
  });

  const outline = (code: string | null | undefined, kind: string) =>
    code && cells.has(code) ? (
      <g className="map-outline" data-outline={kind} aria-hidden="true">
        {MAP.regions[code] && <path d={MAP.regions[code]} />}
        {MAP.points[code] && <circle cx={MAP.points[code][0]} cy={MAP.points[code][1]} r={6} />}
      </g>
    ) : null;

  const width = wrap.current?.clientWidth ?? 0;
  return (
    <div className="map-canvas" ref={wrap} onPointerLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${MAP.width} ${MAP.height}`} role="group" aria-label="各地区价格地图">
        <defs>
          <pattern id="map-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" className="map-hatch-bg" />
            <line x1="0" y1="0" x2="0" y2="6" className="map-hatch-line" />
          </pattern>
          <pattern id="map-dots" width="4" height="4" patternUnits="userSpaceOnUse">
            <rect width="4" height="4" className="map-dots-bg" />
            <circle cx="2" cy="2" r="1.1" className="map-dots-dot" />
          </pattern>
        </defs>
        <path className="map-land" d={MAP.background} aria-hidden="true" />
        {codes.map((code) =>
          MAP.regions[code] ? (
            <path
              key={code}
              className="map-region"
              d={MAP.regions[code]}
              {...fillOf(cells.get(code))}
              {...handlers(code, !MAP.points[code])}
            />
          ) : null,
        )}
        {outline(selected, "selected")}
        {hover?.code !== selected && outline(hover?.code, "hover")}
        {Object.entries(MAP.points)
          .filter(([code]) => cells.has(code))
          .map(([code, [cx, cy]]) => (
            <g key={code} className="map-point" {...fillOf(cells.get(code))} {...handlers(code)}>
              <circle className="map-point-hit" cx={cx} cy={cy} r={13} />
              <circle className="map-point-dot" cx={cx} cy={cy} r={5} />
            </g>
          ))}
      </svg>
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
