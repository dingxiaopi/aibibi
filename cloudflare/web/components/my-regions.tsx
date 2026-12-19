import * as React from "react";
import { Check, Search, Star, X } from "lucide-react";
import {
  AREAS,
  type AppRef,
  type PlanBoard,
  type RankedPrice,
  type RegionRef,
} from "../../shared/app-prices";
import type { Dict } from "../../shared/i18n";
import { LANG, LIST_SEP, showPlan as planName, showTime as beijingTime, useText } from "../lib/i18n";
import { AREA_LABELS } from "@/components/region-picker";
import { Link } from "@/components/link";
import { BrandIcon } from "@/components/brand-icon";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { TaxNote, converted } from "@/components/app-prices";
import { APP_BRAND, REASON_NAMES, useRegions, type Currency } from "../lib/app-store";
import {
  MY_REGIONS_LIMIT,
  aboveLowest,
  mineInBoard,
  onOpenMyRegions,
  openMyRegions,
  useMyRegions,
} from "../lib/my-regions";
import { MyRegionsButton } from "@/components/my-region-star";
import "./my-regions.css";

export { MyRegionStar, MyRegionsButton } from "@/components/my-region-star";

const zh = {
  privacy: "只保存在这个浏览器里，不需要登录，也不会上传。",
  title: "我的地区",
  intro: (limit: number) =>
    `选出你有 Apple 账户的地区（最多 ${limit} 个），首页、套餐页和同档对比会把它们排在前面并找出其中最便宜的，省钱计算器会预选它们。`,
  remove: (name: string) => `移除${name}`,
  empty: "还没有收藏地区。勾选下面的地区，或在排行、地区页点星标收藏。",
  searchPlaceholder: "搜地区或币种，如 土耳其、TRY",
  searchLabel: "搜地区或币种",
  loading: "正在读取地区…",
  noMatch: "没有匹配的地区。",
  other: "其他",
  full: (n: number) => `已达上限 ${n} 个`,
  count: (n: number, limit: number) => `已选 ${n} / ${limit}`,
  clear: "清空",
  done: "完成",
  isLowest: "就是全球最低",
  sameAsLowest: "与全球最低持平",
  above: (pct: number) => `比全球最低贵 ${pct}%`,
  lowestIn: (region: string) => `最低在${region}`,
  boardCta: "收藏你有 Apple 账户的地区，这里会显示其中最便宜的一个。",
  choose: "选择我的地区",
  boardTitle: "你的地区里最便宜的",
  exclTax: " · 不含税",
  paren: (text: string) => `（${text}）`,
  globalRank: (rank: number, total: number) => `全球第 ${rank} / ${total} · 采集于`,
  noneInMine: "你收藏的地区暂时都没有这个套餐的可比价格。",
  rank: (rank: number) => `第 ${rank}`,
  pick: "设为对比",
  lastSeen: (at: string) => `（最后观察 ${at}）`,
  listCta: (privacy: string) => `收藏你有 Apple 账户的地区，就能直接看到每个套餐在你的地区里哪里最便宜。${privacy}`,
  yours: (names: string) => `你的地区：${names}。`,
  noneHere: "你的地区暂无可比较的 App Store 价格",
};
const en: typeof zh = {
  privacy: "Saved only in this browser: no sign-in and nothing is uploaded.",
  title: "My regions",
  intro: (limit: number) =>
    `Choose the regions you have an Apple Account in (up to ${limit}). The home, plan and same-tier pages list them first and find the cheapest of them, and the savings planner preselects them. `,
  remove: (name: string) => `Remove ${name}`,
  empty: "No saved regions yet. Tick regions below, or tap the star in a ranking or on a region page.",
  searchPlaceholder: "Search regions or currencies, e.g. Turkey, TRY",
  searchLabel: "Search regions or currencies",
  loading: "Loading regions…",
  noMatch: "No region matches.",
  other: "Other",
  full: (n: number) => `Limit of ${n} reached`,
  count: (n: number, limit: number) => `${n} of ${limit} chosen`,
  clear: "Clear",
  done: "Done",
  isLowest: "The global lowest",
  sameAsLowest: "Same as the global lowest",
  above: (pct: number) => `${pct}% above the global lowest`,
  lowestIn: (region: string) => `lowest in ${region}`,
  boardCta: "Save the regions you have an Apple Account in to see the cheapest of them here.",
  choose: "Choose my regions",
  boardTitle: "Cheapest of your regions",
  exclTax: " · excl. tax",
  paren: (text: string) => ` (${text})`,
  globalRank: (rank: number, total: number) => `${rank} of ${total} worldwide · collected`,
  noneInMine: "None of your saved regions has a comparable price for this plan yet.",
  rank: (rank: number) => `#${rank}`,
  pick: "Compare",
  lastSeen: (at: string) => ` (last observed ${at})`,
  listCta: (privacy: string) =>
    `Save the regions you have an Apple Account in to see where each plan is cheapest among them. ${privacy}`,
  yours: (names: string) => ` Your regions: ${names}.`,
  noneHere: "No comparable App Store price in your regions",
};
const TEXT: Dict<typeof zh> = { zh, en };

/** One dialog for the whole site, opened by `openMyRegions()`. */
export function MyRegionsDialog() {
  const t = useText(TEXT);
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => onOpenMyRegions(() => setOpen(true)), []);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="my-regions-dialog gap-0 p-0 sm:max-w-[560px]">
        <DialogTitle className="my-regions-dialog-title">
          <Star size={18} aria-hidden="true" data-filled />
          {t.title}
        </DialogTitle>
        <DialogDescription className="my-regions-dialog-description">
          {t.intro(MY_REGIONS_LIMIT)}
          {t.privacy}
        </DialogDescription>
        {open && <RegionChooser onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function RegionChooser({ onDone }: { onDone: () => void }) {
  const t = useText(TEXT);
  const regions = useRegions();
  const { codes, toggle, set } = useMyRegions();
  const [query, setQuery] = React.useState("");
  const all = regions.data?.regions ?? [];
  const byCode = new Map(all.map((r) => [r.code, r]));
  const text = query.trim().toLowerCase();
  const shown = all.filter(
    (r) => !text || r.name.toLowerCase().includes(text) || r.code === text || r.currency.toLowerCase().includes(text),
  );
  const groups = [...AREAS, null]
    .map((area) => [area, shown.filter((r) => r.area === area)] as const)
    .filter(([, items]) => items.length);
  const full = codes.length >= MY_REGIONS_LIMIT;
  return (
    <>
      <div className="my-regions-selected" aria-live="polite">
        {codes.length ? (
          codes.map((code) => (
            <Button
              key={code}
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => toggle(code)}
              aria-label={t.remove(byCode.get(code)?.name ?? code)}
            >
              {byCode.get(code)?.name ?? code.toUpperCase()}
              <X aria-hidden="true" />
            </Button>
          ))
        ) : (
          <span>{t.empty}</span>
        )}
      </div>
      <label className="my-regions-search">
        <Search size={15} aria-hidden="true" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t.searchPlaceholder}
          aria-label={t.searchLabel}
        />
      </label>
      <div className="my-regions-list">
        {!regions.data ? (
          <p className="store-empty">{regions.error || t.loading}</p>
        ) : !groups.length ? (
          <p className="store-empty">{t.noMatch}</p>
        ) : (
          groups.map(([area, items]) => (
            <fieldset key={area ?? "other"}>
              <legend>{area ? AREA_LABELS[area] : t.other}</legend>
              {items.map((r) => {
                const checked = codes.includes(r.code);
                return (
                  <label key={r.code} data-checked={checked || undefined}>
                    <Checkbox checked={checked} disabled={!checked && full} onCheckedChange={() => toggle(r.code)} />
                    <span>{r.name}</span>
                    <small>{r.currency}</small>
                  </label>
                );
              })}
            </fieldset>
          ))
        )}
      </div>
      <footer className="my-regions-footer">
        <small>{full ? t.full(MY_REGIONS_LIMIT) : t.count(codes.length, MY_REGIONS_LIMIT)}</small>
        <Button type="button" variant="ghost" size="sm" disabled={!codes.length} onClick={() => set([])}>
          {t.clear}
        </Button>
        <Button type="button" size="sm" onClick={onDone}>
          <Check aria-hidden="true" />
          {t.done}
        </Button>
      </footer>
    </>
  );
}

/** "Same as the lowest" or how far above the global lowest the cheapest of my regions is. */
function vsLowest(mine: RankedPrice, lowest: RankedPrice | null) {
  const t = TEXT[LANG];
  const pct = aboveLowest(mine, lowest);
  if (pct === null || !lowest) return null;
  if (pct === 0)
    return {
      text: mine.code === lowest.code ? t.isLowest : t.sameAsLowest,
      where: null,
      tone: "cheaper" as const,
    };
  return { text: t.above(pct), where: t.lowestIn(lowest.name), tone: "pricier" as const };
}

/** Plan page: the cheapest of my regions for this plan, and how my other regions compare. */
export function MyRegionsBoard({
  board,
  currency,
  onPick,
}: {
  board: PlanBoard;
  currency: Currency;
  /** Make a region the comparison region of the ranking. */
  onPick?: (code: string) => void;
}) {
  const t = useText(TEXT);
  const { codes } = useMyRegions();
  if (!codes.length)
    return (
      <div className="my-regions-cta">
        <Star size={16} aria-hidden="true" />
        <span>{t.boardCta}</span>
        <Button type="button" variant="outline" size="sm" onClick={openMyRegions}>
          {t.choose}
        </Button>
      </div>
    );
  const { priced, missing, cheapest } = mineInBoard(board, codes);
  const vs = cheapest ? vsLowest(cheapest, board.lowest) : null;
  return (
    <section className="my-regions-board" aria-labelledby="my-regions-board-title">
      <header>
        <h2 id="my-regions-board-title">
          <Star size={16} aria-hidden="true" data-filled />
          {t.boardTitle}
        </h2>
        <MyRegionsButton />
      </header>
      {cheapest ? (
        <div className="my-regions-best">
          <div>
            <Link href={`/regions/${cheapest.code}`}>{cheapest.name}</Link>
            <strong>{converted(cheapest, currency)}</strong>
            <small>
              {cheapest.display_price}
              {cheapest.tax && t.exclTax}
              <TaxNote price={cheapest} currency={currency} compact />
            </small>
          </div>
          <div>
            {vs && (
              <span className="store-delta" data-tone={vs.tone}>
                {vs.text}
                {vs.where && t.paren(vs.where)}
              </span>
            )}
            <small>
              {t.globalRank(cheapest.rank, board.prices.length)}{" "}
              <time dateTime={cheapest.observed_at}>{beijingTime(cheapest.observed_at)}</time>
            </small>
          </div>
        </div>
      ) : (
        <p className="store-empty">{t.noneInMine}</p>
      )}
      {(priced.length > 1 || missing.length > 0) && (
        <ul className="my-regions-others">
          {priced.slice(1).map((p) => (
            <li key={p.code}>
              <span>{p.name}</span>
              <span className="store-local">{p.display_price}</span>
              <b>{converted(p, currency)}</b>
              <small>{t.rank(p.rank)}</small>
              {onPick && (
                <Button type="button" variant="ghost" size="xs" onClick={() => onPick(p.code)}>
                  {t.pick}
                </Button>
              )}
            </li>
          ))}
          {missing.map((e) => (
            <li key={e.code} data-missing>
              <span>{e.name}</span>
              <span className="store-none">
                {REASON_NAMES[e.reason]}
                {e.observed_at && t.lastSeen(beijingTime(e.observed_at))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

type BoardRow = { app: Pick<AppRef, "id" | "name">; board: PlanBoard };

/**
 * One row per plan: the cheapest of my regions, cheapest plan first; plans
 * without a comparable price in my regions go last. Shown on the home and tier pages.
 */
export function MyRegionsCheapest({
  rows,
  currency,
  title,
  caption,
}: {
  rows: BoardRow[];
  currency: Currency;
  title: string;
  caption: string;
}) {
  const t = useText(TEXT);
  const { codes } = useMyRegions();
  const regions = useRegions();
  if (!codes.length)
    return (
      <div className="my-regions-cta">
        <Star size={16} aria-hidden="true" />
        <span>{t.listCta(t.privacy)}</span>
        <Button type="button" variant="outline" size="sm" onClick={openMyRegions}>
          {t.choose}
        </Button>
      </div>
    );
  const names = codes
    .map((c) => regions.data?.regions.find((r: RegionRef) => r.code === c)?.name)
    .filter(Boolean)
    .join(LIST_SEP);
  const list = rows
    .map((row) => ({ ...row, cheapest: mineInBoard(row.board, codes).cheapest }))
    .sort((a, b) => (a.cheapest?.cny ?? Infinity) - (b.cheapest?.cny ?? Infinity));
  return (
    <section className="store-section my-regions-section">
      <div className="my-regions-section-head">
        <h2>
          <Star size={17} aria-hidden="true" data-filled />
          {title}
        </h2>
        <MyRegionsButton />
      </div>
      <p className="store-caption">
        {caption}
        {names && t.yours(names)}
      </p>
      <ul className="tier-cheapest my-regions-cheapest">
        {list.map(({ app, board, cheapest }) => {
          const vs = cheapest ? vsLowest(cheapest, board.lowest) : null;
          return (
            <li key={`${app.id}/${board.plan.id}`}>
              <Link href={`/apps/${app.id}/${board.plan.id}`} className="tier-plan">
                <BrandIcon category={APP_BRAND[app.id]} size={18} />
                {planName(board.plan)}
              </Link>
              {cheapest ? (
                <>
                  <Link href={`/regions/${cheapest.code}`} className="tier-region">
                    {cheapest.name}
                  </Link>
                  <strong className="tier-amount">{converted(cheapest, currency)}</strong>
                  <span className="store-local">
                    {cheapest.display_price}
                    {cheapest.tax && t.exclTax}
                    <TaxNote price={cheapest} currency={currency} compact />
                  </span>
                  <span className="store-delta" data-tone={vs?.tone}>
                    {vs?.text ?? ""}
                    {vs?.where && <small>{vs.where}</small>}
                  </span>
                  <time dateTime={cheapest.observed_at}>{beijingTime(cheapest.observed_at)}</time>
                </>
              ) : (
                <span className="store-none">{t.noneHere}</span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
