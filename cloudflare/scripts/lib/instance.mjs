import { existsSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
export const fromRoot = (path) => {
  let ancestor = resolve(root, path);
  const missing = [];
  while (!existsSync(ancestor)) {
    missing.unshift(basename(ancestor));
    ancestor = dirname(ancestor);
  }
  return resolve(realpathSync(ancestor), ...missing);
};
export function loadSiteConfig(env = process.env) {
  const defaults = JSON.parse(readFileSync(fromRoot("config/site.json"), "utf8"));
  const path = fromRoot(env.BIJIA_SITE_CONFIG || ".local/site.json");
  if (env.BIJIA_SITE_CONFIG && !existsSync(path)) throw Error("Explicit site configuration does not exist");
  const local = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {};
  if (!local || typeof local !== "object" || Array.isArray(local)) throw Error("Site configuration must be a JSON object");
  // Only public, known fields are bundled into the browser and Worker.
  const config = Object.fromEntries(Object.keys(defaults).map((key) => [key, local[key] ?? defaults[key]]));
  // An installation with its own name does not inherit this project's English one.
  if (local.name && !local.nameEn) config.nameEn = config.name;
  for (const key of ["name", "nameEn", "tagline", "description", "logo", "favicon"])
    if (typeof config[key] !== "string" || !config[key].trim()) throw Error(`Invalid site ${key}`);
  const origin = new URL(config.url);
  if (!["http:", "https:"].includes(origin.protocol) || origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash)
    throw Error("Site url must be an HTTP(S) origin without credentials, path or query");
  config.url = origin.origin;
  if (!Array.isArray(config.redirectHosts) || config.redirectHosts.some((host) => typeof host !== "string" || !/^[a-z0-9.-]+(?::\d+)?$/i.test(host)))
    throw Error("Invalid redirectHosts");
  if (typeof config.demo !== "boolean") throw Error("Invalid demo flag");
  if (typeof config.analyticsScript !== "string" || typeof config.analyticsId !== "string") throw Error("Invalid analytics configuration");
  if (config.analyticsScript) {
    const url = new URL(config.analyticsScript);
    if (url.protocol !== "https:" || url.username || url.password) throw Error("Analytics must use HTTPS");
  }
  for (const key of ["logo", "favicon"])
    if (!config[key].startsWith("/") || config[key].startsWith("//")) throw Error(`${key} must be a local asset path`);
  // Optional operator links: a community group and a list of the operator's other sites. Empty hides them.
  for (const key of ["telegramGroup", "siteNetwork"]) {
    if (typeof config[key] !== "string") throw Error(`Invalid ${key}`);
    if (config[key] && new URL(config[key]).protocol !== "https:") throw Error(`${key} must use HTTPS`);
  }
  if (typeof config.telegramQr !== "string" || (config.telegramQr && (!config.telegramQr.startsWith("/") || config.telegramQr.startsWith("//"))))
    throw Error("telegramQr must be a local asset path");
  if (!Array.isArray(config.sameAs) || config.sameAs.some((link) => typeof link !== "string" || !URL.canParse(link) || new URL(link).protocol !== "https:"))
    throw Error("sameAs must be a list of HTTPS links");
  if (typeof config.indexNowKey !== "string" || (config.indexNowKey && !/^[A-Za-z0-9-]{8,128}$/.test(config.indexNowKey)))
    throw Error("indexNowKey must be 8 to 128 letters, digits or dashes");
  return config;
}
