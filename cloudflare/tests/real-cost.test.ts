import assert from "node:assert/strict";
import test from "node:test";
import { appDetail, type PlanBoard, type RankedPrice, type Snapshot } from "../shared/app-prices";
import bundled from "../shared/official-prices.json";
import { parseExtra, realCost, yearlyPayback } from "../shared/real-cost";
import { verdict } from "../shared/verdict";

const data = bundled as unknown as Snapshot;
const now = Date.parse(data.collected_at) + 3_600_000;

test("the extra cost is read leniently, and nonsense is refused rather than guessed", () => {
  for (const [text, value] of [["", 0], [" 8 ", 8], ["12.5%", 12.5], ["12,5", 12.5], ["3％", 3], ["200", 200], ["5.", 5]] as const)
    assert.equal(parseExtra(text), value, text);
  for (const text of ["-5", "abc", "201", "1e2", "1.234", "1 2", "Infinity"]) assert.equal(parseExtra(text), null, text);
});

test("the premium is added to the bought price only, and a loss stays negative", () => {
  const base = { code: "us", price: 200, cny: 1400, usd: 200 };
  const target = { code: "ph", price: 9990, cny: 1000, usd: 140 };
  assert.deepEqual(realCost(base, target, "month", 10), {
    paid: { cny: 1100, usd: 154 },
    net: { cny: 300, usd: 46 },
    year: { cny: 3600, usd: 552 },
    local_year: 119880,
  });
  const loss = realCost(base, target, "month", 50);
  assert.equal(loss.net.cny, -100);
  assert.equal(loss.year.cny, -1200);
  const yearly = realCost(base, target, "year", 0);
  assert.equal(yearly.year.cny, 400, "a yearly price is one payment");
  assert.equal(yearly.local_year, 9990);
});

test("the saving disappears just past the break-even margin of the verdict", () => {
  const board = appDetail(data, "chatgpt", now)!.plans.find((b) => b.plan.id === "pro200-month")!;
  const v = verdict(board.us, board.lowest, "month")!;
  assert.ok(realCost(board.us!, board.lowest!, "month", v.breakEven).net.cny >= 0);
  assert.ok(realCost(board.us!, board.lowest!, "month", v.breakEven + 1).net.cny < 0);
});

const board = (id: string, period: "month" | "year", price: number, currency = "USD", monthly: string | null = null) =>
  ({
    plan: { id, label: id, period },
    prices: [{ code: "us", name: "US", currency, price, display_price: String(price) } as RankedPrice],
    monthly: monthly ? { id: monthly, label: monthly, period: "month" } : null,
  }) as PlanBoard;

test("a yearly plan pays off in the month after its price in monthly payments", () => {
  const at = (year: number, month: number) => {
    const boards = [board("p-month", "month", month), board("p-year", "year", year, "USD", "p-month")];
    const result = yearlyPayback(boards, boards[1], "us");
    assert.deepEqual(yearlyPayback(boards, boards[0], "us"), result, "either plan's page says the same");
    return [result!.months, result!.from];
  };
  assert.deepEqual(at(9990, 999), [10, 11], "ten months cost the same, the eleventh is cheaper");
  assert.deepEqual(at(5.7, 0.57), [10, 11], "inexact decimals");
  assert.deepEqual(at(105, 10), [10.5, 11]);
  assert.deepEqual(at(120, 10), [12, null]);
  assert.deepEqual(at(150, 10), [15, null]);
});

test("no payback without both prices in the same region and currency", () => {
  const month = board("p-month", "month", 10);
  const year = board("p-year", "year", 100, "EUR", "p-month");
  assert.equal(yearlyPayback([month, year], year, "us"), null);
  assert.equal(yearlyPayback([month], month, "us"), null);
  assert.equal(yearlyPayback([month, board("p-year", "year", 100, "USD", "p-month")], month, "jp"), null);
});
