# 诗词画境的静态部署

## GitHub Pages

[主站](https://fench-9876.github.io/shici-huajing/)使用 [Pages 工作流](.github/workflows/pages.yml)。推送到 main 时，先从锁文件安装依赖，执行测试、地图重建、类型检查、构建及逐文件核验。只有主分支的正式发布任务可以部署 dist。外部 Pull Request 仅运行校验，无部署权限。派生仓库默认禁止自动发布。

发布后访问 [校验清单](https://fench-9876.github.io/shici-huajing/SHA256SUMS.txt) 和 [署名页](https://fench-9876.github.io/shici-huajing/credits.html)。另测首次打开、加载一首作品、切换至地图、翻画和下载原图。回退时还原出问题的提交并更新 main，保留审核记录。

## 腾讯云 EdgeOne Makers

1. 在[腾讯云控制台](https://console.cloud.tencent.com/edgeone/pages)以本人账号创建 Makers 项目，确认符合[套餐用途](https://cloud.tencent.com/document/product/1552/127458)再选择免费版和「全球可用区（不含中国大陆）」。按[导入说明](https://cloud.tencent.com/document/product/1552/127369)仅授权本仓库，生产分支选择 main。
2. 根目录使用项目根，Node 24.18.0。使用 [edgeone.json](edgeone.json) 中的安装、构建命令和输出目录。手动部署也只上传审核过的 dist 内容。保持 .bin 原始字节，正文分片的 gzip 由客户端解压。
3. 在生产环境绑定自有域名。按[自定义域名说明](https://cloud.tencent.com/document/product/1552/127404)添加归属校验记录与指定的 CNAME，按[免费证书指南](https://cloud.tencent.com/document/product/1552/127407)完成 HTTPS。先检查该主机名是否已有其他业务，保留原解析以便回退。域名接入条件见[区域说明](https://cloud.tencent.com/document/product/1552/127403)。平台默认网址在大陆有访问限制。
4. 保留 GitHub Pages 的独立网址。移动、联通、电信各在白天和晚高峰试读，测试星图可操作时间、诗笺、地图正文和 PNG 下载。跨境可用性仍取决于具体网络。切换 DNS 前先确认新站的证书、读诗和校验清单。

## 自愿赞赏

赞赏不改变阅读权限。桌面端的「赏」在星空右上角，手机竖屏时在「星空 · 地图」右侧。点击后才加载并显示微信赞赏码，关闭后留在原来的视图。请在微信内核对收款人。本站不处理支付，也不保存付款记录。

正式站发布的码图是公开资源，任何访客都可保存。仓库不含真实图片、编码后的图像或收款密钥。请勿在提交、Issue 或截图中附上这些内容。普通构建、预览地址和派生仓库的网页不展示本项目的赞赏码。

| GitHub Actions 仓库变量 | Makers 生产环境变量 | 用途 |
| --- | --- | --- |
| `SUPPORT_SITE` | `VITE_SUPPORT_SITE` | 当前正式站完整 HTTPS 基址，包含项目子路径 |
| `SUPPORT_CNB` | 可省略 | [维护者 CNB 主页](https://docs.cnb.cool/zh/sponsor.html)，随码图一起校验 |
| `SUPPORT_DIGEST` | `VITE_SUPPORT_DIGEST` | 完整赞赏数据的 SHA-256，Makers 的正式域名与指纹在 edgeone.json 提供默认值 |
| `SUPPORT_MOBILE` | `VITE_SUPPORT_MOBILE` | 留空时，触屏设备只在宽度不超过 680px 的竖屏布局显示。设为 0 关闭触屏入口，设为 1 也允许其他触屏布局显示 |
| 工作流自动注入 | `VITE_SOURCE_COMMIT` | 可选的 40 位源码提交号 |

GitHub 正式发布步骤将 JPEG 的 Base64 按顺序从 Actions Secrets `SUPPORT_QR_A`、`SUPPORT_QR_B`、`SUPPORT_QR_C` 读取，单段不超过 45,000 个字符。用 UTF-8 编码的 `JSON.stringify({profile,image})` 计算指纹，profile 为公开主页网址，image 为拼接后的 Base64。指纹、格式验证通过后才生成 `dist/support.json` 并纳入校验清单。代码检查和外部 PR 不读取码图。

腾讯云的 [Edge Function](edge-functions/api/support.js) 只为正式 HTTPS 主机提供 `/api/support`，从 GitHub Pages 取同一份发布数据。浏览器核对指纹后才显示图片。该接口未开启时，普通静态站可只用主页模式，或关闭赞赏。发布时不要将图片、付款信息或凭据放进任何 VITE 变量。

更换时同步更新 Actions Secrets、GitHub 的公开指纹和腾讯云构建配置，重新发布两个站点。在 CNB 更换或删除图片不会同步修改网站副本。要停用，请清除 GitHub 的 SUPPORT_DIGEST 与 SUPPORT_CNB，移除模板中的正式站指纹及相应的 Makers 变量，重新部署并检查两站。若要同时停用 CNB，另在其个人设置删除图片。已有访客保存的副本无法收回。

本地 `npm run test:site` 使用独立的虚拟站点验证显示规则，拦截全部外部访问，不会发起付款。

## 访客验收

使用 Playwright 浏览器测试前，可执行 `npx playwright-core install chromium webkit`，或用 `SITE_BROWSER` 指定对应浏览器的可执行文件。

- 本地运行 `npm run build`，再分别执行 `npm run test:site` 和 `npm run test:site -- --webkit`。测试涵盖首屏样式与字体延迟、星图画布对齐、移动端、慢网、图形加速不可用、校勘及赞赏显示范围。请用不含赞赏设置的构建做基线测试。
- 在同一份构建上运行 `npm run test:portrait` 和 `npm run test:portrait -- --webkit`。两种浏览器都模拟手机点按、软键盘压缩视口、切换横竖屏，检查星空浅弧、放大后的点星与圆镜预览、同一段经历下翻诗与读诗后的横纵位置、事件搜索、故事分段和行迹、诗页、地图与看图后的返回位置。Chromium 另测按住滑选与中断、多点触控、横移时的星点轨迹及诗笺上的横纵滑动。附加 `--shots` 可在 `shots/portrait/` 查看截图。发布后可用 `npm run test:portrait -- --live` 检查 GitHub Pages，也可用 `SITE_URL=https://www.shici-huajing.cn/ npm run test:portrait -- --live` 直接检查自定义域名。
- 上线后执行 `npm run test:live`。默认验收 GitHub Pages，可以通过 `SITE_URL` 传入以斜杠结尾的 HTTPS 站点地址。若已开放赞赏，另传入 `VITE_SUPPORT_CNB` 核对公开链接，传入 `VITE_SUPPORT_DIGEST` 同时检查码图、主页、按需加载及探索星空前后的「赏」印。测试会读《枫桥夜泊》、翻画册、下载并核对原图，不点击站外链接，也不会提交表单。
- 同一提交、换行、环境变量与构建工具版本下，可用 `npm run test:live -- --compare` 逐项比较本地与线上清单。清单用来发现文件差异，不能代替对来源和修改历史的审核。

在 macOS 或 Linux 上复现**未启用赞赏**的 GitHub Pages 构建，先切换到要核对的提交，使用项目锁定的 Node.js 和依赖。保留三个空字符串，与工作流设置一致。

```sh
npm ci --ignore-scripts --no-fund --no-audit
VITE_SOURCE_COMMIT="$(git rev-parse HEAD)" VITE_SUPPORT_SITE='' VITE_SUPPORT_CNB='' VITE_SUPPORT_MOBILE='' npm run build
npm run test:live -- --compare
```
