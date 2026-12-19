import { EN } from "../lib/i18n";
import * as React from "react";
import { ArrowUpRight } from "lucide-react";
import { SITE_NAME, SITE_NETWORK, SITE_URL } from "../../shared/site";
import fallback from "../../shared/site-network.json";
import { trackEvent } from "@/components/umami";

type NetworkSite = { id: string; name: string; url: string; icon?: string; description: { zh: string; en: string } };

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};
const usable = (value: unknown): value is NetworkSite[] =>
  Array.isArray(value) &&
  value.every((site) => site && typeof site.name === "string" && typeof site.url === "string" && /^https:\/\//.test(site.url));

/**
 * Footer links to the operator's other sites. The list lives on the operator's hub
 * (SITE_NETWORK) so new sites appear without redeploying this one; the bundled copy
 * is shown first and whenever the hub can't be reached.
 */
export function SiteNetwork() {
  const [sites, setSites] = React.useState<NetworkSite[]>(fallback.sites);
  React.useEffect(() => {
    if (!SITE_NETWORK) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    fetch(SITE_NETWORK, { signal: controller.signal })
      .then((response) => (response.ok ? (response.json() as Promise<{ sites?: unknown }>) : null))
      .then((data) => {
        if (usable(data?.sites)) setSites(data.sites);
      })
      .catch(() => {})
      .finally(() => clearTimeout(timer));
    return () => controller.abort();
  }, []);
  if (!SITE_NETWORK) return null;
  const self = host(SITE_URL);
  // Match by name too, so local and preview hosts still leave this site out.
  const others = sites.filter((site) => host(site.url) !== self && site.name !== SITE_NAME);
  if (!others.length) return null;
  return (
    <section className="site-network" aria-labelledby="site-network-heading">
      <h2 id="site-network-heading">{EN ? "More sites by the author" : "我的其他网站"}</h2>
      <div className="site-network-grid">
        {others.map((site) => (
          <a
            key={site.url}
            href={site.url}
            target="_blank"
            rel="noopener"
            onClick={() => trackEvent("network_site_click", { site: host(site.url) })}
          >
            <span className="site-network-icon">
              {site.icon ? <img src={site.icon} alt="" width={20} height={20} loading="lazy" /> : site.name.slice(0, 1)}
            </span>
            <span className="site-network-text">
              <strong>{site.name}</strong>
              <small>{site.description?.zh}</small>
            </span>
            <ArrowUpRight size={14} aria-hidden="true" />
          </a>
        ))}
      </div>
    </section>
  );
}
