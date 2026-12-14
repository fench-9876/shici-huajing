/* 景：一条比屏幕宽得多的“世界”。按住拖动（或触控板横扫、← →）转头看，松手带惯性；
 * 远景移得少，近景（墙、柱、栏、载体）移得多。图不够宽时，两端隐入雾里（雾由图边缘糊开再染成雾色，不另造景物）。 */
import { el } from './carriers';
import type { Life } from './carriers';
import { cv } from './materials';

const clamp = (v: number, a = -1, b = 1) => Math.max(a, Math.min(b, v));
const IMG = new Map<string, Promise<HTMLImageElement>>();
/** 预载并解码图片（缓存） */
export function loadImage(src: string) {
  let p = IMG.get(src);
  if (!p) { p = new Promise(res => { const im = new Image(); im.src = src; im.decode().then(() => res(im), () => { if (im.complete) res(im); else im.onload = im.onerror = () => res(im); }); }); IMG.set(src, p); }
  return p;
}

/* ── 转头：位置 p（-1…1），拖动跟手，松手惯性，越界轻轻弹回 ── */
export class Turn {
  p = 0; v = 0; min = -1; max = 1; enabled = false;
  /** 拖过多少像素走完 min→max */
  span = 1600;
  /** 最近一次“在看”的时刻；act 为 0–1 的平滑值（载体据此让开） */
  act = 0; private lastLook = -1e9; private dragging = false; private samples: [number, number][] = [];
  /** 鼠标停在哪：只做 ±1 的小幅“探身”，不转头 */
  lean = 0; private leanT = 0;
  private goal: number | null = null; private t = 0;
  constructor(start = 0) { this.p = start; }
  grab() { if (!this.enabled) return; this.dragging = true; this.goal = null; this.v = 0; this.samples = []; this.look(); }
  drag(dx: number) {
    if (!this.enabled || !this.dragging) return;
    let dp = -dx / this.span * (this.max - this.min);
    if ((this.p < this.min && dp < 0) || (this.p > this.max && dp > 0)) dp *= .3; // 越界有阻尼
    this.p += dp; this.samples.push([performance.now(), dp]); if (this.samples.length > 12) this.samples.shift(); this.look();
  }
  release() {
    if (!this.dragging) return; this.dragging = false;
    const now = performance.now(), s = this.samples.filter(([t]) => now - t < 90);
    if (s.length > 1) { const dt = Math.max(16, now - s[0][0]) / 1000; this.v = clamp(s.reduce((a, [, d]) => a + d, 0) / dt, -3.2, 3.2); }
    this.look();
  }
  /** 触控板横扫 / Shift+滚轮（系统自带惯性，直接跟随） */
  wheel(dx: number) { if (!this.enabled) return; this.goal = null; this.v = 0; this.p = clamp(this.p + dx / this.span * (this.max - this.min) * .8, this.min - .04, this.max + .04); this.look(); }
  key(dir: number) { if (!this.enabled) return; this.goal = null; this.v = dir * 1.1; this.look(); }
  to(p: number) { this.goal = clamp(p, this.min, this.max); this.look(); }
  aim(xn: number) { this.leanT = clamp(xn); }
  look() { this.lastLook = this.t; }
  get active() { return this.dragging || Math.abs(this.v) > .03 || this.goal != null; }
  frame(dt: number) {
    this.t += dt;
    if (this.goal != null) { const k = 1 - Math.exp(-dt * 3.2); this.p += (this.goal - this.p) * k; if (Math.abs(this.goal - this.p) < .002) { this.p = this.goal; this.goal = null; } }
    else if (!this.dragging) {
      this.p += this.v * dt; this.v *= Math.exp(-dt * 3.4);
      // 越界：弹簧拉回
      const over = this.p < this.min ? this.min - this.p : this.p > this.max ? this.max - this.p : 0;
      if (over) { this.v = this.v * Math.exp(-dt * 10) + over * 14 * dt; if (Math.abs(over) < .001 && Math.abs(this.v) < .01) { this.p = clamp(this.p, this.min, this.max); this.v = 0; } }
      if (Math.abs(this.v) < .002) this.v = 0;
    }
    if (this.active) this.lastLook = this.t;
    // 正在看：0.3 秒内让开；停下 1.1 秒后，再用 0.9 秒回来
    const want = this.t - this.lastLook < 1.1 ? 1 : 0;
    this.act = want ? Math.min(1, this.act + dt / .32) : Math.max(0, this.act - dt / .9);
    this.lean += (this.leanT - this.lean) * (1 - Math.exp(-dt * 2));
  }
  /** 平滑后的 act（0–1） */
  get actE() { const a = this.act; return a * a * (3 - 2 * a); }
}

/* ── 雾边：图边缘糊开（缩到极小再放大，不用 ctx.filter），向外渐渐染成雾色；内侧一段与原图交叠、由透明渐入 ── */
function mistEdge(im: HTMLImageElement, side: 'l' | 'r', mist: string, ovFrac: number, extFrac: number) {
  const iw = im.naturalWidth, ih = im.naturalHeight, W = 96, H = 64;
  const ovW = Math.round(W * ovFrac / (ovFrac + extFrac)), exW = W - ovW;
  // 先缩到中间尺寸，免得一步缩太狠出锯齿
  const mid = cv(240, 160), m = mid.getContext('2d')!; m.imageSmoothingQuality = 'high';
  const sw = Math.round(iw * Math.max(ovFrac, extFrac) * 1.05);
  if (side === 'l') m.drawImage(im, 0, 0, sw, ih, 0, 0, 240, 160); else m.drawImage(im, iw - sw, 0, sw, ih, 0, 0, 240, 160);
  const c = cv(W, H), x = c.getContext('2d')!; x.imageSmoothingQuality = 'high';
  const srcOv = 240 * ovFrac / Math.max(ovFrac, extFrac) / 1.05, srcEx = 240 * extFrac / Math.max(ovFrac, extFrac) / 1.05;
  if (side === 'l') {
    // 交叠段：原图左缘；外延段：左缘镜像
    x.drawImage(mid, 0, 0, srcOv, 160, exW, 0, ovW, H);
    x.save(); x.translate(exW, 0); x.scale(-1, 1); x.drawImage(mid, 0, 0, srcEx, 160, 0, 0, exW, H); x.restore();
  } else {
    x.drawImage(mid, 240 - srcOv, 0, srcOv, 160, 0, 0, ovW, H);
    x.save(); x.translate(ovW + exW, 0); x.scale(-1, 1); x.drawImage(mid, 240 - srcEx, 0, srcEx, 160, 0, 0, exW, H); x.restore();
  }
  // 再糊一次
  const t = cv(12, 8); t.getContext('2d')!.drawImage(c, 0, 0, 12, 8);
  const t2 = cv(W, H), y = t2.getContext('2d')!; y.imageSmoothingQuality = 'high'; y.drawImage(t, 0, 0, W, H);
  x.globalAlpha = .7; x.drawImage(t2, 0, 0); x.globalAlpha = 1;
  // 染雾：越往外越白
  const g = side === 'l' ? x.createLinearGradient(W, 0, 0, 0) : x.createLinearGradient(0, 0, W, 0);
  const e = ovW / W;
  g.addColorStop(0, `rgba(${mist},0)`); g.addColorStop(e * .5, `rgba(${mist},.12)`); g.addColorStop(e, `rgba(${mist},.5)`); g.addColorStop(Math.min(1, e + (1 - e) * .45), `rgba(${mist},.88)`); g.addColorStop(Math.min(1, e + (1 - e) * .75), `rgba(${mist},.985)`); g.addColorStop(1, `rgba(${mist},1)`);
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // 交叠段由透明渐入
  const a = side === 'l' ? x.createLinearGradient(W, 0, exW, 0) : x.createLinearGradient(0, 0, ovW, 0);
  a.addColorStop(0, 'rgba(0,0,0,0)'); a.addColorStop(.35, 'rgba(0,0,0,.45)'); a.addColorStop(1, 'rgba(0,0,0,1)');
  x.globalCompositeOperation = 'destination-in'; x.fillStyle = a;
  x.fillRect(0, 0, W, H); // 渐变在交叠段之外自然取 1；destination-in 会清掉未画到的区域，所以必须铺满
  x.globalCompositeOperation = 'source-over';
  return c;
}

export interface Box { x: number; y: number; w: number; h: number }
export interface SceneOpt { zoom?: number; mist?: string; filter?: string; yBias?: number; travel?: number; start?: number; xBias?: number }
/** 近景层：随转头平移 travel 像素（p 从 min 到 max 共移这么多）；ref 处为原位 */
export interface Near { el: HTMLElement; travel: number; ref?: number; lean?: number }
export class Scene {
  el: HTMLElement; img: HTMLElement; layer: HTMLElement; veil: HTMLElement; edgeL: HTMLCanvasElement; edgeR: HTMLCanvasElement;
  aspect = 16 / 9; iw = 0; ih = 0; ext = 0; travelPx = 0; box: Box = { x: 0, y: 0, w: 0, h: 0 };
  life?: Life; zoom: number; pano?: { el: HTMLElement; frame: HTMLElement; img: HTMLElement; w: number };
  mist: string; dimmed = 0; yBias: number; xBias: number; travel: number; turn: Turn; near: Near[] = [];
  private im?: HTMLImageElement; private edgeKey = '';
  constructor(src: string, o: SceneOpt = {}) {
    this.zoom = o.zoom ?? 1.04; this.mist = o.mist || '200,205,210'; this.yBias = o.yBias ?? .5; this.xBias = o.xBias ?? 0; this.travel = o.travel ?? .9;
    this.turn = new Turn(o.start ?? 0);
    this.el = el('div', 'pm-scene', { background: `rgb(${this.mist})` });
    this.layer = el('div', 'pm-scene-layer');
    this.img = el('div', 'pm-scene-img', { backgroundImage: `url(${src})`, filter: o.filter || '' });
    this.edgeL = cv(4, 4); this.edgeR = cv(4, 4); this.edgeL.className = this.edgeR.className = 'pm-edge';
    this.layer.append(this.edgeL, this.img, this.edgeR);
    this.veil = el('div', 'pm-scene-veil');
    this.el.append(this.layer, this.veil);
    loadImage(src).then(im => { if (im.naturalWidth) { this.im = im; this.aspect = im.naturalWidth / im.naturalHeight; this.layout(this.box); } });
  }
  get enabled() { return this.turn.enabled; }
  set enabled(v: boolean) { this.turn.enabled = v; }
  addLife(l: Life) { this.life = l; this.layer.insertBefore(l.canvas, this.edgeR); this.layout(this.box); }
  layout(b: Box) {
    this.box = b; Object.assign(this.el.style, { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' });
    if (!b.w) return;
    let ih = b.h * this.zoom, iw = ih * this.aspect;
    if (iw < b.w * 1.02) { iw = b.w * 1.02; ih = iw / this.aspect; }
    this.iw = iw; this.ih = ih;
    this.travelPx = this.travel * b.w;
    // 两端要补多少雾：保证转到头时屏幕仍被盖满（xBias 让图偏向一侧，补雾也随之不对称）
    this.ext = Math.max(0, (b.w + this.travelPx - iw) / 2 + Math.abs(this.xBias) * b.w + b.w * .05);
    Object.assign(this.layer.style, { width: iw + 'px', height: ih + 'px', left: ((b.w - iw) / 2 + this.xBias * b.w) + 'px', top: ((b.h - ih) * this.yBias) + 'px' });
    Object.assign(this.img.style, { width: iw + 'px', height: ih + 'px' });
    // 雾边：外延 ext，另与图交叠 ov
    const ov = Math.min(iw * .3, Math.max(b.w * .12, this.ext * .6));
    const E = this.ext;
    Object.assign(this.edgeL.style, { left: -E + 'px', width: (E + ov) + 'px', height: ih + 'px', display: E > 1 ? '' : 'none' });
    Object.assign(this.edgeR.style, { left: (iw - ov) + 'px', width: (E + ov) + 'px', height: ih + 'px', display: E > 1 ? '' : 'none' });
    const key = Math.round(E) + ':' + Math.round(ov) + ':' + Math.round(iw);
    if (this.im && E > 1 && key !== this.edgeKey) {
      this.edgeKey = key;
      for (const [cvs, side] of [[this.edgeL, 'l'], [this.edgeR, 'r']] as const) {
        const c = mistEdge(this.im, side, this.mist, ov / iw, E / iw); cvs.width = c.width; cvs.height = c.height; cvs.getContext('2d')!.drawImage(c, 0, 0);
      }
    }
    // 雾层铺满整个可转范围（含两端补的雾），免得雾带的边在雾里露出来
    this.layer.querySelectorAll<HTMLElement>('.pm-fog').forEach(f => { f.style.left = -E + 'px'; f.style.width = (iw + 2 * E) + 'px'; });
    if (this.life) this.life.resize(iw, ih);
    if (this.pano) this.panoLayout();
    this.apply();
  }
  /** 近景随转头的位移（像素） */
  shift(travel: number, ref = 0, lean = 0) { const t = this.turn, span = t.max - t.min; return -(t.p - ref) / span * travel + t.lean * lean; }
  frame(dt: number) {
    this.turn.frame(dt); this.apply();
    if (this.life) { this.life.step(dt); this.life.draw(); }
  }
  apply() {
    const off = this.shift(this.travelPx, 0, -this.box.w * .012);
    this.layer.style.transform = `translate3d(${off.toFixed(2)}px,0,0)`;
    for (const n of this.near) n.el.style.transform = `translate3d(${this.shift(n.travel, n.ref ?? 0, n.lean ?? -this.box.w * .03).toFixed(2)}px,0,0)`;
    if (this.pano) {
      const p = this.pano, k = p.w / (this.iw + 2 * this.ext), left = (this.box.w - this.iw) / 2 + this.xBias * this.box.w + off - this.ext;
      p.frame.style.transform = `translate3d(${(-left * k).toFixed(2)}px,0,0)`;
    }
  }
  /** 景让位：暗一点，好让字读得清（不用 CSS 滤镜：Safari 会丢掉大图层） */
  setDim(v: number, max = .2) { this.dimmed = v; this.veil.style.opacity = String(v * max); }
  private panoLayout() {
    const p = this.pano!, world = this.iw + 2 * this.ext, k = p.w / world, h = this.ih * k;
    Object.assign(p.el.style, { width: p.w + 'px', height: h + 'px' });
    Object.assign(p.img.style, { left: this.ext * k + 'px', width: this.iw * k + 'px' });
    p.frame.style.width = (this.box.w * k) + 'px';
    const e = (this.ext / world * 100).toFixed(1), e2 = (100 - this.ext / world * 100).toFixed(1), m = this.mist;
    (p.el.querySelector('.pm-pano-fade') as HTMLElement).style.background = `linear-gradient(90deg, rgba(${m},.9), rgba(${m},.35) ${e}%, rgba(${m},0) calc(${e}% + 14px), rgba(${m},0) calc(${e2}% - 14px), rgba(${m},.35) ${e2}%, rgba(${m},.9))`;
  }
  /** 小幅全景指示：整个可转的范围（两端是雾），白框是此刻看见的部分；点哪里就转向哪里 */
  makePano(src: string, label: string, w = 230) {
    const box = el('div', 'pm-pano', { width: w + 'px', background: `rgb(${this.mist})` });
    const img = el('div', 'pm-pano-img', { backgroundImage: `url(${src})` });
    const fade = el('b', 'pm-pano-fade');
    const frame = el('i'); box.append(img, fade, el('span', '', {}, label), frame);
    this.pano = { el: box, frame, img, w };
    this.panoLayout();
    box.addEventListener('pointerdown', e => {
      e.stopPropagation(); if (!this.turn.enabled) return;
      const r = box.getBoundingClientRect(), f = (e.clientX - r.left) / r.width, world = this.iw + 2 * this.ext;
      // 让点到的地方居中：解出对应的 p
      const u = f * world - this.ext, off = this.iw / 2 - this.xBias * this.box.w - u, t = this.turn;
      t.to(-off / this.travelPx * (t.max - t.min));
    });
    return box;
  }
}
