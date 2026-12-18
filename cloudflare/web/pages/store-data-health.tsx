import * as React from "react";
import { Activity } from "lucide-react";
import { beijingTime, planName } from "../../shared/app-store-meta";
import {
  HEALTH_API,
  ISSUE_KINDS,
  KIND_NAMES,
  healthMeta,
  issueCount,
  type DataHealthResponse,
  type HealthCounts,
  type IssueKind,
} from "../../shared/data-health";
import { SITE_NAME } from "../../shared/site";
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
  const { data, error, retry } = useApi<DataHealthResponse>(HEALTH_API);
  const [kind, setKind] = React.useState<IssueKind | typeof ALL>(ALL);
  const [app, setApp] = React.useState(ALL);
  usePageMeta(data ? healthMeta(data) : null);
  if (!data)
    return error ? (
      <RequestError message={error} retry={retry} />
    ) : (
      <PageSkeleton variant="table" label="正在读取采集状态…" />
    );

  const open = issueCount(data.counts);
  const issues = data.issues.filter((i) => (kind === ALL || i.kind === kind) && (app === ALL || i.app.id === app));
  const regions = data.regions.filter((r) => issueCount(r.counts) > 0);
  const pct = (n: number) => (data.total ? `${Math.round((n / data.total) * 1000) / 10}%` : "—");

  return (
    <>
      <div className="catalog-breadcrumb">
        <Link href="/">{SITE_NAME}</Link>
        <span>/</span>数据健康
      </div>
      <div className="catalog-page-title">
        <h1>数据健康</h1>
        <p>
          各 App、各地区 App Store 价格的采集状态：哪些套餐缺价、待核对、过期或采集失败，以及原因。最近一次采集于{" "}
          <Time at={data.collected_at} />。这些价格都不参与排行，也不猜测。
        </p>
      </div>

      <div className="health-summary">
        <div data-kind="ok">
          <span>可比价格</span>
          <strong>{data.counts.ok}</strong>
          <small>
            {pct(data.counts.ok)} · 共 {data.total} 个套餐 × 地区
          </small>
        </div>
        <div data-kind={data.counts.failed + data.counts.stale ? "failed" : undefined}>
          <span>采集失败 / 过期</span>
          <strong>{data.counts.failed + data.counts.stale}</strong>
          <small>保留上次价格，不参与排行</small>
        </div>
        <div data-kind={data.counts.review ? "review" : undefined}>
          <span>待核对</span>
          <strong>{data.counts.review}</strong>
          <small>页面上有多个不同价格</small>
        </div>
        <div data-kind={data.counts.missing ? "missing" : undefined}>
          <span>缺价</span>
          <strong>{data.counts.missing}</strong>
          <small>页面没有这个套餐</small>
        </div>
        <div>
          <span>未上架</span>
          <strong>{data.counts.unavailable}</strong>
          <small>App Store 明确不提供</small>
        </div>
      </div>

      <section className="store-section">
        <h2>各 App 采集状态</h2>
        <p className="store-caption">按「套餐 × 地区」计数；最近检查是该 App 任一地区页面最近一次被读取的时间。</p>
        <div className="store-table-wrap">
          <table className="store-matrix health-table">
            <thead>
              <tr>
                <th>App</th>
                {COLUMNS.map((k) => (
                  <th key={k}>{KIND_NAMES[k]}</th>
                ))}
                <th>最近检查</th>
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
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="store-section">
        <h2>
          缺价、待核对与采集失败明细
          <small className="health-count">{open} 项</small>
        </h2>
        <div className="store-toolbar health-filters">
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            spacing={0}
            value={kind}
            onValueChange={(next) => next && setKind(next as IssueKind | typeof ALL)}
            aria-label="情况"
          >
            <ToggleGroupItem value={ALL}>全部</ToggleGroupItem>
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
              <SelectItem value={ALL}>全部 App</SelectItem>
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
            {data.issues.length ? "没有符合筛选条件的记录。" : "所有登记的套餐和地区都有可比价格或明确的未上架答复。"}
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
                  {i.candidates.length > 0 && <>（页面价格：{i.candidates.join(" / ")}）</>}
                  {i.observed_at && (
                    <>
                      ；上次价格观察于 <Time at={i.observed_at} />
                    </>
                  )}
                </p>
                <small className="health-time">
                  最近尝试 <Time at={i.attempted_at} />
                </small>
              </li>
            ))}
          </ul>
        )}
      </section>

      {regions.length > 0 && (
        <section className="store-section">
          <h2>有问题的地区</h2>
          <p className="store-caption">只列出至少有一项缺价、待核对、过期、采集失败或尚未采集的地区。</p>
          <div className="store-table-wrap">
            <table className="store-matrix health-table">
              <thead>
                <tr>
                  <th>地区</th>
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
        采集失败时保留上次价格和它原来的观察时间，只作记录；超过 {data.stale_days} 天未更新的价格同样不参与排行。
        <Link href="/about">数据说明</Link>
      </p>
    </>
  );
}
