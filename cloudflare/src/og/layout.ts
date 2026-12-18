/**
 * The share image as a satori element tree (plain objects, no React runtime).
 * Text comes from shared/og-card.ts; this file only places it. The Chinese text
 * here is part of the font subset (scripts/og-fonts.mjs reads this file).
 */
import { STALE_DAYS } from "../../shared/app-prices";
import { OG_HEIGHT, OG_WIDTH, type OgCard, type OgTone, type OgVersus } from "../../shared/og-card";

export type Node = { type: string; props: Record<string, unknown> & { style?: Record<string, unknown> } };
type Child = Node | string | null | false;

export const FONT_FAMILY = '"Noto Sans", "Noto Sans SC"';
const PAD = 64;
const COLOR = {
  text: "#f4f7ff",
  soft: "#c9d6ee",
  muted: "#8ea2c8",
  accent: "#38bde6",
  brand: "#6198ff",
  line: "rgba(148, 170, 214, 0.22)",
  cheaper: "#4ade80",
  pricier: "#fbbf24",
  neutral: "#c9d6ee",
};
const TONE_BG: Record<OgTone, string> = {
  cheaper: "rgba(74, 222, 128, 0.14)",
  pricier: "rgba(251, 191, 36, 0.14)",
  neutral: "rgba(148, 170, 214, 0.14)",
};

/** A flex box; satori needs an explicit display on boxes with several children. */
function box(style: Record<string, unknown>, ...children: Child[]): Node {
  const kids = children.filter((c): c is Node | string => c !== null && c !== false);
  return { type: "div", props: { style: { display: "flex", ...style }, children: kids } };
}

/** One line of text that ends with an ellipsis instead of wrapping. */
const line = (text: string, style: Record<string, unknown>) =>
  box({ flexShrink: 0, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis", ...style }, text);

function header(card: OgCard, logo: string | null) {
  return box(
    { alignItems: "center", justifyContent: "space-between", width: "100%" },
    box(
      { alignItems: "center", gap: 16 },
      logo ? { type: "img", props: { src: logo, width: 56, height: 36, style: { width: 56, height: 36 } } } : null,
      line(card.site.name, { fontSize: 32, fontWeight: 700, color: COLOR.text }),
    ),
    line(card.kicker, { fontSize: 24, color: COLOR.muted, maxWidth: 760 }),
  );
}

function footer(card: OgCard) {
  return box(
    {
      marginTop: "auto",
      paddingTop: 20,
      borderTop: `2px solid ${COLOR.line}`,
      alignItems: "flex-end",
      justifyContent: "space-between",
      width: "100%",
    },
    box(
      { flexDirection: "column", gap: 6, maxWidth: 860 },
      card.observed ? line(card.observed, { fontSize: 24, color: COLOR.soft }) : null,
      line(card.footnote, { fontSize: 20, color: COLOR.muted }),
    ),
    line(card.site.host, { fontSize: 26, fontWeight: 700, color: COLOR.brand }),
  );
}

const pill = (v: OgVersus, size: number) =>
  box(
    {
      fontSize: size,
      fontWeight: 700,
      color: COLOR[v.tone],
      backgroundColor: TONE_BG[v.tone],
      borderRadius: 999,
      padding: `${Math.round(size * 0.3)}px ${Math.round(size * 0.7)}px`,
    },
    v.text,
  );

function planBody(card: Extract<OgCard, { kind: "plan" }>) {
  const title = line(card.title, { fontSize: card.title.length > 22 ? 46 : 56, fontWeight: 700, color: COLOR.text, marginTop: 24 });
  if (!card.lowest)
    return [
      title,
      box(
        { flexDirection: "column", marginTop: 56, gap: 16 },
        line("暂无可比较的 App Store 价格", { fontSize: 44, fontWeight: 700, color: COLOR.soft }),
        line(`缺价、未上架、待核对、采集失败或超过 ${STALE_DAYS} 天的价格不参与比较`, { fontSize: 26, color: COLOR.muted }),
      ),
    ];
  const low = card.lowest;
  const priceSize = low.price.length > 12 ? 60 : 76;
  return [
    title,
    box(
      { marginTop: 26, alignItems: "flex-end", justifyContent: "space-between", width: "100%" },
      box(
        { flexDirection: "column", maxWidth: 440 },
        line("全球最低价地区", { fontSize: 26, color: COLOR.muted }),
        line(low.region, { fontSize: low.region.length > 5 ? 60 : 76, fontWeight: 700, color: COLOR.accent, marginTop: 6 }),
      ),
      box(
        { flexDirection: "column", alignItems: "flex-end", maxWidth: 640 },
        box(
          { alignItems: "baseline", gap: 12 },
          line(low.price, { fontSize: priceSize, fontWeight: 700, color: COLOR.text }),
          line(low.per, { fontSize: 30, color: COLOR.soft }),
        ),
        line(low.converted, { fontSize: 28, color: COLOR.soft, marginTop: 4 }),
      ),
    ),
    box(
      { marginTop: 26, alignItems: "center", gap: 20, width: "100%" },
      card.versus ? pill(card.versus, 30) : null,
      card.us ? line(card.us, { fontSize: 26, color: COLOR.soft, maxWidth: 700 }) : null,
    ),
    low.tax ? line(`${low.region}${low.tax}`, { fontSize: 22, color: COLOR.pricier, marginTop: 14 }) : null,
  ];
}

function tierBody(card: Extract<OgCard, { kind: "tier" }>) {
  const rowHeight = card.rows.length > 7 ? 34 : 42;
  const size = card.rows.length > 7 ? 22 : 25;
  const rows = card.rows.map((row, i) =>
    box(
      {
        alignItems: "center",
        height: rowHeight,
        width: "100%",
        flexShrink: 0,
        borderTop: i ? `1px solid ${COLOR.line}` : "none",
        fontSize: size,
      },
      line(row.plan, { width: 310, fontWeight: 700, color: COLOR.text }),
      row.region
        ? box(
            { flex: 1, alignItems: "center" },
            line(row.region, { width: 150, color: COLOR.accent, fontWeight: 700 }),
            line(row.price!, { width: 250, color: COLOR.text }),
            line(row.converted!, { width: 150, color: COLOR.soft }),
            row.versus
              ? box({ flex: 1, justifyContent: "flex-end", color: COLOR[row.versus.tone], whiteSpace: "nowrap" }, row.versus.text)
              : null,
          )
        : line("暂无可比较的 App Store 价格", { flex: 1, color: COLOR.muted }),
    ),
  );
  return [
    line(card.title, { fontSize: 38, fontWeight: 700, color: COLOR.text, marginTop: 18, marginBottom: 8 }),
    box({ flexDirection: "column", width: "100%" }, ...rows),
    card.more ? line(`另有 ${card.more} 个套餐，见页面`, { fontSize: 20, color: COLOR.muted, marginTop: 6 }) : null,
  ];
}

export function cardTree(card: OgCard, logo: string | null): Node {
  return box(
    {
      width: OG_WIDTH,
      height: OG_HEIGHT,
      flexDirection: "column",
      padding: `${PAD - 18}px ${PAD}px ${PAD - 24}px`,
      backgroundColor: "#0b1220",
      backgroundImage: "linear-gradient(135deg, #0b1220 0%, #10203f 60%, #0e2a4a 100%)",
      fontFamily: FONT_FAMILY,
      color: COLOR.text,
    },
    header(card, logo),
    ...(card.kind === "plan" ? planBody(card) : tierBody(card)),
    footer(card),
  );
}
