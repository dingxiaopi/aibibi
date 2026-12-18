import * as React from "react";
import { Check, Copy, Download, ExternalLink } from "lucide-react";
import { beijingTime, planName } from "../../shared/app-store-meta";
import {
  CSV_ALL,
  CSV_COLUMNS,
  EMBED_DEFAULTS,
  EMBED_ROWS,
  ENDPOINTS,
  META_FIELDS,
  PRICE_FIELDS,
  USAGE_TERMS,
  csvPlanPath,
  csvRegionPath,
  developersMeta,
  embedCode,
  embedHeight,
  embedUrl,
  type EmbedOptions,
} from "../../shared/open-data";
import { SITE_NAME, siteOrigin } from "../../shared/site";
import { Link } from "@/components/link";
import { PageSkeleton } from "@/components/page-loading";
import { RequestError } from "@/components/request-error";
import { RegionPicker } from "@/components/region-picker";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useApps, usePageMeta, useRegions } from "../lib/app-store";
import "./developers.css";

function Fields({ rows }: { rows: [string, string][] }) {
  return (
    <div className="dev-table-wrap">
      <table className="dev-table">
        <thead>
          <tr>
            <th>字段</th>
            <th>含义</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, text]) => (
            <tr key={name}>
              <th scope="row">
                <code>{name}</code>
              </th>
              <td>{text}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = React.useState(false);
  React.useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(false), 1600);
    return () => clearTimeout(timer);
  }, [done]);
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => setDone(true));
      }}
    >
      {done ? <Check /> : <Copy />}
      {done ? "已复制" : "复制代码"}
    </Button>
  );
}

function EmbedBuilder() {
  const apps = useApps().data;
  const [appId, setApp] = React.useState("");
  const [planId, setPlan] = React.useState("");
  const [options, setOptions] = React.useState<EmbedOptions>({ ...EMBED_DEFAULTS });
  if (!apps?.apps.length) return null;
  const app = apps.apps.find((a) => a.id === appId) ?? apps.apps[0];
  const plan = app.plans.find((p) => p.id === planId) ?? app.plans.find((p) => p.id === app.featured?.plan.id) ?? app.plans[0];
  if (!plan) return null;
  const origin = siteOrigin(location.origin);
  // The frame shows no more rows than the plan has comparable regions.
  const shown = Math.max(1, Math.min(options.rows, plan.regions));
  const code = embedCode(origin, app, plan, options, shown);
  const src = embedUrl(location.origin, app.id, plan.id, options);
  const set = (patch: Partial<EmbedOptions>) => setOptions((old) => ({ ...old, ...patch }));
  return (
    <Card className="dev-builder">
      <CardHeader>
        <CardTitle>生成嵌入代码</CardTitle>
      </CardHeader>
      <CardContent className="dev-builder-body">
        <div className="dev-controls">
          <label>
            应用
            <Select
              value={app.id}
              onValueChange={(v) => {
                setApp(v);
                setPlan("");
              }}
            >
              <SelectTrigger aria-label="应用">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                {apps.apps.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <label>
            套餐
            <Select value={plan.id} onValueChange={setPlan}>
              <SelectTrigger aria-label="套餐">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                {app.plans.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {planName(p)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <label>
            显示地区数
            <Select value={String(options.rows)} onValueChange={(v) => set({ rows: Number(v) })}>
              <SelectTrigger aria-label="显示地区数">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                {EMBED_ROWS.map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    最便宜的 {n} 个
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <div className="dev-control">
            折算币种
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              spacing={0}
              value={options.currency}
              onValueChange={(v) => v && set({ currency: v as EmbedOptions["currency"] })}
              aria-label="折算币种"
            >
              <ToggleGroupItem value="cny">人民币</ToggleGroupItem>
              <ToggleGroupItem value="usd">美元</ToggleGroupItem>
            </ToggleGroup>
          </div>
          <div className="dev-control">
            主题
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              spacing={0}
              value={options.theme}
              onValueChange={(v) => v && set({ theme: v as EmbedOptions["theme"] })}
              aria-label="主题"
            >
              <ToggleGroupItem value="light">浅色</ToggleGroupItem>
              <ToggleGroupItem value="dark">深色</ToggleGroupItem>
              <ToggleGroupItem value="auto">跟随系统</ToggleGroupItem>
            </ToggleGroup>
          </div>
        </div>
        <Textarea readOnly value={code} aria-label="嵌入代码" className="dev-code" onFocus={(e) => e.currentTarget.select()} />
        <div className="dev-actions">
          <CopyButton text={code} />
          <Button asChild variant="ghost" size="sm">
            <a href={src} target="_blank" rel="noopener">
              <ExternalLink />
              单独打开
            </a>
          </Button>
        </div>
        <div className="dev-preview">
          <span>预览</span>
          <iframe
            key={src}
            src={src}
            title={`${planName(plan)} 嵌入预览`}
            width="100%"
            height={embedHeight(shown)}
            loading="lazy"
          />
        </div>
      </CardContent>
    </Card>
  );
}

function CsvDownloads() {
  const apps = useApps().data;
  const regions = useRegions().data;
  const [code, setCode] = React.useState("us");
  const region = regions?.regions.find((r) => r.code === code);
  return (
    <>
      <div className="dev-actions">
        <Button asChild size="sm">
          <a href={CSV_ALL} download>
            <Download />
            全部当前价格
          </a>
        </Button>
      </div>
      <h3>按套餐</h3>
      {apps ? (
        <ul className="dev-plan-list">
          {apps.apps.map((app) => (
            <li key={app.id}>
              <b>{app.name}</b>
              {app.plans.map((p) => (
                <a key={p.id} href={csvPlanPath(app.id, p.id)} download>
                  {planName(p)}
                </a>
              ))}
            </li>
          ))}
        </ul>
      ) : null}
      <h3>按地区</h3>
      {regions ? (
        <div className="dev-actions">
          <RegionPicker regions={regions.regions} code={code} onChange={setCode} />
          <Button asChild variant="outline" size="sm">
            <a href={csvRegionPath(code)} download>
              <Download />
              下载{region?.name ?? ""}价格
            </a>
          </Button>
        </div>
      ) : null}
    </>
  );
}

export function StoreDevelopers() {
  usePageMeta(developersMeta());
  const { data, error, retry } = useApps();
  if (!data)
    return error ? <RequestError message={error} retry={retry} /> : <PageSkeleton variant="table" label="正在读取…" />;
  return (
    <article className="dev-page">
      <div className="catalog-breadcrumb">
        <Link href="/">{SITE_NAME}</Link>
        <span>/</span>开放数据
      </div>
      <div className="catalog-page-title">
        <h1>开放数据</h1>
        <p>
          只读 JSON 接口、CSV 下载和可嵌入的价格表。当前数据采集于 {beijingTime(data.collected_at)}，来源：{data.source}
          ；汇率：{data.fx.source}（{data.fx.updated_at}）。
        </p>
      </div>
      <nav className="dev-toc" aria-label="本页目录">
        <a href="#api">JSON 接口</a>
        <a href="#csv">CSV 下载</a>
        <a href="#embed">嵌入价格表</a>
        <a href="#terms">使用条款</a>
      </nav>

      <section id="api">
        <h2>只读 JSON 接口</h2>
        <p>
          全部为 <code>GET</code>，返回 UTF-8 JSON，路径中的 <code>{"{app}"}</code>、<code>{"{plan}"}</code>、
          <code>{"{region}"}</code> 与站内页面地址相同（例如 <code>/api/apps/chatgpt</code>）。
        </p>
        <ul className="dev-endpoints">
          {ENDPOINTS.map((e) => (
            <li key={e.path}>
              <code>{e.path}</code>
              <span>{e.summary}</span>
            </li>
          ))}
        </ul>
        <h3>每个响应都有</h3>
        <Fields rows={META_FIELDS} />
        <h3>价格字段</h3>
        <Fields rows={PRICE_FIELDS} />
        <h3>缓存</h3>
        <p>
          价格只在采集推送后变化，不是实时数据。接口、页面、CSV 和嵌入表在边缘节点缓存约 5 分钟；JSON 接口允许跨域读取（
          <code>Access-Control-Allow-Origin: *</code>）。请在自己一侧缓存，先比较 <code>collected_at</code>
          再决定是否更新。
        </p>
      </section>

      <section id="csv">
        <h2>CSV 下载</h2>
        <p>
          UTF-8（带 BOM，可直接用表格软件打开）。每个已登记的应用 × 套餐 × 地区一行：参与排行的写本币原价、折算价、汇率、原观察时间和来源链接；
          未上架、缺价、待核对、过期或采集失败的只写原因，不填价格。
        </p>
        <CsvDownloads />
        <h3>列说明</h3>
        <Fields rows={CSV_COLUMNS} />
      </section>

      <section id="embed">
        <h2>嵌入价格表</h2>
        <p>
          在自己的网页里显示一个套餐最便宜的地区。表格不运行脚本、不加载外部资源，底部带采集时间和「来自 {SITE_NAME}」回链。地址格式为{" "}
          <code>/embed/{"{app}"}/{"{plan}"}</code>，可选参数 <code>rows</code>（1–50）、<code>currency</code>（cny、usd）、
          <code>theme</code>（light、dark、auto）。
        </p>
        <EmbedBuilder />
      </section>

      <section id="terms">
        <h2>使用条款</h2>
        <ol className="dev-terms">
          {USAGE_TERMS.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ol>
        <p>
          更多口径见 <Link href="/about">数据说明</Link>。
        </p>
      </section>
    </article>
  );
}
