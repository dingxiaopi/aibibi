/**
 * Counts D1 reads that failed and were answered with a stand-in (the bundled
 * snapshot, an empty history). The public cache compares the count around a
 * response, so an answer built during an outage is never stored.
 */
let count = 0;

export const readFailures = () => count;
export const noteReadFailure = () => void count++;

/** Before the migrations have run a table simply does not exist; that is not an outage. */
export const noTable = (error: unknown) => String(error).includes("no such table");
