import { useState } from "react";
import { MapPin, Star } from "lucide-react";
import { useMyRegions } from "../lib/my-regions";
import { AREAS, AREA_NAMES, type RegionRef } from "../../shared/app-prices";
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
  // Saved regions come first in their own group (each region appears once).
  const { codes } = useMyRegions();
  const mine = codes.flatMap((c) => regions.filter((r) => r.code === c));
  const rest = regions.filter((r) => !codes.includes(r.code));
  return (
    <div className="region-picker">
      <MapPin size={15} />
      对比地区
      <Select value={code} onValueChange={onChange}>
        <SelectTrigger aria-label="对比地区">
          <SelectValue placeholder="选择地区" />
        </SelectTrigger>
        <SelectContent position="popper">
          {mine.length > 0 && (
            <SelectGroup>
              <SelectLabel className="region-picker-mine">
                <Star size={12} aria-hidden="true" data-filled />
                我的地区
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
              .sort((a, b) => a.name.localeCompare(b.name, "zh"));
            return items.length ? (
              <SelectGroup key={area ?? "other"}>
                <SelectLabel>{area ? AREA_NAMES[area] : "其他"}</SelectLabel>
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
