/* 原型收录的作品
 * carrier：诗页呈现方式（见概念图 17 · 呈现之法）
 *   original 看原迹 · wall 写在原处（题壁）· stele 诗碑 · scroll 纸卷在景中展开 · slips 简册在景中展开 · sheet 读诗层（无景时）
 * scene：背后的景；kind 标明来历（今日实拍 / 据史料推想 / 诗中之景）
 * lines：通行读本（简体），一行一句；stanzas 用空字符串分章
 * src：文本所据；凡未逐字核对者注“待核”
 */
import { WAR_POEMS } from './story-anshi';

export type Carrier = 'original' | 'wall' | 'stele' | 'scroll' | 'slips' | 'sheet';
export interface Scene { img: string; kind: '今日实拍' | '据史料推想' | '诗中之景'; caption: string; pos?: string; }
export interface Quote { line: number; text: string; from: string; fromPoem?: string; fromLines: string[]; hit: number; gloss?: string; }
export interface Poem {
  id: string; title: string; author: string; dyn: string;
  lines: string[];
  carrier: Carrier; era: string;
  scene?: Scene;
  context?: string;
  place?: string;
  gloss?: [string, string][];
  quote?: Quote;
  src: string;
  /** 乱中诗：诗页多一层“写这首诗的时候”（见 src/story/data.ts） */
  war?: boolean;
  original?: { img: string; cols: string[]; colX: number[]; note: string; credit: string };
  stele?: { img: string; note: string; credit: string };
}

export const POEMS: Record<string, Poem> = {
  denggao: {
    id: 'denggao', title: '登高', author: '杜甫', dyn: '唐',
    lines: ['风急天高猿啸哀', '渚清沙白鸟飞回', '无边落木萧萧下', '不尽长江滚滚来', '万里悲秋常作客', '百年多病独登台', '艰难苦恨繁霜鬓', '潦倒新停浊酒杯'],
    carrier: 'scroll', era: '唐',
    scene: { img: 'img/kuimen-autumn.jpg', kind: '今日实拍', caption: '瞿塘峡口 · 夔门　景为今日实拍，三峡水位今高于唐时' },
    context: '大历二年秋，杜甫寓居夔州。', place: '夔州',
    src: '通行本（据《全唐诗》，待核卷次）',
  },
  zengli: {
    id: 'zengli', title: '赠李白', author: '杜甫', dyn: '唐',
    lines: ['秋来相顾尚飘蓬', '未就丹砂愧葛洪', '痛饮狂歌空度日', '飞扬跋扈为谁雄'],
    carrier: 'sheet', era: '唐',
    context: '天宝年间，杜甫与李白同游之后。',
    gloss: [['葛洪', '东晋道士，炼丹求仙']],
    src: '通行本（待核）',
  },
  huanghelou: {
    id: 'huanghelou', title: '黄鹤楼送孟浩然之广陵', author: '李白', dyn: '唐',
    lines: ['故人西辞黄鹤楼', '烟花三月下扬州', '孤帆远影碧空尽', '唯见长江天际流'],
    carrier: 'sheet', era: '唐', place: '江夏',
    gloss: [['广陵', '今扬州']],
    src: '通行本（待与《李太白全集》核对异文）',
  },
  jinling: {
    id: 'jinling', title: '金陵城西楼月下吟', author: '李白', dyn: '唐',
    lines: ['金陵夜寂凉风发', '独上高楼望吴越', '白云映水摇空城', '白露垂珠滴秋月', '月下沉吟久不归', '古来相接眼中稀', '解道澄江净如练', '令人长忆谢玄晖'],
    carrier: 'sheet', era: '唐', place: '金陵', context: '李白客游金陵时作。',
    gloss: [['谢玄晖', '即谢朓']],
    quote: { line: 6, text: '解道澄江净如练', from: '谢朓', fromPoem: 'sanshan', fromLines: ['余霞散成绮', '澄江静如练'], hit: 1 },
    src: '《全唐诗》卷一六六；“沈吟”从今字作“沉吟”',
  },
  sanshan: {
    id: 'sanshan', title: '晚登三山还望京邑', author: '谢朓', dyn: '南齐',
    lines: ['灞涘望长安', '河阳视京县', '白日丽飞甍', '参差皆可见', '余霞散成绮', '澄江静如练', '喧鸟覆春洲', '杂英满芳甸', '去矣方滞淫', '怀哉罢欢宴', '佳期怅何许', '泪下如流霰', '有情知望乡', '谁能鬒不变'],
    carrier: 'sheet', era: '南朝', place: '建康', gloss: [['京邑', '南齐都城建康，即今南京']],
    src: '《文选》卷二七',
  },
  jianjia: {
    id: 'jianjia', title: '蒹葭', author: '', dyn: '诗经 · 秦风',
    lines: ['蒹葭苍苍', '白露为霜', '所谓伊人', '在水一方', '溯洄从之', '道阻且长', '溯游从之', '宛在水中央', '',
      '蒹葭萋萋', '白露未晞', '所谓伊人', '在水之湄', '溯洄从之', '道阻且跻', '溯游从之', '宛在水中坻', '',
      '蒹葭采采', '白露未已', '所谓伊人', '在水之涘', '溯洄从之', '道阻且右', '溯游从之', '宛在水中沚'],
    carrier: 'slips', era: '先秦',
    scene: { img: 'img/reeds-s.jpg', kind: '诗中之景', caption: '诗中之景 · 秋水蒹葭　作者与地点无考，取诗里写到的景' },
    gloss: [['蒹葭', '芦苇'], ['晞', '干'], ['湄', '水草相接处'], ['跻', '升高'], ['坻', '水中小洲'], ['涘', '水边'], ['右', '迂回'], ['沚', '水中小块陆地']],
    src: '《毛诗》',
  },
  xilin: {
    id: 'xilin', title: '题西林壁', author: '苏轼', dyn: '宋',
    lines: ['横看成岭侧成峰', '远近高低各不同', '不识庐山真面目', '只缘身在此山中'],
    carrier: 'wall', era: '宋',
    scene: { img: 'img/lushan-s.jpg', kind: '据史料推想', caption: '庐山西林寺　墙与廊据宋式推想而作；远景为今日庐山实拍' },
    context: '元丰七年，苏轼由黄州移汝州，途经庐山。', place: '庐山',
    src: '通行本（待核）',
  },
  fengqiao: {
    id: 'fengqiao', title: '枫桥夜泊', author: '张继', dyn: '唐',
    lines: ['月落乌啼霜满天', '江枫渔火对愁眠', '姑苏城外寒山寺', '夜半钟声到客船'],
    carrier: 'stele', era: '唐', place: '姑苏',
    stele: { img: 'img/stele-s.jpg', note: '寒山寺诗碑　清末俞樾书（一般记为光绪三十二年，待核）', credit: 'CatOnMars · CC BY-SA 4.0' },
    src: '通行本（待核）',
  },
  hanshi: {
    id: 'hanshi', title: '黄州寒食诗二首', author: '苏轼', dyn: '宋',
    lines: ['自我来黄州', '已过三寒食', '年年欲惜春', '春去不容惜', '今年又苦雨', '两月秋萧瑟', '卧闻海棠花', '泥污燕支雪', '暗中偷负去', '夜半真有力', '何殊病少年', '病起须已白', '',
      '春江欲入户', '雨势来不已', '小屋如渔舟', '蒙蒙水云里', '空庖煮寒菜', '破灶烧湿苇', '那知是寒食', '但见乌衔纸', '君门深九重', '坟墓在万里', '也拟哭涂穷', '死灰吹不起'],
    carrier: 'original', era: '宋', place: '黄州', context: '元丰五年，苏轼贬居黄州的第三个寒食节。',
    gloss: [['燕支', '即胭脂'], ['须', '通行本或作“头”'], ['涂穷', '即途穷，用阮籍穷途而哭之典']],
    original: {
      img: 'img/hanshi-poem.jpg',
      // 原迹逐列释文（右起），<rep> 重文号，<del> 点去，<ins> 旁添，<var> 与通行本不同
      cols: ['自我来黄州已过三寒', '食年<rep>年</rep>欲惜春<rep>春</rep>去不', '容惜今年又苦雨两月秋', '萧瑟卧闻海棠花泥', '污燕支雪暗中偷负',
        '去夜半真有力何殊<ins>病</ins>少', '年<del>子</del>病起<var>须</var>已白', '春江欲入户雨势来', '不已<del>雨</del>小屋如渔舟蒙', '蒙水云里空庖煮寒菜',
        '破灶烧湿苇那', '知是寒食但见乌', '衔纸君门深', '九重坟墓在万里也拟', '哭涂穷死灰吹不', '起', '右黄州寒食二首'],
      // 各列中心在原图宽度中的比例（右起）
      colX: [0.9258, 0.8641, 0.8125, 0.7586, 0.7008, 0.6508, 0.6031, 0.5523, 0.4969, 0.4492, 0.3828, 0.3203, 0.2680, 0.2070, 0.1586, 0.0961, 0.0383],
      note: '苏轼《黄州寒食诗帖》　台北故宫博物院藏',
      credit: 'Public domain · Wikimedia Commons',
    },
    src: '据原迹释文',
  },
};

/* 乱中诗（安史之乱故事线，见 story-anshi.ts）：一联拆成两句，去标点；节选处的“……”自成一列 */
const CNY = (y: number) => String(y).split('').map(c => '〇一二三四五六七八九'[+c]).join('');
const MON = ['', '正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];
for (const w of WAR_POEMS) {
  if (POEMS[w.id]) continue;
  const lines = w.lines.flatMap(l => l.startsWith('……') ? ['……'] : l.split(/[，。？！；]/).map(x => x.trim()).filter(Boolean));
  POEMS[w.id] = {
    id: w.id, title: w.title, author: w.author, dyn: '唐', lines, carrier: 'sheet', era: '唐', war: true,
    context: `${CNY(w.y)}年${w.m ? '　旧历' + MON[w.m] + '月' : ''}　${w.place.replace(/（.*?）/g, '')}`,
    place: ((q: string[]) => (/江上/.test(q[q.length - 1]) ? q[0] : q[q.length - 1]).replace(/行在军中|菩提寺/, ''))(w.place.replace(/（.*?）/g, '').split(/\s*—\s*/)),
    src: w.textSrc,
  };
}
