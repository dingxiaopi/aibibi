import * as React from "react";
import { Check, Copy, Download, ExternalLink } from "lucide-react";
import type { Dict } from "../../shared/i18n";
import { SITE_NAME, LANG, showPlan as planName, showTime as beijingTime, useText } from "../lib/i18n";
import {
  CSV_ALL,
  CSV_COLUMNS_I18N,
  EMBED_DEFAULTS,
  EMBED_ROWS,
  ENDPOINTS_I18N,
  META_FIELDS_I18N,
  PRICE_FIELDS_I18N,
  USAGE_TERMS_I18N,
  csvPlanPath,
  csvRegionPath,
  developersMeta,
  embedCode,
  embedHeight,
  embedUrl,
  type EmbedOptions,
} from "../../shared/open-data";
import { siteOrigin } from "../../shared/site";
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

const zh = {
  field: "字段",
  meaning: "含义",
  copied: "已复制",
  copyCode: "复制代码",
  builder: "生成嵌入代码",
  app: "应用",
  plan: "套餐",
  rows: "显示地区数",
  cheapestN: (n: number) => `最便宜的 ${n} 个`,
  currency: "折算币种",
  cny: "人民币",
  usd: "美元",
  theme: "主题",
  light: "浅色",
  dark: "深色",
  auto: "跟随系统",
  code: "嵌入代码",
  open: "单独打开",
  preview: "预览",
  previewTitle: (plan: string) => `${plan} 嵌入预览`,
  all: "全部当前价格",
  byPlan: "按套餐",
  byRegion: "按地区",
  download: (region: string) => `下载${region}价格`,
  loading: "正在读取…",
  title: "开放数据",
  intro: (at: string, source: string, fx: string, updated: string) =>
    `只读 JSON 接口、CSV 下载和可嵌入的价格表。当前数据采集于 ${at}，来源：${source}；汇率：${fx}（${updated}）。`,
  toc: "本页目录",
  tocApi: "JSON 接口",
  tocCsv: "CSV 下载",
  tocEmbed: "嵌入价格表",
  tocTerms: "使用条款",
  api: "只读 JSON 接口",
  apiIntro: (
    <>
      全部为 <code>GET</code>，返回 UTF-8 JSON，路径中的 <code>{"{app}"}</code>、<code>{"{plan}"}</code>、
      <code>{"{region}"}</code> 与站内页面地址相同（例如 <code>/api/apps/chatgpt</code>）。
    </>
  ),
  everyResponse: "每个响应都有",
  priceFields: "价格字段",
  cache: "缓存",
  cacheText: (
    <>
      价格只在采集推送后变化，不是实时数据。接口、页面、CSV 和嵌入表在边缘节点缓存约 5 分钟；JSON 接口允许跨域读取（
      <code>Access-Control-Allow-Origin: *</code>）。请在自己一侧缓存，先比较 <code>collected_at</code>
      再决定是否更新。
    </>
  ),
  csv: "CSV 下载",
  csvText:
    "UTF-8（带 BOM，可直接用表格软件打开）。每个已登记的应用 × 套餐 × 地区一行：参与排行的写本币原价、折算价、汇率、原观察时间和来源链接；未上架、缺价、待核对、过期或采集失败的只写原因，不填价格。",
  columns: "列说明",
  embed: "嵌入价格表",
  embedText: (
    <>
      在自己的网页里显示一个套餐最便宜的地区。表格不运行脚本、不加载外部资源，底部带采集时间和「来自 {SITE_NAME}」回链。地址格式为{" "}
      <code>/embed/{"{app}"}/{"{plan}"}</code>，可选参数 <code>rows</code>（1–50）、<code>currency</code>（cny、usd）、
      <code>theme</code>（light、dark、auto）。
    </>
  ),
  terms: "使用条款",
  moreBefore: "更多口径见 ",
  about: "数据说明",
  moreAfter: "。",
};
const en: typeof zh = {
  field: "Field",
  meaning: "Meaning",
  copied: "Copied",
  copyCode: "Copy code",
  builder: "Build the embed code",
  app: "App",
  plan: "Plan",
  rows: "Regions shown",
  cheapestN: (n: number) => `Cheapest ${n}`,
  currency: "Converted currency",
  cny: "CNY",
  usd: "USD",
  theme: "Theme",
  light: "Light",
  dark: "Dark",
  auto: "System",
  code: "Embed code",
  open: "Open on its own",
  preview: "Preview (the table is in Chinese)",
  previewTitle: (plan: string) => `${plan} embed preview`,
  all: "All current prices",
  byPlan: "By plan",
  byRegion: "By region",
  download: (region: string) => `Download ${region} prices`,
  loading: "Loading…",
  title: "Open data",
  intro: (at: string, source: string, fx: string, updated: string) =>
    `Read-only JSON endpoints, CSV downloads and an embeddable price table. Current data collected ${at}; source: ${source}; exchange rates: ${fx} (${updated}).`,
  toc: "On this page",
  tocApi: "JSON API",
  tocCsv: "CSV downloads",
  tocEmbed: "Embeddable table",
  tocTerms: "Terms of use",
  api: "Read-only JSON API",
  apiIntro: (
    <>
      Every endpoint is <code>GET</code> and returns UTF-8 JSON; <code>{"{app}"}</code>, <code>{"{plan}"}</code> and{" "}
      <code>{"{region}"}</code> are the same as in the site's page addresses (for example <code>/api/apps/chatgpt</code>).
      Names in the API are in Chinese; codes and IDs are stable.
    </>
  ),
  everyResponse: "Every response has",
  priceFields: "Price fields",
  cache: "Caching",
  cacheText: (
    <>
      Prices change only after a collection is pushed; they are not live. Endpoints, pages, CSV files and embedded tables
      are cached at the edge for about 5 minutes, and the JSON endpoints allow cross-origin reads (
      <code>Access-Control-Allow-Origin: *</code>). Cache on your side and compare <code>collected_at</code> before
      updating.
    </>
  ),
  csv: "CSV downloads",
  csvText:
    "UTF-8 with a byte-order mark, so spreadsheet programs open it directly. One row per registered app × plan × region: ranked prices carry the local list price, conversions, exchange rates, original observation time and source link; regions not offered, missing, needing review, stale or failed carry only the reason, never a price. Names are in Chinese.",
  columns: "Columns",
  embed: "Embeddable price table",
  embedText: (
    <>
      Show the cheapest regions of one plan on your own page. The table runs no scripts and loads nothing external; it
      shows the collection time and links back to {SITE_NAME} (its text is in Chinese). The address is{" "}
      <code>/embed/{"{app}"}/{"{plan}"}</code>, with optional <code>rows</code> (1–50), <code>currency</code> (cny,
      usd) and <code>theme</code> (light, dark, auto).
    </>
  ),
  terms: "Terms of use",
  moreBefore: "More on the methodology in ",
  about: "About the data",
  moreAfter: ".",
};
const TEXT: Dict<typeof zh> = { zh, en };

function Fields({ rows }: { rows: [string, string][] }) {
  const t = useText(TEXT);
  return (
    <div className="dev-table-wrap">
      <table className="dev-table">
        <thead>
          <tr>
            <th>{t.field}</th>
            <th>{t.meaning}</th>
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
  const t = useText(TEXT);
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
      {done ? t.copied : t.copyCode}
    </Button>
  );
}

function EmbedBuilder() {
  const t = useText(TEXT);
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
        <CardTitle>{t.builder}</CardTitle>
      </CardHeader>
      <CardContent className="dev-builder-body">
        <div className="dev-controls">
          <label>
            {t.app}
            <Select
              value={app.id}
              onValueChange={(v) => {
                setApp(v);
                setPlan("");
              }}
            >
              <SelectTrigger aria-label={t.app}>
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
            {t.plan}
            <Select value={plan.id} onValueChange={setPlan}>
              <SelectTrigger aria-label={t.plan}>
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
            {t.rows}
            <Select value={String(options.rows)} onValueChange={(v) => set({ rows: Number(v) })}>
              <SelectTrigger aria-label={t.rows}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                {EMBED_ROWS.map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {t.cheapestN(n)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <div className="dev-control">
            {t.currency}
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              spacing={0}
              value={options.currency}
              onValueChange={(v) => v && set({ currency: v as EmbedOptions["currency"] })}
              aria-label={t.currency}
            >
              <ToggleGroupItem value="cny">{t.cny}</ToggleGroupItem>
              <ToggleGroupItem value="usd">{t.usd}</ToggleGroupItem>
            </ToggleGroup>
          </div>
          <div className="dev-control">
            {t.theme}
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              spacing={0}
              value={options.theme}
              onValueChange={(v) => v && set({ theme: v as EmbedOptions["theme"] })}
              aria-label={t.theme}
            >
              <ToggleGroupItem value="light">{t.light}</ToggleGroupItem>
              <ToggleGroupItem value="dark">{t.dark}</ToggleGroupItem>
              <ToggleGroupItem value="auto">{t.auto}</ToggleGroupItem>
            </ToggleGroup>
          </div>
        </div>
        <Textarea readOnly value={code} aria-label={t.code} className="dev-code" onFocus={(e) => e.currentTarget.select()} />
        <div className="dev-actions">
          <CopyButton text={code} />
          <Button asChild variant="ghost" size="sm">
            <a href={src} target="_blank" rel="noopener">
              <ExternalLink />
              {t.open}
            </a>
          </Button>
        </div>
        <div className="dev-preview">
          <span>{t.preview}</span>
          <iframe
            key={src}
            src={src}
            title={t.previewTitle(planName(plan))}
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
  const t = useText(TEXT);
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
            {t.all}
          </a>
        </Button>
      </div>
      <h3>{t.byPlan}</h3>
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
      <h3>{t.byRegion}</h3>
      {regions ? (
        <div className="dev-actions">
          <RegionPicker regions={regions.regions} code={code} onChange={setCode} />
          <Button asChild variant="outline" size="sm">
            <a href={csvRegionPath(code)} download>
              <Download />
              {t.download(region?.name ?? "")}
            </a>
          </Button>
        </div>
      ) : null}
    </>
  );
}

export function StoreDevelopers() {
  const t = useText(TEXT);
  usePageMeta(developersMeta(LANG));
  const { data, error, retry } = useApps();
  if (!data)
    return error ? <RequestError message={error} retry={retry} /> : <PageSkeleton variant="table" label={t.loading} />;
  return (
    <article className="dev-page">
      <div className="catalog-breadcrumb">
        <Link href="/">{SITE_NAME}</Link>
        <span>/</span>
        {t.title}
      </div>
      <div className="catalog-page-title">
        <h1>{t.title}</h1>
        <p>{t.intro(beijingTime(data.collected_at), data.source, data.fx.source, data.fx.updated_at)}</p>
      </div>
      <nav className="dev-toc" aria-label={t.toc}>
        <a href="#api">{t.tocApi}</a>
        <a href="#csv">{t.tocCsv}</a>
        <a href="#embed">{t.tocEmbed}</a>
        <a href="#terms">{t.tocTerms}</a>
      </nav>

      <section id="api">
        <h2>{t.api}</h2>
        <p>{t.apiIntro}</p>
        <ul className="dev-endpoints">
          {ENDPOINTS_I18N[LANG].map((e) => (
            <li key={e.path}>
              <code>{e.path}</code>
              <span>{e.summary}</span>
            </li>
          ))}
        </ul>
        <h3>{t.everyResponse}</h3>
        <Fields rows={META_FIELDS_I18N[LANG]} />
        <h3>{t.priceFields}</h3>
        <Fields rows={PRICE_FIELDS_I18N[LANG]} />
        <h3>{t.cache}</h3>
        <p>{t.cacheText}</p>
      </section>

      <section id="csv">
        <h2>{t.csv}</h2>
        <p>{t.csvText}</p>
        <CsvDownloads />
        <h3>{t.columns}</h3>
        <Fields rows={CSV_COLUMNS_I18N[LANG]} />
      </section>

      <section id="embed">
        <h2>{t.embed}</h2>
        <p>{t.embedText}</p>
        <EmbedBuilder />
      </section>

      <section id="terms">
        <h2>{t.terms}</h2>
        <ol className="dev-terms">
          {USAGE_TERMS_I18N[LANG].map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ol>
        <p>
          {t.moreBefore}
          <Link href="/about">{t.about}</Link>
          {t.moreAfter}
        </p>
      </section>
    </article>
  );
}
