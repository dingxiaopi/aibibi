/** Recording and reading App Store price changes in D1. */
import { validSnapshot, type Snapshot } from "../shared/app-prices";
import { changeFeed, historyChanges, historyResponse, type HistoryRow } from "../shared/price-history";
import { allHistory, insertHistory, latestHistory, planHistory, ROWS_PER_INSERT } from "./repo/price_history";
import { officialBody } from "./repo/official_snapshot";

export const CHANGES_API = "/api/changes";
export const PRICE_HISTORY_API = /^\/api\/apps\/([a-z0-9-]{1,40})\/([a-z0-9-]{1,40})\/history$/;

/**
 * Insert statements for the price changes in an accepted snapshot. With no
 * history yet, the snapshot already stored is recorded first as the baseline,
 * so history starts at the earliest observation the site has published.
 */
export async function historyStatements(env: Env, data: Snapshot) {
  const latest = (await latestHistory(env).all<HistoryRow>()).results;
  let rows: HistoryRow[] = [];
  if (!latest.length) {
    const stored = await officialBody(env).first<{ body: string }>();
    const previous: unknown = stored ? JSON.parse(stored.body) : null;
    if (validSnapshot(previous)) rows = historyChanges([], previous);
  }
  rows = rows.concat(historyChanges(latest.concat(rows), data));
  const statements: D1PreparedStatement[] = [];
  for (let i = 0; i < rows.length; i += ROWS_PER_INSERT) {
    const chunk = rows.slice(i, i + ROWS_PER_INSERT);
    statements.push(
      insertHistory(env, chunk.length).bind(
        ...chunk.flatMap((r) => [r.app, r.plan, r.region, r.observed_at, r.price, r.currency, r.display_price]),
      ),
    );
  }
  return { statements, recorded: rows.length };
}

export async function readHistory(env: Env, data: Snapshot, app: string, plan: string) {
  let rows: HistoryRow[] = [];
  try {
    rows = (await planHistory(env).bind(app, plan).all<HistoryRow>()).results;
  } catch {
    // Before migration 0013 runs there is simply no history yet.
  }
  return historyResponse(data, app, plan, rows);
}

/** Every recorded row; empty before migration 0013 runs. */
export async function readAllHistory(env: Env) {
  try {
    return (await allHistory(env).all<HistoryRow>()).results;
  } catch {
    return [];
  }
}

export async function readChanges(env: Env, data: Snapshot) {
  return changeFeed(data, await readAllHistory(env));
}
