# Contributing

Use issues and pull requests for fixes, new regions or plans, UI improvements and docs.
Contributions to the project's own code are made under the repository's MIT license.
Preserve all existing third-party notices.

1. Start with the demo in `README.md`; no secrets or live collection are needed.
2. New regions and plans go in `config/app-store.json`. Check them with
   `python3 -m collector.official_prices --apps <app> --regions <code> --dry-run`.
3. Use fixed fixtures in tests. Do not commit credentials, raw captures or
   database backups.
4. Run the checks below. Explain the change and the validation in the PR.

```sh
python3 -m unittest discover -s tests
cd cloudflare
npm ci
npm run check
npm test
npm run build
```

Existing database migrations are immutable. Add a migration when a schema change
is necessary. No CI job performs live collection or production deployment.

## 反馈与提交入口

- 安装或功能错误：使用 [问题反馈](https://github.com/dingxiaopi/aibibi/issues/new?template=bug_report.yml)。
- 新地区、新应用与改进：使用 [功能建议](https://github.com/dingxiaopi/aibibi/issues/new?template=feature_request.yml)。
- 不确定原因时，先查看 [常见问题](public-docs/troubleshooting.md)。

提交 PR 时说明问题、改动后的行为和实际执行的验证。涉及快照格式或推送接口变更时，说明兼容处理。
