/* 故事线：由 story-anshi.ts 的大事、行迹、乱中诗编出的片段序列与各种牵连（只编排，不新增史实） */
import { POEMS } from '../data/poems';
import { EVENTS, PATHS, THREADS, WAR_POEMS, type AnEvent, type Stop, type Thread, type WarPoem } from '../data/story-anshi';

const CN = '〇一二三四五六七八九';
export const cnY = (y: number) => String(y).split('').map(c => CN[+c]).join('');
export const CNM = ['', '正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];
export const cnN = (n: number): string => n <= 10 ? ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'][n] : n < 20 ? '十' + (n % 10 ? cnN(n % 10) : '') : cnN(Math.floor(n / 10)) + '十' + (n % 10 ? cnN(n % 10) : '');
/** 七五六年　旧历六月 */
export const dateCN = (y: number, m?: number) => `${cnY(y)}年${m ? '　旧历' + CNM[m] + '月' : ''}`;
/** 时间轴上的位置：有月取月中，无月取年中 */
export const T = (y: number, m?: number) => y + (m ? (m - .5) / 12 : .5);

/** 有异说、待核的标记：数据里已用文字点明的才标 */
export const DISPUTE = /异说|待考|待核|存疑|争议|诸说|不一|另有|亦有|一说/;
export const hasDispute = (...s: (string | undefined)[]) => s.some(x => x && DISPUTE.test(x));
/** 标签字：待核 / 异说 / 空 */
export const disputeTag = (...s: (string | undefined)[]) => s.some(x => x && /待核|待考/.test(x)) ? '待核' : hasDispute(...s) ? '异说' : '';

/* ── 行迹：每站的有效时间（同一年无月份者按书写次序排在后面） ── */
export interface PStop extends Stop { t: number; who: string; i: number; dies?: boolean }
export const STOPS: Record<string, PStop[]> = {};
for (const p of PATHS) {
  let prev = -1e9;
  STOPS[p.who] = p.stops.map((s, i) => { const t = Math.max(T(s.y, s.m), prev + 1 / 48); prev = t; return { ...s, t, who: p.who, i, dies: /去世|所杀/.test(s.text) }; });
}
export const PATH_NOTE: Record<string, string | undefined> = Object.fromEntries(PATHS.map(p => [p.who, p.note]));
/** 某人在 t 时所在（最近一站；已故返回 null） */
export function whereAt(who: string, t: number, maxGap = 99): PStop | null {
  const st = STOPS[who]; if (!st) return null;
  let cur: PStop | null = null;
  for (const s of st) { if (s.t <= t + 1e-6) cur = s; else break; }
  if (!cur) return null;
  if (cur.dies && t - cur.t > .1) return null;
  if (t - cur.t > maxGap) return null;
  return cur;
}
export const MAIN = ['杜甫', '李白', '王维', '高适', '岑参', '王昌龄', '颜真卿', '贾至', '严武'];
export const SEAL_CH: Record<string, string> = { 杜甫: '杜', 李白: '李', 王维: '维', 高适: '高', 岑参: '岑', 王昌龄: '龄', 颜真卿: '颜', 贾至: '贾', 严武: '严', 裴迪: '裴', 颜季明: '季' };

/* ── 大事：卷入其中的人、因此而写的诗（均据各条史料与行迹文字中已写明的关系） ── */
export const EV_REL: Record<string, { people: string[]; poems?: string[] }> = {
  'jian-hedong': { people: [] },
  yuyang: { people: ['杜甫', '颜真卿'] },
  'luoyang-xian': { people: [] },
  'zhan-gaofeng': { people: ['高适', '岑参'] },
  changshan: { people: ['颜真卿'] },
  dayan: { people: [] },
  tongguan: { people: ['高适', '杜甫', '王维'] },
  mawei: { people: ['高适', '贾至'], poems: ['aijiangtou'] },
  lingwu: { people: ['杜甫', '严武'], poems: ['yueye'] },
  ruShu: { people: ['高适', '贾至'] },
  chentao: { people: ['杜甫'], poems: ['beichentao'] },
  yongwang: { people: ['李白', '高适'], poems: ['yongwang2'] },
  'lushan-si': { people: [] },
  'yongwang-bai': { people: ['李白', '高适'] },
  fengxiang: { people: ['杜甫', '岑参', '颜真卿', '严武'] },
  'changan-shou': { people: ['杜甫', '王维', '岑参'], poems: ['xingjunjiuri'] },
  suiyang: { people: ['王昌龄'] },
  'luoyang-shou': { people: ['王维'] },
  'siming-pan': { people: [] },
  xiangzhou: { people: ['杜甫'], poems: ['shihaoli'] },
  'luoyang-zaixian': { people: ['杜甫'], poems: ['yueyeyishedi'] },
  'siming-si': { people: [] },
  'erdi-beng': { people: ['严武', '杜甫'] },
  'luoyang-zaishou': { people: ['杜甫'], poems: ['wenguanjun'] },
  'chaoyi-yi': { people: ['杜甫'], poems: ['wenguanjun'] },
};
export const EV_BY = new Map(EVENTS.map(e => [e.id, e]));
export const WAR_EVENTS = EVENTS.filter(e => !e.pre);
export const WP_BY = new Map(WAR_POEMS.map(p => [p.id, p]));
export const TH_BY = new Map(THREADS.map(t => [t.id, t]));
export const threadOf = (a: string, b: string) => THREADS.find(t => (t.a === a && t.b === b) || (t.a === b && t.b === a));

/* ── 诗：从这首诗出去 ── */
export const POEM_REL: Record<string, { ev?: string[]; poems?: string[]; th?: string[]; people?: string[] }> = {
  yueye: { ev: ['tongguan', 'lingwu'], poems: ['chunwang', 'qiangcun1'] },
  beichentao: { ev: ['chentao'], poems: ['chunwang'] },
  chunwang: { ev: ['tongguan', 'fengxiang'], poems: ['aijiangtou', 'yueye'] },
  aijiangtou: { ev: ['mawei', 'ruShu'], poems: ['chunwang'] },
  ningbichi: { ev: ['tongguan', 'changan-shou'], th: ['wangwei-peidi', 'dufu-wangwei'], people: ['裴迪'] },
  yongwang2: { ev: ['yongwang', 'yongwang-bai'], th: ['gaoshi-libai'], people: ['高适'] },
  xingjunjiuri: { ev: ['fengxiang', 'changan-shou'], th: ['dufu-censhen'], people: ['杜甫'] },
  beizheng: { ev: ['fengxiang', 'changan-shou'], poems: ['qiangcun1'] },
  qiangcun1: { ev: ['fengxiang'], poems: ['beizheng', 'yueye'] },
  shihaoli: { ev: ['xiangzhou'], poems: ['yueyeyishedi'] },
  menglibai1: { th: ['dufu-libai'], poems: ['tianmo', 'zaofabaidi'], people: ['李白'] },
  yueyeyishedi: { ev: ['luoyang-zaixian'], poems: ['menglibai1'] },
  tianmo: { th: ['dufu-libai'], poems: ['menglibai1'], people: ['李白'] },
  zaofabaidi: { th: ['dufu-libai', 'libai-jiazhi'], poems: ['menglibai1'], people: ['杜甫'] },
  renri: { th: ['dufu-gaoshi'], people: ['杜甫'] },
  wenguanjun: { ev: ['chaoyi-yi', 'luoyang-zaishou'], poems: ['denggao'] },
  denggao: { ev: ['chaoyi-yi'], poems: ['wenguanjun'], th: ['dufu-yanwu'] },
};

/* ── 写这首诗的时候：乱中诗与《登高》 ── */
export interface PoemCtx { id: string; author: string; y: number; m?: number; t: number; place: string; context: string; src: string; when?: string; textSrc?: string; wp?: WarPoem }
export function poemCtx(id: string): PoemCtx | null {
  const wp = WP_BY.get(id);
  if (wp) return { id, author: wp.author, y: wp.y, m: wp.m, t: T(wp.y, wp.m), place: wp.place, context: wp.context, src: wp.src, when: wp.when, textSrc: wp.textSrc, wp };
  for (const who in STOPS) for (const s of STOPS[who]) if (s.poem === id && !WP_BY.has(id)) {
    const p = POEMS[id]; const own = /^原型诗页/.test(s.src) && p;
    return { id, author: who, y: s.y, m: s.m, t: s.t, place: s.place, context: own && p.context ? `${p.context}${s.text}` : s.text, src: own ? `据杜甫行迹；文本${p.src}` : s.src };
  }
  return null;
}
/** 同一时刻：其余诸人此时（据行迹推定）所在 */
export function sameTime(t: number, exclude: string) {
  const out: PStop[] = [];
  for (const who of MAIN) { if (who === exclude) continue; const s = whereAt(who, t, 2.6); if (s) out.push(s); }
  return out;
}

/* ── 故事片段 ── */
export interface Step {
  kind: 'event' | 'stop' | 'poem' | 'roll' | 'beat';
  y: number; m?: number; t: number; place: string; lat: number; lon: number;
  title: string; text: string; src: string; quote?: { line: string; poem: string };
  people: string[]; poem?: string; ev?: AnEvent; dispute?: boolean; who?: string; roll?: PStop[];
}
const QUOTE: Record<string, string> = { yueye: '今夜', ningbichi: '秋槐', beichentao: '野旷', yongwang2: '但用', chunwang: '国破', aijiangtou: '少陵', xingjunjiuri: '遥怜', beizheng: '夜深', shihaoli: '暮投', zaofabaidi: '朝辞', menglibai1: '故人入我梦', renri: '今年人日', wenguanjun: '剑外' };
const SEQ = [
  'e:jian-hedong', 'e:yuyang', 'roll', 'e:luoyang-xian', 'e:zhan-gaofeng', 'e:changshan', 'e:tongguan', 'e:mawei', 's:王维:1', 'e:lingwu',
  'p:yueye', 'p:ningbichi', 'p:beichentao', 'e:yongwang', 'p:yongwang2', 'e:yongwang-bai', 'e:fengxiang', 'p:chunwang', 's:杜甫:4', 's:岑参:1',
  'p:xingjunjiuri', 'p:beizheng', 'e:changan-shou', 's:王昌龄:1', 's:王维:4', 's:贾至:1', 's:颜真卿:2', 'e:xiangzhou', 'p:shihaoli', 'p:zaofabaidi',
  's:杜甫:10', 'p:menglibai1', 's:杜甫:11', 'p:renri', 's:王维:6', 's:李白:9', 'e:chaoyi-yi', 'p:wenguanjun', 's:杜甫:16',
];
const lineOf = (wp: WarPoem) => wp.lines.find(l => QUOTE[wp.id] && l.startsWith(QUOTE[wp.id])) ?? wp.lines[0];
export function buildSteps(): Step[] {
  const out: Step[] = [];
  for (const k of SEQ) {
    const [kind, a, b] = k.split(':');
    if (kind === 'e') {
      const e = EV_BY.get(a)!;
      out.push({ kind: 'event', y: e.y, m: e.m, t: T(e.y, e.m), place: e.place, lat: e.lat, lon: e.lon, title: e.title, text: e.text, src: e.src, people: EV_REL[a]?.people || [], ev: e, dispute: hasDispute(e.place, e.text) });
    } else if (kind === 's') {
      const s = STOPS[a][+b];
      const step: Step = { kind: 'stop', y: s.y, m: s.m, t: s.t, place: s.place, lat: s.lat, lon: s.lon, title: a, text: s.text, src: s.src, people: [a], who: a, dispute: hasDispute(s.text) };
      if (s.poem === 'denggao') { step.poem = 'denggao'; step.quote = { line: '无边落木萧萧下，不尽长江滚滚来。', poem: '杜甫《登高》' }; }
      out.push(step);
    } else if (kind === 'p') {
      const wp = WP_BY.get(a)!;
      out.push({ kind: 'poem', y: wp.y, m: wp.m, t: T(wp.y, wp.m), place: wp.place, lat: wp.lat, lon: wp.lon, title: `《${wp.title}》`, text: wp.context, src: wp.src,
        quote: { line: lineOf(wp), poem: `${wp.author}《${wp.title.length > 12 ? wp.title.slice(0, 9) + '……' : wp.title}》` }, people: [wp.author], poem: wp.id, who: wp.author, dispute: hasDispute(wp.when) });
    } else if (kind === 'roll') {
      const t = T(755, 11) + .01, roll = MAIN.map(w => whereAt(w, t)).filter(Boolean) as PStop[];
      out.push({ kind: 'roll', y: 755, m: 11, t, place: '各地', lat: 34.27, lon: 108.94, title: '乱起之时，他们在哪里', text: '', src: '据各人行迹（见各条凭据）', people: roll.map(s => s.who), roll });
    }
  }
  // 轴上位置单调
  for (let i = 1; i < out.length; i++) out[i].t = Math.max(out[i].t, out[i - 1].t + .001);
  return out;
}
export const STEPS = buildSteps();
export const stepOfEvent = (id: string) => { const e = EV_BY.get(id); if (!e) return 0; const i = STEPS.findIndex(s => s.ev?.id === id); if (i >= 0) return i;
  const t = T(e.y, e.m); let best = 0, bd = 1e9; STEPS.forEach((s, k) => { const d = Math.abs(s.t - t); if (d < bd) { bd = d; best = k; } }); return best; };
export const stepOfPoem = (id: string) => STEPS.findIndex(s => s.poem === id);

/* ── 牵连的小故事 ── */
export function threadSteps(th: Thread): Step[] {
  return th.beats.map((b, i) => ({ kind: 'beat' as const, y: b.y, m: b.m, t: T(b.y, b.m) + i * .001, place: b.place, lat: b.lat, lon: b.lon, title: `${th.a} · ${th.b}`, text: b.text, src: b.src, quote: b.quote, people: [th.a, th.b], dispute: hasDispute(b.text) }));
}
export { EVENTS, PATHS, THREADS, WAR_POEMS };
