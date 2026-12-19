import { useState } from "react";
import { MapPin, Star } from "lucide-react";
import { useMyRegions } from "../lib/my-regions";
import { AREAS, AREA_NAMES, type Area, type RegionRef } from "../../shared/app-prices";
import type { Dict } from "../../shared/i18n";
import { LANG, useText } from "../lib/i18n";

const TEXT: Dict<{ label: string; choose: string; mine: string; other: string; areas: Record<Area, string> }> = {
  zh: { label: "对比地区", choose: "选择地区", mine: "我的地区", other: "其他", areas: AREA_NAMES },
  en: {
    label: "Compare with",
    choose: "Choose a region",
    mine: "My regions",
    other: "Other",
    areas: { asia: "Asia", americas: "Americas", europe: "Europe", africa: "Africa", oceania: "Oceania" },
  },
};
export const AREA_LABELS = TEXT[LANG].areas;
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "./ui/select";

export function usePreference(key: string, fallback: string) {
  const [value, setValue] = useState(() => {
    try {
      return localStorage.getItem(key) || fallback;
    } catch {
      return fallback;
    }
  });
  return [
    value,
    (next: string) => {
      if (!next) return;
      setValue(next);
      try {
        localStorage.setItem(key, next);
      } catch {
        /* Session only. */
      }
    },
  ] as const;
}

export function RegionPicker({
  regions,
  code,
  onChange,
}: {
  regions: RegionRef[];
  code: string;
  onChange: (value: string) => void;
}) {
  const t = useText(TEXT);
  // Saved regions come first in their own group (each region appears once).
  const { codes } = useMyRegions();
  const mine = codes.flatMap((c) => regions.filter((r) => r.code === c));
  const rest = regions.filter((r) => !codes.includes(r.code));
  return (
    <div className="region-picker">
      <MapPin size={15} />
      {t.label}
      <Select value={code} onValueChange={onChange}>
        <SelectTrigger aria-label={t.label}>
          <SelectValue placeholder={t.choose} />
        </SelectTrigger>
        <SelectContent position="popper">
          {mine.length > 0 && (
            <SelectGroup>
              <SelectLabel className="region-picker-mine">
                <Star size={12} aria-hidden="true" data-filled />
                {t.mine}
              </SelectLabel>
              {mine.map((r) => (
                <SelectItem key={r.code} value={r.code}>
                  {r.name}
                </SelectItem>
              ))}
            </SelectGroup>
          )}
          {[...AREAS, null].map((area) => {
            const items = rest
              .filter((r) => r.area === area)
              .sort((a, b) => a.name.localeCompare(b.name, LANG));
            return items.length ? (
              <SelectGroup key={area ?? "other"}>
                <SelectLabel>{area ? t.areas[area] : t.other}</SelectLabel>
                {items.map((r) => (
                  <SelectItem key={r.code} value={r.code}>
                    {r.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            ) : null;
          })}
        </SelectContent>
      </Select>
    </div>
  );
}
