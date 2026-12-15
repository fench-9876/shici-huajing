/* 作品星空（v0.6）：每一点光都是一篇真实的作品。
 * 面北仰望，西左东右，左早右晚；正上方的子午线是「此刻」。
 * 拖动 = 整片天空转动（带惯性）；滚轮 / 双指 = 缩放（几百年 ↔ 几年）；悬停看题；点开读诗。
 * 筛选（一次一个）：人 → 星官；象 → 散落的光点；事 → 星云与回响。可以「拿出来」排在眼前。 */
import './stars.css';
import { loadMeta, loadStars, loadAuthors, Titles, loadText, loadXiang, cn, cnGroup, hasXiang, type Meta, type Stars, type Author, type Moment } from './data';
import { SkyRenderer } from './render';
import { skyFrame, sizeCanvas, localPoint, arcY, proj, unproj, kOf, arcOffset, thrOf, type View } from './view';
import { createStarPreview } from './preview';
import { drawHorizon } from './horizon';
import { openCard, type CardApi } from './card';
import { tierOf, isFamous, linkRule, textLinked, type Tier } from './tiers';
import { openSpread, type SpreadApi, type SpreadItem } from './spread';
import { portrait, fingers, type Point } from '../ui/portrait';

/* 推荐的寻法（搜索框空着时） */
const SUG_REN = ['屈原', '李白', '杜甫', '王维', '白居易', '李商隐', '苏轼', '李清照', '辛弃疾', '陆游'];
const SUG_XIANG = ['月', '柳', '雁', '梅', '酒', '菊', '雪', '舟', '雨', '鹤', '落花', '杜鹃', '长亭', '西风'];

/** 空框推荐沿用星空的朝代分界。屈原尚无生平表，南唐后主李煜按文学史归五代。 */
function suggestedEras(meta: Meta, authors: Author[]) {
  const available = new Set(authors.filter(a => a[2] > 0).map(a => a[0]));
  const eras = [...meta.eras].reverse();
  const order = new Map(meta.eras.map(([year, , label]) => [label, year]));
  order.set('两宋', 1126); // 排在北宋与南宋之间
  const period = (from: number, to: number) => {
    if (from < 1127 && to >= 1127 && from >= 960 && to < 1279) return '两宋';
    const year = Math.floor((from + to) / 2);
    return eras.find(([a, b]) => year >= a && year <= b)?.[2] ?? '其他';
  };
  const grouped = (items: { name: string; era: string; year: number }[]) => {
    const groups = new Map<string, string[]>();
    for (const { name, era } of items.sort((a, b) => a.year - b.year)) {
      if (!groups.has(era)) groups.set(era, []);
      groups.get(era)!.push(name);
    }
    return [...groups].sort(([a], [b]) => (order.get(a) ?? Infinity) - (order.get(b) ?? Infinity));
  };
  const people = [...new Set([...SUG_REN, ...Object.keys(meta.lives)])].filter(n => available.has(n));
  const ren = grouped(people.map(name => {
    const life = meta.lives[name];
    // 以成年后的活动时期归类，避免把晚唐的杜牧归到中唐、南宋的陆游归到北宋。
    const era = name === '屈原' ? '战国' : name === '李煜' ? '五代'
      : life ? period(Math.min(life.b + 20, life.d), life.d) : '其他';
    return { name, era, year: life?.b ?? -Infinity };
  }));
  const shi = grouped(meta.events.map(e => ({ name: e.name, era: period(...e.span), year: e.t0 })));
  return { ren, shi };
}

export interface WorkSkyApi {
  pause(): void; resume(): void; focusPerson(name: string): void; openWork(id: number): void; closeCard(): void;
  // 旧故事模式的接口（不再接入，保留空实现）
  story(on: boolean): void; storyLook(...a: unknown[]): void; openEvent(id: string): void;
}
interface Opts { openPoem(id: string): void; route(hash: string): void }

type Kind = 'ren' | 'xiang' | 'shi';
interface Filter { kind: Kind; key: string; self: Uint32Array; rel: Uint32Array; cons: number[]; info: string; legend: [string, string]; nameAt?: number; authorSet?: Set<number>; main?: number; edges?: [number, number, number][]; relNode?: Int32Array; ev?: EventMeta }
type EventMeta = Meta['events'][number];

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const ease = (t: number) => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const ZMAX = 26;
const TAP_SLOP = 8;  // 竖屏轻触允许的最大偏移，单位为 CSS 像素
const PREVIEW_MS = 65; // 为起手拖动和第二指留出时间，避免圆镜闪一下
const AIM_MS = 280;  // 静按后可以滑选，之前移动仍是转动星空
const REVEAL_MS = 200; // 抬手后短暂保留星圈，让开指尖
const ZHU = 'rgba(214,96,66,';

export function createWorkSky(host: HTMLElement, opts: Opts): WorkSkyApi {
  host.classList.add('ws-sky');
  host.innerHTML = `
    <canvas class="ws-gl"></canvas><canvas class="ws-ov"></canvas><canvas class="ws-hz"></canvas>
    <div class="ws-glow w"></div><div class="ws-glow e"></div>
    <div class="ws-labels"></div>
    <div class="ws-hover"></div>
    <div class="ws-name"></div>
    <div class="ws-take"></div>
    <div class="ws-quote"></div>
    <div class="ws-edge w"></div><div class="ws-edge e"></div>
    <div class="ws-dir w">西　·　稍早</div><div class="ws-dir e">稍后　·　东</div>
    <div class="ws-bar">
      <div class="ws-search"><span class="ws-k">寻</span><input type="text" aria-label="寻诗人、意象或事件" enterkeyhint="search" spellcheck="false" autocomplete="off" placeholder="一人 · 一象 · 一事　如 陆游、月、安史之乱"><div class="ws-sug"></div></div>
      <div class="ws-pill"></div>
    </div>
    <div class="ws-legend"></div>
    <div class="ws-load"><i></i></div>
    <div class="ws-cards"></div>`;
  const $ = <T extends HTMLElement = HTMLElement>(s: string) => host.querySelector<T>(s)!;
  const glCv = $<HTMLCanvasElement>('.ws-gl'), ov = $<HTMLCanvasElement>('.ws-ov'), hz = $<HTMLCanvasElement>('.ws-hz');
  const octx = ov.getContext('2d')!;
  const labelsEl = $('.ws-labels'), hoverEl = $('.ws-hover'), nameEl = $('.ws-name'), takeEl = $('.ws-take'), quoteEl = $('.ws-quote');
  const pill = $('.ws-pill'), search = $('.ws-search'), input = $<HTMLInputElement>('.ws-search input'), sug = $('.ws-sug'), legend = $('.ws-legend');
  const edgeW = $('.ws-edge.w'), edgeE = $('.ws-edge.e'), glowW = $('.ws-glow.w'), glowE = $('.ws-glow.e'), cardsEl = $('.ws-cards');

  let meta: Meta, st: Stars, authors: Author[] = [], R: SkyRenderer | null = null;
  const titles = { t: null as Titles | null };
  input.disabled = true;
  let loadFailed = false;
  const view: View = { cx: 0, vy: 0, z: 1, ...measure() };
  let paused = false, dirty = true, labelDirty = true, lastLabelAt = 0;
  let anim: { from: { cx: number; vy: number; z: number }; to: { cx: number; vy: number; z: number }; t0: number; dur: number } | null = null;
  let vel = 0, velY = 0;
  let filter: Filter | null = null, card: CardApi | null = null, sel = -1, hover = -1;
  let taken: { items: { id: number; el: HTMLElement; x: number; y: number; sx: number; sy: number }[]; t0: number; back: boolean; stages?: { x0: number; x1: number; n: string; sub?: string }[] } | null = null;
  let dimNow = 1, dimTo = 1;
  let spread: SpreadApi | null = null, listX: number | null = null;
  const defaultHint = input.placeholder;

  /* ── 时间刻度 ── */
  // 刻度带宽 16px，触控范围止于它的上沿，涵盖两侧弧线之上的星点。
  const inSky = (x: number, y: number) => x >= 0 && x < view.W && y >= 0 && y < arcY(view, x) - 8;
  const xOfYear = (yr: number) => { const f = yr - meta.y0, i = clamp(Math.floor(f), 0, meta.knots.length - 2); return meta.knots[i] + (meta.knots[i + 1] - meta.knots[i]) * (f - i); };
  const yearOfX = (x: number) => { const k = meta.knots; let lo = 0, hi = k.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (k[m] <= x) lo = m; else hi = m; } return meta.y0 + lo + (x - k[lo]) / Math.max(1e-9, k[hi] - k[lo]); };

  /* ── 空间格：悬停与点选用（不用射线） ── */
  const GC = .004; let gW = 0, gH = 0, gStart: Int32Array, gItems: Int32Array, xMin = 0;
  function buildGrid() {
    xMin = st.x[0] - .01; const xMax = st.x[st.n - 1] + .01;
    gW = Math.ceil((xMax - xMin) / GC) + 1; gH = Math.ceil(1 / GC) + 1;
    const cnt = new Int32Array(gW * gH + 1), cell = new Int32Array(st.n);
    for (let i = 0; i < st.n; i++) { const c = Math.floor((st.x[i] - xMin) / GC) * gH + Math.min(gH - 1, Math.floor(st.y[i] / GC)); cell[i] = c; cnt[c + 1]++; }
    for (let c = 0; c < gW * gH; c++) cnt[c + 1] += cnt[c];
    gStart = cnt.slice(); gItems = new Int32Array(st.n); const fill = cnt.slice();
    for (let i = 0; i < st.n; i++) gItems[fill[cell[i]]++] = i;
  }
  function query(x0: number, x1: number, y0: number, y1: number, fn: (i: number) => void) {
    const a = clamp(Math.floor((x0 - xMin) / GC), 0, gW - 1), b = clamp(Math.floor((x1 - xMin) / GC), 0, gW - 1);
    const c = clamp(Math.floor(y0 / GC), 0, gH - 1), d = clamp(Math.floor(y1 / GC), 0, gH - 1);
    for (let gx = a; gx <= b; gx++) { const base = gx * gH; for (let k = gStart[base + c]; k < gStart[base + d + 1]; k++) fn(gItems[k]); }
  }
  const pt = { x: 0, y: 0 };
  const thr = () => thrOf(view.z);
  /** 只在投影后的屏幕坐标中判定距离。n 只统计 10px 内的亮星，避免暗星触发推近。 */
  function nearest(sx: number, sy: number, fine = false) {
    const { phone } = view;
    if (phone && !inSky(sx, sy)) return { id: -1, zoom: false };
    const rad = phone ? 22 : 16, threshold = thr() - .05;
    const w = unproj(view, sx, sy), K = kOf(view), r = rad / K * 1.3;
    let best = -1, bd = phone ? Infinity : rad * rad, n = 0, direct = false;
    query(w.x - r, w.x + r, w.y - r * 1.6, w.y + r * 1.6, i => {
      const b = st.b[i] / 255, flag = filter && R ? R.flags[i] : 0;
      const bright = b >= threshold || flag === 1 || flag === 2 || (phone && flag === 3);
      if (!phone && !bright) return;
      proj(view, st.x[i], st.y[i], pt); const dx = pt.x - sx, dy = pt.y - sy, d = dx * dx + dy * dy;
      let score: number;
      if (phone) {
        if (!inSky(pt.x, pt.y)) return;
        // 着色器在阈值以下仍画出小星点。暗星的触控范围随放大逐渐增加，
        // 远景中则留小些，以免银河里的微光抢走亮星附近的点击。
        const radius = bright ? rad : Math.min(rad, 4 * view.z);
        if (d > radius * radius) return;
        // 放大后按距离选星。只有全景里的微光和筛选后变暗的背景才让位，按住滑选时取消让位。
        score = d;
        if (!fine && d > 4) {
          if (view.z === 1) score += bright ? (1 - b) * 36 : 64;
          if (filter && !flag) score += 36;
        }
      } else score = d - b * 40;  // 横屏沿用原来的亮星优先规则
      if (bright && d < 100) n++;
      if (score < bd) { bd = score; best = i; direct = d <= 4; }
    });
    // 全景下点在多颗亮星之间时先推近。按住滑选、点中星心或已放大就直接读诗。
    const zoom = n >= 3 && (phone ? !fine && view.z === 1 && !direct : view.z < ZMAX * .45);
    return { id: best, zoom };
  }

  /* ── 文字：题目、作者、年 ── */
  const rawTitle = (i: number) => titles.t?.get(i) ?? '';
  // 只题「句」的是残句：天上不标题目，悬停与诗笺写明
  const FRAG = /^(句|残句|断句|佚句|存目)([·\s].*)?$/;
  const isFrag = (i: number) => FRAG.test(rawTitle(i));
  const title = (i: number) => { const t = rawTitle(i); return /^句([·\s]|$)/.test(t) ? '句（残句）' + t.slice(1) : t; };
  const isDated = (i: number) => (st.meta[i] >> 2) <= 1;
  // 按范围估置的作品不显示一个具体年份（那是假精确）：按部类 / 书估置的给时代说法，按生平 / 总集次序估置的只说「作年不详」
  const eraText = (i: number) => { const n = meta.note4[String(i)]; return n ? n.split('，').slice(1, -1).join('，') : ''; };
  const yearText = (i: number) => { const b = st.meta[i] >> 2, y = st.year[i]; return b === 0 ? cn(y) : b === 1 || b === 5 ? '约' + cn(y) : b === 4 ? eraText(i) || '作年不详' : '作年不详'; };
  const authorName = (i: number) => authors[st.author[i]]?.[0] ?? '';
  let _doubt: Set<number> | null = null;
  const isDoubt = (i: number) => (_doubt ??= new Set(meta.doubt || [])).has(i);
  /** 悬停、题签上的作者：存疑者注明（单篇说明见 tools/notes.mjs） */
  const whoText = (i: number) => authorName(i) + (isDoubt(i) ? '（作者存疑）' : '');

  /* ── 尺寸 ── */
  function measure() {
    // 首次加载时脚本可能早于样式。文档流里三块 canvas 撑出的高度不是星空的高度。
    const positioned = getComputedStyle(host).position !== 'static';
    const W = (positioned && host.clientWidth) || innerWidth;
    const H = (positioned && host.clientHeight) || innerHeight;
    const phone = portrait(W, H);
    const safe = phone && positioned ? parseFloat(getComputedStyle($('.ws-dir')).bottom) || 0 : 0;
    return skyFrame(W, H, devicePixelRatio, phone, safe);
  }
  function sizeLayers() {
    input.placeholder = view.phone ? '诗人、意象、事件' : defaultHint;
    sizeCanvas(octx, view);
    drawHorizon(hz, view);
    R?.resize(view);
  }
  function resize() {
    const next = measure();
    // 样式到齐时即使视口尺寸没变，题签避让范围和画布字体也可能已经变了。
    dirty = labelDirty = true;
    if (next.W === view.W && next.H === view.H && next.dpr === view.dpr && next.safe === view.safe) return;
    const switched = view.phone !== next.phone;
    stopGesture(); setHover(-1);
    Object.assign(view, next);
    if (switched && filter) renderPill();
    clampView(view);
    sizeLayers();
  }
  function clampView(v: { cx: number; vy: number; z: number }) {
    v.z = clamp(v.z, 1, ZMAX); v.vy = clamp(v.vy, -.16 / Math.sqrt(v.z), 1 - 1 / v.z);
    if (st) { const half = view.W / 2 / (view.H * view.hy * v.z); v.cx = clamp(v.cx, st.x[0] - half * .6, st.x[st.n - 1] + half * .6); }
  }
  // CSS 生效或容器改变大小不一定触发 window.resize，像素比变化也未必改变容器。
  new ResizeObserver(resize).observe(host);
  addEventListener('resize', resize);
  addEventListener('pageshow', resize);

  /* ── 输入：拖动转天，滚轮缩放 ── */
  const exploring = () => host.classList.add('exploring');
  const pointOf = (e: MouseEvent) => localPoint(view, glCv.getBoundingClientRect(), e);
  let drag: { x: number; y: number; moved: number; id: number; star?: number } | null = null;
  const hist: [number, number, number][] = [];
  const touches = new Map<number, Point>();
  // 选星、圆镜与松手打开共用一个命中结果。只有进入滑选状态才更换目标。
  type Aim = Point & ReturnType<typeof nearest> & { started: number; visible: boolean; openAt: number };
  let aim: Aim | null = null;
  let preview: ReturnType<typeof createStarPreview> | null = null;
  function cancelAim() {
    if (!aim) return;
    aim = null; preview?.hide(); dirty = true;
  }
  function updateAim(t: number) {
    if (!aim) return;
    if (!aim.visible && (aim.openAt || t - aim.started >= (aim.zoom ? AIM_MS : PREVIEW_MS))) {
      aim.visible = true; dirty = true;
      // 即使首帧较慢，也先画出手指下的星点再读诗。
      if (aim.openAt) aim.openAt = t + REVEAL_MS;
    } else if (aim.openAt && t >= aim.openAt) {
      const id = aim.id;
      cancelAim(); openWork(id);
    }
  }
  function stopGesture() {
    cancelAim();
    drag = null; touches.clear(); hist.length = 0; host.classList.remove('grab');
  }
  // 抬手后的短暂停留可以被下一次操作、切换页面或退到后台打断。
  addEventListener('pointerdown', cancelAim, true);
  addEventListener('hashchange', cancelAim);
  addEventListener('blur', stopGesture);
  document.addEventListener('visibilitychange', stopGesture);
  host.addEventListener('pointerdown', e => {
    const target = e.target as HTMLElement;
    if (!st || paused || e.button !== 0 || target.closest('.ws-bar,.ws-card,.ws-edge,.ws-tk,.ws-legend,button')) return;
    if (view.phone && (spread || taken || card)) return;
    if (view.phone && document.activeElement === input) { input.blur(); return; }
    const p = pointOf(e);
    if (view.phone && e.pointerType === 'touch') {
      if (touches.size >= 2) return;
      touches.set(e.pointerId, p);
      if (touches.size === 2) {
        host.setPointerCapture(e.pointerId);
        drag = null; hist.length = 0; exploring(); setHover(-1);
        return;
      }
    }
    const label = view.phone && target.closest<HTMLElement>('.ws-lb.on');
    drag = { ...p, moved: 0, id: e.pointerId, star: label ? Number(label.dataset.star) : undefined };
    vel = velY = 0; anim = null; hist.length = 0;
    if (view.phone && !label) {
      const hit = nearest(p.x, p.y);
      if (hit.id >= 0) {
        aim = { ...p, ...hit, started: performance.now(), visible: false, openAt: 0 };
      }
    }
    host.setPointerCapture(e.pointerId); host.classList.add('grab');
  });
  host.addEventListener('pointermove', e => {
    if (!st || paused) return;
    const p = pointOf(e);
    if (touches.has(e.pointerId)) {
      const before = touches.size === 2 ? fingers(touches) : null;
      touches.set(e.pointerId, p);
      if (before) {
        const after = fingers(touches);
        // 反投影保留指间那颗星。穹顶有弧度，中心横移时高度也要一起校正。
        const anchor = unproj(view, before.x, before.y);
        view.z = clamp(view.z * after.distance / before.distance, 1, ZMAX);
        const next = unproj(view, after.x, after.y);
        view.cx += anchor.x - next.x; view.vy += anchor.y - next.y;
        clampView(view); dirty = labelDirty = true;
        return;
      }
    }
    if (drag && e.pointerId === drag.id) {
      const dx = p.x - drag.x, dy = p.y - drag.y;
      if (aim && performance.now() - aim.started >= AIM_MS) {
        if (Math.hypot(p.x - aim.x, p.y - aim.y) >= 1.5) {
          Object.assign(aim, p, nearest(p.x, p.y, true));
          if (aim.id < 0) preview?.hide();
          dirty = true;
        }
        return;
      }
      // 手指未离开轻触范围前，保持星图与按下位置不动，避免累计抖动变成拖动。
      if (view.phone && !drag.moved && Math.hypot(dx, dy) <= TAP_SLOP) return;
      cancelAim();
      drag.moved += Math.abs(dx) + Math.abs(dy);
      if (drag.moved > 4) exploring();
      const K = kOf(view); view.cx -= dx / K; view.vy += dy / K; clampView(view);
      drag.x = p.x; drag.y = p.y; hist.push([performance.now(), dx, dy]); if (hist.length > 6) hist.shift();
      dirty = labelDirty = true; setHover(-1); return;
    }
    if (taken || view.phone) return;
    setHover(nearest(p.x, p.y).id);
  });
  const endDrag = (e: PointerEvent) => {
    if (touches.delete(e.pointerId) && touches.size === 1) {
      const [[id, point]] = touches;
      // 只剩一指时可以继续平移，松开时不选星。
      drag = { ...point, id, moved: TAP_SLOP + 1 }; hist.length = 0;
      return;
    }
    if (!drag || e.pointerId !== drag.id) return;
    host.classList.remove('grab');
    const was = drag; drag = null;
    if (e.type !== 'pointerup') { cancelAim(); return; }
    const p = pointOf(e);
    if (view.phone && !was.moved) {
      const last = aim ?? was;
      if (Math.hypot(p.x - last.x, p.y - last.y) > TAP_SLOP) { cancelAim(); return; }
      if (was.star != null) { openWork(was.star); return; }
      if (!aim || aim.id < 0) { cancelAim(); return; }
      if (aim.zoom && !aim.visible) { cancelAim(); zoomCluster(was.x, was.y); return; }
      aim.openAt = performance.now() + REVEAL_MS;
      if (!meta.curated[aim.id]) void loadText(aim.id, meta.shard).catch(() => {});
      return;
    }
    const now = performance.now(), recent = hist.filter(h => now - h[0] < 90);
    if (recent.length && was.moved > 4) { const K = kOf(view), dt = Math.max(16, now - recent[0][0]); vel = -recent.reduce((a, h) => a + h[1], 0) / K / dt * 16.7; velY = recent.reduce((a, h) => a + h[2], 0) / K / dt * 16.7; }
    if (was.moved <= 4) click(p.x, p.y);
  };
  host.addEventListener('pointerup', endDrag); host.addEventListener('pointercancel', endDrag);
  host.addEventListener('lostpointercapture', endDrag);
  cardsEl.addEventListener('click', e => { if (view.phone && e.target === cardsEl) closeCard(); });
  host.addEventListener('pointerleave', () => { if (!drag) setHover(-1); });
  host.addEventListener('wheel', e => {
    if (!st || (e.target as HTMLElement).closest('.ws-card,.ws-sug')) return;
    e.preventDefault(); anim = null; cancelAim();
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY, dx = e.deltaMode === 1 ? e.deltaX * 16 : e.deltaX;
    if (!e.ctrlKey && Math.abs(dx) > Math.abs(dy) * 1.2) { exploring(); view.cx += dx / kOf(view); clampView(view); dirty = labelDirty = true; return; }
    const p = pointOf(e);
    zoomAt(p.x, p.y, Math.exp(-dy * (e.ctrlKey ? .012 : .0022)));
  }, { passive: false });
  // Safari 触控板捏合
  let gz = 1;
  host.addEventListener('gesturestart', (e: any) => { e.preventDefault(); gz = 1; });
  host.addEventListener('gesturechange', (e: any) => {
    e.preventDefault();
    const p = e.clientX == null ? { x: view.W / 2, y: view.H / 2 } : pointOf(e);
    if (!touches.size) zoomAt(p.x, p.y, e.scale / gz);
    gz = e.scale;
  });
  function zoomAt(sx: number, sy: number, f: number) {
    cancelAim();
    const w = unproj(view, sx, sy), z2 = clamp(view.z * f, 1, ZMAX);
    if (z2 === view.z) return;
    exploring();
    view.z = z2; const K = kOf(view);
    view.cx = w.x - (sx - view.W / 2) / K;
    view.vy = w.y - (view.H * view.hy + arcOffset(view, sx) - sy) / K;
    clampView(view); dirty = labelDirty = true;
  }
  addEventListener('keydown', e => {
    cancelAim();
    if (!st || loadFailed) return;
    if (paused || (e.target as HTMLElement)?.tagName === 'INPUT') { if (e.key === 'Escape' && document.activeElement === input) { input.blur(); sug.classList.remove('on'); } return; }
    if (e.key === 'Escape') { if (card) closeCard(); else if (spread) closeSpread(); else if (taken) putBack(); else if (filter) clearFilter(); return; }
    if (spread?.portrait) return;
    const step = 120 / kOf(view);
    if (e.key === 'ArrowLeft') flyTo({ cx: view.cx - step * 2 }, 500); else if (e.key === 'ArrowRight') flyTo({ cx: view.cx + step * 2 }, 500);
    else if (e.key === '+' || e.key === '=') zoomAt(view.W / 2, view.H / 2, 1.6); else if (e.key === '-') zoomAt(view.W / 2, view.H / 2, 1 / 1.6);
  });
  function flyTo(to: Partial<{ cx: number; vy: number; z: number }>, dur = 1100) {
    cancelAim();
    exploring();
    const t = { cx: to.cx ?? view.cx, vy: to.vy ?? view.vy, z: to.z ?? view.z }; clampView(t);
    anim = { from: { cx: view.cx, vy: view.vy, z: view.z }, to: t, t0: performance.now(), dur }; vel = velY = 0;
  }

  /* ── 点选 ── */
  function click(sx: number, sy: number) {
    if (taken) return;
    const h = nearest(sx, sy);
    if (h.id < 0) { if (card) closeCard(); return; }
    if (h.zoom) zoomCluster(sx, sy); else openWork(h.id);
  }
  function zoomCluster(sx: number, sy: number) {
    const w = unproj(view, sx, sy), z = Math.min(ZMAX, view.z * 3);
    const K = view.H * view.hy * z;
    // 推近后落点向画面中央收一半，竖屏按落点处的弧高对齐。
    const endX = view.phone ? view.W / 4 + sx / 2 : sx;
    flyTo({ z, cx: w.x - (sx - view.W / 2) / K * .5, vy: w.y - (view.H * view.hy + arcOffset(view, endX, z) - sy) / K }, 900);
  }
  function openWork(id: number) {
    const page = meta.curated[String(id)];
    if (page) { opts.openPoem(page); return; }
    opts.route('#/w/' + id);
  }
  async function showCard(id: number) {
    if (!Number.isSafeInteger(id) || id < 0 || (st && id >= st.n)) { closeCard(); return; }
    const tok = ++cardTok;
    // 分享直达时，星表、作者与题名分批抵达。等到这一首的题名可用才制作诗笺。
    if (!st || !titles.t || (titles.t.get(id) == null && !titles.t.ready)) { pendingCard = id; return; }
    pendingCard = -1;
    if (card) { card.close(); card = null; }
    sel = id; dirty = true;
    const fromList = spread ? (listX ?? view.W * .25) : null; listX = null;
    // 不在视野里时先转过去（从展开的列表里点开时不转）
    proj(view, st.x[id], st.y[id], pt);
    const outside = view.phone ? !inSky(pt.x, pt.y) : pt.x < view.W * .08 || pt.x > view.W * .92 || pt.y < 40 || pt.y > view.arcTop;
    if (fromList == null && outside) {
      const z = Math.max(view.z, 2.2), K = view.H * view.hy * z;
      flyTo({ z, cx: st.x[id] + (view.W * .22) / K, vy: st.y[id] - .55 / z }, 900);
      await new Promise(r => setTimeout(r, 950));
      if (tok !== cardTok || sel !== id) return;
    }
    proj(view, st.x[id], st.y[id], pt);
    const [txt, src] = await loadText(id, meta.shard).catch(() => ['（正文未能载入）', '']);
    if (tok !== cardTok) return;
    const a = authors[st.author[id]], bi = st.meta[id] >> 2;
    const n4 = meta.note4[String(id)];
    const basisNote = bi === 0 ? `作于${cn(st.year[id])}年（通行说法）。` : bi === 1 ? `约作于${cn(st.year[id])}年，系年有异说。` : bi === 2 ? `据作者生平估置${a?.[3] ? '（' + a[0] + ' ' + a[3] + '）' : ''}，星位约在${cn(Math.round(st.year[id] / 10) * 10)}年前后，不是确切的写作年份。` : bi === 3 ? `作者生卒不详，按${meta.corpus[st.corpus[id]]}的编次在前后有年可考的作者之间估置，约在${cn(Math.round(st.year[id] / 10) * 10)}年前后。` : bi === 5 ? `${a?.[0] || ''}的集子按写作先后编次，据它在集中的次序、以前后有系年的作品为锚点估置，约在${cn(st.year[id])}年，只是大约。` : n4 ? `${n4}。` : `按所属部类（${a?.[0] || ''}）估置，只是大致的时代。`;
    const xw = meta.xiangWords.filter(w => w.length === 1 && '月柳雁梅菊雪霜雨风花酒山江舟楼云烟鹤竹松泪梦灯'.includes(w) && hasXiang(txt, w)).slice(0, 3);
    card = openCard(cardsEl, {
      id, title: title(id) || '（无题）', author: a?.[0] || '佚名', dates: a?.[3] || '',
      yearText: bi <= 1 ? '系年　' + (bi === 1 ? '约' : '') + cn(st.year[id]) : bi === 5 ? '星位约在　约' + cn(st.year[id]) : bi === 4 && eraText(id) ? '时代　' + eraText(id) : '作年不详',
      basis: meta.basis[bi], footBasis: ['通行说法', '系年有异说', '据作者生平估置', '据总集次序估置', n4 ? '据所属书 / 部类估置' : '据所属部类估置', '据集中次序估置'][bi], prose: (st.meta[id] & 3) === 2, basisNote, src, via: meta.textVia?.[st.corpus[id]] || '据 chinese-poetry 整理本转为简体', notes: meta.workNotes?.[String(id)] || [], doubt: isDoubt(id), text: txt, events: eventsOf(id), xiang: xw, side: (fromList ?? pt.x) > view.W * .5 ? 'left' : 'right', selfAuthor: true, page: meta.curated[String(id)],
    }, { filter: (k, v) => { closeCard(); applyFilter(k, v); }, close: () => closeCard(), page: () => { const pg = meta.curated[String(id)]; if (pg) opts.openPoem(pg); } });
    host.classList.add('carding'); dirty = true;
    if (fromList != null) sel = -1;
  }
  let pendingCard = -1, cardTok = 0;
  function dismissCard() {
    pendingCard = -1; ++cardTok;
    if (card) { card.close(); card = null; }
    sel = -1; host.classList.remove('carding'); dirty = true;
  }
  function closeCard() {
    dismissCard();
    if (location.hash.startsWith('#/w/')) opts.route('#/');
  }
  let _evSets: Set<number>[] | null = null;
  const eventsOf = (i: number) => { _evSets ??= meta.events.map(e => new Set([...e.self, ...e.echoDated])); return meta.events.filter((_, k) => _evSets![k].has(i)).map(e => e.name); };

  /* ── 悬停 ── */
  function setHover(id: number) {
    if (id === hover) return; hover = id; dirty = true;
    if (id < 0 || !title(id)) { hoverEl.classList.remove('on'); host.classList.remove('pointing'); return; }
    hoverEl.innerHTML = `<b>${esc(title(id))}</b><small>${esc(whoText(id))}　·　${yearText(id)}</small>`;
    hoverEl.classList.add('on'); host.classList.add('pointing');
  }

  /* ── 标签：只给最亮的几颗，推近才多 ── */
  let bright: Int32Array = new Int32Array(0);
  const pool = new Map<number, HTMLElement>();
  type PhoneLabel = { dx: number; width: number };
  let phoneLabels = new Map<number, PhoneLabel>(), labelTop = 0;
  const fading = new Map<HTMLElement, { i: number; layout: PhoneLabel }>();
  const labelByline = (i: number) => view.phone && !isDated(i) ? whoText(i)
    : whoText(i) + (view.phone ? ' · ' : '　·　') + yearText(i);
  function chooseLabels() {
    const { phone, arcTop } = view;
    labelDirty = false; lastLabelAt = performance.now();
    const want = taken ? 0 : phone ? (view.H < 660 ? 3 : 4) + (view.z > 5 ? 2 : 0)
      : Math.round(4 + 6 * clamp(Math.log(view.z) / Math.log(ZMAX), 0, 1)) + (filter ? 2 : 0);
    const previous = phoneLabels;
    phoneLabels = new Map();
    const placed: [number, number, number, number][] = [];
    const chosen: number[] = [], series = new Set<string>();
    const top = phone ? (filter ? legend : search).getBoundingClientRect().bottom + 14 : 0;
    labelTop = top;
    const stars = phone && filter ? filter.cons.map(i => {
      proj(view, st.x[i], st.y[i], pt);
      return { x: pt.x, y: pt.y };
    }) : [];
    const ok = (x: number, y: number, w: number, h: number) => {
      if (phone) {
        if (x < 12 || x + w > view.W - 12 || y < top || y + h > arcTop - 22) return false;
        if (stars.some(p => p.x > x - 10 && p.x < x + w + 10 && p.y > y - 9 && p.y < y + h + 9)) return false;
      } else if (x < 40 || x + w > view.W - 30 || y < 90 || y + h > view.H * .78 || (y < 215 && (x < view.W * .5 || x + w > view.W - 420))) return false;
      if (Math.abs(x + w / 2 - view.W / 2) < w / 2 + (phone ? 9 : 14)) return false;  // 子午线
      for (const r of placed) if (x < r[0] + r[2] + 18 && x + w + 18 > r[0] && y < r[1] + r[3] + 12 && y + h + 12 > r[1]) return false;
      return true;
    };
    const tryAdd = (i: number) => {
      if (chosen.length >= want || i === sel) return;
      const t = title(i); if (!t || isFrag(i)) return;
      const ser = st.author[i] + '|' + t.split('·')[0]; if (series.has(ser)) return; // 组诗（某某·其一、其二……）只标一首
      proj(view, st.x[i], st.y[i], pt);
      if (phone) {
        if (pt.x < 8 || pt.x > view.W - 8 || pt.y < top || pt.y > arcTop - 22) return;
        // 年份、作者有时比篇名长。星在屏边时，题签可改写在左侧。
        const w = Math.min(view.W / 2 - 29, Math.max(46, [...t].length * 18.6, [...labelByline(i)].length * 12.3) + 3);
        const sides = (previous.get(i)?.dx ?? 0) < 0 ? [-14 - w, 14] : [14, -14 - w];
        const y = pt.y - 15, dx = sides.find(off => ok(pt.x + off, y, w, 44));
        if (dx == null) return;
        phoneLabels.set(i, {dx, width:w});
        placed.push([pt.x + dx, y, w, 44]); chosen.push(i); series.add(ser); return;
      }
      const w = Math.min(15, [...t].length) * 16.5 + 14, x = pt.x + 9, y = pt.y - 12;
      if (!ok(x, y, w, 38)) return; placed.push([x, y, w, 38]); chosen.push(i); series.add(ser);
    };
    const visW = view.W / 2 / kOf(view);
    const th = thr();
    if (filter) {
      // 筛选时先给星官与本身中最亮的
      // 人物星官里为铺满而取的节点（如「出县」「有感」）不标名，悬停才显示；只标名篇。一首名篇都没有的人，标他最亮的几首
      const famous = (i: number) => isFamous(st.b[i]);
      const hasFamous = filter.cons.some(famous);
      const quiet = new Set(filter.kind === 'ren' ? filter.cons.filter(i => hasFamous ? !famous(i) : false) : []);
      filter.cons.filter(i => !quiet.has(i)).sort((a, b) => st.b[b] - st.b[a]).slice(0, hasFamous || filter.kind !== 'ren' ? 99 : 3).forEach(tryAdd);
      const l = filter.kind === 'shi' ? [...filter.self, ...filter.rel] : filter.self;
      const vis = Array.from(l).filter(i => !quiet.has(i) && Math.abs(st.x[i] - view.cx) < visW).sort((a, b) => st.b[b] - st.b[a]);
      for (const i of vis.slice(0, 200)) tryAdd(i);
    } else if (view.z < 5) {
      for (let k = 0; k < bright.length && chosen.length < want; k++) { const i = bright[k]; if (Math.abs(st.x[i] - view.cx) < visW && st.b[i] / 255 >= th) tryAdd(i); }
    } else {
      const tl = unproj(view, 0, 0), br = unproj(view, view.W, view.H);
      const cand: number[] = []; query(tl.x, br.x, br.y - .05, tl.y, i => { if (st.b[i] / 255 >= th + .08) cand.push(i); });
      cand.sort((a, b) => st.b[b] - st.b[a]); for (const i of cand.slice(0, 400)) tryAdd(i);
    }
    const keep = new Set(chosen);
    for (const [i, el] of pool) {
      const old = previous.get(i);
      if (keep.has(i) && !(phone && old && old.dx !== phoneLabels.get(i)?.dx)) continue;
      el.classList.remove('on'); pool.delete(i);
      // 窄屏换边时让旧题签随原星淡出，否则拖动中会留下悬停的字影。
      if (phone && old) fading.set(el, {i, layout:old});
      setTimeout(() => { fading.delete(el); el.remove(); }, phone ? 160 : 600);
    }
    for (const i of chosen) {
      let el = pool.get(i);
      if (!el) {
        el = document.createElement('div'); el.className = 'ws-lb' + (isFamous(st.b[i]) ? ' hi' : '');
        el.dataset.star = String(i);
        el.innerHTML = `<b>${esc(title(i))}</b><small></small>`;
        const label = labelsEl.appendChild(el); pool.set(i, label);
        requestAnimationFrame(() => { if (pool.get(i) === label) label.classList.add('on'); });
      }
      const layout = phoneLabels.get(i);
      el.style.width = layout ? layout.width + 'px' : '';
      el.classList.toggle('before', !!layout && layout.dx < 0);
      const byline = el.querySelector('small')!, text = labelByline(i);
      if (byline.textContent !== text) byline.textContent = text;
    }
    placeName(placed);
    placeLabels();
  }
  /** 相关作品按目标星分组：视野内的（屏幕坐标）与视野外的（汇成一股） */
  function relGroups() {
    const groups = new Map<number, { j: number; nx: number; ny: number; on: [number, number, number][]; offX: number; offY: number; off: number }>();
    if (!filter?.relNode) return groups;
    const rel = filter.rel, rn = filter.relNode, M = 30, W = view.W, H = view.H;
    for (let k = 0; k < rel.length; k++) {
      const i = rel[k], j = rn[k]; let g = groups.get(j);
      if (!g) { proj(view, st.x[j], st.y[j], pt); g = { j, nx: pt.x, ny: pt.y, on: [], offX: 0, offY: 0, off: 0 }; groups.set(j, g); }
      proj(view, st.x[i], st.y[i], pt);
      if (pt.x > -M && pt.x < W + M && pt.y > -M && pt.y < H * .86) g.on.push([pt.x, pt.y, k]); else { g.offX += clamp(pt.x, -20, W + 20); g.offY += clamp(pt.y, 60, H * .8); g.off++; }
    }
    return groups;
  }
  // 人名竖写：在星官四周找一处不压标签、不压连线与节点的地方
  let nameOff: { i: number; dx: number; dy: number } | null = null;
  function placeName(placed: [number, number, number, number][]) {
    nameOff = null;
    if (!filter || filter.kind !== 'ren' || !filter.cons.length || taken) return;
    if (!filter.cons.some(i => { proj(view, st.x[i], st.y[i], pt); return pt.x > 0 && pt.x < view.W && pt.y > 0 && pt.y < view.H * .86; })) return;   // 星官整个在视野外
    const n = [...filter.key].length, w = 36, h = n * 40 - 10;
    const P = filter.cons.map(i => { proj(view, st.x[i], st.y[i], pt); return { i, x: pt.x, y: pt.y }; });
    const segs = (filter.edges || []).map(([a, b]) => { proj(view, st.x[a], st.y[a], pt); const ax = pt.x, ay = pt.y; proj(view, st.x[b], st.y[b], pt); return [ax, ay, pt.x, pt.y]; });
    const relPts: [number, number][] = [];
    for (const g of relGroups().values()) for (const [x, y] of g.on.slice(0, 200)) { segs.push([g.nx, g.ny, x, y]); relPts.push([x, y]); }   // 相关的连线与星也要避开
    const yMin = view.phone ? 168 : 210, yMax = (view.phone ? view.arcTop - 22 : view.H * .78) - h;
    const hitsRect = (x: number, y: number) => {
      let bad = 0; const m = 10;
      for (const r of placed) if (x - m < r[0] + r[2] && x + w + m > r[0] && y - m < r[1] + r[3] && y + h + m > r[1]) bad += 3;
      for (const q of P) if (q.x > x - m && q.x < x + w + m && q.y > y - m && q.y < y + h + m) bad += 2;
      for (const [qx, qy] of relPts) if (qx > x - m && qx < x + w + m && qy > y - m && qy < y + h + m) bad += 2;
      for (const [ax, ay, bx, by] of segs) { const L = Math.hypot(bx - ax, by - ay), k = Math.max(2, Math.ceil(L / 8)); for (let t = 0; t <= k; t++) { const sx = ax + (bx - ax) * t / k, sy = ay + (by - ay) * t / k; if (sx > x - 6 && sx < x + w + 6 && sy > y - 6 && sy < y + h + 6) { bad += 1; break; } } }
      if (Math.abs(x + w / 2 - view.W / 2) < w / 2 + 10) bad += 1;  // 子午线
      return bad;
    };
    // 候选：每个节点的四周（先看右侧、近期的节点），再加星官外框四周
    const cand: [number, number, number][] = [];
    const order = P.slice().reverse();
    for (const q of order) for (const [dx, dy] of [[30, -h / 2], [30, -h - 20], [-30 - w, -h / 2], [-30 - w, -h - 20], [30, 20], [-30 - w, 20], [-w / 2, -h - 40], [-w / 2, 40]]) cand.push([q.x + dx, q.y + dy, q.i]);
    const xs = P.map(q => q.x), ys = P.map(q => q.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    for (const fx of [1, .75, .5, .25, 0]) for (const yy of [y0 - h - 30, y1 + 30, (y0 + y1) / 2 - h / 2]) cand.push([x0 + (x1 - x0) * fx, yy, order[0].i]);
    cand.push([x1 + 40, (y0 + y1) / 2 - h / 2, order[0].i], [x0 - 40 - w, (y0 + y1) / 2 - h / 2, order[0].i]);
    let best: [number, number, number] | null = null, bestBad = 1e9;
    for (const [x, y, i] of cand) {
      if (x < 40 || x + w > view.W - 30 || y < yMin || y > yMax) continue;
      if (!view.phone && y < 215 && (x < view.W * .5 || x + w > view.W - 420)) continue;
      const bad = hitsRect(x, y); if (bad < bestBad) { bestBad = bad; best = [x, y, i]; if (!bad) break; }
    }
    if (view.phone && (!best || bestBad >= 3)) return;
    if (!best) { const q = order[0]; best = [clamp(q.x + 30, 40, view.W - 80), clamp(q.y - h / 2, yMin, Math.max(yMin, yMax)), q.i]; }
    proj(view, st.x[best[2]], st.y[best[2]], pt); nameOff = { i: best[2], dx: best[0] - pt.x, dy: best[1] - pt.y };
  }
  function placeLabel(i: number, el: HTMLElement, label?: PhoneLabel) {
    proj(view, st.x[i], st.y[i], pt);
    const x = pt.x + (label?.dx ?? 9), y = pt.y - (label ? 15 : 12);
    el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    el.classList.toggle('outside', !!label && (pt.x < 5 || pt.x > view.W - 5 || x < 8 ||
      x + label.width > view.W - 8 || y < labelTop - 4 || y + 44 > view.arcTop - 14));
  }
  function placeLabels() {
    for (const [i, el] of pool) placeLabel(i, el, phoneLabels.get(i));
    for (const [el, { i, layout }] of fading) placeLabel(i, el, layout);
    if (hover >= 0) { proj(view, st.x[hover], st.y[hover], pt); hoverEl.style.transform = `translate(${(pt.x + 11).toFixed(1)}px,${(pt.y - 13).toFixed(1)}px)`; }
    if (nameOff && filter?.kind === 'ren' && !taken) {
      proj(view, st.x[nameOff.i], st.y[nameOff.i], pt); const x = pt.x + nameOff.dx, y = pt.y + nameOff.dy;
      nameEl.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
      // 星官不在视野里（或名字会落到界面外）时不写名字
      nameEl.style.visibility = x > 30 && x < view.W - 70 && y > (view.phone ? 160 : 200) && y < view.H * .82 ? '' : 'hidden';
    } else nameEl.style.visibility = 'hidden';
  }

  /* ── 叠加层：子午线、刻度弧、朝代名、星官连线、选中、拿出来的牵线 ── */
  let waitingFonts = false;
  function drawOverlay() {
    const { phone, arcTop } = view;
    const c = octx, W = view.W, H = view.H; c.clearRect(0, 0, W, H);
    const K = kOf(view), cyear = yearOfX(view.cx);
    // 朝代名：像星座名一样随天空移过
    if (view.z < 4.5) {
      const a = .16 * clamp((4.5 - view.z) / 2.5, 0, 1) * dimNow;
      c.font = `${Math.round(20 + 4 / view.z)}px PoemKai, PoemSong, serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
      let lastR = -1e9;
      for (const [y0, y1, n] of meta.eras) {
        const x = (xOfYear(y0) + xOfYear(Math.min(y1, 1650))) / 2; proj(view, x, .5, pt);
        const half = n.length * 17 + 10, wpx = (xOfYear(Math.min(y1, 1650)) - xOfYear(y0)) * K;
        if (pt.x < -100 || pt.x > W + 100 || pt.x - half < lastR + 30 || wpx < half * 1.2) continue; lastR = pt.x + half; c.fillStyle = `rgba(222,212,186,${a})`;
        [...n].forEach((ch, k, arr) => c.fillText(ch, pt.x + (k - (arr.length - 1) / 2) * 34, pt.y));
      }
    }
    // 刻度弧（拿出来时让开）
    if (taken) c.globalAlpha = 1 - (taken.back ? 1 - clamp((performance.now() - taken.t0) / 1500, 0, 1) : clamp((performance.now() - taken.t0) / 800, 0, 1)) * .85;
    const span = W * .46;
    c.lineWidth = 16; c.strokeStyle = 'rgba(120,135,160,.045)'; c.beginPath();
    for (let sx = W / 2 - span; sx <= W / 2 + span; sx += 8) { sx === W / 2 - span ? c.moveTo(sx, arcY(view, sx)) : c.lineTo(sx, arcY(view, sx)); } c.stroke();
    c.lineWidth = 1; c.strokeStyle = 'rgba(180,190,205,.12)'; c.beginPath();
    for (let sx = W / 2 - span; sx <= W / 2 + span; sx += 8) { sx === W / 2 - span ? c.moveTo(sx, arcY(view, sx) - 8) : c.lineTo(sx, arcY(view, sx) - 8); } c.stroke();
    const pxPerYear = (xOfYear(cyear + 5) - xOfYear(cyear - 5)) / 10 * K;
    const steps = [1, 2, 5, 10, 20, 50, 100, 200, 500];
    const lab = steps.find(s => s * pxPerYear >= 92) ?? 500, minor = steps.find(s => s * pxPerYear >= 14) ?? lab;
    const y0 = Math.floor(yearOfX(view.cx - (span + 40) / K) / minor) * minor, y1 = yearOfX(view.cx + (span + 40) / K);
    c.font = '11px PoemSong, serif'; c.textAlign = 'center'; c.textBaseline = 'top';
    let lastLab = -1e9, lastTick = -1e9;
    for (let y = y0; y <= y1; y += minor) {
      if (y === 0) continue;
      const sx = W / 2 + (xOfYear(y) - view.cx) * K; if (Math.abs(sx - W / 2) > span) continue;
      if (sx - lastTick < 5) continue; lastTick = sx;
      const ay = arcY(view, sx), edge = 1 - Math.pow(Math.abs(sx - W / 2) / span, 4), major = y % lab === 0;
      c.strokeStyle = `rgba(200,205,215,${(major ? .32 : .13) * edge})`; c.beginPath(); c.moveTo(sx, ay - 8 - (major ? 6 : 3)); c.lineTo(sx, ay - 8 + (major ? 6 : 3)); c.stroke();
      if (major && (!phone || Math.abs(sx - W / 2) < span * .77) && Math.abs(sx - W / 2) > 80 && sx - lastLab > 64) { lastLab = sx; c.fillStyle = `rgba(206,198,178,${.5 * edge})`; c.fillText(cn(y), sx, ay + 2); }
    }
    // 子午线与「此刻」
    const mTop = 0, mBot = arcTop - 10;
    const g = c.createLinearGradient(0, mTop, 0, mBot); g.addColorStop(0, ZHU + '0)'); g.addColorStop(.25, ZHU + '.22)'); g.addColorStop(1, ZHU + '.55)');
    c.strokeStyle = g; c.lineWidth = 1; c.beginPath(); c.moveTo(W / 2 + .5, mTop); c.lineTo(W / 2 + .5, mBot); c.stroke();
    c.font = '14px PoemSong, serif'; c.textAlign = 'center'; c.fillStyle = ZHU + '.92)'; c.textBaseline = 'top';
    const yr = Math.round(cyear); c.fillText(`此刻　${[...cn(yr)].join(' ')}`, W / 2, arcTop + 2);
    c.globalAlpha = 1;
    // 画布不会像 DOM 一样自动换字形。在实际绘字后等这一批字体就绪，再重画一次。
    if (!waitingFonts && document.fonts.status === 'loading') {
      waitingFonts = true;
      void document.fonts.ready.then(() => { waitingFonts = false; dirty = labelDirty = true; });
    }

    // 星官：主干与小枝（仿古星图：直线，星处留一小圈）。先一道宽而淡的柔光，再一道实线，在密星里也看得清
    if (filter?.edges?.length && !spread) {
      const fade = taken ? .3 : 1, hair = 1 / Math.max(1, devicePixelRatio);
      c.lineCap = 'round';
      for (let pass = 0; pass < 2; pass++) for (const [i, j, spine] of filter.edges) {
        proj(view, st.x[i], st.y[i], pt); const ax = pt.x, ay = pt.y; proj(view, st.x[j], st.y[j], pt);
        const dx = pt.x - ax, dy = pt.y - ay, L = Math.hypot(dx, dy); if (L < 1) continue;
        const r0 = 8 / L, r1 = 1 - 8 / L; if (r1 <= r0) continue;
        if (pass === 0) { c.strokeStyle = `rgba(255,226,170,${(spine ? .1 : .07) * fade})`; c.lineWidth = spine ? 8 : 6; }
        else { c.strokeStyle = `rgba(246,232,200,${(spine ? .8 : .6) * fade})`; c.lineWidth = (spine ? 2.2 : 1.6) + hair * .5; }
        c.beginPath(); c.moveTo(ax + dx * r0, ay + dy * r0); c.lineTo(ax + dx * r1, ay + dy * r1); c.stroke();
      }
      // 星官节点：一圈稍重的细环
      c.lineWidth = 1.3; c.strokeStyle = `rgba(246,232,200,${.6 * fade})`;
      for (const i of filter.cons) { proj(view, st.x[i], st.y[i], pt); if (pt.x < -20 || pt.x > W + 20 || pt.y < -20 || pt.y > H) continue; c.beginPath(); c.arc(pt.x, pt.y, 6.5, 0, 7); c.stroke(); }
      c.lineCap = 'butt';
    }
    // 相关：银色虚线，缓缓流动，连回星官上最近的一颗。同一颗、同一方向的先汇成一股，再分到各颗（免得成扇）；视野外的只画一股伸向地平线。
    // 远的淡（长度渐隐）、多的淡（拥挤渐隐）；外观只由下面 REL 一组常数决定（即第二轮的原样）。相关的星本身的银色闪烁在 render.ts，不在这里
    if (filter?.kind === 'ren' && filter.rel.length && filter.relNode && !taken && !spread) {
      const REL = {
        color: '198,214,248',      // 银
        dash: [3, 6], flow: 9,     // 虚线（px）与流动速度（px/秒）
        width: .8,                 // 分支线宽
        alpha: .36,                // 分支不透明度上限（再乘长度、拥挤、呼吸）
        farLen: 1.4, farMin: .35,  // 长度渐隐：far = clamp(1.2 − L / (屏宽 × farLen), farMin, 1)
        crowdN: 6,                 // 拥挤渐隐：crowd = min(1, √(crowdN / 分支数))
        pulse: .3,                 // 呼吸幅度
        hub: .42,                  // 汇合点在「目标星 → 各星重心」上的位置
        trunkW: 1.3, trunkA: .5,   // 汇成的一股
        offW: 1.1, offA: .3,       // 伸向视野外（地平线）的一股
        margin: 30,
      };
      const t = performance.now() / 1000, rel = filter.rel, rn = filter.relNode, M = REL.margin;
      const SIL = (al: number) => `rgba(${REL.color},${al})`;
      const groups = new Map<string, { j: number; on: [number, number, number][]; offX: number; offY: number; off: number }>();
      for (let k = 0; k < rel.length; k++) {
        const i = rel[k], j = rn[k]; proj(view, st.x[j], st.y[j], pt); const nx = pt.x; proj(view, st.x[i], st.y[i], pt);
        const key = j + (pt.x < nx ? 'w' : 'e'); let g = groups.get(key); if (!g) { g = { j, on: [], offX: 0, offY: 0, off: 0 }; groups.set(key, g); }
        if (pt.x > -M && pt.x < W + M && pt.y > -M && pt.y < H * .86) g.on.push([pt.x, pt.y, k]); else { g.offX += clamp(pt.x, -20, W + 20); g.offY += clamp(pt.y, 60, H * .8); g.off++; }
      }
      c.setLineDash(REL.dash); c.lineDashOffset = -t * REL.flow; c.lineCap = 'butt';
      for (const g of groups.values()) {
        proj(view, st.x[g.j], st.y[g.j], pt); const nx = pt.x, ny = pt.y;
        let cx = 0, cy = 0, n = 0; for (const [x, y] of g.on) { cx += x; cy += y; n++; }
        if (g.off) { cx += g.offX / g.off * Math.min(3, g.off); cy += g.offY / g.off * Math.min(3, g.off); n += Math.min(3, g.off); }
        if (!n) continue; cx /= n; cy /= n;
        const many = g.on.length + g.off > 2, hx = many ? nx + (cx - nx) * REL.hub : nx, hy = many ? ny + (cy - ny) * REL.hub : ny;
        if (many) { c.strokeStyle = SIL(REL.trunkA * (.8 + .2 * Math.sin(t * 1.3 + g.j))); c.lineWidth = REL.trunkW; c.beginPath(); c.moveTo(nx, ny); c.lineTo(hx, hy); c.stroke(); }
        c.lineWidth = REL.width; const crowd = Math.min(1, Math.sqrt(REL.crowdN / Math.max(1, g.on.length)));
        for (const [x, y, k] of g.on) {
          const L = Math.hypot(x - hx, y - hy), far = clamp(1.2 - L / (W * REL.farLen), REL.farMin, 1), pulse = 1 - REL.pulse + REL.pulse * Math.sin(t * 1.6 + k * 1.7);
          c.strokeStyle = SIL(REL.alpha * far * pulse * crowd); c.beginPath(); c.moveTo(hx, hy); c.lineTo(x, y); c.stroke();
        }
        if (g.off) { const ex = g.offX / g.off, ey = g.offY / g.off; c.strokeStyle = SIL(REL.offA + .1 * Math.sin(t * 1.2 + g.j)); c.lineWidth = REL.offW; c.beginPath(); c.moveTo(hx, hy); c.quadraticCurveTo(hx + (ex - hx) * .5, hy, ex, ey); c.stroke(); }
      }
      c.setLineDash([]); c.lineDashOffset = 0;
    }
    // 选中：朱色的圈
    const ring = (i: number, col: string, r = 10) => { proj(view, st.x[i], st.y[i], pt); c.strokeStyle = col; c.lineWidth = 1.2; c.beginPath(); c.arc(pt.x, pt.y, r, 0, 7); c.stroke(); c.lineWidth = .7; c.beginPath(); c.arc(pt.x, pt.y, r + 4, 0, 7); c.globalAlpha = .45; c.stroke(); c.globalAlpha = 1; };
    if (sel >= 0) {
      ring(sel, ZHU + '.95)', 11);
      const rc = card?.rect();
      if (rc) { proj(view, st.x[sel], st.y[sel], pt); const sx = pt.x, sy = pt.y, nearX = rc.left > sx ? rc.left : rc.right;
        c.strokeStyle = 'rgba(236,224,196,.16)'; c.lineWidth = .8; c.beginPath(); c.moveTo(sx, sy); c.lineTo(nearX, rc.top); c.moveTo(sx, sy); c.lineTo(nearX, rc.bottom); c.stroke(); }
    }
    if (hover >= 0 && hover !== sel) { proj(view, st.x[hover], st.y[hover], pt); c.strokeStyle = 'rgba(240,230,205,.5)'; c.lineWidth = 1; c.beginPath(); c.arc(pt.x, pt.y, 8, 0, 7); c.stroke(); }
    if (aim?.visible && aim.id >= 0) {
      const id = aim.id;
      ring(id, ZHU + '1)', 12);
      preview ??= createStarPreview(host, glCv);
      preview.draw(view, c, id, pt.x, pt.y, title(id) || (titles.t?.ready ? '（无题）' : '正在载入…'), whoText(id), labelTop);
    }
    // 拿出来：从天上原处垂下的虚线
    if (taken && !phone) {
      const u = clamp((performance.now() - taken.t0) / 1500, 0, 1), p = taken.back ? 1 - ease(u) : ease(u);
      c.setLineDash([1.5, 4]); c.lineWidth = .8;
      for (const it of taken.items) {
        proj(view, st.x[it.id], st.y[it.id], pt);
        const ex = it.sx + (it.x - it.sx) * p, ey = it.sy + (it.y - it.sy) * p;
        c.strokeStyle = `rgba(236,224,196,${.28 * p})`; c.beginPath(); c.moveTo(pt.x, pt.y); c.bezierCurveTo(pt.x, pt.y + (ey - pt.y) * .5, ex, ey - (ey - pt.y) * .4, ex, ey - 14); c.stroke();
      }
      c.setLineDash([]);
      if (taken.stages && p > .5) drawStages(c, (p - .5) * 2);
    }
  }
  function drawStages(c: CanvasRenderingContext2D, a: number) {
    const y = view.H * .75; c.textAlign = 'center'; c.textBaseline = 'top';
    for (const s of taken!.stages!) {
      c.strokeStyle = `rgba(220,210,186,${.45 * a})`; c.lineWidth = .9; c.beginPath(); c.moveTo(s.x0 + 2, y); c.lineTo(s.x1 - 2, y); c.stroke();
      c.beginPath(); c.moveTo(s.x0 + 2, y - 4); c.lineTo(s.x0 + 2, y + 4); c.moveTo(s.x1 - 2, y - 4); c.lineTo(s.x1 - 2, y + 4); c.stroke();
      const w = s.x1 - s.x0, mx = (s.x0 + s.x1) / 2;
      c.fillStyle = `rgba(236,226,204,${.85 * a})`; c.font = `${w < 40 ? 13 : 15}px PoemKai, serif`;
      if (w < 28) { c.fillText(s.n, mx, y - 26); } else { c.fillText([...s.n].join(' '), mx, y + 12); if (s.sub && w > 70) { c.font = '10.5px PoemSong, serif'; c.fillStyle = `rgba(206,196,172,${.55 * a})`; c.fillText(s.sub, mx, y + 34); } }
    }
  }

  /* ── 地平线下还有几首 ── */
  function edges() {
    if (!filter || taken) { edgeW.classList.remove('on'); edgeE.classList.remove('on'); glowW.classList.remove('on'); glowE.classList.remove('on'); return; }
    const K = kOf(view), x0 = view.cx - view.W * .5 / K, x1 = view.cx + view.W * .5 / K;
    let w = 0, e = 0; const all = [filter.self, filter.rel];
    for (const l of all) for (let k = 0; k < l.length; k++) { const x = st.x[l[k]]; if (x < x0) w++; else if (x > x1) e++; }
    // 圈只给视野里最亮的一百多颗；其余只是暖一点、亮一点
    const nth = (l: Uint32Array, n: number) => { const h = new Uint32Array(256); let c = 0; for (let k = 0; k < l.length; k++) { const i = l[k], x = st.x[i]; if (x >= x0 && x <= x1) { h[st.b[i]]++; c++; } } if (c <= n) return 0; let s = 0; for (let v = 255; v >= 0; v--) { s += h[v]; if (s >= n) return (v + 1) / 255; } return 0; };
    // 手机上只给可见区域内最亮的一组加圈，密集的意象星群仍能分辨。
    const rings = view.phone ? Math.max(14, Math.round(view.W * (view.arcTop - 135) / 8400)) : 150;
    R!.U.uRingB.value = nth(filter.self, Math.min(rings,filter.kind === 'ren' ? 30 : 150));
    R!.U.uRelB.value = nth(filter.rel, Math.min(rings,60));
    const f = (n: number, side: string) => n ? `<b>${side}<i>方地平线下还有</i> ${cnGroup(n)} 首</b>` : '';
    edgeW.innerHTML = w ? `<span>‹</span>${f(w, '西')}<em>${cn(Math.round(yearOfX(x0)))} 以前</em>` : ''; edgeE.innerHTML = e ? `${f(e, '东')}<span>›</span><em>${cn(Math.round(yearOfX(x1)))} 以后</em>` : '';
    edgeW.classList.toggle('on', w > 0); edgeE.classList.toggle('on', e > 0); glowW.classList.toggle('on', w > 0); glowE.classList.toggle('on', e > 0);
    glowW.style.opacity = String(clamp(.35 + Math.log10(1 + w) / 4, 0, 1)); glowE.style.opacity = String(clamp(.35 + Math.log10(1 + e) / 4, 0, 1));
  }
  const toEdge = (side: 'w' | 'e') => {
    if (!filter) return; const K = kOf(view), half = view.W * .5 / K, x0 = view.cx - half, x1 = view.cx + half;
    let best = side === 'w' ? -1e9 : 1e9;
    for (const l of [filter.self, filter.rel]) for (let k = 0; k < l.length; k++) { const x = st.x[l[k]]; if (side === 'w' && x < x0 && x > best) best = x; if (side === 'e' && x > x1 && x < best) best = x; }
    if (Math.abs(best) < 1e8) flyTo({ cx: side === 'w' ? best + half * .55 : best - half * .55 }, 1400);
  };
  edgeW.addEventListener('click', () => toEdge('w')); edgeE.addEventListener('click', () => toEdge('e'));

  /* ── 筛选 ── */
  async function applyFilter(kind: Kind, key: string) {
    if (!st || loadFailed) return;
    exploring();
    if (taken) putBack(true);
    if (spread) closeSpread(true);
    if (card) closeCard();
    key = key.trim(); if (!key) return;
    let f: Filter | null = null;
    if (kind === 'ren') f = await personFilter(key);
    else if (kind === 'xiang') {
      try { f = await xiangFilter(key); }
      catch {
        input.placeholder = '意象未能载入，请稍后重试';
        input.focus();
        return;
      }
    }
    else if (kind === 'shi') { const ev = findEvent(key); f = ev ? await shiFilter(ev) : null; }
    if (!f) {
      pill.innerHTML = `<span class="ws-none">没有找到「${esc(key)}」</span>`;
      const message=pill.firstElementChild;
      pill.classList.add('on');search.classList.add('hide');
      setTimeout(()=>{if(pill.firstElementChild===message)renderPill();},1800);
      return;
    }
    filter = f; setFlags(); renderPill(); dirty = labelDirty = true; host.classList.add('filtered');
    // 取景：横向放下时间跨度，纵向把作品放在地平线弧之上、搜索条之下
    const frame = (xlo: number, xhi: number, ylo: number, yhi: number) => {
      const { H, hy } = view, top = view.phone ? Math.max(.19, 160 / H) : .24, bot = view.phone ? (view.arcTop - 28) / H : .74;
      const z = clamp(Math.min(view.W * .74 / (H * hy) / Math.max(.02, xhi - xlo), (bot - top) / hy / Math.max(.05, yhi - ylo)), 1, 10), K = H * hy * z;
      flyTo({ cx: (xlo + xhi) / 2, z, vy: ylo - (hy - bot) * H / K }, 1600);
    };
    const yRange = (ids: ArrayLike<number>, extra: number[] = []) => {
      const ys = Array.from(ids, i => st.y[i]).sort((p, q) => p - q), q = (u: number) => ys[Math.floor(u * (ys.length - 1))];
      let lo = q(.04), hi = q(.96); for (const i of extra) { lo = Math.min(lo, st.y[i]); hi = Math.max(hi, st.y[i]); } return [lo, hi];
    };
    if (kind === 'ren' && f.self.length) {
      let lo = 1e9, hi = -1e9; for (const i of f.cons) { lo = Math.min(lo, st.x[i]); hi = Math.max(hi, st.x[i]); }
      const [ylo, yhi] = yRange(f.self, f.cons); frame(lo, hi, ylo, yhi);
    } else if (kind === 'shi' && f.ev) {
      const ev = f.ev, dur = ev.t1 - ev.t0; const [ylo, yhi] = yRange(f.self);
      frame(xOfYear(ev.t0 - .25 * dur - .5), xOfYear(ev.t1 + .7 * dur + 2), ylo, yhi);
    } else if (kind === 'xiang') flyTo({ z: 1, vy: 0 }, 1300);
  }
  const findEvent = (q: string) => meta.events.find(e => e.name === q || e.alias.includes(q) || e.name.startsWith(q) || (q.length >= 2 && e.name.includes(q)));
  /** 同名作者里取作品最多的一位（及同一时代、同一生卒的同名条目） */
  function authorSet(name: string) {
    const idx: number[] = []; authors.forEach((a, k) => { if (a[0] === name) idx.push(k); });
    if (!idx.length) return null;
    const main = idx.reduce((a, b) => authors[a][2] >= authors[b][2] ? a : b);
    return { main, set: new Set(idx.filter(k => k === main || authors[k][1] === authors[main][1] || (authors[k][3] && authors[k][3] === authors[main][3]))) };
  }
  const baseTitle = (i: number) => (title(i) || String(i)).replace(/·其[一二三四五六七八九十]+$/, '').replace(/[一二三四五六七八九十]+首$/, '').split('·')[0];
  /** 星官：名篇为主星，再用最远点补足覆盖（k-center），连成一条按先后的主干，其余作小枝 */
  function constellation(self: number[]) {
    if (!self.length) return { cons: [] as number[], edges: [] as [number, number, number][] };
    const all = self;
    // 补足覆盖时，离群的几颗（高度上最偏的百分之二）不选，免得星官被拉得满天；名篇不受此限
    if (self.length > 60) { const ys = self.map(i => st.y[i]).sort((a, b) => a - b), lo = ys[Math.floor(ys.length * .02)], hi = ys[Math.floor(ys.length * .98)]; self = self.filter(i => st.y[i] >= lo && st.y[i] <= hi); }
    const n = self.length;
    const X = (i: number) => st.x[i], Y = (i: number) => st.y[i];
    let x0 = 1e9, x1 = -1e9, y0 = 1, y1 = 0; for (const i of all) { x0 = Math.min(x0, X(i)); x1 = Math.max(x1, X(i)); y0 = Math.min(y0, Y(i)); y1 = Math.max(y1, Y(i)); }
    const spreadD = Math.hypot(x1 - x0, y1 - y0);
    const CAP = Math.min(n, Math.round(clamp(5 + 4.6 * Math.log10(n), 5, 26)));
    const nodes: number[] = [], seenT = new Set<string>();
    const top = all.slice().sort((a, b) => (isDated(b) ? 1 : 0) - (isDated(a) ? 1 : 0) || st.b[b] - st.b[a]);
    // 名篇作主星；但孤零零飘在天边的一颗（附近没有别的名篇，高度又在全体之外）不选
    const canon = all.filter(i => isFamous(st.b[i])), ysA = all.map(i => st.y[i]).sort((p, q) => p - q), yq0 = ysA[Math.floor(ysA.length * .02)], yq1 = ysA[Math.floor(ysA.length * .98)];
    const med = (v: number[]) => { const w = v.slice().sort((p, q) => p - q); return w[w.length >> 1] ?? .5; };
    const cm = med(canon.map(i => st.y[i])), cmad = med(canon.map(i => Math.abs(st.y[i] - cm)));
    const lonely = (i: number) => (st.y[i] < yq0 || st.y[i] > yq1) && Math.abs(st.y[i] - cm) > Math.max(.06, 3 * cmad);
    for (const i of top) { if (nodes.length >= Math.min(8, CAP) || !isFamous(st.b[i])) break; if (all.length > 60 && lonely(i)) continue; const k = baseTitle(i); if (seenT.has(k)) continue; seenT.add(k); nodes.push(i); }
    if (!nodes.length) nodes.push(top[0]);
    const d = new Float32Array(n).fill(1e9);
    const upd = (j: number) => { for (let k = 0; k < n; k++) { const i = self[k], dd = Math.hypot(X(i) - X(j), Y(i) - Y(j)); if (dd < d[k]) d[k] = dd; } };
    nodes.forEach(upd);
    while (nodes.length < CAP) {
      let far = -1, fd = 0; for (let k = 0; k < n; k++) if (d[k] > fd) { fd = d[k]; far = k; }
      if (far < 0 || fd < spreadD * .11) break;
      // 远处那一片里挑最亮的一颗
      const fx = X(self[far]), fy = Y(self[far]), r = fd * .4; let best = self[far];
      for (const i of self) if (Math.abs(X(i) - fx) < r && Math.abs(Y(i) - fy) < r && st.b[i] > st.b[best] && !nodes.includes(i)) best = i;
      nodes.push(best); upd(best);
    }
    // 主干：自最早的一颗起，每步向右取最近的一颗
    const byX = nodes.slice().sort((a, b) => X(a) - X(b)), inTree = new Set<number>(), edges: [number, number, number][] = [];
    let cur = byX[0]; inTree.add(cur);
    while (true) {
      let nx = -1, nd = 1e9; for (const j of byX) { if (X(j) <= X(cur) || inTree.has(j)) continue; const dd = Math.hypot((X(j) - X(cur)) * .8, Y(j) - Y(cur)); if (dd < nd) { nd = dd; nx = j; } }
      if (nx < 0) break; edges.push([cur, nx, 1]); inTree.add(nx); cur = nx;
    }
    // 小枝：其余各接到树上最近的一颗
    let rest = nodes.filter(j => !inTree.has(j));
    while (rest.length) {
      let bi = -1, bj = -1, bd = 1e9; for (const j of rest) for (const t of inTree) { const dd = Math.hypot(X(j) - X(t), Y(j) - Y(t)); if (dd < bd) { bd = dd; bi = j; bj = t; } }
      edges.push([bj, bi, 0]); inTree.add(bi); rest = rest.filter(j => j !== bi);
    }
    return { cons: byX, edges };
  }
  async function personFilter(name: string): Promise<Filter | null> {
    const as = authorSet(name); if (!as) return null;
    await catalog;
    if (loadFailed) return null;
    const { main, set } = as;
    const self: number[] = []; for (let i = 0; i < st.n; i++) if (set.has(st.author[i])) self.push(i);
    const { cons, edges } = constellation(self);
    // 相关：题中提到他的名、字、号（按字面匹配）
    const keys = [name, ...authors[main][4].split(',').filter(s => s && s.length >= 2)];
    const birth = lifeOf(main)?.b ?? -9999;
    const rel: number[] = [];
    for (let i = 0; i < st.n; i++) { if (set.has(st.author[i]) || st.year[i] < birth + 8) continue; const t = titles.t!.get(i); if (t && keys.some(k => t.includes(k))) rel.push(i); }
    // 每颗相关的星连到星官上最近的一颗
    const relNode = new Int32Array(rel.length);
    rel.forEach((i, k) => { let best = cons[0], bd = 1e9; for (const j of cons) { const dd = Math.hypot(st.x[j] - st.x[i], st.y[j] - st.y[i]); if (dd < bd) { bd = dd; best = j; } } relNode[k] = best; });
    return {
      kind: 'ren', key: name, self: Uint32Array.from(self), rel: Uint32Array.from(rel), cons, edges, relNode, authorSet: set, main, nameAt: cons[cons.length - 1],
      info: `收录 ${cnGroup(self.length)} 首${authors[main][3] ? '　·　' + authors[main][3] : ''}　·　题中提到他 ${cnGroup(rel.length)} 首`,
      legend: ['他的作品 · 亮', '题中提到他 · 银色闪烁 · 虚线连回'],
    };
  }
  /** 生卒：先取生平表，再从作者条目的「一一二五 — 一二一〇」读出 */
  function lifeOf(ai: number): { b?: number; d?: number } | null {
    const L = meta.lives[authors[ai][0]]; if (L) return { b: L.b, d: L.d };
    const m = authors[ai][3].split('—').map(s => s.trim()); if (m.length < 2) return null;
    const num = (s: string) => { const neg = s.startsWith('前'); const t = s.replace('前', ''); if (!/^[〇一二三四五六七八九]+$/.test(t)) return undefined; const v = +[...t].map(c => '〇一二三四五六七八九'.indexOf(c)).join(''); return neg ? -v : v; };
    return { b: num(m[0]), d: num(m[1]) };
  }
  async function xiangFilter(word: string): Promise<Filter | null> {
    const k = meta.xiangWords.indexOf(word); if (k < 0) return null;
    const ids = await loadXiang(k);
    return { kind: 'xiang', key: word, self: ids, rel: new Uint32Array(0), cons: [], info: `诗文中有「${word}」　已标注 ${cnGroup(ids.length)} 首`, legend: [`本身 · 诗文中有${word}`, ''] };
  }
  async function shiFilter(ev: EventMeta): Promise<Filter | null> {
    await catalog;
    if (loadFailed) return null;
    const self = ev.self.slice(), s = new Set(self);
    const rel = new Set<number>(ev.echoDated.filter(i => !s.has(i)));
    const xA = xOfYear(ev.echoAfter);
    const own = ev.echoOther ? new Set(self.map(i => st.author[i])) : null;
    // 词的「题目」是词牌 + 首句，首句里的字样不算题；每条字样可带排除词和必须同现的词
    const keys = ev.echoTitle.map(([k, no, need]) => ({ k, no: no ? new RegExp(no) : null, need: need ? new RegExp(need) : null }));
    for (let i = 0; i < st.n; i++) {
      if (st.x[i] < xA || s.has(i) || own?.has(st.author[i])) continue;
      let t = titles.t!.get(i); if (!t) continue;
      if ((st.meta[i] & 3) === 1) t = t.split('·')[0];
      if (keys.some(q => t!.includes(q.k) && !(q.no && q.no.test(t!)) && (!q.need || q.need.test(t!)))) rel.add(i);
    }
    return {
      kind: 'shi', key: ev.name, ev, self: Uint32Array.from(self), rel: Uint32Array.from([...rel].sort((a, b) => a - b)), cons: [],
      info: `${cn(ev.span[0])} — ${cn(ev.span[1])}　·　其间所作已标注 ${self.length} 首　·　后世回响 ${cnGroup(rel.size)} 首`,
      legend: ['其间所作 · 稳定发亮', '后世回响 · 银色闪烁'],
    };
  }
  function setFlags() {
    if (!R) return; R.flags.fill(0);
    if (filter) { for (const i of filter.rel) R.flags[i] = 2; for (const i of filter.self) R.flags[i] = 1; for (const i of filter.cons) R.flags[i] = 3; }
    if (taken && !taken.back) for (const it of taken.items) R.flags[it.id] = 4;
    R.nebula = filter?.kind === 'shi'; R.U.uFilter.value = filter ? 1 : 0; R.flagsChanged();
  }
  function renderPill() {
    const { phone } = view;
    if (!filter) { pill.classList.remove('on'); search.classList.remove('hide'); legend.classList.remove('on'); nameEl.classList.remove('on'); return; }
    const K = { ren: '人', xiang: '象', shi: '事' }[filter.kind];
    const btn = { ren: phone && !meta.lives[filter.key] ? '查看作品' : '展开生平', shi: '展开始末', xiang: '排成一行' }[filter.kind];
    const info = phone ? cnGroup(filter.self.length) + ' 首' : filter.info;
    pill.innerHTML = `<span class="ws-k">${K}</span><b>${esc(filter.key)}</b><span class="ws-sep"></span><span class="ws-info">${info}</span>${taken || spread ? '' : `<button class="ws-takebtn">${btn}</button>`}<button class="ws-x" title="Esc" aria-label="取消筛选">×</button>`;
    pill.classList.add('on'); search.classList.add('hide');
    pill.querySelector('.ws-x')!.addEventListener('click', clearFilter);
    pill.querySelector('.ws-takebtn')?.addEventListener('click', takeOut);
    pill.querySelector('b')!.addEventListener('click', () => { search.classList.remove('hide'); input.value = ''; input.focus(); showSug(); });
    const [self, rel] = !phone ? filter.legend : filter.kind === 'ren' ? ['本人作品', '题中提及 ' + cnGroup(filter.rel.length) + ' 首']
      : filter.kind === 'shi' ? ['其间所作', '后世回响 ' + cnGroup(filter.rel.length) + ' 首'] : ['诗文中有「' + filter.key + '」'];
    legend.innerHTML = `<span><i class="self"></i>${esc(self)}</span>${rel ? `<span><i class="rel"></i>${esc(rel)}</span>` : ''}`;
    legend.classList.add('on');
    if (filter.kind === 'ren') { nameEl.innerHTML = [...filter.key].map(c => `<span>${c}</span>`).join(''); nameEl.classList.add('on'); } else nameEl.classList.remove('on');
  }
  function clearFilter() {
    if (taken) putBack(true);
    if (spread) closeSpread(true);
    filter = null; setFlags(); renderPill(); dirty = labelDirty = true; host.classList.remove('filtered');
  }

  /* ── 搜索：空着时给推荐；输入时补全（人、事、象） ── */
  let sugItems: [Kind, string, string][] = [];
  const KCH = { ren: '人', xiang: '象', shi: '事' };
  function showSug() {
    const q = input.value.trim(); sugItems = []; sug.scrollTop = 0;
    if (!meta || !authors.length) return;
    if (!q) {
      const { ren, shi } = suggestedEras(meta, authors);
      const buttons = (k: Kind, list: string[]) => list.map(v => {
        const n = sugItems.push([k, v, '']) - 1;
        return `<button data-n="${n}">${esc(v)}</button>`;
      }).join('');
      const grp = (k: 'ren' | 'shi', rows: [string, string[]][]) => rows.length ?
        `<div class="sg"><i>${KCH[k]}</i><div class="sg-eras">${rows.map(([era, list]) =>
          `<i>${esc(era)}</i><div class="sg-items">${buttons(k, list)}</div>`).join('')}</div></div>` : '';
      const images = SUG_XIANG.filter(w => meta.xiangWords.includes(w));
      sug.innerHTML = `<div class="sg-h">不妨从这里寻起</div>${grp('ren', ren)}${grp('shi', shi)}
        <div class="sg"><i>象</i><div class="sg-items">${buttons('xiang', images)}</div></div>
        <div class="sg-f">天上左早右晚；高低大致：词在上，诗居中，文在下</div>`;
      sug.classList.add('on'); return;
    }
    const seen = new Set<string>();
    const as = authors.filter(a => a[2] > 0 && !/^诗经/.test(a[0]) && (a[0].startsWith(q) || (q.length >= 2 && a[0].includes(q)) || a[4].split(',').includes(q))).sort((a, b) => (b[0].startsWith(q) ? 1 : 0) - (a[0].startsWith(q) ? 1 : 0) || b[2] - a[2]);
    for (const a of as) { if (seen.has(a[0])) continue; seen.add(a[0]); sugItems.push(['ren', a[0], `${cnGroup(a[2])} 首${a[3] ? '　' + a[3] : ''}${a[4].split(',').includes(q) ? '　字号' + q : ''}`]); if (sugItems.length >= 6) break; }
    for (const e of meta.events) if (e.name.includes(q) || e.alias.some(a => a.includes(q) || q.includes(a))) sugItems.push(['shi', e.name, `${cn(e.span[0])} — ${cn(e.span[1])}`]);
    meta.xiangWords.filter(w => w.startsWith(q) || (q.length >= 2 && w.includes(q))).slice(0, 3).forEach(w => sugItems.push(['xiang', w, `${cnGroup(meta.xiang[w])} 首诗文中有此字`]));
    sug.innerHTML = sugItems.map(([k, v, s], n) => `<button data-n="${n}"><i>${KCH[k]}</i>${esc(v)}<small>${esc(s)}</small></button>`).join('');
    sug.classList.toggle('on', sugItems.length > 0);
  }
  input.addEventListener('input', showSug);
  input.addEventListener('focus', showSug);
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { const q = input.value.trim(); if (sugItems[0] && q) pick(0); else if (q) { input.blur(); applyFilter(findEvent(q) ? 'shi' : meta.xiangWords.includes(q) ? 'xiang' : 'ren', q); } } });
  sug.addEventListener('pointerdown', e => e.preventDefault());
  sug.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-n]'); if (b) pick(+b.dataset.n!); });
  function pick(n: number) { const [k, v] = sugItems[n]; input.value = ''; input.blur(); sug.classList.remove('on'); sugItems = []; applyFilter(k, v); }
  input.addEventListener('blur', () => setTimeout(() => {
    if (document.activeElement === input) return;
    sug.classList.remove('on');
    if (view.phone && filter) search.classList.add('hide');
  }, 150));

  /* ── 展开：生平 / 事件始末 ── */
  const itemOf = (i: number, o: { tier?: Tier; key?: boolean; linked?: boolean; why?: string; tail?: boolean; withAuthor?: boolean } = {}): SpreadItem => ({
    id: i, year: yearOfX(st.x[i]), recordedYear: st.year[i], basis: st.meta[i] >> 2, title: title(i) || '（无题）', dated: isDated(i), b: st.b[i],
    tier: o.tier ?? tierOf(st.b[i], !!o.key, !!o.linked), why: o.why, tail: o.tail, author: o.withAuthor ? authorName(i) : undefined,
  });
  /** 生平与事件共用：阶段（含一句说明）、简介、关键时刻 → 展开视图的轴 */
  const timeline = (stages: [number, number, string, string?, number?][], notes: (string | undefined)[], intro: string[], moments: Moment[]) => ({
    segs: stages.map(([a, b, n, sub, ap], k) => ({ a, b, name: n, sub: sub || undefined, approx: !!ap, note: notes[k] })), intro, moments,
  });
  /** 关键时刻的题中字样 → 「与此相关」（第二层） */
  const momentLink = (moments: Moment[]) => (i: number) => {
    const t = title(i) || ''; for (const m of moments) { const k = m[3]?.find(w => t.includes(w)); if (k) return `与「${m[1]}」相关（题中有「${k}」）`; } return '';
  };
  function takeOut() {
    if (!filter) return;
    if (filter.kind === 'ren') openLife(); else if (filter.kind === 'shi') openEvent(); else takeRow();
  }
  function openSpreadView(o: Parameters<typeof openSpread>[1]) {
    if (spread) spread.close();
    spread = openSpread(host, o);
    dimTo = .3; host.classList.add('spreading'); renderPill(); dirty = labelDirty = true;
  }
  function closeSpread(now = false) {
    if (!spread) return;
    const mobile = spread.portrait;
    spread.close(); spread = null; dimTo = 1; host.classList.remove('spreading');
    if (card || (mobile && location.hash.startsWith('#/w/'))) closeCard();
    if (!now) renderPill(); dirty = labelDirty = true;
  }
  const spreadCommon = () => ({
    onOpen: (id: number, sx: number) => { listX = sx; openWork(id); },
    onClose: () => closeSpread(),
    quote: async (id: number) => { const [txt] = await loadText(id, meta.shard).catch(() => ['', '']); const l = txt.split('\n').filter(Boolean); return l.find(s => s.length <= 32) || (l[0] || '').slice(0, 30); },
    yearText: (id: number) => yearText(id),
  });
  function openLife() {
    const f = filter!; const name = f.key, main = f.main!;
    const L = meta.lives[name], life = lifeOf(main) || {};
    const why = momentLink(L?.moments || []);
    const self = Array.from(f.self), items = self.map(i => { const w = why(i); return itemOf(i, { linked: !!w, why: w || undefined }); });
    let lo = 1e9, hi = -1e9; for (const it of items) { lo = Math.min(lo, it.year); hi = Math.max(hi, it.year); }
    const y0 = Math.floor(Math.min(life.b ?? lo - 3, lo)), y1 = Math.ceil(Math.max(life.d ?? hi + 2, hi));
    const cnt = [0, 0, 0, 0, 0, 0]; for (const i of self) cnt[st.meta[i] >> 2]++;
    const dated = cnt[0] + cnt[1], top = cnt.indexOf(Math.max(...cnt.slice(2)), 2);
    const corp = meta.corpus[st.corpus[self[0]]];
    const note = (top === 5 ? `多数作品位置据集中次序估置：${corp}中${name}的作品按写作先后编次，以有系年的作品为锚点推算，只是大约。`
      : top === 2 ? `多数作品位置据作者生平估置：只表示大约写在他一生的某个时候，并非真实作年。`
      : top === 3 ? `作者生卒不详，作品位置据总集次序估置，只是大致的时代。` : `作品位置据所属部类估置，只是大致的时代。`)
      + `　实点有系年，空圈为估置。` + (L ? `　指向阶段名或轴上金点，可见其事；生平据史传与通行年谱（见说明）。` : '');
    openSpreadView({
      kind: '人', name, dates: authors[main][3], y0, y1, birth: life.b,
      info: `全部 <em>${cnGroup(self.length)}</em> 首　·　有系年 ${dated} 首${cnt[5] ? `　·　据集中次序估置 ${cnGroup(cnt[5])} 首` : ''}${cnt[2] ? `　·　据生平估置 ${cnGroup(cnt[2])} 首` : ''}${L ? '' : '　·　生平阶段暂缺，只标年岁'}`,
      ...timeline(L?.st || [], L?.notes || [], L?.intro || [], L?.moments || []), items, note,
      tierNames: ['名篇', '与生平要事相关', '其他'], ...spreadCommon(),
    });
  }
  function openEvent() {
    const f = filter!, ev = f.ev!;
    const y0 = Math.min(ev.t0, ev.span[0]) - .15, y1 = Math.max(ev.t1, ev.span[1] + 1) + .05;
    const base = () => {
      const echo = Array.from(f.rel).sort((a, b) => st.b[b] - st.b[a]).slice(0, 16);
      return [...Array.from(f.self).map(i => itemOf(i, { key: true, withAuthor: true })), ...echo.map(i => itemOf(i, { tier: 2, tail: true, withAuthor: true }))];
    };
    const note = `指向阶段名或轴上金点，可见其事。是否属于这一时期按作品的年份判断；有系年者实写，其余多为估置，只能作参考。`;
    const baseInfo = `${cn(ev.span[0])} — ${cn(ev.span[1])}　·　默认展出其间的名篇与后世回响中最亮的十余首；可在这一时期里寻一人`;
    const baseNames: [string, string, string] = ['其间名篇', '后世回响', ''], personNames: [string, string, string] = ['要作与名篇', '与此事相关', '同期其他'];
    const rule = linkRule(ev.link?.title, ev.link?.text), keySet = new Set(f.self);
    let searchId = 0;
    openSpreadView({
      kind: '事', name: ev.name, period: cn(ev.span[0]) + ' — ' + cn(ev.span[1]), y0, y1, ...timeline(ev.phases.map(p => [p[0], p[1], p[2], p[3]]), ev.phases.map(p => p[4]), ev.intro, ev.moments), items: base(), info: baseInfo, note, tierNames: baseNames,
      poets: ev.poets, searchHint: '在这一时期里寻一人',
      onSearch: async (q: string) => {
        const target = spread, request = ++searchId;
        const as = authorSet(q);
        if (!as) { spread?.setItems([], baseInfo, note, `没有找到「${q}」`, q); return; }
        const list: number[] = []; for (let i = 0; i < st.n; i++) if (as.set.has(st.author[i]) && st.year[i] >= ev.span[0] && st.year[i] <= ev.span[1]) list.push(i);
        if (!list.length) { spread?.setItems([], baseInfo, note, `没有找到${q}在这一时期的作品`, q); return; }
        const d = list.filter(isDated).length;
        if (target?.portrait) target.setItems([], baseInfo, note, '', q);
        // 与此事相关：题中有事件字样，或正文中字样合计两次以上（正文按需载入）
        const texts = await Promise.all(list.map(i => loadText(i, meta.shard).then(r => r[0]).catch(() => '')));
        if (request !== searchId || target !== spread) return;
        const items = list.map((i, k) => {
          const t = title(i) || '', tm = rule.title ? t.match(rule.title) : null;
          let why = tm ? `题中有「${tm[0]}」` : '';
          if (!why && textLinked(rule, texts[k])) { rule.text!.lastIndex = 0; why = `诗中有「${[...new Set(texts[k].match(rule.text!) || [])].slice(0, 3).join('」「')}」`; }
          return itemOf(i, { key: keySet.has(i), linked: !!why, why: why || undefined, withAuthor: true });
        });
        spread?.setItems(items, `<em>${esc(q)}</em>　${cn(ev.span[0])} — ${cn(ev.span[1])} 年间 ${cnGroup(list.length)} 首　·　有系年 ${d} 首`, note + '　「与此事相关」按题目与正文中的字样判断，会有误收与漏收。', '', q, personNames);
      },
      onReset: () => { ++searchId; spread?.setItems(base(), baseInfo, note, '', '', baseNames); },
      ...spreadCommon(),
    });
  }

  /* ── 排成一行（象）：最亮的十几首 ── */
  function takeRow() {
    if (!filter || taken) return;
    const list = Array.from(filter.self).sort((a, b) => st.b[b] - st.b[a]).slice(0, 15).sort((a, b) => st.x[a] - st.x[b]);
    if (!list.length) return;
    const W = view.W, H = view.H, rowY = H * .64, L = W * .1, Rr = W * .9;
    const y0 = Math.min(...list.map(i => st.year[i])), y1 = Math.max(...list.map(i => st.year[i]));
    const xs = list.map(i => L + (Rr - L) * (st.year[i] - y0) / Math.max(1, y1 - y0));
    const minGap = 66;
    for (let k = 1; k < xs.length; k++) if (xs[k] - xs[k - 1] < minGap) xs[k] = xs[k - 1] + minGap;
    const over = xs[xs.length - 1] - Rr; if (over > 0) for (let k = xs.length - 1; k >= 0; k--) { xs[k] -= over; if (k && xs[k] - xs[k - 1] >= minGap) break; }
    for (let k = xs.length - 2; k >= 0; k--) if (xs[k + 1] - xs[k] < minGap) xs[k] = xs[k + 1] - minGap;
    takeEl.innerHTML = ''; takeEl.classList.add('on');
    const row = document.createElement('div'); row.className = 'ws-row'; takeEl.appendChild(row);
    const items = list.map((id, k) => {
      proj(view, st.x[id], st.y[id], pt);
      const sx = clamp(pt.x, -20, W + 20), sy = clamp(pt.y, -20, H);
      const t = title(id).split('·')[0].replace(/[（(].*$/, '');
      const el = document.createElement('div'); el.className = 'ws-tk';
      el.innerHTML = `<b>${esc([...t].slice(0, 9).join(''))}</b><i></i><small>${yearText(id)}</small><em>${esc(authorName(id))}</em>`;
      el.style.transform = `translate(${sx}px,${sy}px)`; el.style.opacity = '0';
      el.addEventListener('mouseenter', () => showQuote(id)); el.addEventListener('mouseleave', () => quoteEl.classList.remove('on'));
      el.addEventListener('click', () => openWork(id));
      row.appendChild(el);
      setTimeout(() => { el.style.transitionDelay = (k * 45) + 'ms'; el.style.transform = `translate(${xs[k]}px,${rowY}px)`; el.style.opacity = '1'; }, 30);
      return { id, el, x: xs[k], y: rowY, sx, sy };
    });
    taken = { items, t0: performance.now(), back: false };
    dimTo = .42; setFlags(); renderPill(); dirty = labelDirty = true; host.classList.add('taking');
    const back = document.createElement('button'); back.className = 'ws-back'; back.innerHTML = '回到星空视图　↑'; back.addEventListener('click', () => putBack()); takeEl.appendChild(back);
    const cap = document.createElement('div'); cap.className = 'ws-tkcap';
    cap.innerHTML = `象　<b>${esc(filter.key)}</b>　最亮的 ${items.length} 首　·　<span>左早右晚，与天上同向</span><span>左右滑读</span>`;
    takeEl.appendChild(cap);
  }
  function putBack(now = false) {
    if (!taken) return;
    const t = taken; t.back = true; t.t0 = performance.now(); dimTo = 1;
    t.items.forEach((it, k) => { proj(view, st.x[it.id], st.y[it.id], pt); it.el.style.transitionDelay = ((t.items.length - k) * 30) + 'ms'; it.el.style.transform = `translate(${pt.x}px,${pt.y}px)`; it.el.style.opacity = '0'; it.sx = pt.x; it.sy = pt.y; });
    takeEl.querySelectorAll('.ws-back,.ws-tkcap,.ws-gap').forEach(e => (e as HTMLElement).style.opacity = '0');
    quoteEl.classList.remove('on');
    const done = () => { if (taken !== t) return; taken = null; takeEl.innerHTML = ''; takeEl.classList.remove('on'); host.classList.remove('taking'); setFlags(); renderPill(); dirty = labelDirty = true; };
    if (now || view.phone) done(); else setTimeout(done, 1500);
    setFlags();
  }
  async function showQuote(id: number) {
    const [txt] = await loadText(id, meta.shard).catch(() => ['', '']);
    const lines = txt.split('\n').filter(Boolean); if (!lines.length) return;
    const l = lines.find(s => s.length <= 32) || lines[0].slice(0, 30);
    quoteEl.innerHTML = `<p>${esc(l)}</p><small>${esc(title(id))}　·　${esc(authorName(id))}　·　${yearText(id)}</small>`; quoteEl.classList.add('on');
  }

  /* ── 主循环 ── */
  let raf = 0, lastT = 0, frames = 0, lastSig = '';
  const loop = (t: number) => {
    raf = requestAnimationFrame(loop);
    if (paused || !R || (spread?.portrait && pendingCard < 0)) return;
    if (view.dpr !== Math.min(2, devicePixelRatio || 1)) resize();
    updateAim(t);
    const dt = lastT ? Math.min(.05, (t - lastT) / 1000) : .016; lastT = t; frames++;
    if (anim) {
      const u = clamp((t - anim.t0) / anim.dur, 0, 1), e = ease(u), A = anim.from, B = anim.to;
      // 缩放按对数插值，看起来匀
      view.z = Math.exp(Math.log(A.z) + (Math.log(B.z) - Math.log(A.z)) * e); view.cx = A.cx + (B.cx - A.cx) * e; view.vy = A.vy + (B.vy - A.vy) * e;
      clampView(view); dirty = labelDirty = true; if (u >= 1) anim = null;
    } else if (!drag && (Math.abs(vel) > 1e-6 || Math.abs(velY) > 1e-6)) {
      view.cx += vel * dt * 60; view.vy += velY * dt * 60; const f = Math.pow(.92, dt * 60); vel *= f; velY *= f;
      if (Math.abs(vel) * kOf(view) < .05) vel = 0; if (Math.abs(velY) * kOf(view) < .05) velY = 0;
      clampView(view); dirty = labelDirty = true;
    }
    if (Math.abs(dimNow - dimTo) > .002) { dimNow += (dimTo - dimNow) * Math.min(1, dt * 3.2); R.U.uDim.value = dimNow; dirty = true; }
    const sig = view.cx + ',' + view.vy + ',' + view.z + ',' + view.W + ',' + view.H;
    if (sig !== lastSig) { lastSig = sig; R.setView(view); R.hazeDirty = true; }
    R.render(t / 1000);
    const moving = anim || drag || vel || velY;
    if (labelDirty && (!moving || t - lastLabelAt > 260)) chooseLabels();
    if (dirty || filter || sel >= 0 || taken) { placeLabels(); drawOverlay(); if (dirty) edges(); }
    dirty = false;
    if (pendingCard >= 0 && titles.t && (titles.t.get(pendingCard) != null || titles.t.ready || pendingCard >= st.n)) {
      void showCard(pendingCard);
    }
  };

  /* ── 载入 ── */
  let graphics = false;
  const catalog = (async () => {
    sizeLayers();
    const [m, s] = await Promise.all([loadMeta(), loadStars()]);
    if (s.n !== m.n) throw new Error('星表与题录版本不一致');
    meta = m; st = s;
    view.cx = xOfYear(750); view.z = 1; view.vy = 0;
    buildGrid();
    graphics = true;
    resize();
    R = new SkyRenderer(glCv, st); R.resize(view);
    graphics = false;
    const order = Array.from({ length: st.n }, (_, i) => i).filter(i => st.b[i] >= 140).sort((a, b) => st.b[b] - st.b[a]);
    bright = Int32Array.from(order);
    host.classList.add('ready'); dirty = labelDirty = true;
    raf = requestAnimationFrame(loop);
    authors = await loadAuthors();
    const T = new Titles(st.n); titles.t = T;
    input.disabled = false;
    (window as any).__ws = { R, view, st, meta, authors, titles: T, rel: () => filter?.rel, applyFilter, flyTo, frames: () => frames, showCard, takeOut, putBack, xOfYear, proj: (i: number) => { proj(view, st.x[i], st.y[i], pt); return { ...pt }; } };
    await T.load(meta, () => { labelDirty = true; if (aim) dirty = true; });
  })().catch(() => {
    loadFailed = true;
    cancelAnimationFrame(raf);
    dismissCard();
    host.classList.add('unavailable');
    const note = document.createElement('section');
    note.className = 'ws-retry';
    note.setAttribute('role', 'alert');
    note.innerHTML = '<h2>星图暂未展开</h2><p></p><button type="button">重新载入</button><button type="button">去地图读诗</button>';
    note.querySelector('p')!.textContent = graphics
      ? '当前浏览器无法绘制星空。可开启图形加速，或直接翻阅百景。'
      : '星图资料未能完整载入。请检查网络，或先到地图上读诗。';
    const [retry, map] = note.querySelectorAll('button');
    retry.onclick = () => location.reload();
    map.onclick = () => opts.route('#/map/collection');
    note.onpointerdown = e => e.stopPropagation();
    host.append(note);
  });

  return {
    pause() { stopGesture(); paused = true; pendingCard = -1; ++cardTok; host.classList.add('paused'); },
    resume() { paused = false; lastT = 0; host.classList.remove('paused'); dirty = labelDirty = true; },
    focusPerson(name: string) { void catalog.then(() => { if (!paused && !loadFailed) void applyFilter('ren', name); }); },
    openWork(id: number) { showCard(id); },
    closeCard: dismissCard,
    story() { }, storyLook() { }, openEvent() { },
  };
}
