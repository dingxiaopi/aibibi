import { ANALYTICS_ID, ANALYTICS_SCRIPT } from "../../shared/site";
import { DATA_NOTES, aboutMeta } from "../../shared/app-store-meta";
import { usePageMeta } from "../lib/app-store";
import { Link } from "@/components/link";

export function StoreAbout() {
  usePageMeta(aboutMeta());
  const sections: [string, string][] = [
    ...DATA_NOTES,
    [
      "访问统计",
      ANALYTICS_ID && ANALYTICS_SCRIPT
        ? "本站使用 Umami 统计公开页面的访问量与来源；浏览器开启「请勿追踪」时不统计。"
        : "本站未启用访问统计。",
    ],
  ];
  return (
    <article className="prose-copy max-w-3xl py-12">
      <div className="text-xs font-semibold tracking-[.2em] text-primary">DATA & METHODOLOGY</div>
      <h1 className="mt-3 text-4xl font-semibold">看懂这些 App Store 价格。</h1>
      {sections.map(([h, p]) => (
        <section key={h}>
          <h2 className="mt-9 text-xl font-semibold text-foreground">{h}</h2>
          <p>{p}</p>
        </section>
      ))}
      <p className="mt-9">
        各地区的缺价、待核对和采集失败情况及原因见
        <Link href="/data-health" className="text-primary">
          数据健康
        </Link>
        。
      </p>
    </article>
  );
}
