import * as React from "react";
import { Check, Search, Star, X } from "lucide-react";
import {
  AREAS,
  AREA_NAMES,
  type AppRef,
  type PlanBoard,
  type RankedPrice,
  type RegionRef,
} from "../../shared/app-prices";
import { beijingTime, planName } from "../../shared/app-store-meta";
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

const PRIVACY = "只保存在这个浏览器里，不需要登录，也不会上传。";

/** One dialog for the whole site, opened by `openMyRegions()`. */
export function MyRegionsDialog() {
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => onOpenMyRegions(() => setOpen(true)), []);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="my-regions-dialog gap-0 p-0 sm:max-w-[560px]">
        <DialogTitle className="my-regions-dialog-title">
          <Star size={18} aria-hidden="true" data-filled />
          我的地区
        </DialogTitle>
        <DialogDescription className="my-regions-dialog-description">
          选出你有 Apple 账户的地区（最多 {MY_REGIONS_LIMIT}{" "}
          个），首页、套餐页和同档对比会把它们排在前面并找出其中最便宜的，省钱计算器会预选它们。
          {PRIVACY}
        </DialogDescription>
        {open && <RegionChooser onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function RegionChooser({ onDone }: { onDone: () => void }) {
  const regions = useRegions();
  const { codes, toggle, set } = useMyRegions();
  const [query, setQuery] = React.useState("");
  const all = regions.data?.regions ?? [];
  const byCode = new Map(all.map((r) => [r.code, r]));
  const text = query.trim().toLowerCase();
  const shown = all.filter(
    (r) => !text || r.name.includes(text) || r.code === text || r.currency.toLowerCase().includes(text),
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
              aria-label={`移除${byCode.get(code)?.name ?? code}`}
            >
              {byCode.get(code)?.name ?? code.toUpperCase()}
              <X aria-hidden="true" />
            </Button>
          ))
        ) : (
          <span>还没有收藏地区。勾选下面的地区，或在排行、地区页点星标收藏。</span>
        )}
      </div>
      <label className="my-regions-search">
        <Search size={15} aria-hidden="true" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜地区或币种，如 土耳其、TRY"
          aria-label="搜地区或币种"
        />
      </label>
      <div className="my-regions-list">
        {!regions.data ? (
          <p className="store-empty">{regions.error ?? "正在读取地区…"}</p>
        ) : !groups.length ? (
          <p className="store-empty">没有匹配的地区。</p>
        ) : (
          groups.map(([area, items]) => (
            <fieldset key={area ?? "other"}>
              <legend>{area ? AREA_NAMES[area] : "其他"}</legend>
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
        <small>{full ? `已达上限 ${MY_REGIONS_LIMIT} 个` : `已选 ${codes.length} / ${MY_REGIONS_LIMIT}`}</small>
        <Button type="button" variant="ghost" size="sm" disabled={!codes.length} onClick={() => set([])}>
          清空
        </Button>
        <Button type="button" size="sm" onClick={onDone}>
          <Check aria-hidden="true" />
          完成
        </Button>
      </footer>
    </>
  );
}

/** "Same as the lowest" or how far above the global lowest the cheapest of my regions is. */
function vsLowest(mine: RankedPrice, lowest: RankedPrice | null) {
  const pct = aboveLowest(mine, lowest);
  if (pct === null || !lowest) return null;
  if (pct === 0)
    return {
      text: mine.code === lowest.code ? "就是全球最低" : "与全球最低持平",
      where: null,
      tone: "cheaper" as const,
    };
  return { text: `比全球最低贵 ${pct}%`, where: `最低在${lowest.name}`, tone: "pricier" as const };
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
  const { codes } = useMyRegions();
  if (!codes.length)
    return (
      <div className="my-regions-cta">
        <Star size={16} aria-hidden="true" />
        <span>收藏你有 Apple 账户的地区，这里会显示其中最便宜的一个。</span>
        <Button type="button" variant="outline" size="sm" onClick={openMyRegions}>
          选择我的地区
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
          你的地区里最便宜的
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
              {cheapest.tax && " · 不含税"}
              <TaxNote price={cheapest} currency={currency} compact />
            </small>
          </div>
          <div>
            {vs && (
              <span className="store-delta" data-tone={vs.tone}>
                {vs.text}
                {vs.where && `（${vs.where}）`}
              </span>
            )}
            <small>
              全球第 {cheapest.rank} / {board.prices.length} · 采集于{" "}
              <time dateTime={cheapest.observed_at}>{beijingTime(cheapest.observed_at)}</time>
            </small>
          </div>
        </div>
      ) : (
        <p className="store-empty">你收藏的地区暂时都没有这个套餐的可比价格。</p>
      )}
      {(priced.length > 1 || missing.length > 0) && (
        <ul className="my-regions-others">
          {priced.slice(1).map((p) => (
            <li key={p.code}>
              <span>{p.name}</span>
              <span className="store-local">{p.display_price}</span>
              <b>{converted(p, currency)}</b>
              <small>第 {p.rank}</small>
              {onPick && (
                <Button type="button" variant="ghost" size="xs" onClick={() => onPick(p.code)}>
                  设为对比
                </Button>
              )}
            </li>
          ))}
          {missing.map((e) => (
            <li key={e.code} data-missing>
              <span>{e.name}</span>
              <span className="store-none">
                {REASON_NAMES[e.reason]}
                {e.observed_at && `（最后观察 ${beijingTime(e.observed_at)}）`}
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
  const { codes } = useMyRegions();
  const regions = useRegions();
  if (!codes.length)
    return (
      <div className="my-regions-cta">
        <Star size={16} aria-hidden="true" />
        <span>收藏你有 Apple 账户的地区，就能直接看到每个套餐在你的地区里哪里最便宜。{PRIVACY}</span>
        <Button type="button" variant="outline" size="sm" onClick={openMyRegions}>
          选择我的地区
        </Button>
      </div>
    );
  const names = codes
    .map((c) => regions.data?.regions.find((r: RegionRef) => r.code === c)?.name)
    .filter(Boolean)
    .join("、");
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
        {names && `你的地区：${names}。`}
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
                    {cheapest.tax && " · 不含税"}
                    <TaxNote price={cheapest} currency={currency} compact />
                  </span>
                  <span className="store-delta" data-tone={vs?.tone}>
                    {vs?.text ?? ""}
                    {vs?.where && <small>{vs.where}</small>}
                  </span>
                  <time dateTime={cheapest.observed_at}>{beijingTime(cheapest.observed_at)}</time>
                </>
              ) : (
                <span className="store-none">你的地区暂无可比较的 App Store 价格</span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
