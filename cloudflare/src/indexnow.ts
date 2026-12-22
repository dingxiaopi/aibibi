/**
 * IndexNow: after a push that changed prices, tells participating search engines
 * which pages changed. Off unless the site configuration has an `indexNowKey`.
 * The key is public by design: engines check it at /{key}.txt.
 */
import { DEMO_MODE, INDEXNOW_KEY, SITE_URL } from "../shared/site";
import { LANGS, localePath } from "../shared/i18n";
import type { HistoryRow } from "../shared/price-history";
import { pricePages } from "./seo/price-pages";

const ENDPOINT = "https://api.indexnow.org/indexnow";

const enabled = (env: Env) => Boolean(INDEXNOW_KEY) && env.PUBLIC_SITE === "true" && !DEMO_MODE;
const keyPath = `/${INDEXNOW_KEY}.txt`;

export const indexNowKeyFile = (env: Env, path: string) =>
  enabled(env) && path === keyPath
    ? new Response(INDEXNOW_KEY, {
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" },
      })
    : null;

/** Submits every page that shows a changed price, in both languages. Failures are only logged. */
export async function announce(env: Env, changed: HistoryRow[]) {
  if (!enabled(env) || !changed.length) return;
  const paths = [...new Set(changed.flatMap(pricePages))];
  const urlList = LANGS.flatMap((lang) => paths.map((path) => SITE_URL + localePath(lang, path)));
  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host: new URL(SITE_URL).host, key: INDEXNOW_KEY, keyLocation: SITE_URL + keyPath, urlList }),
    });
    console.log(JSON.stringify({ event: "indexnow", status: response.status, urls: urlList.length }));
  } catch (error) {
    console.log(JSON.stringify({ event: "indexnow_error", error: String(error) }));
  }
}
