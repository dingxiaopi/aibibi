import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  APP_NAMES,
  appMeta,
  beijingTime,
  boardSummary,
  homeMeta,
  money,
  planName,
  selectedBoard,
  signedPercent,
  yuan,
} from "../shared/app-store-meta";
import type { AppDetailResponse, AppsResponse, PlanBoard, RankedPrice } from "../shared/app-prices";

const price = (code: string, name: string, cny: number, display: string): RankedPrice => ({
  code, name, currency: "X", area: null, tax: null, rank: 1, price: cny, display_price: display, cny,
  usd: cny / 7, vs_us: null, observed_at: "2026-12-12T00:00:00Z", source_url: "https://apps.apple.com/", mark: null,
  vs_monthly: null,
});
const board = (changes: Partial<PlanBoard> = {}): PlanBoard => {
  const lowest = price("ph", "菲律宾", 104.3, "₱ 999.00");
  const us = price("us", "美国", 133.77, "$19.99");
  const highest = price("co", "哥伦比亚", 190.7, "$ 99.900,00");
  return {
    plan: { id: "plus-month", label: "ChatGPT Plus", period: "month" },
    prices: [lowest, us, highest], lowest, us, highest, save_vs_highest: 45, save_vs_us: 22, excluded: [], monthly: null,
    ...changes,
  };
};

test("amounts use two decimals with thousands separators", () => {
  assert.equal(yuan(1042.96), "¥1,042.96");
  assert.equal(yuan(104.3), "¥104.30");
  assert.equal(yuan(1234567.5), "¥1,234,567.50");
  assert.equal(money(3022.014, "USD"), "$3,022.01");
  assert.equal(signedPercent(5), "+5%");
  assert.equal(signedPercent(-22), "-22%");
  assert.equal(signedPercent(0), "0%");
});

test("times are shown in UTC+8 and invalid ones are labelled", () => {
  assert.equal(beijingTime("2026-12-12T05:39:55+00:00"), "2026-12-12 13:39 (UTC+8)");
  assert.equal(beijingTime("2026-12-31T20:00:00Z"), "2027-01-01 04:00 (UTC+8)");
  assert.equal(beijingTime("soon"), "时间未知");
});

test("plan names add the billing period only for monthly plans", () => {
  assert.equal(planName({ id: "a", label: "ChatGPT Plus", period: "month" }), "ChatGPT Plus 月付");
  assert.equal(planName({ id: "b", label: "ChatGPT Plus 年付", period: "year" }), "ChatGPT Plus 年付");
});

test("the summary states the lowest region and savings, and omits what is unknown", () => {
  assert.equal(
    boardSummary(board()),
    "ChatGPT Plus 月付 在 3 个地区的 App Store 有可比价格，最低是菲律宾，₱ 999.00，约 ¥104.30，比最高的哥伦比亚（约 ¥190.70）便宜 45%，比美区（$19.99）便宜 22%。",
  );
  const usCheapest = board();
  usCheapest.lowest = usCheapest.us;
  assert.doesNotMatch(boardSummary(usCheapest), /比美区/);
  assert.equal(
    boardSummary(board({ prices: [], lowest: null, highest: null, us: null, save_vs_highest: null, save_vs_us: null })),
    "ChatGPT Plus 月付 暂无可比较的 App Store 价格。",
  );
});

test("app pages use the featured plan unless a plan is named", () => {
  const year = board({ plan: { id: "plus-year", label: "ChatGPT Plus 年付", period: "year" } });
  const detail = {
    app: { id: "chatgpt", name: "ChatGPT", provider: "OpenAI", app_store_id: "1", store_url: "" },
    featured: "plus-month",
    plans: [year, board()],
  } as unknown as AppDetailResponse;
  assert.equal(selectedBoard(detail)?.plan.id, "plus-month");
  assert.equal(selectedBoard(detail, "plus-year")?.plan.id, "plus-year");
  assert.equal(selectedBoard(detail, "nope"), null);
  assert.match(appMeta(detail).title, /^ChatGPT 各地区 App Store 订阅价格对比/);
  assert.match(appMeta(detail, "plus-year").title, /^ChatGPT Plus 年付 哪个区最便宜/);
});

test("APP_NAMES lists every configured app in order, so page copy never misses one", () => {
  const config = JSON.parse(readFileSync("../config/app-store.json", "utf8")) as { apps: { name: string }[] };
  assert.equal(APP_NAMES, config.apps.map((app) => app.name).join("、"));
});

test("home title and description stay short instead of naming every app", () => {
  const meta = homeMeta({ apps: Array.from({ length: 9 }, () => ({})), regions: 50 } as unknown as AppsResponse);
  assert.match(meta.title, /^ChatGPT、Claude 等 9 款 AI 订阅哪个区 App Store 最便宜 · /);
  assert.ok(meta.title.length <= 50, meta.title);
  assert.match(meta.description, /等 9 款 AI 应用在 50 个地区/);
  assert.ok(meta.description.length <= 120, meta.description);
  assert.match(homeMeta(null).title, /等 9 款/);
});
