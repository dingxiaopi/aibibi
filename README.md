# AI比比 · AI 订阅 App Store 地区比价

[English](README.en.md) · 简体中文

**订阅之前，先比比。** AI比比 对比 ChatGPT、Claude、Gemini、Grok、Perplexity、Copilot、Poe、Mistral Vibe、Character.AI 在 41 个地区 App Store 的订阅价格，
统一换算成人民币或美元排行，并保留每条价格的来源链接与采集时间。

代码可以自行部署：Python 采集（仅标准库）· React + Vite 前端 · Cloudflare Workers + D1。

[![Quality](https://github.com/dingxiaopi/aibibi/actions/workflows/quality.yml/badge.svg)](https://github.com/dingxiaopi/aibibi/actions/workflows/quality.yml)
[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[在线网站 aibibi.app](https://aibibi.app) · [部署说明](public-docs/deployment.md) · [价格采集](public-docs/official-prices.md) · [常见问题](public-docs/troubleshooting.md)

## 先运行演示

需要 Node.js 22.18+；采集另需 Python 3.9+，支持 macOS / Linux。

```sh
git clone https://github.com/dingxiaopi/aibibi.git
cd aibibi/cloudflare
npm ci
npm run demo
```

打开 <http://127.0.0.1:8787>。演示使用仓库自带的价格快照和独立本地数据库，
不需要 Cloudflare 登录，也不访问 App Store。端口被占用时使用 `npm run demo -- --port 8790`；
加 `--plain` 可以去掉演示提示条，按线上的样子查看（数据和数据库仍然是本地的，不加载统计脚本）。

## 能做什么

- **值不值得跨区**：首页按你选的对比地区直接列出哪些月付套餐值得考虑跨区、哪些不值得；套餐页给出省多少、礼品卡溢价和汇损超过多少就不划算，以及换区前要确认的事。只按标价计算，规则公开在 `/about`。
- **应用页**：每款应用一页，按套餐（如 ChatGPT Plus 月付、Claude Max 年付）列出各地区价格排行，
  显示最低价、最高价、中位数和相对美国区的差价。
- **整体比价**：`/regions` 按所有可比套餐相对美区差价的中位数，列出整体最便宜的 5 个地区。
- **地区页**：一个地区内所有应用的全部套餐价格，以及不提供该应用的地区；可选任意对比地区，与首页和套餐页共用同一个选择。
- **未上架与失效**：App Store 明确不提供的地区单独列出；采集失败、缺价、超过七天的价格不参与排行。
- **过期说明**：某款应用超过七天没有采集时，页面会写明最后看到价格的日期并暂停排行，套餐页和地区页列出最后看到的当地标价（不排名、不折算）。
- **实际花费**：套餐页可以填自己的礼品卡溢价和汇损，算出实际花费、比对比地区一年净省或多花多少、一年要付多少当地货币；有年付的套餐说明用满几个月年付才更便宜。
- **价格历史**：记录每次 App Store 调价，套餐页显示最近一次调价、近 90 天走势和调价明细，排行里标出 30 天内调过价的地区。
- **同档横向对比**：`/tiers/{入门 entry | 主力 main | 顶配 top}` 把各家同一档位的套餐放在同一地区并排比较，月付、年付分开，并列出每个套餐最便宜的地区；档位登记在 `config/plan-tiers.json`。
- **地区价格地图**：`/map` 用方块图（每个地区一个等大方块，按大洲大致排布，不画国界和海岸线）按相对美区的价格给各地区着色，可切换 App 和套餐，悬停或点击显示本币原价、折算价和采集时间；未上架、缺价的地区单独标出。
- **省钱计算器**：`/planner` 选档位、App 和可用地区，给出每款 App 最便宜的地区；一个 Apple 账户只能属于一个地区，所以也列出全部放在同一个地区时最省的三个地区；可以加上自己的溢价和汇损重新计算。
- **搜索**：按 `/` 打开，支持产品别名（微软、谷歌）、口语地区名（土区、日区）、币种名（里拉、日元）和常见拼写错误。
- **年付 vs 月付**：年付套餐逐地区显示比月付 ×12 省多少，只用同一地区的本币标价计算。
- **税费口径**：美国、加拿大的标价不含税，单独标出；加拿大按公布的税率显示估算含税价区间。
- **价格动态**：`/changes` 汇总所有应用的调价记录，可按涨跌和应用筛选，并生成近 7 天调价周报图。
- **回访提示**：再次打开首页时提示上次看过之后有几次调价；记录只存在浏览器里。
- **调价订阅**：`/feed.xml` 提供 RSS，每次 App Store 调价一条；`?app=claude` 只看一款应用，`?region=tr` 只看一个地区，`?dir=down` 只看降价，`/changes` 的 RSS 按钮跟随当前筛选。
- **开放数据**：`/developers` 说明只读 JSON 接口和使用条款，提供 CSV 下载（全部、按套餐、按地区）和可嵌入网页的价格表。
- **分享图**：套餐页可在浏览器中生成最低价海报和两地对比图（PNG，含采集时间、来源和页面二维码）。
- **分享卡片（OG 图）**：套餐页、应用页和档位页在社交平台、聊天软件里预览时显示 Worker 生成的卡片：最低价地区、价格、和美区对比、采集时间和站点标识；随价格快照更新，走边缘缓存。
- **人民币 / 美元切换**：按采集时的公开汇率折算，同时保留当地货币原价。
- **英文站**：每个页面在 `/en/...` 下都有英文版，数据相同（地区、档位、套餐名称用英文，默认美元，时间用 UTC），两种语言的页面都输出 `hreflang`，sitemap 列出两种语言，`/en/feed.xml` 是英文 RSS；顶栏和侧边栏的语言切换保留当前页面。
- **服务端渲染**：每个页面都有独立标题、描述和 canonical，可被搜索引擎收录；sitemap 随数据更新。

## 架构

```text
apps.apple.com 各地区商品页（应用内购买列表）
  → Python 采集器：匹配套餐、换算汇率、标记未上架/失败/缺价
  → 价格快照 JSON（保留原观察时间）
  → 带令牌推送 PUT /api/collector/official
  → Worker + D1（official_snapshot）
  → SSR 页面 / React 前端 / 边缘缓存
```

更新价格只推送数据，不需要重新部署网站。采集默认手动运行，开源仓库不安装定时任务；
也可以在自己的私有仓库[用 GitHub Actions 手动或定时采集](public-docs/official-prices.md#github-采集)。

## 自己部署

应用、套餐和地区登记在 [`config/app-store.json`](config/app-store.json)，站点名称与域名在
[`config/site.json`](config/site.json)（可用 `.local/site.json` 覆盖）。
线上步骤见[部署说明](public-docs/deployment.md)，配置字段见[配置说明](public-docs/configuration.md)。

## 开发与验证

```sh
python3 -m unittest discover -s tests
cd cloudflare
npm ci
npm run check
npm test
npm run build
```

测试使用固定样本和隔离数据库，不访问 App Store。`npm run build` 构建前端并执行部署 dry-run，不发布网站。

## 文档

- [架构与数据边界](public-docs/architecture.md)
- [价格采集、汇率与自动更新](public-docs/official-prices.md)
- [配置说明](public-docs/configuration.md)
- [部署与演示](public-docs/deployment.md)
- [常见问题与反馈](public-docs/troubleshooting.md)
- [版本发布流程](public-docs/release.md)
- [贡献指南](CONTRIBUTING.md) · [安全反馈](SECURITY.md)

## 许可与来源

代码采用 [MIT](LICENSE)。数据与品牌范围分别见 [数据说明](DATA_POLICY.md)、[品牌说明](TRADEMARKS.md)。
图标、字体等保留各自的 [第三方授权与归属](THIRD_PARTY_NOTICES.md)。

价格来自 App Store 公开页面，反映采集时的观察。实际扣款以 App Store 结算页为准；
App Store 标价的税费口径因地区而异，跨区订阅还受 Apple 账户地区、付款方式和服务条款限制。
