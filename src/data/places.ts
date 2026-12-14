/* 诗词地图的地点与篇目（原型）
 * 地点、篇目、作者与位置均取自概念图 09–12（写作时已核来源），另补的几条注明“补”。
 * lv：在哪一级第一次出现 —— 1 全国（州郡）· 2 一方（县邑、山水、名胜）· 3 一城（台、巷、亭、寺）
 * parent：全国尺度下叠在哪一枚印里；放大时从 parent 的位置滑向自己的位置（见概念图 12“散开时不跳”）。
 * 位置：lv1/lv2 用经纬度（今地，约略，到州郡、县、山即可）；lv3 用概念图 11 的城图坐标（示意，待据《景定建康志》附图核定）。
 * 篇目：t 诗题 · a 作者 · l 首句（只填有把握者）· id 若原型已收录全文，点开进诗页。
 * src：所据；凡未逐字核对或地望有异说者注“待核”。
 */

export interface MapPoem {
  t: string; a: string; l?: string; id?: string;
  note?: string;
  key?: string; quote?: string;  // 选篇锚点、经底本校验的诗句
  work?: number;                 // 本轮构建的星号，重建时按原文重新匹配
  era?: string;
  year?: number; approxYear?: boolean;
  role?: '作于此地' | '遥写' | '题中有地' | '诗中有地' | '写此地' | '行经' | '题中用典';
  site?: string;                 // 实际归集地点，与缩放叠印的 parent 分离
  reading?: string;             // 抽离底本夹注或按出处校字的地图读本
  full?: string[];               // 点开时整首竖排（只给需要“句中有地”的篇目）
  hl?: { w: string; to: string }[]; // 句中地名 → 图上地点 id
  src: string;
}
export type PlaceKind = 'city' | 'site' | 'enc';
export interface Place {
  id: string; name: string; ch?: string; lv: 1 | 2 | 3; kind: PlaceKind;
  ll?: [number, number];          // 经, 纬
  xy?: [number, number];          // 城图坐标（lv3）
  parent?: string;
  aliases?: string[];           // 历代称谓与检索别名
  extra?: boolean;              // 区域补点

  tier?: 1 | 2 | 3;               // 全国一级的印等（按诗篇总量分三等）
  rep?: number;                   // 全国一级的代表作（poems 下标）；不填则全国一级只写地名
  approx?: boolean;               // 位置约略 / 地望有异说：印外加虚圈
  far?: boolean;                  // 遥写：人不在此地
  inner?: boolean;                // 城中另有乾坤：一方一级仍是叠印，注“城中多处”
  until?: 2 | 3;                  // 到这一级就收起（由下一级的印接替）
  line1?: string;                 // 全国一级标签第二行另写（偶遇用名句）
  off?: Partial<Record<1 | 2 | 3, [number, number]>>; // 标签相对印心的偏移（取自概念图）
  poems: MapPoem[];
  note?: string;
  src: string;
}

const NE = '概念图 09（全国）';
const JN = '概念图 10（江南）';
const JL = '概念图 11（金陵）';

export const PLACES: Place[] = [
  /* ── 全国 ── */
  { id: 'changan', name: '长安', ch: '长', lv: 1, kind: 'city', ll: [108.94, 34.26], tier: 1, rep: 0, inner: true, until: 3, off: { 1: [16, -14] },
    poems: [{ t: '春望', id: 'chunwang', a: '杜甫', l: '国破山河在', src: '通行本（据《全唐诗》，待核卷次）' }], src: NE },
  { id: 'luoyang', name: '洛阳', ch: '洛', lv: 1, kind: 'city', ll: [112.45, 34.62], tier: 1, rep: 0, off: { 1: [16, -14] },
    poems: [{ t: '春夜洛城闻笛', a: '李白', l: '谁家玉笛暗飞声', src: '通行本（待核）' }], src: NE },
  { id: 'chengdu', name: '成都', ch: '成', lv: 1, kind: 'city', ll: [104.07, 30.67], tier: 1, rep: 0, off: { 1: [16, -14] },
    poems: [{ t: '春夜喜雨', a: '杜甫', l: '好雨知时节', src: '通行本（待核）' }], src: NE },
  { id: 'jiangzhou', name: '江州', ch: '江', lv: 1, kind: 'city', ll: [115.99, 29.71], tier: 2, rep: 0, off: { 1: [14, 8] },
    poems: [{ t: '琵琶行', a: '白居易', l: '浔阳江头夜送客', note: '元和十一年秋，贬江州司马时作', src: '通行本；作年据诗序（待核）' }], src: NE },
  { id: 'lushan', name: '庐山', ch: '一', lv: 2, kind: 'site', ll: [115.97, 29.56], off: { 2: [12, -8] },
    poems: [{ t: '题西林壁', a: '苏轼', l: '横看成岭侧成峰', id: 'xilin', note: '元丰七年，由黄州移汝州，途经庐山', src: '补：原型诗页 xilin；西林寺在庐山（约略）' }], src: '补' },
  { id: 'huanghelou', name: '黄鹤楼', ch: '黄', lv: 1, kind: 'city', ll: [114.30, 30.55], tier: 2, rep: 0, off: { 1: [-36, -70] },
    poems: [
      { t: '黄鹤楼', a: '崔颢', l: '昔人已乘黄鹤去', src: '通行本（首句一作“昔人已乘白云去”，待核）' },
      { t: '黄鹤楼送孟浩然之广陵', a: '李白', l: '故人西辞黄鹤楼', id: 'huanghelou', src: '补：原型诗页 huanghelou（江夏）' },
    ], src: NE },
  { id: 'huangzhou', name: '黄州', ch: '二', lv: 2, kind: 'site', ll: [114.87, 30.45], parent: 'huanghelou',
    poems: [
      { t: '念奴娇·赤壁怀古', a: '苏轼', l: '大江东去', note: '元丰五年，贬居黄州时作', src: '通行本；概念图 09 右栏“黄州是《赤壁怀古》”' },
      { t: '黄州寒食诗二首', a: '苏轼', l: '自我来黄州', id: 'hanshi', src: '补：原型诗页 hanshi' },
    ], src: '补' },
  { id: 'yueyang', name: '岳阳楼', ch: '岳', lv: 1, kind: 'site', ll: [113.10, 29.37], tier: 2, rep: 0, off: { 1: [-70, 14] },
    poems: [{ t: '登岳阳楼', a: '杜甫', l: '昔闻洞庭水', src: '通行本（待核）' }], src: NE },
  { id: 'kuizhou', name: '夔州', ch: '夔', lv: 1, kind: 'city', ll: [109.47, 31.02], tier: 2, rep: 0, off: { 1: [-60, -66] },
    poems: [{ t: '登高', a: '杜甫', l: '风急天高猿啸哀', id: 'denggao', note: '大历二年秋，寓居夔州', src: '原型诗页 denggao' }], src: NE },
  { id: 'baidi', name: '白帝城', ch: '一', lv: 2, kind: 'site', ll: [109.56, 31.04], parent: 'kuizhou',
    poems: [{ t: '早发白帝城', id: 'zaofabaidi', a: '李白', l: '朝辞白帝彩云间', note: '写离白帝城东下', src: '补：通行本（作年有异说，待核）' }],
    src: '补' },
  { id: 'youzhou', name: '幽州', ch: '幽', lv: 1, kind: 'city', ll: [116.40, 39.90], tier: 3, rep: 0, off: { 1: [12, -10] },
    poems: [{ t: '登幽州台歌', a: '陈子昂', l: '前不见古人', src: '通行本（待核）' }], src: NE },
  { id: 'liangzhou', name: '凉州', ch: '凉', lv: 1, kind: 'city', ll: [102.64, 37.93], tier: 3, rep: 0, off: { 1: [12, -10] },
    poems: [{ t: '凉州词', a: '王翰', l: '葡萄美酒夜光杯', note: '写凉州，未必作于凉州', src: '通行本（待核）' }],
    note: '写此地 ≠ 在此地：标在所写之地', src: NE },
  { id: 'huizhou', name: '惠州', ch: '惠', lv: 1, kind: 'city', ll: [114.40, 23.10], tier: 3, rep: 0, off: { 1: [12, -10] },
    poems: [{ t: '惠州一绝', a: '苏轼', l: '罗浮山下四时春', src: '通行本（待核）' }], src: NE },
  { id: 'taishan', name: '泰山', ch: '岱', lv: 1, kind: 'site', ll: [117.10, 36.25], tier: 3, rep: 0, off: { 1: [12, -10] },
    poems: [{ t: '望岳', a: '杜甫', l: '岱宗夫如何', src: '通行本（待核）' }], src: NE },

  /* ── 金陵叠印（全国一级“金陵等五处”：金陵、扬州、润州、瓜洲、北固山） ── */
  { id: 'jinling', name: '金陵', ch: '金', lv: 1, kind: 'city', ll: [118.78, 32.06], tier: 1, rep: 0, inner: true, until: 3,
    off: { 1: [-30, -66], 2: [18, -14] },
    poems: [{ t: '登金陵凤凰台', a: '李白', l: '凤凰台上凤凰游', src: NE }], note: '城中另有十余处，再放大进城', src: NE },
  { id: 'yangzhou', name: '扬州', ch: '扬', lv: 2, kind: 'city', ll: [119.42, 32.39], parent: 'jinling', off: { 2: [-190, -16] },
    poems: [{ t: '寄扬州韩绰判官', a: '杜牧', l: '青山隐隐水迢迢', src: JN + '；通行本（待核）' }], src: JN },
  { id: 'runzhou', name: '润州', ch: '润', lv: 2, kind: 'city', ll: [119.43, 32.19], parent: 'jinling', off: { 2: [8, 30] },
    poems: [{ t: '芙蓉楼送辛渐', a: '王昌龄', l: '寒雨连江夜入吴', note: '芙蓉楼一说在润州，一说在龙标（今黔阳）', src: '补：地望有异说，待核' }], src: JN },
  { id: 'guazhou', name: '瓜洲', ch: '一', lv: 2, kind: 'site', ll: [119.42, 32.265], parent: 'jinling', off: { 2: [26, -40] },
    poems: [{ t: '泊船瓜洲', a: '王安石', l: '京口瓜洲一水间', src: JN + '；通行本（待核）' }], src: JN },
  { id: 'beigu', name: '北固山', ch: '二', lv: 2, kind: 'site', ll: [119.49, 32.225], parent: 'jinling', off: { 2: [14, -4] },
    poems: [
      { t: '次北固山下', a: '王湾', l: '客路青山外', src: JN + '；通行本（待核）' },
      { t: '永遇乐·京口北固亭怀古', a: '辛弃疾', l: '千古江山', src: JN + '；通行本（待核）' },
    ], src: JN },

  /* ── 杭州叠印（“杭州等三处”：杭州、越州、姑苏） ── */
  { id: 'hangzhou', name: '杭州', ch: '杭', lv: 1, kind: 'city', ll: [120.15, 30.27], tier: 1, rep: 2, inner: true, until: 3, off: { 1: [20, 2], 2: [18, -14] },
    poems: [
      { t: '钱塘湖春行', a: '白居易', l: '孤山寺北贾亭西', src: JN + '；通行本（待核）' },
      { t: '望海潮', a: '柳永', l: '东南形胜', src: JN + '；通行本（待核）' },
      { t: '饮湖上初晴后雨', a: '苏轼', l: '水光潋滟晴方好', src: NE + '；通行本（待核）' },
    ], src: NE },
  { id: 'yuezhou', name: '越州', ch: '越', lv: 2, kind: 'city', ll: [120.58, 30.00], parent: 'hangzhou', off: { 2: [-130, -44] },
    poems: [{ t: '沈园二首', a: '陆游', l: '城上斜阳画角哀', src: JN + '；通行本（待核）' }], src: JN },
  { id: 'gusu', name: '姑苏', ch: '苏', lv: 2, kind: 'city', ll: [120.62, 31.30], parent: 'hangzhou', inner: true, until: 3, off: { 2: [-20, -44] },
    poems: [{ t: '送人游吴', a: '杜荀鹤', l: '君到姑苏见', src: '《全唐诗》' }], src: JN },
  { id: 'fengqiao', name: '枫桥', ch: '一', lv: 3, kind: 'site', xy: [321, 362], parent: 'gusu', off: { 3: [-170, -12] },
    poems: [{ t: '枫桥夜泊', a: '张继', l: '月落乌啼霜满天', id: 'fengqiao', src: JN + '；原型诗页 fengqiao' }], src: JN },

  /* ── 江南其余（一方一级淡入） ── */
  { id: 'xuancheng', name: '宣城', ch: '宣', lv: 1, kind: 'city', ll: [118.76, 30.95], tier: 3, off: { 1: [-58, -10], 2: [18, -14] },
    poems: [{ t: '宣州谢朓楼饯别校书叔云', a: '李白', l: '弃我去者昨日之日不可留', src: JN + '；通行本（待核）' }],
    src: NE },
  { id: 'jingting', name: '敬亭山', ch: '一', lv: 2, kind: 'site', ll: [118.73, 31.00], off: { 2: [-140, -10] },
    poems: [{ t: '独坐敬亭山', a: '李白', l: '众鸟高飞尽', src: JN + '；通行本（待核）' }], src: JN },
  { id: 'chuzhou', name: '滁州', ch: '滁', lv: 2, kind: 'city', ll: [118.31, 32.30], off: { 2: [18, -14] },
    poems: [{ t: '滁州西涧', a: '韦应物', l: '独怜幽草涧边生', src: JN + '；通行本（待核）' }], src: JN },
  { id: 'caishi', name: '采石矶', ch: '一', lv: 2, kind: 'site', ll: [118.45, 31.62], off: { 2: [12, -8] },
    poems: [{ t: '夜泊牛渚怀古', a: '李白', l: '牛渚西江夜', src: JN + '；通行本（待核）' }], src: JN },
  { id: 'chizhou', name: '池州', ch: '二', lv: 2, kind: 'site', ll: [117.49, 30.66], off: { 2: [12, -8] },
    poems: [
      { t: '秋浦歌（其十五）', a: '李白', l: '白发三千丈', src: JN + '；通行本（待核）' },
      { t: '九日齐山登高', a: '杜牧', l: '江涵秋影雁初飞', src: JN + '；通行本（待核）' },
    ], src: JN },
  { id: 'liyang', name: '溧阳', ch: '一', lv: 2, kind: 'site', ll: [119.48, 31.42], off: { 2: [12, -8] },
    poems: [{ t: '游子吟', a: '孟郊', l: '慈母手中线', note: '题下自注“迎母溧上作”', src: JN + '；通行本（待核）' }], src: JN },
  { id: 'nanling', name: '南陵', ch: '一', lv: 2, kind: 'site', ll: [118.33, 30.92], approx: true, off: { 2: [-14, 16] },
    poems: [{ t: '南陵别儿童入京', a: '李白', l: '白酒新熟山中归', src: JN + '；地望有异说（待核）' }], note: '地望有异说', src: JN },
  { id: 'taohuatan', name: '桃花潭', ch: '一', lv: 2, kind: 'site', ll: [118.30, 30.50], approx: true, off: { 2: [14, -8] },
    poems: [{ t: '赠汪伦', a: '李白', l: '李白乘舟将欲行', src: JN + '；通行本（待核）' }], note: '位置约略', src: JN },
  { id: 'poshan', name: '破山寺', ch: '一', lv: 2, kind: 'site', ll: [120.75, 31.66], off: { 2: [12, -8] },
    poems: [{ t: '题破山寺后禅院', a: '常建', l: '清晨入古寺', src: JN + '；通行本（待核）' }], src: JN },
  { id: 'heze', name: '和州', ch: '五', lv: 2, kind: 'site', ll: [118.37, 31.72], far: true, off: { 2: [-120, -6] },
    poems: [{ t: '金陵五题', a: '刘禹锡', l: '山围故国周遭在', note: '组诗五首，首篇《石头城》。序中自言未游秣陵：人在和州，遥写金陵', src: JN + '；' + JL }],
    note: '遥写金陵　作序时尚未游秣陵', src: JN },

  { id: 'enc-ruoye', name: '若耶溪', ch: '若', lv: 2, kind: 'site', ll: [120.71, 29.96], off: { 2: [16, -34] },
    poems: [{ t: '春泛若耶溪', a: '綦毋潜', l: '幽意无断绝', src: JN + '；通行本（待核）' }], src: JN },

  /* ── 金陵城中（概念图 11；城图坐标为示意） ── */
  { id: 'fenghuangtai', name: '凤凰台', ch: '一', lv: 3, kind: 'site', xy: [560, 556], parent: 'jinling', off: { 3: [-112, 12] },
    poems: [{ t: '登金陵凤凰台', a: '李白', l: '凤凰台上凤凰游', src: JL + '；通行本（待核）',
      full: ['凤凰台上凤凰游', '凤去台空江自流', '吴宫花草埋幽径', '晋代衣冠成古丘', '三山半落青天外', '二水中分白鹭洲', '总为浮云能蔽日', '长安不见使人愁'],
      hl: [{ w: '三山', to: 'sanshan' }, { w: '白鹭洲', to: 'bailuzhou' }] }], src: JL },
  { id: 'shitou', name: '石头城', ch: '一', lv: 3, kind: 'site', xy: [402, 336], parent: 'jinling', far: true, off: { 3: [16, -22] },
    poems: [{ t: '石头城', a: '刘禹锡', l: '山围故国周遭在', note: '《金陵五题》之一；在和州任上遥写', src: JL + '；通行本（待核）' }], src: JL },
  { id: 'chengxilou', name: '城西楼', ch: '一', lv: 3, kind: 'site', xy: [468, 444], parent: 'jinling', approx: true, off: { 3: [16, -12] },
    poems: [{ t: '金陵城西楼月下吟', a: '李白', l: '金陵夜寂凉风发', id: 'jinling', src: JL + '；原型诗页 jinling' }], note: '只取约略方位', src: JL },
  { id: 'wuyixiang', name: '乌衣巷', ch: '一', lv: 3, kind: 'site', xy: [806, 656], parent: 'jinling', far: true, off: { 3: [16, -4] },
    poems: [{ t: '乌衣巷', a: '刘禹锡', l: '朱雀桥边野草花', note: '《金陵五题》之一；在和州任上遥写', src: JL + '；通行本（待核）' }], src: JL },
  { id: 'qinhuai', name: '秦淮', ch: '一', lv: 3, kind: 'site', xy: [912, 612], parent: 'jinling', approx: true, off: { 3: [16, -76] },
    poems: [{ t: '泊秦淮', a: '杜牧', l: '烟笼寒水月笼沙', src: JL + '；通行本（待核）' }], note: '只取约略方位', src: JL },
  { id: 'changgan', name: '长干里', ch: '二', lv: 3, kind: 'site', xy: [716, 792], parent: 'jinling', off: { 3: [16, -14] },
    poems: [
      { t: '长干行', a: '李白', l: '妾发初覆额', src: JL + '；通行本（待核）' },
      { t: '长干曲', a: '崔颢', l: '君家何处住', src: JL + '；通行本（待核）' },
    ], src: JL },
  { id: 'laolaoting', name: '劳劳亭', ch: '一', lv: 3, kind: 'site', xy: [500, 836], parent: 'jinling', approx: true, off: { 3: [18, -14] },
    poems: [{ t: '劳劳亭', a: '李白', l: '天下伤心处', src: JL + '；通行本（待核）' }], note: '只取约略方位', src: JL },
  { id: 'taicheng', name: '台城', ch: '一', lv: 3, kind: 'site', xy: [776, 226], parent: 'jinling', off: { 3: [92, -14] },
    poems: [{ t: '台城', a: '韦庄', l: '江雨霏霏江草齐', note: '六朝宫城，今已不存', src: JL + '；通行本（待核）' }], src: JL },
  { id: 'beihu', name: '北湖', ch: '一', lv: 3, kind: 'site', xy: [990, 104], parent: 'jinling', off: { 3: [16, -14] },
    poems: [{ t: '咏史', a: '李商隐', l: '北湖南埭水漫漫', src: JL + '；通行本（待核）' }], src: JL },
  { id: 'zhongshan', name: '钟山', ch: '一', lv: 3, kind: 'site', xy: [1262, 312], parent: 'jinling', off: { 3: [16, 4] },
    poems: [{ t: '钟山即事', a: '王安石', l: '涧水无声绕竹流', src: JL + '；通行本（待核）' }], src: JL },
  { id: 'sanshan', name: '三山', ch: '一', lv: 3, kind: 'site', xy: [150, 790], parent: 'jinling', off: { 3: [18, -14] },
    poems: [{ t: '晚登三山还望京邑', a: '谢朓', l: '灞涘望长安', id: 'sanshan', note: '名句“余霞散成绮，澄江静如练”', src: JL + '；原型诗页 sanshan' }],
    note: '实在城西南五十余里，出图', src: JL },
];

/* 城边一笺：泛写金陵、说不出在哪一处的作品（概念图 11“未落一处”） */
export const UNPLACED: { city: string; poems: MapPoem[] } = {
  city: 'jinling',
  poems: [
    { t: '桂枝香·金陵怀古', a: '王安石', l: '登临送目', src: JL + '；通行本（待核）' },
    { t: '西河·金陵怀古', a: '周邦彦', l: '佳丽地', src: JL + '；通行本（待核）' },
    { t: '金陵怀古', a: '许浑', l: '玉树歌残王气终', src: JL + '；通行本（待核）' },
    { t: '金陵图', a: '韦庄', l: '谁谓伤心画不成', src: JL + '；通行本（待核）' },
  ],
};

/* 只作诗句落点，位置取自各城示意图。 */
export const MENTION_ONLY: Record<string, { name: string; city: string; xy: [number, number] }> = {
  zhuque: { name: '朱雀桥', city: 'jinling', xy: [781, 622] },
  baidiWest: { name: '白沙堤', city: 'hangzhou', xy: [822, 242] },
  suGate: { name: '姑苏', city: 'gusu', xy: [824, 413] },
};
