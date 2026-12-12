import { notFoundMeta } from "../../shared/app-store-meta";
import { Link } from "@/components/link";
import { usePageMeta } from "../lib/app-store";

export function NotFound() {
  usePageMeta(notFoundMeta());
  return (
    <div className="py-20 text-center text-muted-foreground">
      <p>没有找到这个应用、套餐或地区。</p>
      <p className="mt-4">
        <Link href="/">返回首页</Link> · <Link href="/regions">查看全部地区</Link>
      </p>
    </div>
  );
}
