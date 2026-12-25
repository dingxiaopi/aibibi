/**
 * "Is it worth buying in another region?": a verdict from two list prices of the
 * same plan. It uses recorded prices and the snapshot's exchange rates only.
 * Gift card premiums, bank spreads and the effort of changing region are not
 * known, so the break-even margin is stated instead of an assumed cost.
 * Pure functions shared by the Worker, the browser and tests.
 */
import type { AppsResponse, AppSummary, PlanRef, RankedPrice } from "./app-prices";
import { planName } from "./app-store-meta";
import type { Dict, Lang } from "./i18n";

export type Worth = "worth" | "maybe" | "no" | "none";
/** Yearly savings are in CNY, the currency rankings are sorted by. */
export const VERDICT_RULE = { worth: { pct: 10, year: 600 }, maybe: { pct: 5, year: 240 } } as const;

type Side = Pick<RankedPrice, "code" | "cny" | "usd" | "tax">;
export type Verdict = {
  worth: Worth;
  /** Saved per billing period and per year (twelve months, or one yearly payment). */
  saved: { cny: number; usd: number };
  year: { cny: number; usd: number };
  pct: number;
  /** Extra cost, in percent of the cheaper price, at which nothing is saved. */
  breakEven: number;
  /** Which of the two list prices still has tax added at checkout. */
  untaxed: "base" | "lowest" | "both" | null;
};

const cents = (value: number) => Math.round(value * 100) / 100;

/** Buying at `lowest` instead of `base`; null when either price is not comparable. */
export function verdict(
  base: Side | null | undefined,
  lowest: Side | null | undefined,
  period: PlanRef["period"],
): Verdict | null {
  if (!base || !lowest || !(base.cny > 0) || !(lowest.cny > 0)) return null;
  const times = period === "month" ? 12 : 1;
  const saved = { cny: cents(Math.max(0, base.cny - lowest.cny)), usd: cents(Math.max(0, base.usd - lowest.usd)) };
  const year = { cny: cents(saved.cny * times), usd: cents(saved.usd * times) };
  const share = saved.cny / base.cny;
  const reaches = (rule: { pct: number; year: number }) => share * 100 >= rule.pct && year.cny >= rule.year;
  return {
    worth:
      base.code === lowest.code || saved.cny === 0
        ? "none"
        : reaches(VERDICT_RULE.worth)
          ? "worth"
          : reaches(VERDICT_RULE.maybe)
            ? "maybe"
            : "no",
    saved,
    year,
    pct: Math.round(share * 100),
    breakEven: Math.floor((saved.cny / lowest.cny) * 100),
    untaxed: base.tax ? (lowest.tax ? "both" : "base") : lowest.tax ? "lowest" : null,
  };
}

const zhLabels: Record<Worth, string> = { worth: "值得考虑", maybe: "有该区账户再考虑", no: "不建议换区", none: "不用换区" };
export const WORTH_LABELS: Dict<Record<Worth, string>> = {
  zh: zhLabels,
  en: { worth: "Worth considering", maybe: "Only with an account there", no: "Not worth switching", none: "No need to switch" },
};

const whole = (v: { cny: number; usd: number }, currency: "CNY" | "USD") =>
  (currency === "USD" ? `$${Math.round(v.usd)}` : `¥${Math.round(v.cny)}`).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** "每月省约 ¥298" / "Save about $43 a month", rounded: the conversion is approximate. */
export function savedText(v: Verdict, period: PlanRef["period"], currency: "CNY" | "USD", lang: Lang) {
  const amount = whole(v.saved, currency);
  if (lang === "en") return `Save about ${amount} a ${period}`;
  return `${period === "month" ? "每月" : "每年"}省约 ${amount}`;
}

/** "the United States", "the Philippines"; other region names take no article. */
const article = (name: string) => (/^(United |Philippines|Netherlands)/.test(name) ? `the ${name}` : name);
const sentence = (text: string) => text[0].toUpperCase() + text.slice(1);

/** The verdict in one or two sentences. */
export function verdictText(
  v: Verdict,
  names: { base: string; lowest: string },
  period: PlanRef["period"],
  currency: "CNY" | "USD",
  lang: Lang,
) {
  const { base, lowest } = names;
  const year = whole(v.year, currency);
  if (lang === "en") {
    if (v.worth === "none") return sentence(`${article(base)} already has the lowest list price.`);
    const save = `${sentence(article(lowest))} is the cheapest: about ${whole(v.saved, currency)} a ${period} less than ${article(base)} (${v.pct}%)${period === "month" ? `, or ${year} a year` : ""}.`;
    return v.worth === "no" ? `${save} That hardly pays for the effort of changing region.` : save;
  }
  if (v.worth === "none") return `${base}标价已经是最低。`;
  const save = `${lowest}最便宜，比${base}${savedText(v, period, currency, lang)}（${v.pct}%）${period === "month" ? `，一年约 ${year}` : ""}。`;
  return v.worth === "no" ? `${save}差价太小，不值得为它换区。` : save;
}

/** When the saving disappears, and how tax not shown in the list prices shifts it. */
export function verdictCaveat(v: Verdict, names: { base: string; lowest: string }, lang: Lang) {
  if (v.worth === "none") return "";
  if (lang === "en") {
    const tax = {
      base: ` ${sentence(article(names.base))} adds tax at checkout, so the real gap may be larger.`,
      lowest: ` ${sentence(article(names.lowest))} adds tax at checkout, so the real gap is smaller.`,
      both: " Both list prices exclude tax.",
    };
    return `Nothing is saved once gift card premiums and exchange losses exceed ${v.breakEven}%.${v.untaxed ? tax[v.untaxed] : ""}`;
  }
  const tax = {
    base: `${names.base}结账时另加税，实际差价可能更大。`,
    lowest: `${names.lowest}结账时另加税，实际差价会更小。`,
    both: "两地标价都不含税。",
  };
  return `礼品卡溢价和汇损加起来超过 ${v.breakEven}% 就不省钱了。${v.untaxed ? tax[v.untaxed] : ""}`;
}

export type PlanVerdict = { app: AppSummary; plan: AppSummary["plans"][number]; lowest: RankedPrice; verdict: Verdict };

/**
 * Monthly plans of every app judged against the comparison region's price, biggest
 * yearly saving first. Without `base` that is the US, whose prices the list carries.
 */
export function homeVerdicts(
  list: AppsResponse,
  base: (app: string, plan: AppSummary["plans"][number]) => RankedPrice | null | undefined = (_, plan) => plan.us,
): PlanVerdict[] {
  return list.apps
    .flatMap((app) =>
      app.plans.flatMap((plan) => {
        const v = plan.period === "month" ? verdict(base(app.id, plan), plan.lowest, plan.period) : null;
        return v && plan.lowest ? [{ app, plan, lowest: plan.lowest, verdict: v }] : [];
      }),
    )
    .sort((a, b) => b.verdict.year.cny - a.verdict.year.cny);
}

const summary: Dict<{ title: string; intro: (worth: number, total: number, base: string | null) => string }> = {
  zh: {
    title: "值不值得跨区买？",
    intro: (worth, total, base) =>
      worth
        ? `${total} 个月付套餐和${base ?? "美区"}标价相比，只有 ${worth} 个值得考虑跨区。`
        : `${total} 个月付套餐和${base ?? "美区"}标价相比，目前没有一个值得专门跨区。`,
  },
  en: {
    title: "Is buying in another region worth it?",
    intro: (worth, total, base) =>
      worth
        ? `Against ${base ?? "US"} list prices, ${worth} of ${total} monthly plans are worth considering in another region.`
        : `Against ${base ?? "US"} list prices, none of ${total} monthly plans is worth changing region for.`,
  },
};
/** `base` names the comparison region when it is not the US. */
export const homeVerdictText = (rows: PlanVerdict[], lang: Lang, base: string | null = null) => ({
  title: summary[lang].title,
  intro: summary[lang].intro(rows.filter((r) => r.verdict.worth === "worth").length, rows.length, base),
});

/** Plan names without the period: the home summary lists monthly plans only. */
export const verdictPlanName = (plan: PlanRef, lang: Lang) =>
  planName(plan, lang).replace(lang === "en" ? / \(?monthly\)?$/i : / 月付$/, "");

/** Apple's own steps before an account can change region. */
export const REGION_CHANGE_URL: Dict<string> = {
  zh: "https://support.apple.com/zh-cn/118283",
  en: "https://support.apple.com/en-us/118283",
};
export const REGION_CHANGE_STEPS: Dict<{ title: string; steps: string[]; source: string }> = {
  zh: {
    title: "换区前先确认：",
    steps: [
      "Apple 账户余额要先用完。",
      "妨碍换区的订阅要先取消，并等到当期结束。",
      "可能需要填写新地区的有效付款方式。",
    ],
    source: "Apple 官方说明",
  },
  en: {
    title: "Before you change region:",
    steps: [
      "Spend your remaining Apple Account balance first.",
      "Cancel subscriptions that block the change and wait until their period ends.",
      "You might need a valid payment method for the new region.",
    ],
    source: "Apple's instructions",
  },
};
