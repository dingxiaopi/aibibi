import assert from "node:assert/strict";
import test from "node:test";
import { appsResponse, regionDetail, type Snapshot } from "../shared/app-prices";
import bundled from "../shared/official-prices.json";
import { homeVerdictText, homeVerdicts, verdict, verdictCaveat, verdictPlanName, verdictText } from "../shared/verdict";

const side = (code: string, cny: number, tax = false) => ({
  code,
  cny,
  usd: cny / 7,
  tax: tax ? { included: false as const, note: "n", source: "s" } : null,
});
const names = { base: "美国", lowest: "菲律宾" };

test("the verdict needs both a big enough share and a big enough yearly amount", () => {
  const worth = (base: number, low: number, period: "month" | "year" = "month") => verdict(side("us", base), side("ph", low), period)!.worth;
  assert.equal(worth(1000, 900), "worth", "10% and ¥1,200 a year");
  assert.equal(worth(1000, 920), "maybe", "8% is thin, however large the amount");
  assert.equal(worth(50, 25), "maybe", "50% but only ¥300 a year");
  assert.equal(worth(30, 15), "no", "50% but only ¥180 a year");
  assert.equal(worth(1000, 970), "no", "3%");
  assert.equal(worth(1000, 900, "year"), "no", "a yearly price is not multiplied by twelve");
  assert.equal(worth(500, 450), "worth", "exactly 10% and ¥600");
  assert.equal(verdict(side("us", 100), side("us", 100), "month")!.worth, "none");
});

test("no verdict without two comparable prices", () => {
  assert.equal(verdict(null, side("ph", 1), "month"), null);
  assert.equal(verdict(side("us", 100), undefined, "month"), null);
  assert.equal(verdict(side("us", 0), side("ph", 1), "month"), null);
});

test("the text states the saving, the break-even margin and untaxed list prices", () => {
  const v = verdict(side("us", 1342.7, true), side("ph", 1044.85), "month")!;
  assert.equal(verdictText(v, names, "month", "CNY", "zh"), "菲律宾最便宜，比美国每月省约 ¥298（22%），一年约 ¥3,574。");
  assert.equal(verdictCaveat(v, names, "zh"), "礼品卡溢价和汇损加起来超过 28% 就不省钱了。美国结账时另加税，实际差价可能更大。");
  assert.match(verdictText(v, { base: "United States", lowest: "Philippines" }, "month", "USD", "en"), /^The Philippines is the cheapest: about \$43 a month less than the United States \(22%\), or \$511 a year\.$/);
  assert.match(verdictCaveat(verdict(side("jp", 100), side("ca", 80, true), "month")!, { base: "日本", lowest: "加拿大" }, "zh"), /加拿大结账时另加税，实际差价会更小/);
  const no = verdict(side("us", 134), side("pk", 119), "month")!;
  assert.match(verdictText(no, names, "month", "CNY", "zh"), /不值得为它换区。$/);
});

test("the home summary judges every monthly plan with a US price once, biggest saving first", () => {
  const data = bundled as unknown as Snapshot;
  const list = appsResponse(data, Date.parse(data.collected_at));
  const rows = homeVerdicts(list);
  assert.ok(rows.length > 10 && rows.every((r) => r.plan.period === "month"));
  assert.equal(new Set(rows.map((r) => `${r.app.id}/${r.plan.id}`)).size, rows.length);
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i - 1].verdict.year.cny >= rows[i].verdict.year.cny);
  const worth = rows.filter((r) => r.verdict.worth === "worth").length;
  assert.ok(homeVerdictText(rows, "zh").intro.includes(`${rows.length} 个月付套餐`));
  assert.ok(worth > 0 && homeVerdictText(rows, "zh").intro.includes(`只有 ${worth} 个`));
  assert.match(homeVerdictText([], "en").intro, /none of 0/);
  assert.doesNotMatch(verdictPlanName(rows[0].plan, "zh"), /月付/);
  assert.doesNotMatch(verdictPlanName(rows[0].plan, "en"), /monthly/i);
});

test("the home summary can be judged against another region, naming it", () => {
  const data = bundled as unknown as Snapshot;
  const now = Date.parse(data.collected_at);
  const list = appsResponse(data, now);
  const jp = new Map(
    regionDetail(data, "jp", now)!.apps.flatMap((a) => a.plans.map((p) => [`${a.app.id}/${p.plan.id}`, p.price] as const)),
  );
  const rows = homeVerdicts(list, (app, plan) => jp.get(`${app}/${plan.id}`));
  assert.ok(rows.length > 10);
  for (const r of rows) {
    const base = jp.get(`${r.app.id}/${r.plan.id}`)!;
    assert.equal(r.verdict.saved.cny, Math.round((base.cny - r.lowest.cny) * 100) / 100);
  }
  assert.match(homeVerdictText(rows, "zh", "日本").intro, /和日本标价相比/);
  assert.match(homeVerdictText(rows, "en", "Japan").intro, /^Against Japan list prices/);
  assert.match(homeVerdictText(rows, "zh").intro, /和美区标价相比/);
});
