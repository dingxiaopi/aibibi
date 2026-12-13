/** Prepared statements for recorded App Store price changes. */
const COLUMNS = "app,plan,region,observed_at,price,currency,display_price";
/** D1 allows at most 100 bound parameters per statement. */
export const ROWS_PER_INSERT = 14;

/** The latest recorded row of every app, plan and region. */
export const latestHistory = (env: Env) =>
  env.DB.prepare(
    `SELECT ${COLUMNS} FROM price_history h WHERE observed_at=(SELECT MAX(observed_at) FROM price_history WHERE app=h.app AND plan=h.plan AND region=h.region)`,
  );
export const planHistory = (env: Env) =>
  env.DB.prepare(`SELECT ${COLUMNS} FROM price_history WHERE app=? AND plan=? ORDER BY region,observed_at`);
export const insertHistory = (env: Env, rows: number) =>
  env.DB.prepare(
    `INSERT OR IGNORE INTO price_history(${COLUMNS}) VALUES ${Array(rows).fill("(?,?,?,?,?,?,?)").join(",")}`,
  );
export const allHistory = (env: Env) =>
  env.DB.prepare(`SELECT ${COLUMNS} FROM price_history ORDER BY app,plan,region,observed_at`);
