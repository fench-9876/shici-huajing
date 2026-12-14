/* 体裁的高度倾向：天空的竖直方向本无含义，只加一点统计上的偏向——
 * 大致「词在上，诗居中，文在下」；诗中绝句略高于律诗，古体、歌行略低，赋与文最低。
 * 偏移远小于星的上下散布（作者星群、银河光带），所以不成带、无边界，只是整体上的倾向。
 * 唯一的配置表：体裁 → { 名称, mean: 平均偏移（屏高的比例，正 = 偏上）, spread: 额外的随机散布 } */
export const FORMS = {
  ci:   { name: '词',         mean: +0.06,  spread: 0.012 },
  jue:  { name: '绝句',       mean: +0.03,  spread: 0.012 },
  lv:   { name: '律诗',       mean: 0,      spread: 0.012 },
  pai:  { name: '排律',       mean: -0.01,  spread: 0.012 },
  si:   { name: '四言（诗经等）', mean: 0,   spread: 0.012 },
  gu:   { name: '古体、歌行', mean: -0.03,  spread: 0.014 },
  fu:   { name: '辞赋',       mean: -0.055, spread: 0.014 },
  wen:  { name: '文',         mean: -0.07,  spread: 0.014 },
};

const HAN = /[㐀-鿿豈-﫿\u{20000}-\u{2ffff}]/u;
const hanLen = s => [...s].filter(c => HAN.test(c)).length;

/* 体裁判定（只看数据里已有的东西）：
 * - 总集定大类：词（全宋词、花间、南唐二主词）→ 词；楚辞、古文观止、《文选》的非诗部类 → 文，其中题含「赋」「骚」或出《楚辞》者为辞赋。
 * - 诗按句数与字数：以标点切句，句句同为五言或七言时——四句为绝句，八句为律诗，十句以上为排律；
 *   近体在唐代才定型，所以只对唐以后（年份 ≥ 618）的作品这样分，唐以前的五七言都算古体。
 * - 句句四言为四言（诗经及汉魏四言诗）；其余（杂言、句数不合、五七言混用）为古体、歌行。 */
export function formOf(w) {
  if (w.g === 1) return 'ci';
  if (w.g === 2) return w.c === 1 || /赋|骚/.test(w.t || '') ? 'fu' : 'wen';
  const lens = w.p.join('').split(/[，。？！；：、,.?!;:　\s]+/).map(hanLen).filter(n => n > 0);
  if (!lens.length) return 'gu';
  const L = lens[0], same = lens.every(n => n === L), n = lens.length;
  if (same && L === 4) return 'si';
  if (same && (L === 5 || L === 7) && w.year >= 618) return n === 4 ? 'jue' : n === 8 ? 'lv' : n >= 10 && n % 2 === 0 ? 'pai' : 'gu';
  return 'gu';
}
export const formOffset = (f, gauss) => FORMS[f].mean + gauss() * FORMS[f].spread;
