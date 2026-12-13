import { useState } from "react";
import { MapPin } from "lucide-react";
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
  return (
    <div className="region-picker">
      <MapPin size={15} />
      对比地区
      <Select value={code} onValueChange={onChange}>
        <SelectTrigger aria-label="对比地区">
          <SelectValue placeholder="选择地区" />
        </SelectTrigger>
        <SelectContent position="popper">
          {[...AREAS, null].map((area) => {
            const items = regions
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
