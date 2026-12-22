/**
 * schema.org JSON-LD for the server-rendered pages. Offers carry the local
 * App Store list price exactly as observed (the collector prices every region
 * in its configured currency); converted amounts are never published as offers.
 */
import type { AppDetailResponse, AppsResponse, PlanBoard } from "../../shared/app-prices";
import { DATA_NOTES_I18N, planName } from "../../shared/app-store-meta";
import { SITE_NAME, SITE_NAME_EN, SITE_SAME_AS, siteName } from "../../shared/site";
import { HTML_LANG, localePath, type Lang } from "../../shared/i18n";

export const FEED_PATH = "/feed.xml";

/** `path` is the page path without a language prefix. */
export type Crumb = { name: string; path: string };

export function breadcrumbLd(origin: string, crumbs: Crumb[], lang: Lang = "zh") {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [{ name: siteName(lang), path: "/" }, ...crumbs].map((crumb, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: crumb.name,
      item: origin + localePath(lang, crumb.path),
    })),
  };
}

/** Who publishes the site: its names, address, icon and configured public profiles. */
const publisherLd = (origin: string, lang: Lang) => ({
  "@type": "Organization",
  "@id": `${origin}/#publisher`,
  name: siteName(lang),
  ...alternateName(lang),
  url: `${origin}/`,
  logo: `${origin}/icons/icon-512.png`,
  ...(SITE_SAME_AS.length ? { sameAs: SITE_SAME_AS } : {}),
});
const alternateName = (lang: Lang) =>
  SITE_NAME === SITE_NAME_EN ? {} : { alternateName: siteName(lang === "en" ? "zh" : "en") };

export function homeLd(origin: string, list: AppsResponse, lang: Lang = "zh") {
  return [
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: siteName(lang),
      ...alternateName(lang),
      url: origin + localePath(lang, "/"),
      inLanguage: HTML_LANG[lang],
      publisher: publisherLd(origin, lang),
    },
    {
      "@context": "https://schema.org",
      "@type": "ItemList",
      itemListElement: list.apps.map((app, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: app.name,
        url: origin + localePath(lang, `/apps/${app.id}`),
      })),
    },
  ];
}

/** The app with one offer per region that has a comparable price for the board's plan. */
export function appLd(origin: string, detail: AppDetailResponse, board: PlanBoard, path: string, lang: Lang = "zh") {
  const { app } = detail;
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: app.name,
    url: origin + localePath(lang, path),
    inLanguage: HTML_LANG[lang],
    sameAs: app.store_url,
    operatingSystem: "iOS",
    applicationCategory: "ProductivityApplication",
    author: { "@type": "Organization", name: app.provider },
    offers: board.prices.map((price) => ({
      "@type": "Offer",
      name: planName(board.plan, lang),
      price: price.price,
      priceCurrency: price.currency,
      eligibleRegion: { "@type": "Country", name: price.code.toUpperCase() },
      url: price.source_url,
      priceSpecification: {
        "@type": "PriceSpecification",
        price: price.price,
        priceCurrency: price.currency,
        // Apple lists every storefront tax-inclusive except the US and Canada.
        valueAddedTaxIncluded: price.tax === null,
      },
      // The observation time, not a promise the price still holds.
      validFrom: price.observed_at,
    })),
  };
}

/** The buying guide; dated by when its facts were last checked against Apple's pages. */
export function guideLd(origin: string, meta: { title: string; description: string }, checked: string, lang: Lang = "zh") {
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: meta.title,
    description: meta.description,
    url: origin + localePath(lang, "/guide"),
    inLanguage: HTML_LANG[lang],
    dateModified: checked,
    author: publisherLd(origin, lang),
    publisher: publisherLd(origin, lang),
  };
}

export function aboutLd(origin: string, lang: Lang = "zh") {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    inLanguage: HTML_LANG[lang],
    publisher: publisherLd(origin, lang),
    mainEntity: DATA_NOTES_I18N[lang].map(([question, answer]) => ({
      "@type": "Question",
      name: question,
      acceptedAnswer: { "@type": "Answer", text: answer },
    })),
  };
}
