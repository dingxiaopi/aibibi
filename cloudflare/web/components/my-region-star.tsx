import { Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { trackEvent } from "@/components/umami";
import { MY_REGIONS_LIMIT, openMyRegions, useMyRegions } from "../lib/my-regions";
import "./my-regions.css";
import type { Dict } from "../../shared/i18n";
import { useText } from "../lib/i18n";

const zh = {
  mine: "我的地区",
  remove: (name: string) => `从我的地区移除${name}`,
  add: (name: string) => `把${name}加入我的地区`,
  full: (n: number) => `最多收藏 ${n} 个地区`,
  removeTitle: "从我的地区移除",
  addTitle: "加入我的地区",
  saved: "已在我的地区",
  count: (n: number) => `已收藏 ${n} 个地区`,
};
const en: typeof zh = {
  mine: "My regions",
  remove: (name: string) => `Remove ${name} from my regions`,
  add: (name: string) => `Add ${name} to my regions`,
  full: (n: number) => `You can save up to ${n} regions`,
  removeTitle: "Remove from my regions",
  addTitle: "Add to my regions",
  saved: "In my regions",
  count: (n: number) => `${n} saved ${n === 1 ? "region" : "regions"}`,
};
const TEXT: Dict<typeof zh> = { zh, en };

/** Opens the dialog; shows how many regions are saved. */
export function MyRegionsButton({ className }: { className?: string }) {
  const t = useText(TEXT);
  const { codes } = useMyRegions();
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className={`my-regions-button ${className ?? ""}`}
      onClick={openMyRegions}
      aria-haspopup="dialog"
    >
      <Star size={14} aria-hidden="true" data-filled={codes.length > 0 || undefined} />
      {t.mine}
      {codes.length > 0 && <small>{codes.length}</small>}
    </Button>
  );
}

/** Star toggle for one region. */
export function MyRegionStar({
  code,
  name,
  label = false,
  className,
}: {
  code: string;
  name: string;
  /** Show the text next to the star (region page header). */
  label?: boolean;
  className?: string;
}) {
  const t = useText(TEXT);
  const { codes, toggle } = useMyRegions();
  const mine = codes.includes(code);
  const full = !mine && codes.length >= MY_REGIONS_LIMIT;
  return (
    <Button
      type="button"
      variant={label ? "outline" : "ghost"}
      size={label ? "sm" : "icon"}
      className={`my-region-star ${className ?? ""}`}
      aria-pressed={mine}
      aria-label={label ? undefined : mine ? t.remove(name) : t.add(name)}
      title={full ? t.full(MY_REGIONS_LIMIT) : mine ? t.removeTitle : t.addTitle}
      disabled={full}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        trackEvent("my_regions", { action: mine ? "remove" : "add" });
        toggle(code);
      }}
    >
      <Star aria-hidden="true" data-filled={mine || undefined} />
      {label && (mine ? t.saved : t.addTitle)}
    </Button>
  );
}

/** Sidebar entry: opens the dialog instead of a page, so no new route or server page is needed. */
export function MyRegionsNavItem({ onNavigate }: { onNavigate?: () => void }) {
  const t = useText(TEXT);
  const { codes } = useMyRegions();
  return (
    <li>
      <button
        type="button"
        className="my-regions-nav"
        aria-haspopup="dialog"
        onClick={() => {
          onNavigate?.();
          openMyRegions();
        }}
      >
        <Star size={17} aria-hidden="true" data-filled={codes.length > 0 || undefined} />
        <span>{t.mine}</span>
        {codes.length > 0 && <small title={t.count(codes.length)}>{codes.length}</small>}
      </button>
    </li>
  );
}
