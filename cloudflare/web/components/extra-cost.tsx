import * as React from "react";
import type { Dict } from "../../shared/i18n";
import { MAX_EXTRA, parseExtra } from "../../shared/real-cost";
import { useText } from "../lib/i18n";
import { usePreference } from "../lib/use-preference";
import { Input } from "@/components/ui/input";

const TEXT: Dict<{ label: string; hint: string; invalid: string }> = {
  zh: {
    label: "溢价 + 汇损",
    hint: "填你买礼品卡、换汇实际多花的百分比；本站没有这类数据，默认按 0 计算。",
    invalid: `请填 0 到 ${MAX_EXTRA} 之间的数字，最多两位小数。`,
  },
  en: {
    label: "Premium + FX loss",
    hint: "Enter the percentage you really lose on gift cards and currency exchange. This site has no such data, so it starts at 0.",
    invalid: `Enter a number from 0 to ${MAX_EXTRA}, with at most two decimals.`,
  },
};

/** The reader's own premium, remembered in this browser and shared by the plan pages and the planner. */
export function useExtraCost() {
  const [saved, setSaved] = usePreference("bijia-extra-cost", "0");
  const [text, setText] = React.useState(saved === "0" ? "" : saved);
  return {
    text,
    /** Null while the field holds something unreadable. */
    extra: parseExtra(text),
    /** Whether a premium was already saved when the page opened. */
    entered: saved !== "0",
    change: (next: string) => {
      setText(next);
      const value = parseExtra(next);
      if (value !== null) setSaved(String(value));
    },
  };
}
export type ExtraCostState = ReturnType<typeof useExtraCost>;

export function ExtraCostInput({ state, hintId }: { state: ExtraCostState; hintId: string }) {
  const t = useText(TEXT);
  return (
    <label className="extra-cost">
      <span>{t.label}</span>
      <span className="real-cost-input">
        <Input
          inputMode="decimal"
          value={state.text}
          placeholder="0"
          aria-invalid={state.extra === null}
          aria-describedby={hintId}
          onChange={(e) => state.change(e.target.value)}
        />
        %
      </span>
    </label>
  );
}

export function ExtraCostHint({ state, id }: { state: ExtraCostState; id: string }) {
  const t = useText(TEXT);
  return (
    <p id={id} className="store-caption" role={state.extra === null ? "alert" : undefined}>
      {state.extra === null ? t.invalid : t.hint}
    </p>
  );
}
