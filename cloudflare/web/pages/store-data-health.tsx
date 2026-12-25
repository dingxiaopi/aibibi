import * as React from "react";
import { Activity } from "lucide-react";
import type { Dict } from "../../shared/i18n";
import { SITE_NAME, LANG, showPlan as planName, showTime as beijingTime, useText } from "../lib/i18n";
import {
  HEALTH_API,
  ISSUE_KINDS,
  KIND_NAMES_I18N,
  healthMeta,
  issueCount,
  type DataHealthResponse,
  type HealthCounts,
  type IssueKind,
} from "../../shared/data-health";
import { Link } from "@/components/link";
import { BrandIcon } from "@/components/brand-icon";
import { PageSkeleton } from "@/components/page-loading";
import { RequestError } from "@/components/request-error";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { APP_BRAND, usePageMeta } from "../lib/app-store";
import { useApi } from "../lib/use-api";
import "./app-store.css";
import "./data-health.css";

const COLUMNS = ["ok", ...ISSUE_KINDS, "unavailable"] as const;
const KIND_NAMES = KIND_NAMES_I18N[LANG];

const zh = {
  loading: "正在读取采集状态…",
  title: "数据健康",
  introBefore: "各 App、各地区 App Store 价格的采集状态：哪些套餐缺价、待核对、过期或采集失败，以及原因。最近一次采集于 ",
  introAfter: "。这些价格都不参与排行，也不猜测。",
  ok: "可比价格",
  slots: (pct: string, total: number) => `${pct} · 共 ${total} 个套餐 × 地区`,
  failed: "采集失败 / 过期",
  failedNote: "保留上次价格，不参与排行",
  review: "待核对",
  reviewNote: "页面上有多个不同价格",
  missing: "缺价",
  missingNote: "页面没有这个套餐",
  unavailable: "未上架",
  unavailableNote: "App Store 明确不提供",
  apps: "各 App 采集状态",
  appsCaption: "按「套餐 × 地区」计数；最近检查是该 App 任一地区页面最近一次被读取的时间。",
  lastCheck: "最近检查",
  expires: "排行有效至",
  nonePriced: "没有可比价格",
  issues: "缺价、待核对与采集失败明细",
  items: (n: number) => `${n} 项`,
  kind: "情况",
  all: "全部",
  allApps: "全部 App",
  noMatch: "没有符合筛选条件的记录。",
  allGood: "所有登记的套餐和地区都有可比价格或明确的未上架答复。",
  candidates: (list: string) => `（页面价格：${list}）`,
  observed: "；上次价格观察于 ",
  attempted: "最近尝试",
  regions: "有问题的地区",
  regionsCaption: "只列出至少有一项缺价、待核对、过期、采集失败或尚未采集的地区。",
  region: "地区",
  foot: (days: number) => `采集失败时保留上次价格和它原来的观察时间，只作记录；超过 ${days} 天未更新的价格同样不参与排行。`,
  about: "数据说明",
};
const en: typeof zh = {
  loading: "Loading collection status…",
  title: "Data health",
  introBefore:
    "Collection status of App Store prices for every app and region: which plans are missing, need review, are stale or failed, and why. Last collection ",
  introAfter: ". None of these prices is ranked or guessed.",
  ok: "Comparable",
  slots: (pct: string, total: number) => `${pct} · ${total} plan × region slots`,
  failed: "Failed / stale",
  failedNote: "Last price kept, not ranked",
  review: "Needs review",
  reviewNote: "Several prices on the page",
  missing: "Missing",
  missingNote: "Plan not on the page",
  unavailable: "Not offered",
  unavailableNote: "Explicitly not offered in the App Store",
  apps: "Collection status by app",
  appsCaption: "Counted per plan × region; the last check is when any region page of the app was last read.",
  lastCheck: "Last check",
  expires: "Ranked until",
  nonePriced: "No comparable price",
  issues: "Missing, unverified and failed prices in detail",
  items: (n: number) => `${n} ${n === 1 ? "item" : "items"}`,
  kind: "Status",
  all: "All",
  allApps: "All apps",
  noMatch: "Nothing matches the filters.",
  allGood: "Every registered plan and region has a comparable price or a definite “not offered” answer.",
  candidates: (list: string) => ` (prices on the page: ${list})`,
  observed: "; last price observed ",
  attempted: "Last attempt",
  regions: "Regions with issues",
  regionsCaption: "Only regions with at least one missing, unverified, stale, failed or uncollected price.",
  region: "Region",
  foot: (days: number) =>
    `When collection fails, the last price is kept with its original observation time for the record only; prices not updated for more than ${days} days are not ranked either. `,
  about: "About the data",
};
const TEXT: Dict<typeof zh> = { zh, en };
const ALL = "all";

function Counts({ counts }: { counts: HealthCounts }) {
  return (
    <>
      {COLUMNS.map((k) => (
        <td key={k} data-kind={counts[k] ? k : undefined}>
          {counts[k] || <span className="store-none">0</span>}
        </td>
      ))}
    </>
  );
}

const Time = ({ at }: { at: string | null }) =>
  at ? <time dateTime={at}>{beijingTime(at)}</time> : <span className="store-none">—</span>;

export function StoreDataHealth() {
  const t = useText(TEXT);
  const { data, error, retry } = useApi<DataHealthResponse>(HEALTH_API);
  const [kind, setKind] = React.useState<IssueKind | typeof ALL>(ALL);
  const [app, setApp] = React.useState(ALL);
  usePageMeta(data ? healthMeta(data, LANG) : null);
  if (!data)
    return error ? (
      <RequestError message={error} retry={retry} />
    ) : (
      <PageSkeleton variant="table" label={t.loading} />
    );

  const open = issueCount(data.counts);
  const issues = data.issues.filter((i) => (kind === ALL || i.kind === kind) && (app === ALL || i.app.id === app));
  const regions = data.regions.filter((r) => issueCount(r.counts) > 0);
  const pct = (n: number) => (data.total ? `${Math.round((n / data.total) * 1000) / 10}%` : "—");

  return (
    <>
      <div className="catalog-breadcrumb">
        <Link href="/">{SITE_NAME}</Link>
        <span>/</span>
        {t.title}
      </div>
      <div className="catalog-page-title">
        <h1>{t.title}</h1>
        <p>
          {t.introBefore}
          <Time at={data.collected_at} />
          {t.introAfter}
        </p>
      </div>

      <div className="health-summary">
        <div data-kind="ok">
          <span>{t.ok}</span>
          <strong>{data.counts.ok}</strong>
          <small>{t.slots(pct(data.counts.ok), data.total)}</small>
        </div>
        <div data-kind={data.counts.failed + data.counts.stale ? "failed" : undefined}>
          <span>{t.failed}</span>
          <strong>{data.counts.failed + data.counts.stale}</strong>
          <small>{t.failedNote}</small>
        </div>
        <div data-kind={data.counts.review ? "review" : undefined}>
          <span>{t.review}</span>
          <strong>{data.counts.review}</strong>
          <small>{t.reviewNote}</small>
        </div>
        <div data-kind={data.counts.missing ? "missing" : undefined}>
          <span>{t.missing}</span>
          <strong>{data.counts.missing}</strong>
          <small>{t.missingNote}</small>
        </div>
        <div>
          <span>{t.unavailable}</span>
          <strong>{data.counts.unavailable}</strong>
          <small>{t.unavailableNote}</small>
        </div>
      </div>

      <section className="store-section">
        <h2>{t.apps}</h2>
        <p className="store-caption">{t.appsCaption}</p>
        <div className="store-table-wrap">
          <table className="store-matrix health-table">
            <thead>
              <tr>
                <th>App</th>
                {COLUMNS.map((k) => (
                  <th key={k}>{KIND_NAMES[k]}</th>
                ))}
                <th>{t.lastCheck}</th>
                <th>{t.expires}</th>
              </tr>
            </thead>
            <tbody>
              {data.apps.map((a) => (
                <tr key={a.app.id}>
                  <th scope="row">
                    <Link href={`/apps/${a.app.id}`} className="health-app">
                      <BrandIcon category={APP_BRAND[a.app.id]} size={18} />
                      {a.app.name}
                    </Link>
                  </th>
                  <Counts counts={a.counts} />
                  <td>
                    <Time at={a.checked_at} />
                  </td>
                  <td>{a.expires_at ? <Time at={a.expires_at} /> : <span className="store-none">{t.nonePriced}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="store-section">
        <h2>
          {t.issues}
          <small className="health-count">{t.items(open)}</small>
        </h2>
        <div className="store-toolbar health-filters">
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            spacing={0}
            value={kind}
            onValueChange={(next) => next && setKind(next as IssueKind | typeof ALL)}
            aria-label={t.kind}
          >
            <ToggleGroupItem value={ALL}>{t.all}</ToggleGroupItem>
            {ISSUE_KINDS.filter((k) => data.counts[k]).map((k) => (
              <ToggleGroupItem key={k} value={k}>
                {KIND_NAMES[k]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <Select value={app} onValueChange={setApp}>
            <SelectTrigger aria-label="App" size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              <SelectItem value={ALL}>{t.allApps}</SelectItem>
              {data.apps.map((a) => (
                <SelectItem key={a.app.id} value={a.app.id}>
                  {a.app.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {!issues.length ? (
          <p className="store-empty">
            {data.issues.length ? t.noMatch : t.allGood}
          </p>
        ) : (
          <ul className="health-issues">
            {issues.map((i) => (
              <li key={`${i.app.id}/${i.region.code}/${i.kind}`} data-kind={i.kind}>
                <span className="health-kind">{KIND_NAMES[i.kind]}</span>
                <div className="health-where">
                  <Link href={`/apps/${i.app.id}`} className="health-app">
                    <BrandIcon category={APP_BRAND[i.app.id]} size={16} />
                    {i.app.name}
                  </Link>
                  <span>·</span>
                  <Link href={`/regions/${i.region.code}`}>{i.region.name}</Link>
                </div>
                <div className="health-plans">
                  {i.plans.map((p) => (
                    <Link key={p.id} href={`/apps/${i.app.id}/${p.id}`}>
                      {planName(p)}
                    </Link>
                  ))}
                </div>
                <p className="health-reason">
                  {i.reason}
                  {i.candidates.length > 0 && t.candidates(i.candidates.join(" / "))}
                  {i.observed_at && (
                    <>
                      {t.observed}
                      <Time at={i.observed_at} />
                    </>
                  )}
                </p>
                <small className="health-time">
                  {t.attempted} <Time at={i.attempted_at} />
                </small>
              </li>
            ))}
          </ul>
        )}
      </section>

      {regions.length > 0 && (
        <section className="store-section">
          <h2>{t.regions}</h2>
          <p className="store-caption">{t.regionsCaption}</p>
          <div className="store-table-wrap">
            <table className="store-matrix health-table">
              <thead>
                <tr>
                  <th>{t.region}</th>
                  {COLUMNS.map((k) => (
                    <th key={k}>{KIND_NAMES[k]}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {regions.map((r) => (
                  <tr key={r.code}>
                    <th scope="row">
                      <Link href={`/regions/${r.code}`}>{r.name}</Link>
                    </th>
                    <Counts counts={r.counts} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <p className="store-caption health-note">
        <Activity size={13} aria-hidden="true" />
        {t.foot(data.stale_days)}
        <Link href="/about">{t.about}</Link>
      </p>
    </>
  );
}
