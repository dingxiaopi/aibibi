# 分享图（OG 图）字体

Worker 生成套餐页、应用页和档位页的分享图时用这四个字体子集，把文字转成图形；网页正文不加载它们。

| 文件 | 原字体 | 来源 | 授权 |
| --- | --- | --- | --- |
| `noto-sans-regular.ttf`、`noto-sans-bold.ttf` | Noto Sans Regular / Bold（unhinted TTF），© 2022 The Noto Project Authors | https://github.com/notofonts/notofonts.github.io ，提交 `28b15b4b43b7bed62b5cf6e6b0b5ff5846270535` 的 `fonts/NotoSans/unhinted/ttf/` | SIL OFL 1.1，见 `OFL-NotoSans.txt` |
| `noto-sans-sc-regular.otf`、`noto-sans-sc-bold.otf` | Noto Sans SC Regular / Bold（Noto Sans CJK 2.004，SubsetOTF），© 2014-2021 Adobe | https://github.com/notofonts/noto-cjk ，标签 `Sans2.004` 的 `Sans/SubsetOTF/SC/` | SIL OFL 1.1，见 `OFL-NotoSansCJK.txt` |

- 子集由 `cloudflare/scripts/og-fonts.mjs`（`npm run og:fonts`）生成：下载上表固定版本并校验 SHA-256，
  用 HarfBuzz（`subset-font`）只保留分享图可能出现的字符——拉丁字母、标点、货币符号，以及
  `config/` 里登记的应用、套餐、地区、档位名称和分享图模板里的中文。字形本身未修改，字体名称沿用原名（两款字体都没有保留字体名称）。
- 覆盖的字符列表写在 `cloudflare/shared/og-glyphs.json`。地区价格里有字体不含的符号时（例如泰铢 `฿`），
  分享图改用币种代码加金额（`THB 259`），金额不变。
- 新增地区、应用、套餐或档位用到新的汉字时重新运行 `npm run og:fonts`；`npm test` 会提示。
- 字体只随本站代码分发和在本站分享图中使用，不单独出售。上游代码的 MIT 许可证不替代字体的 OFL。

确认日期：2026-12-18。
