# App Store 地区价格与更新

网站比较 ChatGPT、Claude、Gemini、Grok、Perplexity、Copilot、Poe、Mistral Vibe、Character.AI 在各地区 App Store 的订阅价格。
应用、套餐和地区登记在 [`config/app-store.json`](../config/app-store.json)，新增地区或套餐只改这个文件。

## 来源

采集器读取对应国家 App Store 商品页里的 `addOns`（应用内购买列表），
校验 storefront、应用 ID、套餐名称与 `offerName` 周期后记录价格。

- **价格**：取 App Store 给出的本币金额，同时保存页面显示的原文（如 `₱ 999.00`）。
  App Store 标价的税费口径因地区而异（如美国、加拿大不含销售税），统一显示为标价。
- **未上架**：App Store 明确回答"该地区不提供"（`itemNotAvailable`）时记为未上架，
  例如中国大陆的 ChatGPT、Claude、Gemini 等、中国香港的 ChatGPT 与 Claude。它不是失败，也不会出现在价格排行里。
- **失败**：网络错误或页面不符时重试一次；仍失败则保留旧价格，标记失效，并保留原观察时间。
- **缺价 / 待核对**：页面里找不到该套餐记为缺价；同一套餐出现多个不同价格记为待核对，不猜测。
- **新套餐**：未登记、也不属于点数包等非订阅项目的内购名称会在命令行提示，需人工补到配置里。
- 年付金额不从月付推算。汇率来自 ExchangeRate-API 的公开 USD 汇率，折算金额仅作比较。
  个别地区以美元计价（如阿根廷、乌克兰），配置中的币种以 App Store 实际标价为准。

每条记录保存来源链接、观察时间、最近尝试时间和币种。超过七天的报价不参与最低价与排序。

## 本地更新

```sh
# 全部应用、全部地区（约 120 个页面，每页间隔 1 秒）
python3 -m collector.official_prices
# 只检查部分应用和地区，不写文件
python3 -m collector.official_prices --apps chatgpt --regions us,ph --dry-run
```

底层 CLI 允许保留失败页面，因此退出码不能单独证明本轮采集覆盖率。
需要覆盖率检查时使用下面的 Actions 入口。

## GitHub 采集

将 [`ops/github-actions/official-prices.yml`](../ops/github-actions/official-prices.yml)
复制到自己的**私有状态仓库** `.github/workflows/official-prices.yml`，放在默认 `main` 分支。
配置仓库变量：

- `APP_REPOSITORY`：公开代码仓库，如 `dingxiaopi/aibibi`。
- `OFFICIAL_APP_REF`：已审核代码的完整 40 位提交 SHA。

采集本身不需要密钥，使用 GitHub 托管的 Ubuntu 运行器和独立队列。默认只有手动 `workflow_dispatch` 入口；定时与发布见下文，均需显式开启。
公共仓库的 Quality CI 始终使用固定样本，不执行真实采集。

在私有仓库 Actions → **Official prices** → **Run workflow** 中选择：

| 参数 | 选项与行为 |
| --- | --- |
| `mode` | `probe`：检查并保存诊断附件，不更新持久快照；`collect`：检查通过后保存私有快照 |
| `regions` | 可填 `us,ph` 等已登记地区；留空时 probe 读取美国/菲律宾，collect 读取配置中的全部地区 |

**每个应用必须有至少 80% 地区在本轮检查成功**：取得新鲜有效价格，或得到明确的"未上架"答复。
旧记录、失败记录和仅有缺价的响应不能凑成功数。
失败则任务标红，持久快照不被替换；候选快照和报告保留为 30 天的诊断附件。
即使通过门槛，个别失败地区仍保留旧时间并标记失效，不视作成功。

通过的 `collect` 将 `official-prices/snapshot.json` 与 `report.json` 保存到私有仓库。
后续运行以该快照为基底，只替换指定范围；未请求的地区保留自己的观察时间。

## 采集后如何展示到网站

Worker 在运行时读取 D1 中最新推送的快照（迁移 `0012_official_snapshot.sql`），
页面、`/api/apps`、`/api/regions` 和 sitemap 都使用它；没有推送过时回退到构建时内置的
`cloudflare/shared/official-prices.json`。更新官方价写入数据，不部署网站代码。

推送接口 `PUT /api/collector/official` 使用 Worker 的 `COLLECTOR_INGEST_TOKEN`，
校验快照结构及应用、套餐、地区引用，拒绝早于线上版本的快照；同一份快照重复推送不产生写入。
每个 Worker 实例最多每分钟检查一次版本，加上页面边缘缓存，新价格通常几分钟内可见。
同一次推送里，本币标价有变化的地区会写入价格历史（`price_history`，迁移 `0013`），
套餐页据此显示走势图和调价记录；价格没变时不写入，采集失败或过期的价格也不会被记成调价。

```sh
# 手动推送已保存的快照
BIJIA_URL=https://example.com BIJIA_INGEST_TOKEN=... \
  python3 -m collector.official_actions --mode publish --previous official-prices/snapshot.json
```

在私有仓库中开启自动更新：

- 变量 `OFFICIAL_PUBLISH=true`、变量 `COLLECTOR_URL`（网站地址）和密钥 `BIJIA_INGEST_TOKEN`。
  通过门槛的 `collect` 先保存私有快照，再推送到网站；推送失败时任务标红，私有快照已保存。
- 每日定时：取消工作流中 `schedule` 的注释，并设置变量 `OFFICIAL_SCHEDULE=true`。
  定时运行固定为 `collect` / 全部地区。GitHub 定时可能延迟数小时。
