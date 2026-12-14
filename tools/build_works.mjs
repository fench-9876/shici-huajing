/* 作品星空的数据：从 chinese-poetry（MIT）整理出每一篇作品的星
 *   node tools/build_works.mjs /tmp/cp-src/repo
 * 只读 JSON（JSON.parse），不执行数据中的任何东西。输出到 public/data/。
 *   stars.bin     每篇一颗星：x（时间刻度上的位置）、y（高度，无含义）、年、亮度、体裁/系年依据、作者、所出总集
 *   meta.json     时间刻度、朝代、意象词表、陆游生平阶段、安史之乱所标注的作品 …
 *   authors.json  作者名、生卒、字号
 *   titles-k.txt  题目（按星的编号，一行一题，分几份渐次载入）
 *   text/NNN.json 正文，每 1000 篇一份，点开时才取
 *   xiang/k.bin   意象词 → 含此词的作品编号（差分 varint）
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import * as OpenCC from 'opencc-js';
import { DATED, CURATED_PAGE } from './dated_works.mjs';
import { WS_SOURCES, WX_POETRY_SECTIONS, DYN_SPAN, DYN_ALIAS, LATER_DYN, SEC_DYN, ANON_DYN, VOL_SPAN, NAME_ALIAS, NAME_BY_DYN, PRE_CANON, WX_STYLE } from './pretang_sources.mjs';
import { formOf, formOffset } from './forms.mjs';
import { WORK_NOTES } from './notes.mjs';
import { LIVES, LIFE_TEXT, AUTHOR_NAMES, AUTHOR_ALIASES, CHRONO_AUTHORS, EVENTS, PRE_TANG_LIVES, BOOK_SPAN, SJ_PARTS, SJ_DEFAULT } from './lives_events.mjs';

const SRC = process.argv[2] || '/tmp/cp-src/repo';
const WS_FILE = process.argv[3] || '/tmp/ws-src/pretang.json'; // tools/fetch_wikisource.mjs 的输出
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const OUT = path.join(ROOT, 'public', 'data');
const t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', ...a);
const readJSON = f => JSON.parse(fs.readFileSync(path.join(SRC, f), 'utf8'));
const numFiles = (dir, re) => fs.readdirSync(path.join(SRC, dir)).filter(f => re.test(f)).sort((a, b) => +(a.match(/\d+/)?.[0] ?? 999) - +(b.match(/\d+/)?.[0] ?? 999)).map(f => path.join(dir, f));

const t2s = OpenCC.Converter({ from: 't', to: 'cn' });
const S = s => (s ? t2s(String(s)) : '');
const HAN = /[㐀-鿿豈-﫿\u{20000}-\u{2ffff}]/u;
const hanOnly = s => [...(s || '')].filter(c => HAN.test(c)).join('');
const key8 = paras => hanOnly((paras || []).join('')).slice(0, 8);

/* ── 系年用：中文数字 ── */
const DIG = { '〇': 0, '○': 0, '零': 0, 'Ｏ': 0, 'O': 0, '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
function cnDigits(s) { let v = 0, n = 0; for (const c of s) { if (c in DIG) { v = v * 10 + DIG[c]; n++; } else return null; } return n ? v : null; }
function cnNum(s) { // 十四、二十、元
  if (s === '元') return 1;
  if (!s.includes('十')) return cnDigits(s);
  const [a, b] = s.split('十'); return (a ? DIG[a] : 1) * 10 + (b ? DIG[b] : 0);
}
function parseSide(s) { s = s.replace(/[约？?\s]/g, ''); if (!s || s.includes('不详')) return null; const neg = s.startsWith('前'); const v = cnDigits(s.replace('前', '')); return v == null ? null : neg ? -v : v; }
function parseDates(str) { if (!str || str.includes('生卒不详')) return null; const [a, b] = str.split(/—|～|~|－/); const B = parseSide(a || ''), D = parseSide(b || ''); return B == null && D == null ? null : { b: B, d: D }; }

/* ── 唐与五代年号（起年）：只认「年号 + 几年 / 中 / 初 / 末」，以免与地名相混 ── */
const ERA_START = Object.entries({ 武德: 618, 贞观: 627, 永徽: 650, 显庆: 656, 龙朔: 661, 麟德: 664, 乾封: 666, 总章: 668, 咸亨: 670, 仪凤: 676, 调露: 679, 永隆: 680, 开耀: 681, 永淳: 682, 垂拱: 685, 天授: 690, 长寿: 692, 延载: 694, 证圣: 695, 圣历: 698, 久视: 700, 长安: 701, 神龙: 705, 景龙: 707, 景云: 710, 先天: 712, 开元: 713, 天宝: 742, 至德: 756, 乾元: 758, 宝应: 762, 广德: 763, 永泰: 765, 大历: 766, 建中: 780, 兴元: 784, 贞元: 785, 永贞: 805, 元和: 806, 长庆: 821, 宝历: 825, 大和: 827, 太和: 827, 开成: 836, 会昌: 841, 大中: 847, 咸通: 860, 乾符: 874, 广明: 880, 光启: 885, 文德: 888, 龙纪: 889, 大顺: 890, 景福: 892, 乾宁: 894, 光化: 898, 天复: 901, 天祐: 904, 开平: 907, 乾化: 911, 贞明: 915, 龙德: 921, 同光: 923, 天成: 926, 长兴: 930, 清泰: 934, 天福: 936, 开运: 944, 乾祐: 948, 广顺: 951, 显德: 954, 保大: 943, 交泰: 958 });
const ERA_LEN = Object.fromEntries(ERA_START.map(([k, v]) => [k, Math.max(2, Math.min(30, (ERA_START.map(e => e[1]).filter(x => x > v).sort((a, b) => a - b)[0] ?? v + 4) - v))]));
const ERA_RE = new RegExp(`(${ERA_START.map(e => e[0]).join('|')})(元|[一二三四五六七八九十]{1,3})年|(${ERA_START.map(e => e[0]).join('|')})(中|初|末)`);
const ERA_MAP = Object.fromEntries(ERA_START);
function tangEventYear(bio) {
  const m = bio.match(ERA_RE); if (!m) return null;
  if (m[1]) { const n = cnNum(m[2]); return n == null ? null : ERA_MAP[m[1]] + n - 1; }
  const s = ERA_MAP[m[3]], L = ERA_LEN[m[3]]; return m[4] === '初' ? s + 1 : m[4] === '末' ? s + L - 1 : s + Math.round(L / 2);
}
function songBioDates(bio) { // 「某某（九二七～九七六）」；另取小传中第一个带括注的公元年作为活动年
  let b = null, d = null, ev = null;
  const m = bio.match(/^[^（(]{1,14}[（(]([^）)]{2,30})[）)]/);
  if (m && /[～~—－]/.test(m[1])) { const [x, y] = m[1].split(/[～~—－]/); b = parseSide(x); d = parseSide(y); if (b != null && (b < 850 || b > 1320)) b = null; if (d != null && (d < 900 || d > 1380)) d = null; }
  const e = bio.match(/[（(]([一二三四五六七八九〇○]{3,4})[）)]/); if (e) { const v = cnDigits(e[1]); if (v >= 900 && v <= 1340) ev = v; }
  return { b, d, ev };
}
function ciBioDates(bio) { const m = bio.match(/[（(]\s*(\d{3,4})[?？]?\s*[-－—―~～]\s*(\d{3,4})[?？]?\s*[）)]/); return m ? { b: +m[1], d: +m[2] } : null; }

/* ── 原型里已有的作者资料（生卒、星等），只按字面读取 TS 源文件 ── */
const peopleTs = fs.readFileSync(path.join(ROOT, 'src/data/people.ts'), 'utf8');
const extraTs = fs.readFileSync(path.join(ROOT, 'src/data/people-extra.ts'), 'utf8');
const PEOPLE = new Map(); // name → {t, y, b, d}
for (const m of peopleTs.matchAll(/add\((\d), '([^']+)'\)/g)) for (const p of m[2].trim().split(/\s+/)) { const [n, y] = p.split(':'); PEOPLE.set(n, { t: +m[1], y: +y }); }
for (const m of extraTs.matchAll(/\{ n: '([^']+)', y: (-?\d+), t: (\d), dates: '([^']*)'/g)) { const o = { t: +m[3], y: +m[2] }; const d = parseDates(m[4]); if (d) Object.assign(o, d); PEOPLE.set(m[1], o); }
for (const m of peopleTs.matchAll(/(\S+?): \['([^']+)', '[^']*'\]/g)) { const d = parseDates(m[2]); const o = PEOPLE.get(m[1]); if (o && d) Object.assign(o, d); }
log('people', PEOPLE.size, [...PEOPLE.values()].filter(p => p.b != null || p.d != null).length, 'with dates');

/* ── 读入各总集，按总集原有次序 ── */
const CORPUS = ['《诗经》', '《楚辞》', '《曹操诗集》', '《全唐诗》', '《花间集》《南唐二主词》', '《全宋诗》', '《全宋词》', '《古文观止》', '《文选》《玉台新咏》《古诗源》'];
const GROUP = [0, 0, 0, 1, 1, 2, 2, 0, 0]; // 作者同名时按时代分开：0 先唐/杂 1 唐五代 2 宋
const RANGE = [[-1100, 1650], [-400, 100], [150, 230], [590, 990], [850, 990], [930, 1340], [930, 1340], [-800, 1650], [-800, 620]];
const works = [];
const dynKey = s => { s = S(s || '').trim(); if (!s) return null; for (const [re, k] of DYN_ALIAS) if (re.test(s)) return k; return null; };
const add = (c, title, author, paras, extra = {}) => { paras = (paras || []).map(s => String(s)).filter(s => s.trim()); if (!paras.length && !title) return null; const w = { c, t: title, a: author, p: paras, g: 0, tags: null, rank: 0, ...extra }; works.push(w); return w; };
const fixTitle = t => (t || '').replace(/\s+其?([一二三四五六七八九十百]+)$/, '·其$1').replace(/\s+/g, ' ').trim();
const ciTitle = (rh, paras) => { const first = (paras[0] || '').split(/[，。、？！；：,.!?;:]/)[0].slice(0, 7); return rh ? rh + (first ? '·' + first : '') : first; };

// 诗经
for (const w of readJSON('诗经/shijing.json')) add(0, w.title, '诗经·' + w.section, w.content, { sec: w.chapter + '·' + w.section });
// 楚辞
for (const w of readJSON('楚辞/chuci.json')) add(1, w.title, w.author, w.content, { g: 2, sec: w.section });
// 曹操
for (const w of readJSON('曹操诗集/caocao.json')) add(2, w.title, '曹操', w.paragraphs);
// 全唐诗（附《御定全唐诗》卷次）
const juanOf = new Map();
for (const f of numFiles('御定全唐詩/json', /^\d+\.json$/)) { const j = +path.basename(f).match(/\d+/)[0]; for (const w of readJSON(f)) { const k = key8((w.paragraphs || []).slice(0, 2).map(S)); if (k.length >= 6 && !juanOf.has(k)) juanOf.set(k, j); } }
log('juan keys', juanOf.size);
const rankOf = (f, rf) => { try { return readJSON(rf); } catch { return null; } };
const rscore = r => r ? (Math.log10(1 + (r.baidu || 0)) + Math.log10(1 + (r.google || 0)) + Math.log10(1 + (r.bing || 0))) / 3 : 0;
for (const f of numFiles('全唐诗', /^poet\.tang\.\d+\.json$/)) {
  const R = rankOf(f, f.replace('全唐诗/poet.tang', 'rank/poet/poet.tang.rank'));
  readJSON(f).forEach((w, i) => { const p = (w.paragraphs || []).map(S); const x = add(3, fixTitle(S(w.title)), S(w.author), p, { tags: w.tags, rank: rscore(R?.[i]) }); if (x) x.juan = juanOf.get(key8(p.slice(0, 2))) || 0; });
}
log('tang', works.length);
// 五代：花间集、南唐二主词（与全唐诗重出者只留全唐诗一份，并标为词）
const seen = new Map(); for (const w of works) if (w.c === 3) seen.set(w.a + key8(w.p), w);
let dup5 = 0;
for (const f of [...numFiles('五代诗词/huajianji', /juan\.json$/), '五代诗词/nantang/poetrys.json']) for (const w of readJSON(f)) {
  const p = (w.paragraphs || []).map(S), a = S(w.author), k = a + key8(p), d = seen.get(k);
  if (d) { d.g = 1; dup5++; continue; }
  add(4, ciTitle(S(w.rhythmic || w.title?.split(' ')[0]), p), a, p, { g: 1 });
}
log('wudai', works.filter(w => w.c === 4).length, 'dup', dup5);
// 全宋诗
for (const f of numFiles('全唐诗', /^poet\.song\.\d+\.json$/)) {
  const R = rankOf(f, f.replace('全唐诗/poet.song', 'rank/poet/poet.song.rank'));
  readJSON(f).forEach((w, i) => add(5, fixTitle(S(w.title)), S(w.author), (w.paragraphs || []).map(S), { tags: w.tags, rank: rscore(R?.[i]) }));
}
log('song shi', works.filter(w => w.c === 5).length);
// 全宋词（已是简体）
for (const f of numFiles('宋词', /^ci\.song\.\d+\.json$/)) {
  const R = rankOf(f, f.replace('宋词/ci.song', 'rank/ci/ci.song.rank'));
  readJSON(f).forEach((w, i) => add(6, ciTitle(w.rhythmic, w.paragraphs || []), w.author, w.paragraphs, { g: 1, tags: w.tags, rank: rscore(R?.[i]) }));
}
log('song ci', works.filter(w => w.c === 6).length);
// 古文观止
for (const vol of readJSON('蒙学/guwenguanzhi.json').content) for (const w of vol.content) {
  const [dyn, name] = String(w.author || '').split(/[：:]/).map(s => S(s || '').trim());
  add(7, S(w.chapter), name || (S(w.source || '').replace(/[《》]/g, '') || '佚名'), (w.paragraphs || []).map(S), { g: 2, dyn, src7: S(w.source || ''), vol: S(vol.title) });
}
// 先唐补充：维基文库的《文选》《玉台新咏》《古诗源》（见 tools/pretang_sources.mjs）。已有的（诗经、楚辞、曹操、古文观止）不重收；三书互见者留前者
const wsLog = { kept: {}, dup: 0, later: 0, empty: 0 };
if (fs.existsSync(WS_FILE)) {
  // 重复判定：新篇开头的任一段十二字，见于已有先唐各部（诗经、楚辞、曹操、古文观止）或先收的同篇的前三百字中——容得下序文有无、开头「臣亮言」之类的出入。
  // 只与先唐的几部比（唐宋人拟作、集句不算重复）
  const have = new Set(), grams = p => { const h = hanOnly(p.join('')).slice(0, 300); for (let o = 0; o + 12 <= h.length; o++) have.add(h.slice(o, o + 12)); };
  works.filter(w => [0, 1, 2, 7].includes(w.c)).forEach(w => grams(w.p));
  const cnVol = v => { const m = String(v || '').match(/\d+/); return m ? '卷' + cnJ(+m[0]) : String(v || ''); };
  const cleanT = t => S(String(t || '').replace(/\{\{.*$/, '').replace(/\[\[|\]\]/g, '')).replace(/·其(\d+)$/, (_, n) => '·其' + cnJ(+n)).replace(/^(.+)·(前|后)\1$/, '$2$1').trim();
  const cleanP = l => { l = String(l).replace(/\{\{[^{}]*\|([^|{}]*)\}\}/g, (_, x) => x && x.length === 1 ? x : '□').replace(/\{\{[^{}]*\}\}/g, '').replace(/[\u2ff0-\u2fff]\S{2}/g, '□').trim();
    if (/的版本。?$|^[（(].*[）)]$/.test(l)) return '';
    if (/[　 ]/.test(l)) { const parts = l.split(/[　 ]+/).filter(Boolean); l = /[，。？！；：、]/.test(l) ? parts.join('') : parts.join('，') + '。'; }
    return S(l); };
  const recs = JSON.parse(fs.readFileSync(WS_FILE, 'utf8'));
  for (const { key, book } of WS_SOURCES) for (const r of recs.filter(r => r.src === key)) {
    const sec = S(r.sec || '');
    if (LATER_DYN.test(S(r.times || ''))) { wsLog.later++; continue; }
    const p = (r.paras || []).map(cleanP).filter(Boolean); if (!p.length) { wsLog.empty++; continue; }
    const hs = hanOnly(p.join('')), hit = [0, 6, 12].some(o => hs.length >= o + 12 && have.has(hs.slice(o, o + 12)));
    if (hit) { wsLog.dup++; continue; }
    grams(p);
    let a = S(r.author || r.idxAuthor || '').trim() || '无名氏'; a = NAME_ALIAS[a] || WX_STYLE[a] || a;
    let dyn = dynKey(r.times) || (SEC_DYN[key] && SEC_DYN[key][sec] ? SEC_DYN[key][sec] : null);
    const byD = NAME_BY_DYN.find(([n, re]) => n === a && re.test((dyn || '') + (SEC_DYN[key] ? sec : '')));
    if (byD) a = byD[2];
    const g = key === '文选' && !WX_POETRY_SECTIONS.includes(sec) ? 2 : 0;
    const vn = +(String(r.vol).match(/\d+/)?.[0] || 0);
    add(8, cleanT(r.title), a, p, { g, book, vol: key === '古诗源' ? S(r.vol) : cnVol(r.vol), wsKey: key, wsVol: vn, dyn, sec: key === '文选' ? sec : key === '古诗源' && sec ? (sec === '古逸' ? sec : sec + '诗') : '' });
    wsLog.kept[key] = (wsLog.kept[key] || 0) + 1;
  }
  // 同一作者在一处有朝代、别处没有的，互补
  const aDyn = new Map(); for (const w of works) if (w.c === 8 && w.dyn && w.a !== '无名氏') aDyn.set(w.a, w.dyn);
  for (const w of works) if (w.c === 8 && !w.dyn) w.dyn = w.a === '无名氏' ? ANON_DYN[w.wsKey] : aDyn.get(w.a) || null;
} else console.warn('!! no', WS_FILE, '— run tools/fetch_wikisource.mjs first; building without the pre-Tang supplement');
log('wikisource', JSON.stringify(wsLog));
log('total', works.length);

/* ── 单篇说明（tools/notes.mjs）：改题作者、存疑、正文与异文、估置范围 ── */
{ const hits = WORK_NOTES.map(() => 0);
  for (const w of works) WORK_NOTES.forEach((n, k) => {
    if (!(typeof n.title === 'string' ? w.t === n.title : n.title.test(w.t || '')) || (n.author && w.a !== n.author)) return;
    hits[k]++;
    if (n.authorDisplay) w.a = n.authorDisplay;
    if (n.mainText) w.p = n.mainText.slice();
    if (n.placementOverride) w.place = n.placementOverride;
    w.note = { doubt: !!n.authorDoubt, lines: [n.authorNote, n.variantNote].filter(Boolean) };
  });
  log('work notes', WORK_NOTES.map((n, k) => `${n.title}:${hits[k]}`).join(' '));
  if (hits.some(h => !h)) console.warn('!! notes.mjs entries without a match:', WORK_NOTES.filter((n, k) => !hits[k]).map(n => String(n.title)).join(' ')); }

// 经核实的同人异名在系年、作者索引之前归一；不删除原有作品或改写正文。
for (const w of works) w.a = AUTHOR_NAMES[w.a] || w.a;

/* ── 名篇：唐诗三百首、宋词三百首（数据自带标签）、千家诗、古文观止 ── */
const byKey = new Map(); works.forEach((w, i) => { const k = key8(w.p); if (k.length >= 6) { const l = byKey.get(k); l ? l.push(i) : byKey.set(k, [i]); } });
let qjs = 0;
for (const sec of readJSON('蒙学/qianjiashi.json').content) for (const w of sec.content) { const l = byKey.get(key8((w.paragraphs || []).map(S))); if (l) { l.forEach(i => works[i].canon = 1); qjs++; } }
let tsb = 0; // 蒙学版唐诗三百首也匹配一遍（数据标签之外的补充）
for (const sec of readJSON('蒙学/tangshisanbaishou.json').content) for (const w of sec.content) { const l = byKey.get(key8((w.paragraphs || []).map(S))); if (l) { l.forEach(i => works[i].canon = 1); tsb++; } }
for (const w of works) if (w.tags?.some(t => /三百首/.test(t))) w.canon = 1;
for (const w of works) if (w.c === 7) w.canon = 1;
const SJ_FAMOUS = '关雎 蒹葭 采薇 七月 月出 黍离 硕鼠 氓 桃夭 静女 子衿 硕人 无衣 伐檀 击鼓 式微 木瓜 君子于役 鹿鸣 东山 文王 清庙 生民 柏舟 燕燕 风雨 野有蔓草 鹤鸣'.split(' ');
for (const w of works) if (w.c === 0 && SJ_FAMOUS.includes(w.t)) w.canon = 1;
// 先唐名篇（题目或题首 + 作者），见 pretang_sources.mjs
// 题首：去掉「·其一」、空格后的序号、括注、「二首」，以及书名号
const preBase = t => (t || '').replace(/[《》]/g, '').split(/[·\s]/)[0].replace(/[（(].*$/, '').replace(/[一二三四五六七八九十]+首.*$/, '').replace(/诗$/, '');
const canonHit = (w, t, a) => (!a || w.a === a) && t.split('|').some(x => { const b = w.t.replace(/[《》]/g, ''); return b === x || b.startsWith(x + '·') || preBase(b) === x || preBase(b) === x.replace(/诗$/, ''); });
for (const w of works) if ([1, 2, 7, 8].includes(w.c)) for (const [t, a] of PRE_CANON) if (canonHit(w, t, a)) { w.canon = 1; break; }
log('pre-Tang canon', [1, 2, 7, 8].map(c => works.filter(w => w.c === c && w.canon).length).join('/'), [...new Set(works.filter(w => w.canon && [1, 2, 8].includes(w.c)).map(w => preBase(w.t) + '/' + w.a))].join(' '));
log('pre-Tang canon unmatched:', PRE_CANON.filter(([t, a]) => !works.some(w => [1, 2, 7, 8].includes(w.c) && canonHit(w, t, a))).map(x => x.join('/')).join(' ') || '—');
for (const w of works) if (w.c === 1 && /离骚|九歌|天问|九章|招魂|九辩|渔父|卜居/.test(w.t + (w.sec || ''))) w.semi = 1;
log('千家诗 matched', qjs, '唐诗三百首(蒙学) matched', tsb, 'canon total', works.filter(w => w.canon).length);

/* ── 有系年的作品 ── */
const byAuthor = new Map(); works.forEach((w, i) => { const l = byAuthor.get(w.a); l ? l.push(i) : byAuthor.set(w.a, [i]); });
const normT = t => (t || '').replace(/·其[一二三四五六七八九十]+$/, '').replace(/[\s·（）()]/g, '');
const startsHint = (w, h) => { const t = hanOnly(w.p.slice(0, 2).join('')), H = [...hanOnly(h)], T = [...t]; let same = 0; H.forEach((c, k) => { if (T[k] === c) same++; }); return same >= H.length - (H.length >= 4 ? 1 : 0); };
function findWorks(title, author, hint) {
  const T = normT(title), out = [];
  (author ? byAuthor.get(author) || [] : works.map((w, i) => i).filter(i => works[i].c === 0)).forEach(i => { const w = works[i];
    const wt = normT(w.t), base = wt.split('·')[0];
    const tOk = wt === T || base === T || (wt.startsWith(T) && /^[二三四五六七八九十]+首/.test(wt.slice(T.length))) || (T.length >= 4 && wt.startsWith(T));
    if (hint ? startsHint(w, hint) : tOk) out.push([i, tOk]);
  });
  // 有提示时：题目也对得上的优先（免得别的诗恰好同一开头）
  const both = out.filter(o => o[1]);
  return (hint && both.length ? both : out).map(o => o[0]);
}
const anshiTs = fs.readFileSync(path.join(ROOT, 'src/data/story-anshi.ts'), 'utf8').split('export const WAR_POEMS')[1];
const WAR = [...anshiTs.matchAll(/id: '([^']+)', title: '([^']+)', author: '([^']+)', y: (\d+)(?:, m: (\d+))?[\s\S]*?lines: \[\s*'([^']+)'/g)].map(m => ({ id: m[1], t: m[2], a: m[3], y: +m[4], m: m[5] ? +m[5] : 6, first: m[6] }));
const anshiSelf = new Set(), anshiEcho = new Set(), unmatched = [];
for (const w of WAR) { const l = findWorks(w.t.split('·')[0], w.a, w.first.slice(0, 4)); if (!l.length) unmatched.push(w.t); l.forEach(i => { works[i].dated = w.y + (w.m - .5) / 12; works[i].approx = 0; works[i].canon = 1; anshiSelf.add(i); }); }
for (const [t, a, y, ap, hint, canon = true] of DATED) {
  const l = findWorks(t, a, hint);
  if (!l.length) unmatched.push(t + '/' + a);
  for (const i of l) {
    if (works[i].dated == null) { works[i].dated = y + .5; works[i].approx = ap; }
    if (canon) works[i].canon = 1;
    if (y >= 755 && y <= 763) anshiSelf.add(i);
  }
}
const evSelf = EVENTS.map(() => new Set()), evEcho = EVENTS.map(() => new Set());
EVENTS.forEach((ev, k) => {
  if (ev.works === 'anshiSelf') anshiSelf.forEach(i => evSelf[k].add(i));
  else for (const [t, a, y, ap, hint] of ev.works) { const l = findWorks(t, a, hint); if (!l.length) unmatched.push(ev.id + ':' + t); l.forEach(i => { if (works[i].dated == null) { works[i].dated = y + .5; works[i].approx = ap; } works[i].canon = 1; evSelf[k].add(i); }); }
  for (const [t, a] of ev.echoDated) findWorks(t, a).forEach(i => evEcho[k].add(i));
});
const curatedOf = new Map();
for (const [t, a, id, hint] of CURATED_PAGE) { const l = findWorks(t, a, hint); if (!l.length) unmatched.push('page ' + t); if (l[0] != null) curatedOf.set(l[0], id); }
log('dated', works.filter(w => w.dated != null).length, 'unmatched:', unmatched.join(' '));

/* ── 作者：按时代分组，生卒取原型资料 → 总集小传 ── */
const tangBio = new Map(readJSON('全唐诗/authors.tang.json').map(a => [AUTHOR_NAMES[S(a.name)] || S(a.name), S(a.desc || '')]));
const songBio = new Map(readJSON('全唐诗/authors.song.json').map(a => [S(a.name), S(a.desc || '')]));
const ciBio = new Map(readJSON('宋词/author.song.json').map(a => [a.name, a.description || '']));
const authors = [], aIdx = new Map();
const ANON = /^(无名氏|佚名|不详|阙名|无名|古辞)$/;
for (const w of works) {
  const grp = w.c === 7 ? (/唐|五代/.test(w.dyn || '') ? 1 : /宋/.test(w.dyn || '') ? 2 : 0) : GROUP[w.c];
  const k = grp + ':' + w.a; let ai = aIdx.get(k);
  if (ai == null) { ai = authors.length; aIdx.set(k, ai); authors.push({ n: w.a, grp, c: w.c, cnt: 0, anon: ANON.test(w.a) || w.c === 0 }); }
  w.ai = ai; authors[ai].cnt++;
}
const inRange = (o, c) => { const m = o.d ?? o.b ?? o.y; return m == null || (m >= RANGE[c][0] - 30 && m <= RANGE[c][1] + 60); };
function lifeWindow(a, c) {
  const P = PEOPLE.get(a.n);
  let o = null, src = '';
  const PT = a.grp === 0 ? PRE_TANG_LIVES[a.n] : null;
  if (PT) {
    o = { b: PT[0], d: PT[1], approx: PT[2] === '约' }; src = 'pretang';
  }
  if (!o && P && (P.b != null || P.d != null) && inRange(P, c)) { o = { b: P.b, d: P.d }; src = 'people'; }
  const bio = a.grp === 1 ? tangBio.get(a.n) : a.grp === 2 ? songBio.get(a.n) : null;
  if (!o && a.grp === 2) { const s = songBioDates(bio || ''); if (s.b != null || s.d != null) { o = { b: s.b, d: s.d }; src = 'bio'; } else { const ci = ciBioDates(ciBio.get(a.n) || ''); if (ci && ci.b > 850 && ci.d < 1380) { o = ci; src = 'bio'; } else if (s.ev) { o = { ev: s.ev }; src = 'bio'; } } }
  // 已核实的生平为原作者资料缺失的生卒补底；仍检查朝代，避免同名误用。
  const L = LIVES[a.n];
  if (!o && L && inRange(L, c)) { o = { b: L.b, d: L.d }; src = 'life'; }
  // 生卒相符时分别采用已核实的精度，避免原型资料里的问号在转为数字时丢失。
  if (o && L && L.b === o.b && L.d === o.d) { o.approxB = !!L.approxB; o.approxD = !!L.approxD; }
  if (!o && P && P.y && inRange(P, c)) { o = { y: P.y }; src = 'people'; }
  if (!o && a.grp === 1 && bio) { const e = tangEventYear(bio); if (e) { o = { ev: e }; src = 'bio'; } }
  if (!o) return null;
  let lo, hi;
  if (o.b != null && o.d != null) { const age = o.d - o.b; lo = o.b + (age < 30 ? 14 : 20); hi = o.d; if (hi - lo < 4) lo = hi - 4; }
  else if (o.b != null) { lo = o.b + 20; hi = o.b + 62; }
  else if (o.d != null) { lo = o.d - 40; hi = o.d; }
  else if (o.y != null) { lo = o.y - 15; hi = o.y + 15; }
  else { lo = o.ev - 8; hi = o.ev + 25; }
  return { lo, hi, src, b: o.b, d: o.d, approx: !!o.approx, approxB: o.approxB, approxD: o.approxD };
}
for (const a of authors) {
  if (a.anon) continue;
  a.life = lifeWindow(a, a.c);
}
log('authors', authors.length, 'with life', authors.filter(a => a.life).length);

/* ── 字、号：用于「人」筛选中的相关作品（题中提到他） ── */
const aliasOf = a => {
  const bio = a.grp === 1 ? tangBio.get(a.n) : a.grp === 2 ? (songBio.get(a.n) || S(ciBio.get(a.n) || '')) : '';
  const out = new Set(AUTHOR_ALIASES[a.n] || []);
  const z = (bio || '').slice(0, 80).match(/字([一-鿿]{2,3}?)[，,。；、（(\s]/); if (z) out.add(z[1]);
  const h = (bio || '').slice(0, 220).match(/号([一-鿿]{2,4}?)[，,。；、（(\s]/); if (h && !/^(为|曰)/.test(h[1])) out.add(h[1].replace(/居士$/, '') === h[1] ? h[1] : h[1]);
  return [...out].filter(s => s !== a.n);
};

/* ── 年 ── */
const rnd = (() => { let s = 20261211; return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; })();
const gauss = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
// 总集次序：同一总集内，作者按首次出现的位置排；有生平的作者是锚点，其余按位置在相邻锚点间插值
const cnYear = y => (y < 0 ? '前' : '') + cnJ(Math.abs(y)); const cnEra = r => `${cnYear(r[0])}年至${cnYear(r[1])}年`;
const BASIS = { DATED: 0, APPROX: 1, LIFE: 2, ORDER: 3, SECTION: 4, CHRONO: 5 };
const note4 = new Map(); // 据所属部类 / 所出之书估置者：卡片上的说明
for (let c = 0; c < CORPUS.length; c++) {
  const idx = []; works.forEach((w, i) => { if (w.c === c) idx.push(i); });
  if (!idx.length) continue;
  // 单元：有名作者 = 作者；无名氏 = 连续的一段
  const units = []; const uOf = new Map(); let prevA = -1;
  idx.forEach((i, pos) => { const w = works[i], a = authors[w.ai];
    let u; if (a.anon) { if (w.ai !== prevA || !units.length || !units[units.length - 1].anon) { u = { anon: true, pos, list: [] }; units.push(u); } else u = units[units.length - 1]; }
    else { u = uOf.get(w.ai); if (!u) { u = { ai: w.ai, pos, list: [] }; uOf.set(w.ai, u); units.push(u); } }
    u.list.push(i); prevA = w.ai; });
  units.sort((a, b) => a.pos - b.pos);
  const anchors = units.filter(u => !u.anon && authors[u.ai].life).map(u => ({ pos: u.pos, mid: (authors[u.ai].life.lo + authors[u.ai].life.hi) / 2 }));
  // 剔除与邻近锚点相差过远的（同名异人等），只作它自己作品的依据，不参与插值
  const good = anchors.filter((a, k) => { const nb = anchors.slice(Math.max(0, k - 5), k + 6).filter(b => b !== a).map(b => b.mid).sort((x, y) => x - y); if (nb.length < 3) return true; const med = nb[nb.length >> 1]; return Math.abs(a.mid - med) < 70; });
  const [R0, R1] = RANGE[c];
  const interp = pos => { if (!good.length) return (R0 + R1) / 2; let k = 0; while (k < good.length && good[k].pos <= pos) k++; const A = good[k - 1], B = good[k]; if (!A) return B.mid; if (!B) return A.mid; return A.mid + (B.mid - A.mid) * (pos - A.pos) / Math.max(1, B.pos - A.pos); };
  // 生卒不详者可能的范围：前后两个锚点之间（至多前后三十年）
  const around = pos => { let k = 0; while (k < good.length && good[k].pos <= pos) k++; const A = good[k - 1], B = good[k]; return [A ? A.mid : null, B ? B.mid : null]; };
  for (const u of units) {
    const a = u.anon ? null : authors[u.ai];
    let lo, hi, basis;
    if (a?.life) { lo = a.life.lo; hi = a.life.hi; basis = BASIS.LIFE; }
    else {
      const m = interp(u.pos), [pa, pb] = around(u.pos), half = u.anon ? 10 : 12;
      lo = Math.max(m - 30, Math.min(m - half, pa ?? m - half, pb ?? m - half)); hi = Math.min(m + 30, Math.max(m + half, pa ?? m + half, pb ?? m + half));
      basis = BASIS.ORDER; if (a) a.est = Math.round(m);
    }
    lo = Math.max(R0, lo); hi = Math.min(R1, hi); if (hi - lo < 14) { if (lo <= R0 + 1) hi = lo + 14; else if (hi >= R1 - 1) lo = hi - 14; else { const m = (lo + hi) / 2; lo = m - 7; hi = m + 7; } }
    for (const i of u.list) {
      const w = works[i];
      if (w.dated != null) { w.year = w.dated; w.basis = w.approx ? BASIS.APPROX : BASIS.DATED; continue; }
      if (c === 0) { const sec = w.sec?.split('·')[1], r = SJ_PARTS[sec] || SJ_DEFAULT; w.year = r[0] + (r[1] - r[0]) * rnd(); w.basis = BASIS.SECTION; note4.set(i, `诗经·${r[2]}${r[2] === '国风' ? '·' + sec : ''}，${r[3]}，具体不详`); continue; }
      if (c === 8 && !a?.life) { // 生卒不详：在所属朝代内；朝代也不详，按所在卷的大致时代
        const d = w.dyn && DYN_SPAN[w.dyn], vs = VOL_SPAN[w.wsKey], r = d || (vs && (vs[w.wsVol] || vs[0])) || [-206, 589];
        w.year = r[0] + (r[1] - r[0]) * rnd(); w.basis = BASIS.SECTION;
        note4.set(i, d ? `${w.book}所列朝代为${w.dyn}，作年不详` : `据${w.book}${vs?.[w.wsVol] ? w.vol : ''}的编次，大约在${cnEra(r)}之间，作年不详`); continue; }
      if (c === 7 && !a?.life && /先秦|两汉/.test(w.dyn || '')) { const bk = BOOK_SPAN.find(([re]) => re.test(w.src7 || '')); if (bk) { w.year = bk[1] + (bk[2] - bk[1]) * rnd(); w.basis = BASIS.SECTION; note4.set(i, `出${bk[3]}，具体不详`); continue; } }
      if (c === 7 && !a?.life && DYN_SPAN[dynKey(w.dyn)]) { const k = dynKey(w.dyn), r = DYN_SPAN[k]; w.year = r[0] + (r[1] - r[0]) * rnd(); w.basis = BASIS.SECTION; note4.set(i, `《古文观止》列为${S(w.dyn)}，作者生卒未详，在此朝代内估置`); continue; }
      const u2 = (rnd() + rnd() + rnd()) / 3; // 偏向中年
      w.year = w.year ?? lo + (hi - lo) * u2; w.basis = basis;
    }
  }
}
// 编年的集子：同一作者在总集中的次序即先后。以有系年的作品为锚点、生平首尾为两端，按次序插值
const chronoLog = [];
for (const name of CHRONO_AUTHORS) for (let c = 0; c < CORPUS.length; c++) {
  const list = (byAuthor.get(name) || []).filter(i => works[i].c === c); if (list.length < 30) continue;
  const a = authors[works[list[0]].ai]; if (!a.life) continue;
  const anc = list.map((i, pos) => ({ pos, y: works[i].dated })).filter(o => o.y != null);
  if (process.env.DBG === name) console.log(list.length, anc.map(o => o.pos + ':' + Math.floor(o.y) + ':' + works[list[o.pos]].t.slice(0, 6)).join(' '));
  if (anc.length < 3) { chronoLog.push(name + c + ' anchors ' + anc.length); continue; }
  let conc = 0, tot = 0; for (let p = 0; p < anc.length; p++) for (let q = p + 1; q < anc.length; q++) { tot++; if (anc[q].y >= anc[p].y) conc++; }
  let back = 0; for (let p = 1; p < anc.length; p++) back = Math.max(back, anc[p - 1].y - anc[p].y);
  const ok = conc / tot >= .9 && back <= 8; chronoLog.push(`${name}${c} anchors ${anc.length} concordant ${(conc / tot).toFixed(2)} ${ok ? 'CHRONO' : '-'}`);
  if (!ok) continue;
  // 单调的锚点链
  const chain = [{ pos: 0, y: Math.min(a.life.lo, anc[0].y) }];
  for (const o of anc) if (o.y >= chain[chain.length - 1].y && o.pos > chain[chain.length - 1].pos) chain.push(o);
  const endY = Math.max(a.life.hi, chain[chain.length - 1].y); if (chain[chain.length - 1].pos < list.length - 1) chain.push({ pos: list.length - 1, y: endY });
  a.chrono = 1;
  list.forEach((i, pos) => { const w = works[i]; if (w.dated != null || /^(句|残句|断句|佚句|存目)([·\s].*)?$/.test(w.t || '')) return; let k = 1; while (k < chain.length - 1 && chain[k].pos < pos) k++; const A = chain[k - 1], B = chain[k];
    w.year = A.y + (B.y - A.y) * (pos - A.pos) / Math.max(1, B.pos - A.pos) + (rnd() - .5) * .8; w.basis = BASIS.CHRONO; });
}
log('chrono', chronoLog.join(' | '));
// 单篇说明里指定了估置范围的（如木兰辞：北魏）
works.forEach((w, i) => { if (!w.place || w.dated != null) return; const [a, b] = w.place.span; w.year = a + (b - a) * rnd(); w.basis = BASIS.SECTION; note4.set(i, w.place.note); });
log('basis', Object.entries(BASIS).map(([k, v]) => k + ' ' + works.filter(w => w.basis === v).length).join(' · '));

/* ── 亮度：经典程度 ── */
const pct = new Map(); // 每个总集内的检索热度分位
for (let c = 0; c < CORPUS.length; c++) { const l = works.filter(w => w.c === c).sort((a, b) => a.rank - b.rank); l.forEach((w, k) => pct.set(w, l.length > 1 ? k / (l.length - 1) : .5)); }
for (const w of works) {
  const P = PEOPLE.get(w.a), r = pct.get(w), t = P && inRange(P, w.c) ? P.t : 0;
  let b;
  if (w.canon) b = .8 + .2 * r;
  else if (t === 1) b = .2 + .36 * Math.pow(r, 3);
  else if (t === 2) b = .16 + .3 * Math.pow(r, 3);
  else if (t === 3 || w.semi) b = .13 + .24 * Math.pow(r, 3);
  else b = .04 + .16 * Math.pow(r, 3) + (r > .985 ? .14 : 0);
  if (w.c === 0 && !w.canon) b = Math.max(b, .62 + .1 * r); // 诗经三百零五篇在最远处也都看得见（名篇仍更亮）
  if (w.c === 8 && !w.canon) b = Math.max(b, .34 + .14 * r); // 《文选》《玉台新咏》《古诗源》本是历代选本，入选即有一分经典；先唐天空疏，也要看得见
  w.b = Math.max(0, Math.min(1, b));
}

/* ── 时间刻度：按作品疏密分配天空（疏处有底宽） ── */
const ERAS = [[-1046, -771, '西周'], [-770, -476, '春秋'], [-475, -221, '战国'], [-221, -207, '秦'], [-206, 8, '西汉'], [25, 220, '东汉'], [220, 280, '三国'], [266, 420, '两晋'], [420, 589, '南北朝'], [581, 618, '隋'], [618, 712, '初唐'], [713, 765, '盛唐'], [766, 835, '中唐'], [836, 907, '晚唐'], [907, 960, '五代'], [960, 1127, '北宋'], [1127, 1279, '南宋'], [1279, 1368, '元'], [1368, 1644, '明']];
const Y0 = -1100, Y1 = 1700, NY = Y1 - Y0;
const hist = new Float64Array(NY); for (const w of works) { const k = Math.floor(w.year) - Y0; if (k >= 0 && k < NY) hist[k]++; }
const sm = new Float64Array(NY); const SIG = 5; for (let i = 0; i < NY; i++) { let s = 0, ws = 0; for (let j = -15; j <= 15; j++) { const k = i + j; if (k < 0 || k >= NY) continue; const g = Math.exp(-j * j / (2 * SIG * SIG)); s += hist[k] * g; ws += g; } sm[i] = s / ws; }
const wYear = new Float64Array(NY); for (let i = 0; i < NY; i++) wYear[i] = Math.pow(sm[i], .72) + 4;
const knots = new Float64Array(NY + 1); for (let i = 0; i < NY; i++) knots[i + 1] = knots[i] + wYear[i];
// 单位：盛唐一年约 0.0072（屏幕一高为 1）
const tangW = (knots[750 - Y0] - knots[700 - Y0]) / 50, SCALE = 0.0072 / tangW;
// 每个时代至少有一段天空（疏的时代不被挤成一条）：唐以前按年数给底宽
for (const [a, b] of ERAS) {
  if (a >= 618) continue;
  const yrs = b - a, minW = Math.max(.1, Math.min(.7, yrs * .0024)) / SCALE;
  let cur = 0; for (let y = a; y < b; y++) cur += wYear[y - Y0];
  if (cur < minW) { const add = (minW - cur) / yrs; for (let y = a; y < b; y++) wYear[y - Y0] += add; }
}
for (let i = 0; i < NY; i++) knots[i + 1] = knots[i] + wYear[i];
for (let i = 0; i <= NY; i++) knots[i] *= SCALE;
const xOfYear = yr => { const f = yr - Y0, i = Math.max(0, Math.min(NY - 1, Math.floor(f))); return knots[i] + (knots[i + 1] - knots[i]) * (f - i); };
const span = (a, b) => (xOfYear(b) - xOfYear(a)).toFixed(2);
log('sky width', knots[NY].toFixed(2), '先秦', span(-1046, -221), '汉魏六朝', span(-221, 618), '唐', span(618, 907), '五代', span(907, 960), '宋', span(960, 1279), '元明', span(1279, 1650));

/* ── 高度：自然散布（无含义）。同一作者的作品聚在相近的高度，缓缓漂移；暗星多落在一条蜿蜒的光带里，带中有暗的尘带；最亮的名篇满天散开 ── */
const XT = knots[NY];
const band = x => .48 + .25 * Math.sin(x * 1.15 + .7) + .08 * Math.sin(x * 3.1 + 2.1) + .035 * Math.sin(x * 7.3);
const lanes = [x => band(x) + .03 * Math.sin(x * 6.1 + 1.3) - .012, x => band(x) + .075 + .03 * Math.sin(x * 3.7), x => band(x) - .07 + .02 * Math.sin(x * 9.7 + 4)];
const laneW = [.02, .014, .011];
const laneOK = (x, y) => { for (let k = 0; k < lanes.length; k++) { const d = (y - lanes[k](x)) / laneW[k]; if (rnd() < .9 * Math.exp(-d * d)) return false; } return true; };
for (const a of authors) { a.ph = rnd() * 6.28; a.amp = .015 + .05 * rnd(); a.per = 20 + 40 * rnd(); a.mode = rnd(); a.sig = .016 + .05 * Math.min(1, Math.sqrt(a.cnt / 300)); a.y0 = null; }
const DMIN = 0.00055, CELL = DMIN, GW = Math.ceil(XT / CELL) + 2, grid = new Map();
const gk = (gx, gy) => gx * 4000 + gy;
const near = (x, y) => { const gx = Math.floor(x / CELL), gy = Math.floor(y / CELL); let best = 1; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const l = grid.get(gk(gx + i, gy + j)); if (l) for (let k = 0; k < l.length; k += 2) { const d = Math.hypot(l[k] - x, l[k + 1] - y); if (d < best) best = d; } } return best; };
const put = (x, y) => { const k = gk(Math.floor(x / CELL), Math.floor(y / CELL)); const l = grid.get(k); l ? l.push(x, y) : grid.set(k, [x, y]); };
const order = works.map((w, i) => i).sort((a, b) => works[b].b - works[a].b);
for (const w of works) if (w.b > .78) authors[w.ai].canonN = (authors[w.ai].canonN || 0) + 1;
for (const a of authors) a.cy = .22 + .56 * rnd();
let forced = 0;
const EV_Y = [.6, .36, .64, .4], evOf = new Map(); evSelf.forEach((set, k) => set.forEach(i => { if (!evOf.has(i)) evOf.set(i, k); }));
for (const i of order) {
  const w = works[i], a = authors[w.ai];
  const x0 = xOfYear(w.dated != null ? w.year + (rnd() - .5) * (w.basis === BASIS.DATED && w.year % 1 !== .5 ? .06 : .8) : w.year);
  if (a.y0 == null) { const bx = xOfYear(a.life ? (a.life.lo + a.life.hi) / 2 : w.year); a.y0 = a.mode < .8 ? band(bx) + gauss() * .075 : .06 + .88 * rnd(); const m = .1 + 2.6 * a.sig; a.y0 = Math.max(m, Math.min(1 - m, a.y0)); } // 作品多的人不贴着天边，星群上下都有渐稀的余晖
  let bx = x0, by = .5, bd = -1;
  const fo = formOffset(w.form = formOf(w), gauss); // 体裁的高度倾向（tools/forms.mjs）
  for (let t = 0; t < 24; t++) {
    const x = w.dated != null || t === 0 ? x0 : x0 + (rnd() - .5) * .002;
    let y;
    // 同一件事、同一个人的名篇放在相近的高度（高度本无含义），天上才能聚成星云、连成星官
    const ek = evOf.get(i);
    if (ek != null) y = EV_Y[ek] + gauss() * .07;
    else if (w.year < 600 && (a.anon || !a.life)) y = .05 + .9 * rnd(); // 先唐无名氏、按部类估置者满天散开；有生平的作者与后世一样聚成星群
    else if (w.b > .78 && a.canonN >= 2 && !a.anon && rnd() < .85) y = a.cy + gauss() * .045;
    else if (w.b > .78) y = rnd() < .55 ? band(x) + gauss() * .2 : .1 + .84 * rnd();
    else if (a.anon) y = a.mode < .7 ? band(x) + gauss() * .08 : .04 + .92 * rnd();
    else {
      // 作者的星群：中间密、向上下渐稀的长尾，宽窄随年份缓缓起伏，不成一条硬边的带
      const u = rnd(), k = u < .55 ? .7 : u < .86 ? 1.45 : u < .97 ? 2.6 : 4.2;
      y = a.y0 + a.amp * Math.sin((w.year / a.per) * 6.28 + a.ph) + gauss() * a.sig * k * (1 + .3 * Math.sin(w.year / 13 + a.ph * 2));
    }
    y += fo;
    while (y < .015 || y > .985) y = y < .015 ? .03 - y : 1.97 - y;
    if (w.b < .5 && !laneOK(x, y) && t < 20) continue;
    const d = near(x, y);
    if (d >= DMIN) { bx = x; by = y; bd = d; break; }
    if (d > bd) { bx = x; by = y; bd = d; }
  }
  if (bd < DMIN) forced++;
  w.x = bx; w.y = by; put(bx, by);
}
log('placed; under min distance:', forced);
{ const fc = {}, fy = {}; for (const w of works) { fc[w.form] = (fc[w.form] || 0) + 1; fy[w.form] = (fy[w.form] || 0) + w.y; } log('forms', Object.keys(fc).map(f => `${f} ${fc[f]} ȳ=${(fy[f] / fc[f]).toFixed(3)}`).join(' · ')); }
{ const DY = [['先秦', -1100, -221], ['秦汉', -221, 220], ['三国', 220, 266], ['两晋', 266, 420], ['南北朝', 420, 589], ['隋', 589, 618]];
  log('pre-Tang by era (all / of which wikisource)', DY.map(([n, a, b]) => `${n} ${works.filter(w => w.year >= a && w.year < b).length}/${works.filter(w => w.c === 8 && w.year >= a && w.year < b).length}`).join(' · ')); }

/* ── 排序：编号即时间先后 ── */
const ids = works.map((w, i) => i).sort((a, b) => works[a].x - works[b].x);
const newId = new Int32Array(works.length); ids.forEach((o, n) => newId[o] = n);
const W = ids.map(i => works[i]);
const N = W.length;

/* ── 输出 ── */
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(path.join(OUT, 'text'), { recursive: true }); fs.mkdirSync(path.join(OUT, 'xiang'), { recursive: true });
// stars.bin：x f32 | y u16 | year i16 | author u16 | b u8 | meta u8（体裁 2 位 + 系年依据 3 位）| corpus u8
if (authors.length > 65535) throw new Error('too many authors');
const buf = Buffer.alloc(16 + N * 13);
buf.write('STAR', 0); buf.writeUInt32LE(N, 4); buf.writeUInt32LE(1, 8);
let o = 16;
const f32 = new Float32Array(buf.buffer, buf.byteOffset + o, N); o += 4 * N;
const yU = new Uint16Array(buf.buffer, buf.byteOffset + o, N); o += 2 * N;
const yr = new Int16Array(buf.buffer, buf.byteOffset + o, N); o += 2 * N;
const au = new Uint16Array(buf.buffer, buf.byteOffset + o, N); o += 2 * N;
const bb = new Uint8Array(buf.buffer, buf.byteOffset + o, N); o += N;
const mt = new Uint8Array(buf.buffer, buf.byteOffset + o, N); o += N;
const cp = new Uint8Array(buf.buffer, buf.byteOffset + o, N); o += N;
W.forEach((w, n) => { f32[n] = w.x; yU[n] = Math.round(w.y * 65535); yr[n] = Math.floor(w.year); au[n] = w.ai; bb[n] = Math.round(w.b * 255); mt[n] = (w.g & 3) | (w.basis << 2); cp[n] = w.c; });
fs.writeFileSync(path.join(OUT, 'stars.bin'), buf);
// 题目：亮的先给（labels 先用），再按编号分四份
const titles = W.map(w => (w.t || '（无题）').replace(/\n/g, ' '));
const TCH = 4, per = Math.ceil(N / TCH);
for (let k = 0; k < TCH; k++) fs.writeFileSync(path.join(OUT, `titles-${k}.txt`), titles.slice(k * per, (k + 1) * per).join('\n'));
const brightIds = W.map((w, n) => n).filter(n => W[n].b >= .55);
fs.writeFileSync(path.join(OUT, 'titles-bright.json'), JSON.stringify(brightIds.map(n => [n, titles[n]])));
// 正文
const cnN = n => String(n).split('').map(d => '〇一二三四五六七八九'[d]).join('');
const srcOf = w => w.c === 8 ? `${w.book}${w.vol}${w.sec ? '·' + w.sec : ''}` : srcOf0(w);
const srcOf0 = w => w.c === 3 ? (w.juan ? `《全唐诗》卷${cnJ(w.juan)}` : '《全唐诗》') : w.c === 0 ? `《诗经·${w.sec}》` : w.c === 1 ? `《楚辞》${w.sec && w.sec !== w.t ? '·' + w.sec : ''}` : w.c === 7 ? `《古文观止》${w.vol ? '·' + w.vol.replace('・', '·') : ''}${w.src7 ? '（出' + w.src7 + '）' : ''}` : CORPUS[w.c];
function cnJ(n) { const d = '〇一二三四五六七八九'; if (n < 10) return d[n]; if (n < 100) return (n >= 20 ? d[Math.floor(n / 10)] : '') + '十' + (n % 10 ? d[n % 10] : ''); return d[Math.floor(n / 100)] + '百' + (n % 100 === 0 ? '' : n % 100 < 10 ? '零' + d[n % 10] : (Math.floor(n % 100 / 10) === 1 ? '一' : '') + cnJ(n % 100)); }
const SH = 1000; let textBytes = 0;
for (let s = 0; s * SH < N; s++) { const arr = W.slice(s * SH, (s + 1) * SH).map(w => [w.p.join('\n'), srcOf(w)]); const j = JSON.stringify(arr); textBytes += Buffer.byteLength(j); fs.writeFileSync(path.join(OUT, 'text', String(s).padStart(3, '0') + '.bin'), zlib.gzipSync(j, { level: 9 })); }
// 作者
const fmtD = l => { if (!l) return ''; const f = (v, ap) => v == null ? '？' : (ap ? '约' : '') + (v < 0 ? '前' + cnN(-v) : cnN(v)); return l.b != null || l.d != null ? `${f(l.b, l.approxB ?? l.approx)} — ${f(l.d, l.approxD ?? l.approx)}` : ''; };
const authorsOut = authors.map(a => { const al = a.anon ? [] : aliasOf(a); return [a.n, a.grp, a.cnt, fmtD(a.life), al.join(',')]; });
fs.writeFileSync(path.join(OUT, 'authors.json'), JSON.stringify(authorsOut));
// 意象
const XIANG = '月 明月 风 雨 雪 霜 露 云 烟 星 日 夕阳 斜阳 黄昏 春 秋 东风 西风 山 江 河 湖 海 溪 泉 舟 楼 亭 桥 城 关 塞 柳 杨柳 梅 菊 兰 竹 松 桃花 杏花 梨花 荷 莲 芳草 落花 花 草 雁 燕 莺 蝉 鹤 鸥 杜鹃 猿 马 剑 琴 笛 酒 茶 灯 烛 镜 梦 泪 愁 相思 故乡 归 别 客 孤 白发 少年 美人 长安 洛阳 江南 西湖 长江 黄河 天涯 长亭 清明 重阳 中秋 寒食 明镜 青山 白云 流水 孤舟 渔 樵 钟 鼓 角 旗 战 边 胡 雁'.split(' ').filter((v, i, a) => a.indexOf(v) === i);
const xcount = {};
// 「月」除去历法用法（三月、正月、岁月、月日、月初……），与 src/stars/data.ts hasXiang 同一规则
const MOON_CAL = /(?<![一二三四五六七八九十正腊闰冬岁])月(?![日初晦朔])/;
const hasXiang = (l, word) => word === '月' ? MOON_CAL.test(l) : l.includes(word);
XIANG.forEach((word, k) => {
  const bytes = []; let prev = -1, n = 0;
  W.forEach((w, id) => { if (w.p.some(l => hasXiang(l, word))) { let d = id - prev; prev = id; n++; while (d >= 128) { bytes.push((d & 127) | 128); d >>>= 7; } bytes.push(d); } });
  fs.writeFileSync(path.join(OUT, 'xiang', k + '.bin'), Buffer.from(bytes)); xcount[word] = n;
});
// 元数据
const eras = ERAS;
const kn = []; for (let i = 0; i <= NY; i++) kn.push(+knots[i].toFixed(5));
const meta = {
  n: N, y0: Y0, knots: kn, eras, corpus: CORPUS, xiang: xcount, xiangWords: XIANG,
  basis: ['系年', '系年（约）', '据作者生平估置', '据总集次序估置', '据所属部类估置', '据集中次序估置'],
  note4: Object.fromEntries([...note4].map(([i, t]) => [newId[i], t])),
  lives: Object.fromEntries(Object.entries(LIVES).map(([n, L]) => { const T = LIFE_TEXT[n] || {}; if (T.notes && T.notes.length !== L.st.length) throw new Error(`LIFE_TEXT ${n}: ${T.notes.length} notes for ${L.st.length} stages`); return [n, { ...L, intro: T.intro || [], notes: T.notes || [], moments: T.moments || [] }]; })), chrono: authors.map((a, k) => a.chrono ? k : -1).filter(k => k >= 0),
  events: EVENTS.map((ev, k) => ({ id: ev.id, name: ev.name, alias: ev.alias, t0: ev.t0, t1: ev.t1, span: ev.span, poets: ev.poets, phases: ev.phases, intro: ev.intro || [], moments: ev.moments || [], link: ev.link,
    self: [...evSelf[k]].map(i => newId[i]).sort((a, b) => a - b), echoDated: [...evEcho[k]].map(i => newId[i]), echoTitle: ev.echoTitle, echoAfter: ev.echoAfter, echoOther: ev.echoOther || 0 })),
  curated: Object.fromEntries([...curatedOf].map(([i, id]) => [newId[i], id])),
  dmin: DMIN, titleChunks: TCH, titlesPer: per, shard: SH,
  workNotes: Object.fromEntries(works.map((w, i) => w.note ? [newId[i], w.note.lines] : null).filter(Boolean)),
  doubt: works.map((w, i) => w.note?.doubt ? newId[i] : -1).filter(k => k >= 0),
  textVia: CORPUS.map((c, k) => k === 8 ? '据维基文库录本（CC BY-SA 4.0）转为简体' : '据 chinese-poetry 整理本转为简体'),
  counts: Object.fromEntries(CORPUS.map((c, k) => [c, works.filter(w => w.c === k).length])),
  basisCounts: [0, 1, 2, 3, 4, 5].map(b => works.filter(w => w.basis === b).length),
  built: new Date().toISOString().slice(0, 10),
};
fs.writeFileSync(path.join(OUT, 'meta.json'), JSON.stringify(meta));
log('wrote', N, 'stars;', 'text', (textBytes / 1e6).toFixed(1), 'MB;', 'counts', JSON.stringify(meta.counts), 'basis', meta.basisCounts.join('/'));
log('events', meta.events.map(e => e.id + ' ' + e.self.length + '/' + e.echoDated.length).join(' '), 'curated', Object.keys(meta.curated).length);
