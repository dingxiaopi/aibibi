# 配置说明

路径都相对仓库根目录。采集支持 macOS / Linux，需要 Python 3.9+；网站需要 Node.js 22.18+。

## 站点：`config/site.json`

复制为 `.local/site.json` 后修改（`.local/` 不提交 Git）：

| 字段 | 说明 |
| --- | --- |
| `name` / `tagline` / `description` | 站点名称、标语和默认描述 |
| `nameEn` | 英文页面上的站点名称；只改了 `name` 时默认与 `name` 相同 |
| `url` | 正式访问地址，只写协议和域名（不含路径），用于 canonical 和 sitemap |
| `logo` / `favicon` | `cloudflare/web/static/` 下的本地路径 |
| `redirectHosts` | 需要 301 到 `url` 的旧域名列表；未列出的域名保持原样 |
| `analyticsScript` / `analyticsId` | 可选统计，两者都填且脚本为 HTTPS 时才启用 |
| `sameAs` | 可选，发布者自己的公开主页或代码仓库（HTTPS 链接列表），写入结构化数据 |
| `indexNowKey` | 可选，[IndexNow](https://www.indexnow.org/) 密钥（8–128 位字母、数字或连字符）。填写后每次推送有调价时，把受影响页面的网址提交给参与的搜索引擎；留空不提交。它按协议公开在 `/{key}.txt`，不是机密，不要复用其他密钥 |
| `demo` | 演示模式；由 `npm run demo` 自动设置，页面不被收录、不加载统计 |

站点配置构建后是公开的，不要放密钥。修改后需要重新构建前端和 Worker（使用 npm 脚本）。
独立部署请使用自己的站点名称、域名和标志，见 [TRADEMARKS.md](../TRADEMARKS.md)。

## 应用、套餐与地区：`config/app-store.json`

- `apps`：应用 ID、名称、App Store 数字 ID、页面 slug，以及首页展示的 `featured` 套餐。
- `plans`：每个套餐所属应用、周期（`month` / `year`）、匹配内购名称的 `name` 正则，
  以及可选的 `offer` 正则（匹配 App Store 的周期描述）。
- `not_plans`：点数包、存储空间等非订阅内购，匹配时不提示"新套餐"。
- `regions`：地区代码、中文名、storefront ID、App Store 实际标价币种和所属大洲。
  英文站用的英文地区名（以及不含税地区的英文税费说明）在 `cloudflare/shared/names-en.ts`，新增地区时一并添加，测试会检查。
  标价不含税的地区（按 Apple 说明只有美国和加拿大）另加 `tax`：`included: false`、`note`（税费说明）、
  `source`（https 来源），以及来源明确给出时的 `min` / `max` 合计税率（小数，例如 `0.05`、`0.15`）。
  有 `min` / `max` 时页面显示估算含税价区间；没有时只标「不含税」，不估算。其余地区不写 `tax`，视为已含税。

采集器加载时会校验：地区与套餐不重复、正则可编译、`featured` 指向已登记套餐。
新增地区时先用 `--dry-run` 确认 storefront 与币种，再正式采集。
新名称用到分享图字体里没有的汉字时，运行 `cd cloudflare && npm run og:fonts` 重新生成字体子集（`npm test` 会提示缺字）。

## 付款方式：`config/payment-methods.json`

各地区 Apple 账户可用的付款方式，供购买教程（`/guide`）、地区页和「支持礼品卡」筛选使用。内容按 Apple 的
[付款方式页面](https://support.apple.com/zh-cn/111741)人工登记，不由采集器更新，也不包含任何价格。

- `source`：中英文来源网址；`published`：Apple 页面的发布日期；`checked`：最近一次逐区核对的日期。
- `regions`：每个地区的 `gift_card`（Apple 列出的卡名，没有列出就不写）、`top_up`（可向余额充值）、
  `cards`（`credit_debit` 或 `credit`）、`methods`、`top_up_methods`（只能用于充值）和 `carriers`（手机账单）。

新增地区时必须同时登记，否则构建和测试会报错。Apple 会调整列表，请定期核对并更新 `checked`。
教程正文在 `cloudflare/shared/purchase-guide.ts`，每一步都附 Apple 官方来源。

## 档位：`config/plan-tiers.json`

同档横向对比（`/tiers/...`）用的档位，和应用登记分开放，新增应用时另在这里给它的套餐归档。

- `tiers`：档位 ID（出现在网址里）、名称、一句话说明；`default: true` 的档位是 `/tiers` 跳转的目标，只能有一个。
  英文名称和说明在 `cloudflare/shared/names-en.ts`，新增档位时一并添加。
- `plans`：每条是 `{"app", "plan", "tier"}`，指向 `config/app-store.json` 里登记的套餐。月付和年付各自登记，页面按周期分开比较，不混排。

每个登记的套餐都要归入且只归入一个档位，测试（`python3 -m unittest discover -s tests` 和 `npm test`）会检查；
档位 ID 不存在或重复归档时，网站构建直接报错。

## 环境变量

| 变量 | 用途 |
| --- | --- |
| `BIJIA_URL` | 推送目标网站，例如 `https://example.com` |
| `BIJIA_INGEST_TOKEN` | 推送令牌，需与 Worker 的 `COLLECTOR_INGEST_TOKEN` 相同 |
| `BIJIA_SITE_CONFIG` | 改用其他站点配置文件 |
| `BIJIA_WRANGLER_CONFIG` | 改用其他 Wrangler 配置（默认优先 `cloudflare/wrangler.local.jsonc`） |

## 本地密钥：`cloudflare/.dev.vars`

只在需要本地测试推送时创建。以下命令只创建新文件，已存在时停止，生成的值不显示在终端：

```sh
cd cloudflare
python3 - <<'PYTHON'
import os, secrets
fd = os.open('.dev.vars', os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
with os.fdopen(fd, 'w') as file:
    file.write('COLLECTOR_INGEST_TOKEN=' + secrets.token_urlsafe(32) + '\n')
print('Created local credential file; value was not printed.')
PYTHON
```

令牌至少 24 个字符。线上 Worker 用 `wrangler secret put` 单独设置，不要把本地文件上传到 GitHub。
