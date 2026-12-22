/**
 * App Store prices change when the collector pushes a snapshot, not on deploy.
 * Each isolate checks the stored version at most once a minute and keeps the
 * parsed snapshot; the bundled file is used until the first push (or before
 * the table exists). When D1 cannot be read, the last good snapshot stays in
 * use; an isolate that has none yet shows the bundled one, uncached.
 */
import bundled from "../shared/official-prices.json";
import { validSnapshot, type Snapshot } from "../shared/app-prices";
import { json, body } from "./auth";
import { hash, now } from "./domain";
import { officialBody, officialVersion, saveOfficial } from "./repo/official_snapshot";
import { historyStatements } from "./price-history";
import type { HistoryRow } from "../shared/price-history";
import { announce } from "./indexnow";
import { noTable, noteReadFailure } from "./read-failures";
import { DEMO_MODE } from "../shared/site";

const CHECK_MS = 60_000;
/** Wait after a failed read, so an outage is not met with a query per request. */
const RETRY_MS = 5_000;
const MAX_BYTES = 2_000_000;
let snapshot = bundled as unknown as Snapshot;
/** Version in use: a stored sha256, "bundled", or "" while nothing has been read successfully. */
let current = "";
let nextCheck = 0;
let pending: Promise<void> | null = null;

const useBundled = () => {
  snapshot = bundled as unknown as Snapshot;
  current = "bundled";
};

async function refresh(env: Env) {
  try {
    const version = await officialVersion(env).first<{ sha256: string }>();
    if (!version) useBundled();
    else if (version.sha256 !== current) {
      const row = await officialBody(env).first<{ sha256: string; body: string }>();
      const data: unknown = row ? JSON.parse(row.body) : null;
      if (row && validSnapshot(data)) {
        snapshot = data;
        current = row.sha256;
      } else if (!current) useBundled();
    }
    nextCheck = Date.now() + CHECK_MS;
  } catch (error) {
    if (noTable(error)) {
      useBundled();
      nextCheck = Date.now() + CHECK_MS;
      return;
    }
    console.log(JSON.stringify({ event: "snapshot_read_error", error: String(error), kept: current || "none" }));
    nextCheck = Date.now() + RETRY_MS;
  }
}

/** The snapshot in use: the latest valid push read so far, otherwise the bundled one. */
export async function loadSnapshot(env: Env): Promise<Snapshot> {
  if (Date.now() >= nextCheck)
    await (pending ??= refresh(env).finally(() => {
      pending = null;
    }));
  if (!current) noteReadFailure();
  return snapshot;
}

/**
 * The time prices are judged against (fresh or older than the stale limit).
 * A demo shows the bundled sample snapshot as it was when collected, so it
 * does not turn stale a week after the snapshot was committed. Observation
 * times are shown unchanged; only the reference time differs.
 */
export const snapshotNow = (data: Snapshot) => (DEMO_MODE ? Date.parse(data.collected_at) : Date.now());

/** Collector push. Older snapshots are refused so a delayed run cannot roll prices back. */
export async function ingestSnapshot(request: Request, env: Env, ctx: ExecutionContext) {
  const data = await body(request, MAX_BYTES);
  if (!validSnapshot(data)) return json({ error: "价格快照格式无效" }, 400);
  const text = JSON.stringify(data);
  const sha256 = await hash(text);
  const stored = await officialVersion(env).first<{ collected_at: string; sha256: string }>();
  if (stored?.sha256 === sha256)
    return json({ ok: true, changed: false, collected_at: data.collected_at, sha256 });
  if (stored && Date.parse(data.collected_at) < Date.parse(stored.collected_at))
    return json({ error: "快照早于线上版本", collected_at: stored.collected_at }, 409);
  let history = { statements: [] as D1PreparedStatement[], recorded: 0, changed: [] as HistoryRow[] };
  try {
    history = await historyStatements(env, data);
  } catch (error) {
    // Prices still update if migration 0013 has not run yet; nothing else is skipped.
    if (!noTable(error)) throw error;
  }
  // One batch: the snapshot and its recorded changes are stored together or not at all.
  await env.DB.batch([saveOfficial(env).bind(data.collected_at, sha256, text, now()), ...history.statements]);
  nextCheck = 0;
  ctx.waitUntil(announce(env, history.changed));
  return json({ ok: true, changed: true, collected_at: data.collected_at, sha256, history: history.recorded });
}
