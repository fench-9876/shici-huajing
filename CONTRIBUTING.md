# 参与诗词画境

## 校勘一篇作品

在诗笺或地图的「出处」点「参与校勘」，系统会带上作者、题名、所在位置和底本说明。也可直接[新建校勘记录](https://github.com/fench-9876/shici-huajing/issues/new?template=correction.md)。

请写清楚现有文字、建议文字、所据书名版本、卷页或可靠链接。题名相同的作品请补首句。遇到不同读本并存，欢迎并列说明。有争议的年代请写明依据与不确定之处。公开讨论不要附个人手机号、付款凭据或无权转载的整本书。

## 提交修改

1. 派生仓库，从 `main` 新建分支。Node.js 24 下运行 `npm ci`、`npm run atlas`，随后可用 `npm run dev` 调试。
2. 修改校勘表、说明或源码。题名与首句用于确定作品身份，星号会随重新编目改变。更正地图读本时请保留底本，在 [readings.psv](collection/readings.psv) 中登记异文与出处。生平和事件请见 [lives_events.mjs](tools/lives_events.mjs)。
3. 运行 `npm test` 和 `npm run build`。浏览器回归可先执行 `npx playwright-core install chromium`，再运行 `npm run test:site` 和 `npm run check:album`。地图单项验收见[画册说明](collection/README.md)。
4. 提交 Pull Request，说明影响的作品、资料、页面和验证结果。改动中如有第三方资料，请逐项注明许可和署名。请勿提交本地输出、密钥、支付图片或个人配置。

## 核查与重建

`public/data/` 随仓库发布，包含网页使用的完整星表。日常开发不需要重抓底本。可按[数据读取规则](src/stars/data.ts)核对原始记录。使用 `npm run build` 后，`dist/SHA256SUMS.txt` 包含每个发布文件的 SHA-256。可在 dist 内执行 `shasum -a 256 -c SHA256SUMS.txt`。

若要更新底本，请在单独的分支保存新旧版本、来源日期和抓取版本。先准备 [chinese-poetry](https://github.com/chinese-poetry/chinese-poetry) 与维基文库篇目，再用 `node tools/build_works.mjs /path/to/chinese-poetry /path/to/pretang.json`。第二份资料由 [fetch_wikisource.mjs](tools/fetch_wikisource.mjs) 生成。外站数据随时会变，当前仓库没有保存完整上游抓取快照，无法承诺从最新版上游重建相同编号。不可将缺少先唐补录的输出覆盖正式星表。新增字体须确认可裁剪、再分发，随附许可文本。

## 贡献许可

提交者保留署名。请确认有权以 [AGPL-3.0-only](LICENSE) 提交程序，以 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.zh-hans) 提交原创校勘、选篇说明与注释。若提供新图像、字体或外部资料，请在提交时标出允许公开共享与再利用的许可。已有第三方内容遵循原许可。不能公开或来源不明的内容请勿提交。
