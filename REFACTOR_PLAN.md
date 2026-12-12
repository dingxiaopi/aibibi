# aibibi 重构规划：只做 App Store 价格比价

> 草稿 · 2026-12-12 · 参考站点：appstoreprice.org/zh/apps（已实际查看列表页与 ChatGPT 详情页，见 2.1）
> 范围：只做 App Store 价格，App = ChatGPT / Claude / Gemini（Grok 移除）
>
> **后续更新**：上线后又加入了 Grok 和 Perplexity（#23），现为 5 款应用。下文第 8 节「不做 Grok」已被取代。
> 后续计划见 [ROADMAP.md](ROADMAP.md)。

## 1. 结论先行

项目里已经有一条完整的 App Store 价格链路，重构不需要从零写：

```text
collector/official_prices.py      读取 apps.apple.com/{地区}/app/... 商品页里的 "addOns"
  → 按正则匹配到套餐（PLANS），按 open.er-api 汇率折算 CNY / USD
  → cloudflare/shared/official-prices.json（快照）
  → POST /api/collector/official 推送到 D1 official_snapshot（migration 0012）
  → Worker GET /api/official → 前端 /official 页面 + SSR/SEO
```

现在它只是"店铺比价"的附属参考（14 个地区、4 个 App、混入官网 web 渠道）。重构 = **把这条链路提升为整个产品，删除店铺/报价/赞助/审核等全部旧链路**。估计保留约 25% 代码，删除约 60%，新增/改写约 15%。

## 2. 目标产品形态

参考 appstoreprice 的"App 列表 → App 详情 → 各国价格排行"结构，视觉沿用现有 aibibi 风格（`styles.css` 设计变量、深浅色、shadcn/ui、`price-observatory` / `official-compare` 图表组件）。

### 2.1 参考站点实际结构（appstoreprice.org）

- 列表页 `/zh/apps`：信息流卡片（图标、名称、开发者、分类、平台、"N 个套餐"），收录上百个 App。**我们只有 3 个 App，不需要列表页**，首页直接展示 3 张卡片即可。
- 详情页 `/zh/apps/{App Store ID}`：
  - 两个 Tab：**套餐对比**（同一地区内各套餐对比）和**地区对比**（同一套餐的全球排行）。
  - 套餐 chip 选择器（Plus 1月 / Go 1月 / Pro 200 1月 / Plus 1年……，也列出 Credits 点数包）。
  - 汇总卡：**最低价格 ¥104.30 · 菲律宾 · 比最高价省 45%**。
  - 排行表：排名 / 地区（国旗，链接到该区 App Store）/ 原价（本币）/ 折合 CNY / 状态（最低、最高），按 CNY 升序，共 32 个地区。
  - 价格分布图：按最低、正常、最高三档着色。
  - 参考站**没有**的部分：更新时间、汇率日期、价格历史、地区搜索、税费说明。我们可以补上这些做出差异，尤其是"每条价格的采集时间"，这也是现有项目的原则。

**我们的取舍：** 沿用它的"汇总卡 + 排行表 + 分布图 + 套餐 chip"，再加上采集时间、汇率时间、相对美区百分比、CNY/USD 切换、地区搜索和"未上架地区"折叠。Credits 点数包不收录（现有 `NOT_PLANS` 已排除），只比较订阅套餐。

| 路由 | 内容 |
|---|---|
| `/` | 三张 App 卡片（ChatGPT / Claude / Gemini）：主力套餐的全球最低价地区、价格、相对美区便宜多少；下方"本周最便宜 Top 10 地区"。 |
| `/apps/:app` | App 详情（对应参考站详情页）：App 信息头 + 套餐 chip 选择器 + 汇总卡（最低价地区、比最高价省 X%、比美区省 Y%）+ 全球排行表（排名、国旗地区、本币原价、折合 ¥/$、相对美区 %、最低/最高标记、采集时间）+ 价格分布图（复用 `price-observatory`）；Tab 切换"地区对比 / 套餐对比"；地区搜索、CNY/USD 切换、"未上架地区"折叠。 |
| `/apps/:app/:plan` | 单套餐页（SEO 落地页，标题如"ChatGPT Plus 哪个区最便宜"），内容同上但只显示一个套餐。 |
| `/regions/:code` | 某地区下三个 App 所有套餐的价格，便于"我有土耳其区账号能买什么"。 |
| `/about` | 数据来源、汇率时间、税费说明、免责声明。 |

二期可选：价格历史曲线（每次快照落一份历史）、价格变动提醒/RSS。

## 3. 数据与采集（collector）

**保留并改造 `official_prices.py`：**

1. 配置外置：把代码里的 `APPS` / `PLANS` / `REGIONS` 移到 `config/apps.json` 与 `config/app-store-regions.json`，以后新增 App 或套餐只改配置。
2. App 范围：ChatGPT、Claude、Gemini。从 `APPS` / `PLANS` 删除 Grok，同时删除仅 web 渠道的 Gemini Ultra 5x / 20x。
3. 地区扩展：14 个 → App Store 全部约 170 个 storefront。需要一份 `地区码 / 中文名 / 币种 / storefront ID / 所属洲` 的表；汇率源需确认覆盖所有币种（缺的币种该地区标记为"无法折算"，不猜）。
4. 新增"不可购买"状态：例如中国大陆区没有上架这些 App，商品页 404 或跳转时记为 `unavailable`，与网络失败 `failed` 区分，前端分别展示。
5. 只保留 iOS 渠道：删除 `official_web.py` 及 `channel` / `web_inclusive` 相关逻辑；`tax` 字段保留，统一标注"App Store 标价，部分地区（如美国、加拿大）不含销售税"。
6. 采集量与稳定性：3 App × ~170 地区 ≈ 510 次页面请求。保持串行 + 1s 间隔约 10 分钟；加失败重试和按地区断点续传（复用 `checkpoint.py`），单个地区失败沿用上次成功价格并标记 `stale`（现有逻辑已支持）。
7. 新套餐发现：保留现有 `unmatched` 报告，出现未知的应用内购买名称时提示人工补正则，不自动收录。

**快照体积要注意：** 现在 14 地区的 JSON 已有 190 KB；扩到 170 地区后约 0.8–1 MB，接近 `official-data.ts` 里 `MAX_BYTES = 2_000_000` 和 D1 单行 2 MB 上限。建议改为按 App 拆分存储与接口（见下节）。

## 4. Worker / D1（cloudflare/src）

保留：`official-data.ts`、`repo/official_snapshot.ts`、`auth.ts`（采集推送鉴权）、`cache.ts`、`seo/`（改写内容）、`router.ts` 骨架。

新增 migration `0013_app_store_prices.sql`（已有 migration 不可修改）：

- `app_snapshot(app TEXT PRIMARY KEY, collected_at, sha256, body)`：按 App 存最新快照，替代单行大 JSON。
- 二期：`app_price_history(app, plan, region, observed_at, price, currency, usd)` 用于历史曲线。
- 旧业务表（shops、goods、quotes、mappings、observations、transfers、sponsor_*、quote_reports、leads 等）：如果沿用现有线上 D1，用 0014 统一 `DROP`；更推荐**新建一个 D1 数据库**给新版，旧库留作备份，迁移最干净。

公开 API：

- `GET /api/apps` —— App 列表 + 每个套餐的最低价摘要（首页用，体积小）。
- `GET /api/apps/:app` —— 该 App 全部套餐 × 全部地区价格。
- `GET /api/regions/:code` —— 由各 App 快照聚合。
- `POST /api/collector/apps` —— 采集推送（沿用现有 hash + 版本校验）。

删除：`routes/admin.ts` 中店铺/审核部分、`imports/`、`transfers.ts`、`operations.ts`、`sponsors*`、`quote-reports.ts`、`catalog.ts`、`services/catalog.ts` 以及对应 repo 文件。

## 5. 前端（cloudflare/web）

保留并复用：`shell.tsx`（导航改为 首页 / ChatGPT / Claude / Gemini / 关于）、`styles.css`、`components/ui/*`、`brand-icon.tsx`、`price-observatory.*`、`official-compare.*`、`market-visuals.tsx`、`page-loading.tsx`、`request-error.tsx`、`motion*`、`umami.tsx`、`lib/navigation.ts`、`lib/use-api.ts`、`lib/query-cache.ts`。

改写：`pages/home.tsx`（新首页）、`pages/official.tsx` → `pages/app.tsx`（App 详情）、新增 `pages/region.tsx`、`pages/about.tsx` 文案。

删除：`category`、`detail`、`search`、`shops`、`shop-detail`、`favorites`、`submit`、`reviews`、`history`（二期按新数据重做）、`admin`（若只保留采集推送，可以不要后台页面），以及 `quote-list`、`quote-report`、`product-row`、`related-products`、`catalog-navigation`、`sponsor*`、`admin-*` 组件。

`shared/official-prices.ts`（506 行）是核心工具函数，去掉 web 渠道和店铺 SKU 映射（`EQUIVALENT` / `officialFor`）后改名 `shared/app-prices.ts`。

## 6. Python 侧清理

保留：`official_prices.py`、`official_actions.py`（GitHub Actions 推送，可选）、`checkpoint.py`、`paths.py`。

删除：`acg`、`catfk`、`dujiao`、`wzyp`、`independent`、`discover`、`expand`、`classification*`、`review*`、`ai_review`、`onboard_batch`、`subscription_terms`、`jsonld`、`sources`、`collect`、`update`、`refresh`、`init_instance`、`official_web`、`prompts/`，以及 `tests/` 中对应测试；同步更新 `README*`、`AGENTS.md`、`public-docs/`、`config/`、`.github/workflows`。

## 7. 实施步骤

| 阶段 | 内容 | 验收 |
|---|---|---|
| P0 | 给当前版本打 tag（如 `v0.3-shops`），新建分支 `refactor/app-store-only` | 旧版可随时回滚 |
| P1 数据层 | 配置外置、地区扩展、`unavailable` 状态、去 web 渠道、按 App 输出快照；用固定 HTML fixture 写测试 | `pytest` 通过；本机跑一次真实采集，人工抽查 5 个地区价格与 App Store 一致 |
| P2 Worker | 0013 migration、新 API、推送端点、SSR/SEO、删除旧路由与 repo | Worker 测试、`tsc` 通过 |
| P3 前端 | 首页、App 详情、套餐页、地区页、关于；删除旧页面组件 | `npm run build` 通过；桌面/手机截图检查 |
| P4 清理 | 删除旧 Python 模块与测试、更新文档、`npm run demo` 改为加载内置快照 | 全部测试 + 构建通过，demo 可直接打开 |
| P5 上线 | 新 D1 库、部署、推送首份快照 | 线上页面与本地一致 |

P1–P4 是主要工作量，可以按阶段逐个提交，每阶段都能独立验证。

## 8. 已确认的决定（2026-12-12）

- App：ChatGPT、Claude、Gemini，**不做 Grok**（2026-12-12 按最新要求调整，覆盖之前"保留 Grok"的决定；导航与首页为 3 个 App）。
- 地区：**精选约 40 个常用区**（在现有 14 个基础上补充，如阿根廷、哥伦比亚、墨西哥、印尼、马来西亚、泰国、韩国、台湾、澳大利亚、加拿大、欧元区主要国家、沙特、阿联酋、南非、哈萨克斯坦、乌克兰等，最终名单 P1 时定）。3 App × 40 区 ≈ 120 次请求，约 2–3 分钟，快照体积约 200 KB，暂不受 2 MB 上限影响，但仍按 App 拆分接口以减小首页加载。
- 官网 web 渠道：**完全去掉**。
- 旧店铺比价代码：**打 tag 后直接删除**。

## 9. 进度与新增决定

- 2026-12-12：线上**新建 D1**，旧库保留作备份；价格历史放二期。
- P1 已完成（commit `54e9653`）：41 个地区、未上架状态、配置外置。
- P2 已完成：沿用 `0012` 的 `official_snapshot` 单行存快照（约 280 KB，远低于 2 MB），不新增迁移；按 App/地区拆分在接口层计算（`shared/app-prices.ts`）。新接口 `/api/apps`、`/api/apps/:app`、`/api/regions`、`/api/regions/:code`，新 SSR 页面 `/apps/:app`、`/apps/:app/:plan`、`/regions`、`/regions/:code`，已加入 sitemap 与缓存。
- 调整：旧店铺接口和代码**不在 P2 删除**，与旧前端一起在 P4 删除，保证每个阶段的网站都能在浏览器里验证。
- 上线注意：线上的 `wrangler.local.jsonc` 需要同样把 `/apps/*`、`/regions`、`/regions/*` 加进 `run_worker_first`。
- P3 已完成（commit `d05f3c0`）：新前端页面，旧地址 301。
- P4 已完成：删除店铺采集、导入、审核、管理后台、收藏、纠错、赞助等代码和测试，删除公开 `/api/official`；
  demo 不再导入虚构店铺，直接使用内置快照；只保留 `COLLECTOR_INGEST_TOKEN` 一个密钥（不再需要 `ADMIN_PASSWORD`）；
  文档改写为 App Store 版本，删除 first-quote / collectors / github-actions 文档和旧截图；未使用的品牌图标已删除。
- **不新增删表迁移**：旧表留在旧迁移里不再使用。新 D1 只是多几张空表；若加删表迁移，误对旧的备份库执行会清掉备份。
- 上线（P5）时线上 `wrangler.local.jsonc` 需对照公开 `wrangler.jsonc`：`run_worker_first` 全部路径、`secrets.required` 只剩 `COLLECTOR_INGEST_TOKEN`、`database_id` 换成新库。
- P5 已上线（2026-12-12）：线上 Worker 改绑新 D1，12 个迁移已执行；旧库未改动，
  可用 `wrangler rollback` 回到上线前版本（连同旧库绑定）。
  当前使用内置快照（2026-12-12T05:39:55Z）；沿用线上已有的推送令牌，未轮换。
  七天内需用新代码推送一次新快照，否则排行会因过期而清空。
- 待办：线上旧密钥 `ADMIN_PASSWORD` 已不再使用，可删除；`public-docs/images/social-preview.png` 仍是旧店铺版截图，需要重新制作；`web/styles.css` 中旧页面样式可在后续清理。

### 原待确认（已决定）

1. 价格历史是否放在一期？
2. 线上 D1：新建库，还是在原库上 DROP 旧表？
