/** Recording and reading App Store price changes in D1. */
import { validSnapshot, type Snapshot } from "../shared/app-prices";
import { changeFeed, historyChanges, historyResponse, type HistoryRow } from "../shared/price-history";
import { allHistory, insertHistory, latestHistory, planHistory, ROWS_PER_INSERT } from "./repo/price_history";
import { officialBody } from "./repo/official_snapshot";
import { noTable, noteReadFailure } from "./read-failures";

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
  // The first record of a price is a baseline, not a change.
  const known = new Set(latest.map((r) => `${r.app}/${r.plan}/${r.region}`));
  const changed = rows.filter((r) => known.has(`${r.app}/${r.plan}/${r.region}`));
  return { statements, recorded: rows.length, changed };
}

/** Recorded rows; none before migration 0013 runs, and none (uncached) when D1 cannot be read. */
async function historyRows(statement: D1PreparedStatement) {
  try {
    return (await statement.all<HistoryRow>()).results;
  } catch (error) {
    if (!noTable(error)) {
      noteReadFailure();
      console.log(JSON.stringify({ event: "history_read_error", error: String(error) }));
    }
    return [];
  }
}

export async function readHistory(env: Env, data: Snapshot, app: string, plan: string) {
  return historyResponse(data, app, plan, await historyRows(planHistory(env).bind(app, plan)));
}

/** Every recorded row. */
export const readAllHistory = (env: Env) => historyRows(allHistory(env));

export async function readChanges(env: Env, data: Snapshot) {
  return changeFeed(data, await readAllHistory(env));
}
