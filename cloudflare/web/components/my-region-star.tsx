import { Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { trackEvent } from "@/components/umami";
import { MY_REGIONS_LIMIT, openMyRegions, useMyRegions } from "../lib/my-regions";
import "./my-regions.css";

/** Opens the dialog; shows how many regions are saved. */
export function MyRegionsButton({ className }: { className?: string }) {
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
      我的地区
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
      aria-label={label ? undefined : mine ? `从我的地区移除${name}` : `把${name}加入我的地区`}
      title={full ? `最多收藏 ${MY_REGIONS_LIMIT} 个地区` : mine ? "从我的地区移除" : "加入我的地区"}
      disabled={full}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        trackEvent("my_regions", { action: mine ? "remove" : "add" });
        toggle(code);
      }}
    >
      <Star aria-hidden="true" data-filled={mine || undefined} />
      {label && (mine ? "已在我的地区" : "加入我的地区")}
    </Button>
  );
}

/** Sidebar entry: opens the dialog instead of a page, so no new route or server page is needed. */
export function MyRegionsNavItem({ onNavigate }: { onNavigate?: () => void }) {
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
        <span>我的地区</span>
        {codes.length > 0 && <small title={`已收藏 ${codes.length} 个地区`}>{codes.length}</small>}
      </button>
    </li>
  );
}
