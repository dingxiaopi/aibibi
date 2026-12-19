import { ANALYTICS_ID, ANALYTICS_SCRIPT } from "../../shared/site";
import { DATA_NOTES_I18N, aboutMeta } from "../../shared/app-store-meta";
import type { Dict } from "../../shared/i18n";
import { usePageMeta } from "../lib/app-store";
import { LANG, useText } from "../lib/i18n";
import { Link } from "@/components/link";

const zh = {
  analytics: "访问统计",
  umami: "本站使用 Umami 统计公开页面的访问量与来源；浏览器开启「请勿追踪」时不统计。",
  noAnalytics: "本站未启用访问统计。",
  title: "看懂这些 App Store 价格。",
  healthBefore: "各地区的缺价、待核对和采集失败情况及原因见",
  health: "数据健康",
  healthAfter: "。",
};
const en: typeof zh = {
  analytics: "Analytics",
  umami: "This site uses Umami to count visits to public pages and where they come from; nothing is counted when the browser sends Do Not Track.",
  noAnalytics: "This site does not use analytics.",
  title: "Making sense of these App Store prices.",
  healthBefore: "Missing, unverified and failed prices by region, with their reasons, are listed under ",
  health: "Data health",
  healthAfter: ".",
};
const TEXT: Dict<typeof zh> = { zh, en };

export function StoreAbout() {
  const t = useText(TEXT);
  usePageMeta(aboutMeta(LANG));
  const sections: [string, string][] = [
    ...DATA_NOTES_I18N[LANG],
    [t.analytics, ANALYTICS_ID && ANALYTICS_SCRIPT ? t.umami : t.noAnalytics],
  ];
  return (
    <article className="prose-copy max-w-3xl py-12">
      <div className="text-xs font-semibold tracking-[.2em] text-primary">DATA & METHODOLOGY</div>
      <h1 className="mt-3 text-4xl font-semibold">{t.title}</h1>
      {sections.map(([h, p]) => (
        <section key={h}>
          <h2 className="mt-9 text-xl font-semibold text-foreground">{h}</h2>
          <p>{p}</p>
        </section>
      ))}
      <p className="mt-9">
        {t.healthBefore}
        <Link href="/data-health" className="text-primary">
          {t.health}
        </Link>
        {t.healthAfter}
      </p>
    </article>
  );
}
