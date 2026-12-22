import config from "../.local/site.json" with { type: "json" };
export const SITE_NAME = config.name;
/** The name on English pages; the same as SITE_NAME unless configured. */
export const SITE_NAME_EN = config.nameEn;
export const siteName = (lang: "zh" | "en") => (lang === "en" ? SITE_NAME_EN : SITE_NAME);
/** The publisher's own public profiles or repository, for structured data. */
export const SITE_SAME_AS: string[] = config.sameAs;
/** Public IndexNow key; empty turns submissions off. */
export const INDEXNOW_KEY = config.indexNowKey;
export const SITE_URL = config.url;
export const SITE_TAGLINE = config.tagline;
export const SITE_DESCRIPTION = config.description;
export const SITE_LOGO = config.logo;
export const SITE_FAVICON = config.favicon;
export const SITE_REDIRECT_HOSTS: string[] = config.redirectHosts;
export const ANALYTICS_SCRIPT = config.analyticsScript;
export const ANALYTICS_ID = config.analyticsId;
export const DEMO_MODE = config.demo;
export const TELEGRAM_GROUP = config.telegramGroup;
export const TELEGRAM_QR = config.telegramQr;
export const SITE_NETWORK = config.siteNetwork;
export const siteOrigin = (requestOrigin: string) => {
  const url = new URL(requestOrigin);
  return url.origin === SITE_URL || SITE_REDIRECT_HOSTS.includes(url.host)
    ? SITE_URL : url.origin;
};

