import type { RankedPrice, RegionDetailResponse } from "../../shared/app-prices";

export const priceKey = (app: string, plan: string) => `${app}/${plan}`;

/** One region's comparable prices by app and plan. */
export const pricesOf = (detail: RegionDetailResponse | null) =>
  new Map<string, RankedPrice>(
    (detail?.apps ?? []).flatMap(({ app, plans }) =>
      plans.flatMap(({ plan, price }) => (price ? [[priceKey(app.id, plan.id), price] as const] : [])),
    ),
  );
