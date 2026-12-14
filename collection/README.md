# 诗词地图 · 百景

[打开互动地图](https://fench-9876.github.io/shici-huajing/#/map/collection)　[无字原画](../public/img/album/)　[今景与署名](../public/img/now/CREDITS.md)　[地图取材说明](../tools/map-sources.md)

运行 `npm run atlas` 后，可在电脑上直接打开 `collection/overview.html` 和 `collection/index.html`。点缩图可进图录。图录中点画看无字原稿，点画名可定位到单幅，展开“今景”看照片、年份和来源。本地调试可在仓库根目录运行 `npm run dev`。点地图上的地名或朱印进入该地题咏。也可在“百景”里点缩图看地点卷，点摘句直达作品。

## 选取次序

先问这首诗把读者放在哪里，再决定取哪一瞬间。优先选有可靠诗文、有可辨认的地方细节、能与相邻诗篇对读的地点。河流、城郭、山形能交代方位，酒杯、院墙和井栏能交代人的距离。相邻篇目的视高、时令、明暗至少有一处明显变化。单独看画时，题字所在的水面、墙壁或云气仍要构成完整画面。

| 卷 | 画幅 | 诗卷地点 | 今景地点 | 构图与试读 |
| --- | ---: | ---: | ---: | --- |
| [金陵](plates/01-jinling.psv) | 13 | 16 | 9 | 从秦淮桨尖的一点光，到乌衣巷暮色里的燕子，再随谢朓登三山回望城郭。 |
| [姑苏](plates/02-gusu.psv) | 11 | 14 | 10 | 枫桥在舟中看，阊门从高处看，齐门贴近一枝白山茶。 |
| [杭州](plates/03-hangzhou.psv) | 13 | 15 | 13 | 孤山收进梅影，望湖楼只取暴雨扑船的一刻，净慈寺一朵莲花遮住半湖。 |
| [长安](plates/04-changan.psv) | 14 | 16 | 8 | 宫阙用晨光与长影刻出秩序，曲江取落花，灞桥从柳下望行旅。 |
| [江南](plates/05-jiangnan.psv) | 18 | 19 | 15 | 沿水路展开，隔岸、泊舟、桥下、园中四种视点交错。 |
| [山川](plates/06-shanshui.psv) | 20 | 28 | 24 | 白帝城俯看行舟，巫峡仰望重岩，辋川只留苔上的返照。 |
| [边塞](plates/07-frontier.psv) | 11 | 11 | 10 | 从沙州的白草到青海的湖天。凉州取席上的夜光杯，贺兰山取渠水与果园。 |
| 合计 | **100** | **119** | **89** | 其中 76 幅至少有一处可对照今景。 |

四城全部 61 处地标先做，共 51 幅。江南和山川沿行旅与诗中地名向外展开，最后纳入河西、北地的关塞与湖山。另有地点保留纸卷，城市泛咏仍然留在城名印下。

全图 276 处，去重 2,931 篇。119 处入画卷合计 1,333 篇次，分别指向 1,324 个主读本。四城全城卷含泛咏，一共 1,022 篇，不能再与入画篇数相加。原有 1,803 个作品编号均可回读，其中朱存同文异号 59210 归到 58930。

## 何处共景

83 幅独景，15 幅连两处，2 幅连三处。每一处都有自己的可点地印、诗卷和相片索引。共景须能说明共同的视点、行程或诗意。不同地点相隔较远时，在图录中说明取舍。若只因邻近或同名而相似，保留各自视点。比如望湖楼和断桥虽同在西湖，一场骤雨与一夜残雪各成一幅。

| 共同视点 | 画与地点 |
| --- | --- |
| 同一水岸或山麓 | [潮打空城](index.html#p-shitou) 石头城、清凉寺 · [十里烟堤](index.html#p-taicheng) 台城、北湖 · [枫桥夜泊](index.html#p-fengqiao-night) 枫桥、寒山寺 · [桂落冷泉](index.html#p-lingyin) 灵隐寺、冷泉亭、飞来峰 · [一片花飞](index.html#p-qujiang) 曲江、杏园 |
| 登临与对望 | [星影入楼](index.html#p-xilou) 城西楼、白鹭洲 · [云梦潮生](index.html#p-yueyang) 岳阳楼、洞庭湖 · [雨歇九曲](index.html#p-jiuqu) 武夷山、九曲溪 · [身在此山](index.html#p-lushan) 庐山、五老峰 |
| 一段行旅 | [一川烟草](index.html#p-hengtang) 横塘、石湖 · [灞水送行](index.html#p-baqiao) 灞桥、浐水 · [彩云辞城](index.html#p-baidi) 白帝城、瞿塘峡 · [青罗带](index.html#p-guilin) 桂林、漓江、阳朔 |
| 同一首诗或一段旧事 | [吴宫旧月](index.html#p-sutai) 姑苏台、馆娃宫 · [惊鸿照影](index.html#p-shenyuan) 越州、沈园 · [巫山雨脚](index.html#p-wuxia) 巫峡、神女庙 · [江浸月](index.html#p-jiangzhou) 江州、琵琶亭 |

## 画作与实景

沿用项目《枫桥夜泊》原稿，另据每幅独立的构图稿使用 OpenAI image_gen 生成 99 幅。画作借用绢本、青绿、界画、没骨、水墨等视觉语言。画中所见的楼宇、桥型、物候及相对距离属于诗意想象，古今会有出入。摄影作品单独显示。构图稿记录创作意图，图像描述和构图手记依据最终画面撰写，二者可能有细节取舍。

- 页面以 448 像素缩图排目录，以 1120 或原宽的 WebP 看画。点“存画”取 PNG。WebP 读取失败时也会请求 PNG，再失败仍能读诗和重试。
- 实拍来自 Wikimedia Commons，逐处保留作者、许可和原文件链接，拍摄时间有先后。未能确认年份的照片不标年。实景可指遗址、重建建筑或今日水岸，以题注为准。没有合适照片的地点不显示“今景”。转用照片请查阅各自的来源页和[共享资源再利用说明](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia)。

## 后续如何增加一景

编辑资料保存在本目录，浏览器只读取生成的索引和当前用到的媒体。以下表格均为 UTF-8，`.psv` 文件用竖线分栏，每行一条，空栏也保留分隔符。画号只标识一幅画，地点号只标识一处诗卷。两者偶尔同名，不能据此匹配，例如乌衣巷的画号 `wuyi` 和武夷山的地点号 `wuyi`。

1. **落地**　在[地点表](../src/data/atlas-places.ts)登记地点号、地望、别名和层级。城内标明父城与城图坐标。城廓用[城图](../src/map/cities.ts)，精绘街区用[街区](../src/map/districts.ts)。已有地点不用重复添加。区域位置、取景尺度、入口和优先显名处见[区域表](terrain/regions.json)，水脉、沙脊和洲渚参照[河西图稿](terrain/hexi.json)。
2. **选篇**　在[选篇表](verses.psv)依次录入地点号、作者、首句开头、库题、与地点的关系、短注。首句去标点。若归属有争议，在[地图读本](../src/data/map-editions.ts)处理同名地、误归和对读关系。诗中提及、遥写、行经和写作地分别标记。保留星表底本，在[校字表](readings.psv)登记异文及依据。实在有阙文时，可在[节选表](excerpts.psv)登记起讫和说明。
3. **定稿**　在[卷序](volumes.json)对应的 [plates](plates/) 文件填画号、地点号列表、画名、原文摘句、留白、笔墨、构图。共景用英文逗号隔开地点，逐处有诗，至少一处能逐字匹配摘句。藏画和地图按画号关联，摘句按匹配作品跳转。
4. **题字**　`L`、`C`、`R` 分别为左、中、右留白。第二个字母 `l` 为浅底深字，`d` 为暗底浅字。题名、朝代与作者从诗文右侧起读，选篇与翻页向右前进。优先通过构图留出空间，必要时在[题字区](inscriptions.psv)登记水平中心、上缘、宽度、高度和理由，数值为画幅百分比。窄屏按可用空间分区排诗，净画保留完整画缘。
5. **入库**　保留一张无水印、无内嵌诗句、约 16∶9 的无字 PNG 到 `public/img/album/<画号>.png`。登记[图像描述](alt.psv)和[构图手记](notes.psv)。共景另写[理由](companions.psv)。对照原大图检查建筑受力、台阶和桥拱的衔接、远近关系、舟桨、人物、倒影与伪文字。
6. **今景**　按地点将独立照片放在 `public/img/now/<地点号>.jpg`。在[照片表](photos/sources.json)登记拍摄对象、年份、作者、原文件名、许可和链接、实际下载地址及所存照片的 SHA-256。保留原片或平台等比缩图。记录实拍对象与遗址的差别。无可靠照片时留空。
7. **生成和检查**　更换画稿先运行 `npm run atlas:images`，再运行 `npm run atlas`。更新诗文或题签时重裁字体，再构建与验收。`images.json`、`index.html`、`overview.html`、`public/atlas.json`、`public/img/now/CREDITS.md` 均由脚本生成。

### 工具

日常运行用 Node 24 和 npm。分档转换需要 `cwebp`。仅更新字体时需要 Python 依赖，见[依赖清单](../tools/collection/requirements.txt)。在原型根目录运行下列命令，按改动范围选用。浏览地图和图录无需 Python。

```sh
npm run atlas:images
npm run atlas
npm run atlas:fonts
npm run build
```

- [图录校验](../tools/collection/catalog.mjs)核对画号、唯一原画、预览校验值、宽高、选句命中、地点归属、今景文件、许可链接和重复图像。预览与原画不符时停止构建。重新调节压缩参数时用 `npm run atlas:images -- --force`。
- [字体脚本](../tools/subset_painting.py)逐字检查字形边界。本次共 5,372 个字形，其中 11 个扩展字由[花园明朝 B](https://github.com/googlefonts/chinese/tree/gh-pages/fonts/HanaMin)补齐。如需重新裁字，请自行准备授权的 `tools/fonts-src/map-ext.ttf`，使用[随附的 Hanazono Font License](../public/fonts/map-ext-LICENSE.txt)。原字体 SHA-256 为 `829543436cdf7b4c6730e2af5806fa406f8ddf0d4b656e0cd49c58d4db1c8d3c`。
- [地图入口](../src/map/map.ts)维护镜头与回读。[目录](../src/map/collection.ts)、[阅读器](../src/map/reader.ts)、[画面](../src/map/painting.ts)和[今景](../src/map/photograph.ts)分别管理各自界面。每处用地点号查询画作及照片，翻页交给[卷页](../src/map/volume.ts)。加一幅画无需给特定城市编写界面分支。

### 浏览器验收

先构建。验收使用开发依赖 `playwright-core` 和已安装的浏览器。可用 `MAP_BROWSER` 指定可执行文件。默认 Chromium，加 `--webkit` 切换引擎。用 `--shots` 保存典型截图。静态请求由本地 `dist` 拦截，无需开发服务器或外部图片服务。

```sh
node tools/check_map.mjs
node tools/check_map.mjs --west
node tools/check_map.mjs --pan
node tools/check_map.mjs --regions
node tools/check_map.mjs --captions
node tools/check_map.mjs --collection
node tools/check_map.mjs --guide --shots
node tools/check_map.mjs --layout --all
```

`--regions` 检查全国框题、河西取景、叠印和浮层。`--captions` 在 23 种视口下逐一核对四城地名和印心的点击目标。`--collection` 逐处核验目录、共景、题名、署名、今景、回读、失败重试及三档 WebP 解码。`--guide` 从本地文件核对总览与图录的图号、跳转、摘句、原画、今景和排版，加 `--shots` 可将整张总览存到本地。`--layout --all` 检查每一处入画卷在 13 种视口下的逐篇排版、字框与翻页。省略 `--all` 进行抽查。`npm run check:album` 连续运行区域、地名、画册、图录和排版抽查。浏览器测试只能验证其覆盖的场景，原画的艺术取舍仍需目验。

## 本轮取材补记

- 清凉寺的地望参考[南京市民族宗教事务局](https://mzzjj.nanjing.gov.cn/mzzj/njzjgk/njfj/201809/t20180927_1198624.html)。石湖、横塘与范成大所写的归路参[苏州地方志所录诗文](https://dfzb.suzhou.gov.cn/dfzb/szdq/202604/1492277f58d448af9b399b00dc24b206.shtml)。灞、浐一带出城道路参[陕西交通史料](https://jtyst.shaanxi.gov.cn/static/book/road_history/4-0.pdf#page=26)。
- 黄甲《桂林峰》依[《九疑山志》卷七](https://www.shidianguji.com/book/CADAL02052217/chapter/1lnej0m7ejfnt)归九嶷山。范成大笔下的华山寺参[《吴都文粹续集》卷三十三](https://ctext.org/wiki.pl?chapter=883728&if=en&remap=gb)，与西岳分列。
- 河西绿洲和沙漠分布参考[北方防沙带规划](https://www.gov.cn/zhengce/zhengceku/2022-01/14/5668161/files/bc524050c51743ebac672ae348057c8a.pdf#page=31)。疏勒河、党河、黑河与石羊河取相对走势，参[党河流域规划](https://www.ndrc.gov.cn/fzggw/jgsj/njs/sjdt/201107/W020191101560582496147.pdf#page=6)、[疏勒河流域介绍](https://www.jyg.gov.cn/shuiwj/zfxxgk/fdzdgknr/hzzxx/art/2024/art_c9615e9928684910b5c96f4e726ed5ab.html)和[张掖市地表水资料](https://zwfw.gansu.gov.cn/zhangye/tsfw/yshjzq/yszt/zyys/art/2022/art_892033a53d8144ab94075821b291ebfb.html)。河床、古道及关址有变迁，仅作读诗方位图，参[疏勒河历史地理研究](https://iqh.ruc.edu.cn/old/zglsdlyj/lsdl_lzjj/xszm/bf5fec1d5e844b61b7f5ff94e7075716.htm)与[《甘肃省志》关寨卷](https://www.gsdfszw.org.cn/gssz/dyl/dsjjszs/201612/P020170214612523218022.pdf#page=187)。
- 刘禹锡《虎丘西寺》的“寻”参[《山堂肆考》虎丘条](https://www.shidianguji.com/zh/book/SK1998/chapter/1m1rticwr12x6)。薛逢《凉州词》的“白”参[《全唐诗》卷五四八](https://zh.wikisource.org/wiki/%E6%B6%BC%E5%B7%9E%E8%A9%9E_%E2%80%94%28%E8%96%9B%E9%80%A2%29)。刘攽《幽州图》的“慷”参[《彭城集》](https://www.shidianguji.com/book/SK2347/chapter/1k05z3y1nco4y)。张镃《姑苏怀古》的“𦊔”据[异本](https://www.gushiwenku.cn/shiwen/4b3b633/)合写拆字。
- 地图所用诗文以原型星表整理本和专页为底本。五篇有残缺的作品取完整段落，题名和出处保留节选标记。其余篇目没有逐字做版本学比勘。题名相同、借名或同地异名的作品仍需结合原书判断。
