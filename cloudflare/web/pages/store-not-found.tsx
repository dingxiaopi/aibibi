import { notFoundMeta } from "../../shared/app-store-meta";
import type { Dict } from "../../shared/i18n";
import { Link } from "@/components/link";
import { usePageMeta } from "../lib/app-store";
import { LANG, useText } from "../lib/i18n";

const TEXT: Dict<{ title: string; missing: string; home: string; regions: string }> = {
  zh: { title: "页面不存在", missing: "没有找到这个应用、套餐或地区。", home: "返回首页", regions: "查看全部地区" },
  en: { title: "Page not found", missing: "No such app, plan or region.", home: "Back to the home page", regions: "See all regions" },
};

export function NotFound() {
  const t = useText(TEXT);
  usePageMeta(notFoundMeta(LANG));
  return (
    <div className="py-20 text-center text-muted-foreground">
      <h1 className="mb-2 text-xl font-semibold text-foreground">{t.title}</h1>
      <p>{t.missing}</p>
      <p className="mt-4">
        <Link href="/">{t.home}</Link> · <Link href="/regions">{t.regions}</Link>
      </p>
    </div>
  );
}
