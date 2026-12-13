/**
 * schema.org JSON-LD for the server-rendered pages. Offers carry the local
 * App Store list price exactly as observed (the collector prices every region
 * in its configured currency); converted amounts are never published as offers.
 */
import type { AppDetailResponse, AppsResponse, PlanBoard } from "../../shared/app-prices";
import { DATA_NOTES, planName } from "../../shared/app-store-meta";
import { SITE_NAME } from "../../shared/site";

export const FEED_PATH = "/feed.xml";

export type Crumb = { name: string; path: string };

export function breadcrumbLd(origin: string, crumbs: Crumb[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [{ name: SITE_NAME, path: "/" }, ...crumbs].map((crumb, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: crumb.name,
      item: origin + crumb.path,
    })),
  };
}

export function homeLd(origin: string, list: AppsResponse) {
  return [
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: SITE_NAME,
      url: `${origin}/`,
      inLanguage: "zh-CN",
    },
    {
      "@context": "https://schema.org",
      "@type": "ItemList",
      itemListElement: list.apps.map((app, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: app.name,
        url: `${origin}/apps/${app.id}`,
      })),
    },
  ];
}

/** The app with one offer per region that has a comparable price for the board's plan. */
export function appLd(origin: string, detail: AppDetailResponse, board: PlanBoard, path: string) {
  const { app } = detail;
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: app.name,
    url: origin + path,
    sameAs: app.store_url,
    operatingSystem: "iOS",
    applicationCategory: "ProductivityApplication",
    author: { "@type": "Organization", name: app.provider },
    offers: board.prices.map((price) => ({
      "@type": "Offer",
      name: planName(board.plan),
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

export function aboutLd() {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: DATA_NOTES.map(([question, answer]) => ({
      "@type": "Question",
      name: question,
      acceptedAnswer: { "@type": "Answer", text: answer },
    })),
  };
}
