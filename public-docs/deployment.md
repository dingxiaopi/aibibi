# 部署说明

网站运行在 Cloudflare Workers + D1，静态资源随 Worker 一起发布。
价格采集在自己的电脑、服务器或[私有仓库的 GitHub Actions](official-prices.md#github-采集) 中运行。

## 演示

```sh
cd cloudflare
npm ci
npm run demo
```

命令会在 `cloudflare/.local/demo-d1` 应用迁移、构建前端，并在 8787 端口启动。
`npm run demo -- --port 8790` 换端口，`npm run demo -- --prepare-only` 只检查准备过程不启动服务。
演示使用 `wrangler.demo.jsonc` 和仓库自带的价格快照，不读取生产配置；页面带 `noindex`，不加载统计。

## 部署自己的实例

以下是手动操作说明，CI 不会执行。

```sh
cd cloudflare
npm ci
npm run wrangler -- login
npm run wrangler -- d1 create aibibi
```

把 `wrangler.jsonc` 复制为 `wrangler.local.jsonc`（已被 Git 忽略），填写 Worker 名称、
D1 数据库名称和上一步返回的 D1 ID。公开配置里全零的 ID 只用于本地开发。
D1 绑定名保持 `DB`。使用自定义域名时添加对应路由，并在站点配置的 `url` 中写同一个域名。
`assets.run_worker_first` 需要保留公开配置中的全部路径（包括英文站的 `/en` 和 `/en/*`），否则页面会跳过服务端渲染和旧地址跳转。

检查目标配置后发布：

```sh
npm run check
npm test
npm run build
npm run wrangler -- d1 migrations apply DB --remote
npm run wrangler -- secret put COLLECTOR_INGEST_TOKEN
npm run deploy
```

密钥通过交互输入，不要写在命令参数里。发布后网站先使用构建时内置的价格快照；
随后按[价格采集](official-prices.md)推送最新快照，再检查首页、应用页、`/api/apps` 和 sitemap 的采集时间。

npm 包装脚本依次选择 `BIJIA_WRANGLER_CONFIG`、`wrangler.local.jsonc`、公开默认配置，
并在调用 Wrangler 前重新生成站点设置。

## 数据更新与代码发布

- **价格更新**：采集并推送快照即可，不需要重新部署。Worker 每分钟最多检查一次新版本，
  加上页面边缘缓存（默认 300 秒），新价格通常几分钟内可见。
- **代码或站点配置变更**：重新构建并部署前端和 Worker。
- **新增地区或套餐**：修改 `config/app-store.json`，采集并推送即可；页面和 sitemap 按快照内容生成。

- **补录早期调价（可选）**：`cloudflare/backfill/2026-11-09-price-history.sql` 是开始记录调价之前采集到的 7 条
  Gemini 旧价，保留原观察时间。只有库里已有更晚且不同的价格时才会写入，重复执行不会多写：
  `npm run wrangler -- d1 execute DB --remote --file backfill/2026-11-09-price-history.sql`。

常见问题见[常见问题与反馈](troubleshooting.md)。
