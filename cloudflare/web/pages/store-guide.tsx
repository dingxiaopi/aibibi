import { GUIDE, PAYMENT_SOURCE, guideMeta, guideRows } from "../../shared/purchase-guide";
import { usePageMeta } from "../lib/app-store";
import { LANG, LIST_SEP, SITE_NAME, useText } from "../lib/i18n";
import { Link } from "@/components/link";
import { StoreLink } from "@/components/app-prices";
import "./app-store.css";
import "./guide.css";

export function StoreGuide() {
  const t = useText(GUIDE);
  usePageMeta(guideMeta(LANG));
  return (
    <>
      <div className="catalog-breadcrumb">
        <Link href="/">{SITE_NAME}</Link>
        <span>/</span>
        {t.title}
      </div>
      <article className="prose-copy guide">
        <h1>{t.title}</h1>
        <p>{t.intro}</p>
        {t.sections.map((s) => (
          <section key={s.title}>
            <h2>{s.title}</h2>
            {s.text.map((p) => (
              <p key={p}>{p}</p>
            ))}
            {s.steps && (
              <ol>
                {s.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            )}
            {s.sources.length > 0 && (
              <p className="guide-sources">
                {s.sources.map(({ label, url }) => (
                  <StoreLink key={url} href={url}>
                    {label}
                  </StoreLink>
                ))}
              </p>
            )}
          </section>
        ))}
      </article>
      <section className="store-panel" aria-labelledby="guide-methods">
        <h2 id="guide-methods">{t.table}</h2>
        <p className="store-caption">
          {t.note} {t.checked} <StoreLink href={PAYMENT_SOURCE[LANG]}>support.apple.com</StoreLink>
        </p>
        <table className="guide-table">
          <thead>
            <tr>
              {t.head.map((h) => (
                <th scope="col" key={h}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {guideRows(LANG).map((r) => (
              <tr key={r.code}>
                <th scope="row">
                  <Link href={`/regions/${r.code}`}>{r.name}</Link>
                </th>
                <td data-none={!r.gift_card || undefined}>{r.gift_card ?? t.none}</td>
                <td>{r.others.join(LIST_SEP)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
