import { MapPin } from "lucide-react";
import { AREAS, AREA_NAMES, type Area, type RegionRef } from "../../shared/app-prices";
import type { Dict } from "../../shared/i18n";
import { LANG, useText } from "../lib/i18n";

const TEXT: Dict<{ label: string; choose: string; other: string; areas: Record<Area, string> }> = {
  zh: { label: "对比地区", choose: "选择地区", other: "其他", areas: AREA_NAMES },
  en: {
    label: "Compare with",
    choose: "Choose a region",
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
  return (
    <div className="region-picker">
      <MapPin size={15} />
      {t.label}
      <Select value={code} onValueChange={onChange}>
        <SelectTrigger aria-label={t.label}>
          <SelectValue placeholder={t.choose} />
        </SelectTrigger>
        <SelectContent position="popper">
          {[...AREAS, null].map((area) => {
            const items = regions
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
