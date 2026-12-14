/* 作品星空的数据（由 tools/build_works.mjs 生成，放在 public/data/）
 * 星表一次取来（约 4 MB）；题目分几份渐次载入；正文按 1000 篇一份，点开才取。 */

/** 时间轴上的关键时刻：[年, 短名, 一句说明, 题中字样?] */
export type Moment = [number, string, string, string[]?];
export interface Meta {
  n: number; y0: number; knots: number[]; eras: [number, number, string][]; corpus: string[];
  xiang: Record<string, number>; xiangWords: string[]; basis: string[];
  curated: Record<string, string>; note4: Record<string, string>; chrono: number[];
  lives: Record<string, { b: number; d: number; approxB?: number; approxD?: number; st: [number, number, string, string?, number?][]; intro: string[]; notes: string[]; moments: Moment[] }>;
  events: { id: string; name: string; alias: string[]; t0: number; t1: number; span: [number, number]; poets: string[]; phases: [number, number, string, string?, string?][]; intro: string[]; moments: Moment[]; link: { title: string; text: string };
    self: number[]; echoDated: number[]; echoTitle: [string, string?, string?][]; echoAfter: number; echoOther: number }[];
  workNotes: Record<string, string[]>; doubt: number[]; textVia: string[];
  titleChunks: number; titlesPer: number; shard: number; counts: Record<string, number>; basisCounts: number[];
}
export interface Stars {
  n: number; x: Float32Array; y: Float32Array; year: Int16Array; author: Uint16Array; b: Uint8Array; meta: Uint8Array; corpus: Uint8Array;
}
/** [名, 时代组, 篇数, 生卒, 字号（逗号分隔）] */
export type Author = [string, number, number, string, string];

const BASE = (import.meta as any).env?.BASE_URL ?? './';
const url = (p: string) => BASE + 'data/' + p;

async function readData(file: string) {
  const signal = typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(60000) : undefined;
  const response = await fetch(url(file), { signal });
  if (!response.ok) throw new Error(file + ' 未能载入，HTTP ' + response.status);
  return response;
}

export async function loadMeta(): Promise<Meta> { return (await readData('meta.json')).json(); }

export async function loadStars(): Promise<Stars> {
  const buf = await (await readData('stars.bin')).arrayBuffer();
  const dv = new DataView(buf);
  if (buf.byteLength < 16 || dv.getUint32(0) !== 0x53544152) throw new Error('星表头部错误');
  const n = dv.getUint32(4, true);
  if (!n || buf.byteLength !== 16 + n * 13) throw new Error('星表长度错误');
  let o = 16;
  const x = new Float32Array(buf, o, n); o += 4 * n;
  const yu = new Uint16Array(buf, o, n); o += 2 * n;
  const year = new Int16Array(buf, o, n); o += 2 * n;
  const author = new Uint16Array(buf, o, n); o += 2 * n;
  const b = new Uint8Array(buf, o, n); o += n;
  const meta = new Uint8Array(buf, o, n); o += n;
  const corpus = new Uint8Array(buf, o, n);
  const y = new Float32Array(n); for (let i = 0; i < n; i++) y[i] = yu[i] / 65535;
  return { n, x, y, year, author, b, meta, corpus };
}

export async function loadAuthors(): Promise<Author[]> { return (await readData('authors.json')).json(); }

/** 题目：先给亮星的（标签用），其余分份载入；onChunk 每到一份回调一次 */
export class Titles {
  arr: (string | undefined)[];
  done = 0;
  private chunks = 0;
  constructor(n: number) { this.arr = new Array(n); }
  get(i: number) { return this.arr[i]; }
  async load(meta: Meta, onChunk: () => void) {
    this.chunks = meta.titleChunks;
    // 亮星索引仅用于提早显示标签，缺失时仍从完整题录读取。
    const br: [number, string][] = await readData('titles-bright.json').then(r => r.json()).catch(() => []);
    for (const [i, t] of br) this.arr[i] = t;
    onChunk();
    await Promise.all(Array.from({ length: meta.titleChunks }, async (_, k) => {
      const txt = await (await readData(`titles-${k}.txt`)).text();
      const lines = txt.split('\n'), o = k * meta.titlesPer;
      if (lines.length !== Math.min(meta.titlesPer, meta.n - o)) throw new Error('题录分片不完整');
      for (let j = 0; j < lines.length; j++) this.arr[o + j] = lines[j];
      this.done++; onChunk();
    }));
  }
  get ready() { return this.chunks > 0 && this.done === this.chunks; }
}

/* 正文分片：gzip 过的 JSON，[[正文（行以 \n 分）, 出处], …] */
const shardCache = new Map<number, Promise<[string, string][]>>();
async function gunzipJSON(buf: ArrayBuffer) {
  if (typeof (window as any).DecompressionStream === 'function') {
    const ds = new (window as any).DecompressionStream('gzip');
    const txt = await new Response(new Blob([buf]).stream().pipeThrough(ds)).text();
    return JSON.parse(txt);
  }
  throw new Error('no DecompressionStream');
}
export function loadText(id: number, shard: number): Promise<[string, string]> {
  const s = Math.floor(id / shard);
  let p = shardCache.get(s);
  if (!p) { p = readData('text/' + String(s).padStart(3, '0') + '.bin').then(r => r.arrayBuffer()).then(gunzipJSON); shardCache.set(s, p); p.catch(()=>shardCache.delete(s)); }
  return p.then(a => a[id - s * shard]);
}

/* 意象：差分 varint 的编号表 */
export async function loadXiang(k: number): Promise<Uint32Array> {
  const u8 = new Uint8Array(await (await readData('xiang/' + k + '.bin')).arrayBuffer());
  const out: number[] = []; let prev = -1, v = 0, sh = 0;
  for (let i = 0; i < u8.length; i++) { const c = u8[i]; v |= (c & 127) << sh; if (c & 128) { sh += 7; continue; } prev += v; out.push(prev); v = 0; sh = 0; }
  return Uint32Array.from(out);
}

/* ── 数字与年份 ── */
const CN = '〇一二三四五六七八九';
export const cn = (n: number) => (n < 0 ? '前' : '') + String(Math.abs(n)).split('').map(d => CN[+d]).join('');
export const cnGroup = (n: number) => n.toLocaleString('en-US');

/** 意象是否出现。「月」除去历法用法（三月、正月、岁月、月日、月初……），与 tools/build_works.mjs 同一规则 */
const MOON_CAL = /(?<![一二三四五六七八九十正腊闰冬岁])月(?![日初晦朔])/;
export const hasXiang = (text: string, word: string) => word === '月' ? MOON_CAL.test(text) : text.includes(word);
