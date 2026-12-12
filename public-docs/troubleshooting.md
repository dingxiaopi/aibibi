# 常见问题与反馈

## 只想试用，需要准备数据库或账号吗？

不需要。`npm run demo` 会初始化独立的本地数据库，使用仓库自带的价格快照，
不访问 App Store，也不会创建 Cloudflare 线上资源。

## 启动失败，先提供哪些信息？

先确认 Node.js 为 22.18 或更高版本，并在 `cloudflare/` 目录执行过 `npm ci`。
采集另需 Python 3.9+，目前支持 macOS / Linux。

反馈时附项目版本、操作系统、Node/Python 版本、复现步骤和脱敏后的错误摘要。
不要上传 `.dev.vars`、`.local/` 目录或数据库备份。

## 8787 端口被占用

先确认占用者是不是自己仍在运行的开发服务器。演示可以换端口：

```sh
cd cloudflare
npm run demo -- --port 8790
```

不要为腾出端口盲目结束不认识的进程。

## 某个地区没有出现在排行里

排行只包含七天内采集成功的价格。应用页下方的"未参与排行"列出了其余地区和原因：

| 原因 | 含义 |
| --- | --- |
| 未上架 | App Store 明确表示该地区不提供此应用，例如中国大陆 |
| 缺价 | 页面里没有找到这个套餐 |
| 待核对 | 同一套餐出现多个不同价格，采集器不猜测 |
| 已过期 | 最近一次成功采集超过七天 |
| 采集失败 | 页面请求失败，保留旧价格但不参与比较 |
| 未检查 | 新登记的地区还没有采集过 |

## 采集提示发现新套餐

App Store 出现了未登记、也不属于 `not_plans` 的内购名称。确认是订阅套餐后，
在 `config/app-store.json` 的 `plans` 中登记名称和周期，再重新采集；否则补到 `not_plans`。

## 价格和 App Store 结算页不一致

页面显示的是采集时 App Store 商品页的标价。部分地区（如美国、加拿大）标价不含销售税；
人民币/美元金额按采集时的公开汇率折算，只用于比较。以结算页为准。

## 推送返回 401、400 或 409

- 401：`BIJIA_INGEST_TOKEN` 与 Worker 的 `COLLECTOR_INGEST_TOKEN` 不一致，或线上未设置。
- 400：快照格式无效，或引用了未登记的应用、套餐、地区。先用当前代码重新采集。
- 409：推送的快照比线上版本旧。同一份快照重复推送会返回成功但不写入。

## 价格更新需要重新部署网站吗？

不需要。推送快照只写数据。修改代码或站点配置才需要重新部署。

## 在哪里反馈？

- 安装或功能错误：[问题反馈](https://github.com/dingxiaopi/aibibi/issues/new?template=bug_report.yml)
- 新地区、新应用与改进：[功能建议](https://github.com/dingxiaopi/aibibi/issues/new?template=feature_request.yml)
- 安全问题：按 [SECURITY.md](../SECURITY.md) 私下反馈
