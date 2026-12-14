/* 载体：手卷、简册（由 concepts/scroll.js 移植，可连续展开 open 0–1）；景中的动：落叶、飞鸟、雾 */
import { paint, inkChars, inkState, rng, noiseLayer, cv, burnInk, type MatOpt, type Rng } from './materials';

type CSS = Partial<Record<string, string>>;
export const el = (tag: string, cls?: string, css?: CSS, html?: string) => {
  const d = document.createElement(tag); if (cls) d.className = cls; if (css) Object.assign(d.style, css); if (html != null) d.innerHTML = html; return d;
};
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

/** 一列竖排文字（逐字 span，墨色由浓到枯） */
export interface ColSpec { t: string; css?: CSS; cls?: string; line?: number; noink?: boolean }
export function inkColumn(c: ColSpec, base: CSS, seed: number, dry = .24) {
  const d = el('div', 'pm-col ' + (c.cls || ''), Object.assign({}, base, c.css || {}));
  if (c.line != null) d.dataset.line = String(c.line);
  const st = inkState(seed, c.noink ? 0 : dry);
  inkChars(c.t, st).forEach(s => d.appendChild(s));
  return d;
}

/* ── 纸本手卷：前隔水（绫）+ 纸 + 轴；竖排自右向左；乌丝栏 ──
 * 展开只改 transform：clip 右移、strip 反向左移（露出的宽度 = vis），轴随 lead 移动；不改 width/left，不触发重排 */
export interface HSOpt { w: number; h: number; colW: number; fs: number; ls?: number; cols: ColSpec[]; seed: number; paper?: string; silk?: string; age?: number; font?: string; dry?: number; margin?: number; res: number }
export class Handscroll {
  root: HTMLElement; clip: HTMLElement; strip: HTMLElement; lead: HTMLElement; roll: HTMLElement; rod: HTMLElement; tie: HTMLElement; shadow: HTMLElement;
  cols: HTMLElement[] = []; full: number; o: HSOpt; fw = 34; textAlpha = 1; private tieV = 1; private colA: number[] = [];
  constructor(parent: HTMLElement, o: HSOpt) {
    this.o = o; const ph = o.h, pw = o.w, fw = this.fw; this.full = pw + fw + 14;
    this.root = el('div', 'pm-hs', { position: 'absolute', right: '0', top: '0', width: this.full + 'px', height: ph + 'px' });
    this.shadow = el('div', '', { position: 'absolute', left: '8px', right: '-4px', top: '14px', bottom: '-18px', background: 'rgba(0,0,0,.45)', filter: 'blur(16px)', zIndex: '-1', transformOrigin: '100% 50%', willChange: 'transform' });
    this.root.appendChild(this.shadow);
    this.clip = el('div', '', { position: 'absolute', inset: '0', overflow: 'hidden' }); this.root.appendChild(this.clip);
    this.strip = el('div', '', { position: 'absolute', top: '0', right: '0', width: this.full + 'px', height: ph + 'px' }); this.clip.appendChild(this.strip);
    // 天杆
    this.strip.appendChild(el('div', '', { position: 'absolute', right: '0', top: '-3px', width: '7px', height: (ph + 6) + 'px', background: 'linear-gradient(90deg,#2a1c12,#6a4a30 45%,#24170e)', borderRadius: '2px' }));
    // 前隔水：淡青绫
    const ge = el('div', '', { position: 'absolute', right: '7px', top: '0', width: fw + 'px', height: ph + 'px', overflow: 'hidden' });
    paint(ge, 'silk', fw, ph, { color: o.silk || '#b9bfb4', age: .5, seed: o.seed + 5, res: o.res });
    this.strip.appendChild(ge);
    // 纸
    const paper = el('div', '', { position: 'absolute', right: (fw + 7) + 'px', top: '0', width: pw + 'px', height: ph + 'px', boxShadow: 'inset 0 0 0 .5px rgba(60,40,20,.25)', isolation: 'isolate' });
    paint(paper, 'paper', pw, ph, { color: o.paper || '#d9c592', age: o.age ?? .75, seed: o.seed, res: o.res });
    this.strip.appendChild(paper);
    // 乌丝栏
    const cw = o.colW, n = o.cols.length, top = o.margin || 30;
    paper.appendChild(el('div', '', { position: 'absolute', right: '20px', top: top + 'px', width: (n * cw) + 'px', height: (ph - top * 2) + 'px', mixBlendMode: 'multiply', opacity: '.5',
      backgroundImage: `repeating-linear-gradient(90deg, rgba(40,30,20,.55) 0 .8px, transparent .8px ${cw}px)`, borderTop: '1px solid rgba(40,30,20,.5)', borderBottom: '1px solid rgba(40,30,20,.5)', borderRight: '.8px solid rgba(40,30,20,.55)' }));
    // 文字
    const tx = el('div', '', { position: 'absolute', right: '20px', top: (top + 8) + 'px', display: 'flex', flexDirection: 'row-reverse' });
    const base: CSS = { width: cw + 'px', writingMode: 'vertical-rl', textOrientation: 'upright', fontFamily: o.font || 'var(--kai)', fontSize: o.fs + 'px', letterSpacing: (o.ls ?? 4) + 'px', lineHeight: cw + 'px', color: '#1d1712', mixBlendMode: 'multiply', filter: 'url(#pm-ink)' };
    o.cols.forEach((c, i) => { const d = inkColumn(c, base, 101 + i * 13 + o.seed, o.dry ?? .28); this.cols.push(d); tx.appendChild(d); });
    paper.appendChild(tx);
    // 轴：卷着的纸 + 轴杆（放在 lead 里，随露出的左缘移动）
    this.lead = el('div', '', { position: 'absolute', left: '0', top: '0', width: '0', height: ph + 'px' });
    this.roll = el('div', '', { position: 'absolute', left: '-18px', top: '-2px', width: '36px', height: (ph + 4) + 'px', borderRadius: '18px / 8px', background: `linear-gradient(90deg, rgba(0,0,0,.35), transparent 30%, rgba(255,240,210,.18) 55%, rgba(0,0,0,.4)), ${o.paper || '#d9c592'}` });
    this.rod = el('div', '', { position: 'absolute', left: '-5px', top: '-16px', width: '10px', height: (ph + 32) + 'px', borderRadius: '4px', background: 'linear-gradient(90deg,#1d130c,#7a5838 40%,#3a2617 70%,#150d08)', boxShadow: '0 6px 12px rgba(0,0,0,.5)' });
    this.tie = el('div', '', { position: 'absolute', left: '-8px', top: (ph * .46) + 'px', width: '56px', height: '6px', background: 'linear-gradient(180deg,#6b4456,#3a2030)', borderRadius: '2px', boxShadow: '0 2px 3px rgba(0,0,0,.4)', transformOrigin: '0 50%' });
    this.lead.append(this.roll, this.rod, this.tie);
    this.root.appendChild(this.lead);
    parent.appendChild(this.root);
    this.setOpen(0);
  }
  /** 把墨烧进 canvas（须在入文档、字体就绪后调用） */
  burn(res: number) { this.cols.forEach((c, i) => burnInk(c, { res, seed: this.o.seed + i * 7 })); }
  /** 动画期间提示合成层；结束后撤掉，免得常驻占显存 */
  animating(on: boolean) { const w = on ? 'transform' : ''; this.clip.style.willChange = this.strip.style.willChange = this.lead.style.willChange = w; }
  /** 展开程度 0–1；字随纸露出一列列显出 */
  setOpen(t: number) {
    const open = clamp(t), full = this.full, vis = Math.max(16, full * open), roll = 14 + 22 * (1 - open), off = full - vis;
    this.clip.style.transform = `translate3d(${off.toFixed(2)}px,0,0)`;
    this.strip.style.transform = `translate3d(${(-off).toFixed(2)}px,0,0)`;
    this.lead.style.transform = `translate3d(${off.toFixed(2)}px,0,0)`;
    this.shadow.style.transform = `scaleX(${(vis / full).toFixed(4)})`;
    this.roll.style.transform = `scaleX(${(roll / 36).toFixed(3)})`;
    this.tieW = Math.min(vis, 40) + 16; this.tieT();
    const cw = this.o.colW, seen = vis - roll * .5;
    this.cols.forEach((c, k) => { const right = this.fw + 7 + 20 + k * cw; const f = clamp((seen - right - cw * .35) / (cw * 1.1));
      const a = +(f * f * (3 - 2 * f) * this.textAlpha).toFixed(3); if (a !== this.colA[k]) { this.colA[k] = a; c.style.opacity = String(a); } });
  }
  private tieW = 56;
  private tieT() { const v = this.tieV; this.tie.style.transform = `translateY(${(1 - v) * 26}px) rotate(${(1 - v) * 8}deg) scaleX(${(this.tieW / 56).toFixed(3)})`; }
  /** 系带：1 系着，0 解开（下滑淡去） */
  setTie(v: number) { this.tieV = clamp(v); this.tie.style.opacity = String(this.tieV); this.tieT(); this.tie.style.display = v <= 0 ? 'none' : ''; }
}

/* ── 竹简册：一简一行，两道编绳；从右向左展开，左端为卷起的简 ──
 * 同手卷：展开只改 transform（clip/strip 反向平移、编绳与阴影 scaleX、每简 rotateY），暗面用一层罩的 opacity 代替 filter */
export interface SlipItem { t: string; end?: boolean; line?: number; stanza?: number }
export interface SLOpt { list: SlipItem[]; h: number; slipW: number; gap: number; fs: number; ls: number; font?: string; textTop?: number; res: number }
export class Slips {
  root: HTMLElement; clip: HTMLElement; strip: HTMLElement; lead: HTMLElement; bundle: HTMLElement; tie: HTMLElement; o: SLOpt; full: number; shadow: HTMLElement; cords: HTMLElement;
  slips: HTMLElement[] = []; shades: HTMLElement[] = []; texts: HTMLElement[] = []; textAlpha = 1; private tieV = 1; private tieS = 1; private st: string[] = []; private ta = -1;
  constructor(parent: HTMLElement, o: SLOpt) {
    this.o = o; const sh = o.h, sw = o.slipW, gap = o.gap, n = o.list.length; this.full = n * (sw + gap);
    this.root = el('div', 'pm-sl', { position: 'absolute', right: '0', top: '0', width: this.full + 'px', height: sh + 'px' });
    this.shadow = el('div', '', { position: 'absolute', left: '10px', right: '0', top: '20px', bottom: '-16px', background: 'rgba(0,0,0,.42)', filter: 'blur(14px)', zIndex: '-1', transformOrigin: '100% 50%', willChange: 'transform' });
    this.root.appendChild(this.shadow);
    this.clip = el('div', '', { position: 'absolute', left: '0', right: '0', top: '-12px', bottom: '-12px', overflow: 'hidden' }); this.root.appendChild(this.clip);
    this.strip = el('div', '', { position: 'absolute', right: '0', top: '12px', width: this.full + 'px', height: sh + 'px', perspective: '900px' }); this.clip.appendChild(this.strip);
    o.list.forEach((t, k) => {
      const i = n - 1 - k;
      const b = el('div', 'pm-slip', { position: 'absolute', left: (i * (sw + gap)) + 'px', top: ((i * 7) % 5 - 2) + 'px', width: sw + 'px', height: sh + 'px', borderRadius: '2px', transformOrigin: '100% 50%', isolation: 'isolate' });
      paint(b, 'bamboo', sw, sh, { seed: 200 + k * 7, color: ['#a98a58', '#a4854f', '#ad8f5e', '#9f8150'][k % 4], res: o.res });
      if (t.t) {
        const tx = el('div', 'pm-col', { position: 'absolute', left: '0', right: '0', top: (o.textTop || 34) + 'px', writingMode: 'vertical-rl', textOrientation: 'upright', display: 'flex', alignItems: 'center', fontFamily: o.font || 'var(--li)', fontSize: o.fs + 'px', letterSpacing: o.ls + 'px', color: '#1a120b', mixBlendMode: 'multiply', filter: 'url(#pm-ink)' });
        if (t.line != null) tx.dataset.line = String(t.line);
        inkChars(t.t, inkState(300 + k * 11, .2)).forEach(s => tx.appendChild(s));
        if (t.end) tx.appendChild(el('span', 'pm-dot', { display: 'inline-block', width: '6px', height: '6px', background: '#1a120b', marginTop: '8px' }));
        b.appendChild(tx); this.texts.push(tx);
      }
      // 转过去的简背光：一层罩（只改 opacity）
      const shade = el('div', '', { position: 'absolute', inset: '0', background: '#140c04', opacity: '0', borderRadius: '2px', pointerEvents: 'none' });
      b.appendChild(shade); this.shades.push(shade);
      if (t.stanza != null) b.dataset.stanza = String(t.stanza);
      this.slips.push(b); this.strip.appendChild(b);
    });
    // 编绳（随露出的宽度 scaleX）
    this.cords = el('div', '', { position: 'absolute', left: '-6px', right: '-4px', top: '0', height: sh + 'px', zIndex: '3', pointerEvents: 'none', transformOrigin: '100% 50%' });
    [22, sh - 26].forEach(y => this.cords.appendChild(el('div', '', { position: 'absolute', left: '0', right: '0', top: y + 'px', height: '3px', background: 'linear-gradient(180deg,#5a4630,#2e2318)', opacity: '.85', borderRadius: '2px' })));
    this.root.appendChild(this.cords);
    this.lead = el('div', '', { position: 'absolute', left: '0', top: '0', width: '0', height: sh + 'px', zIndex: '4' });
    this.bundle = el('div', '', { position: 'absolute', left: '-60px', width: '66px', top: '-6px', height: (sh + 12) + 'px', transformOrigin: '100% 50%', borderRadius: '33px / 10px',
      background: 'repeating-linear-gradient(90deg, #6b5230 0 3px, #9a7c4c 3px 7px), #8a6c40', boxShadow: 'inset -6px 0 10px rgba(0,0,0,.45), inset 6px 0 8px rgba(255,230,180,.15), 0 8px 16px rgba(0,0,0,.5)' });
    this.tie = el('div', '', { position: 'absolute', left: '-64px', width: '74px', top: (sh * .5 - 2) + 'px', height: '5px', zIndex: '1', transformOrigin: '100% 50%', background: 'linear-gradient(180deg,#6a5236,#2e2318)', borderRadius: '2px', boxShadow: '0 2px 3px rgba(0,0,0,.45)' });
    this.lead.append(this.bundle, this.tie);
    this.root.appendChild(this.lead);
    parent.appendChild(this.root);
    this.setOpen(0);
  }
  burn(res: number) {
    // 量字位时简不能是转着的（rotateY 会让包围盒变形）
    const keep = this.slips.map(b => b.style.transform); this.slips.forEach(b => b.style.transform = 'none');
    this.texts.forEach((t, i) => burnInk(t, { res, seed: 300 + i * 11 }));
    this.slips.forEach((b, k) => b.style.transform = keep[k]);
  }
  animating(on: boolean) { const w = on ? 'transform' : ''; this.clip.style.willChange = this.strip.style.willChange = this.lead.style.willChange = this.cords.style.willChange = w; this.slips.forEach(b => b.style.willChange = w); }
  setOpen(t: number) {
    const open = clamp(t), full = this.full, vis = full * open, d = 26 + 40 * (1 - open), sw = this.o.slipW, gap = this.o.gap, off = full - Math.max(vis, 1);
    this.clip.style.transform = `translate3d(${off.toFixed(2)}px,0,0)`;
    this.strip.style.transform = `translate3d(${(-off).toFixed(2)}px,0,0)`;
    this.lead.style.transform = `translate3d(${off.toFixed(2)}px,0,0)`;
    this.shadow.style.transform = `scaleX(${(Math.max(vis, 1) / full).toFixed(4)})`;
    this.cords.style.transform = `scaleX(${((vis + 10) / (full + 10)).toFixed(4)})`;
    this.bundle.style.transform = `scaleX(${(d / 66).toFixed(3)})`; this.bundle.style.opacity = open >= .999 ? '0' : '1';
    this.tieS = (d + 8) / 74; this.tieT();
    this.slips.forEach((b, k) => { const right = k * (sw + gap); const f = clamp((vis - right) / (sw + gap) * .9);
      const tf = f >= 1 ? 'none' : `rotateY(${(-(1 - f) * 75).toFixed(1)}deg)`;
      if (tf !== this.st[k]) { this.st[k] = tf; b.style.transform = tf; this.shades[k].style.opacity = (.45 * (1 - f)).toFixed(3); } });
    if (this.textAlpha !== this.ta) { this.ta = this.textAlpha; this.texts.forEach(tx => { tx.style.opacity = String(this.textAlpha); }); }
  }
  private tieT() { const v = this.tieV; this.tie.style.transform = `translateY(${(1 - v) * 30}px) rotate(${(1 - v) * -10}deg) scaleX(${this.tieS.toFixed(3)})`; }
  setTie(v: number) { this.tieV = clamp(v); this.tie.style.opacity = String(this.tieV); this.tieT(); this.tie.style.display = v <= 0 ? 'none' : ''; }
}

/* ── 景中的动 ── */
interface Leaf { x: number; y: number; vx: number; vy: number; d: number; a: number; va: number; ph: number; c: string; life: number; end: number }
interface Bird { cx: number; cy: number; rx: number; ry: number; w: number; ang: number; s: number; fl: number; fr: number; glide: number }
export class Life {
  canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; W = 0; H = 0; k = 1; r: Rng;
  leaves: Leaf[] = []; birds: Bird[] = []; leafN: number; leafBox: number[]; leafRate = 1; birdExcite = 1; alpha = 1; t = 0;
  constructor(o: { leaves?: { n: number; box: number[] }; birds?: [number, number, number, number][]; seed?: number }) {
    this.canvas = cv(4, 4); this.canvas.className = 'pm-fx'; this.ctx = this.canvas.getContext('2d')!; this.r = rng(o.seed || 4);
    this.leafN = o.leaves?.n || 0; this.leafBox = o.leaves?.box || [.6, .98, .08, .62];
    const r = this.r;
    (o.birds || []).forEach(([cx, cy, n, sp]) => { for (let i = 0; i < n; i++) this.birds.push({ cx: cx + (r() - .5) * sp, cy: cy + (r() - .5) * sp * .5, rx: sp * (.25 + r() * .5), ry: sp * (.08 + r() * .12),
      w: (.12 + r() * .14) * (r() < .5 ? 1 : -1), ang: r() * 6.28, s: 3 + r() * 4, fl: r() * 6, fr: 7 + r() * 5, glide: r() * 4 }); });
    for (let i = 0; i < this.leafN; i++) this.spawn(true);
  }
  resize(w: number, h: number) { const k = 1; /* 落叶飞鸟本就是虚的，1 倍足够；整幅 1.5 倍的画布每帧上传太重 */ this.k = k; this.W = w; this.H = h; this.canvas.width = Math.round(w * k); this.canvas.height = Math.round(h * k);
    Object.assign(this.canvas.style, { width: w + 'px', height: h + 'px' }); }
  spawn(init = false) {
    const r = this.r, [x0, x1, y0, y1] = this.leafBox, d = r();
    this.leaves.push({ x: x0 + r() * (x1 - x0 + .06), y: init ? y0 + r() * (y1 - y0) : y0 - .04 - r() * .1, vx: -(.010 + d * .016), vy: .028 + d * .05, d, a: r() * 6.28, va: (r() - .5) * 6, ph: r() * 6.28,
      c: ['#7a4f26', '#94632f', '#5e3c1c', '#a8783c'][(r() * 4) | 0], life: 0, end: y1 + (r() - .3) * .12 });
  }
  step(dt: number) {
    this.t += dt; const t = this.t;
    const want = Math.round(this.leafN * this.leafRate);
    this.leaves = this.leaves.filter(l => l.y < l.end + .05);
    while (this.leaves.length < want) this.spawn();
    for (const l of this.leaves) { const g = 1 + .5 * Math.sin(t * .7 + l.ph);
      l.x += (l.vx * g + Math.sin(t * 1.9 + l.ph) * .006) * dt; l.y += (l.vy + Math.cos(t * 2.3 + l.ph) * .008) * dt; l.a += l.va * dt; }
    for (const b of this.birds) { b.ang += b.w * dt * this.birdExcite; b.glide -= dt; if (b.glide < -1.2) b.glide = 1 + Math.random() * 3; if (b.glide < 0) b.fl += b.fr * dt * (.8 + .4 * this.birdExcite); }
  }
  draw() {
    const x = this.ctx, k = this.k, W = this.W, H = this.H, u = W / 1600; x.setTransform(k, 0, 0, k, 0, 0); x.clearRect(0, 0, W, H);
    x.globalAlpha = 1;
    for (const l of this.leaves) {
      const px = l.x * W, py = l.y * H, s = (1.6 + l.d * 4.5) * u * 1.15, fade = clamp((l.end + .05 - l.y) / .08) * clamp((l.y - this.leafBox[2] + .14) / .06);
      x.save(); x.translate(px, py); x.globalAlpha = (.25 + l.d * .45) * fade * this.alpha;
      x.strokeStyle = 'rgba(120,80,40,.18)'; x.lineWidth = s * .8; x.beginPath(); x.moveTo(0, 0); x.lineTo(s * 4, -s * 5); x.stroke();
      x.rotate(l.a); x.fillStyle = l.c; x.beginPath(); x.ellipse(0, 0, s, Math.max(.3, s * .38 * Math.abs(Math.cos(l.a * .7))) + s * .06, 0, 0, 7); x.fill(); x.restore();
    }
    x.strokeStyle = `rgba(30,26,24,${.75 * this.alpha})`; x.lineWidth = 1.1 * u * 1.1; x.lineCap = 'round';
    for (const b of this.birds) {
      const px = (b.cx + Math.cos(b.ang) * b.rx) * W, py = (b.cy + Math.sin(b.ang) * b.ry) * H, s = b.s * u * 1.1, f = b.glide < 0 ? Math.sin(b.fl) : .35;
      const tip = s * (.3 - .55 * f), ctl = s * (.6 - .5 * f);
      x.beginPath(); x.moveTo(px - s, py - tip); x.quadraticCurveTo(px - s * .4, py - ctl, px, py); x.quadraticCurveTo(px + s * .4, py - ctl, px + s, py - tip); x.stroke();
    }
  }
}

/** 雾：无缝的柔云，缓缓漂移（左右往返） */
export function fogLayer(seed: number, opacity: number) {
  const W = 1024, H = 420, r = rng(seed), c = cv(W, H), x = c.getContext('2d')!;
  const a = noiseLayer(W, H, 170, r, 1), b = noiseLayer(W, H, 60, r, .8);
  x.drawImage(a, 0, 0); x.globalCompositeOperation = 'soft-light'; x.drawImage(b, 0, 0); x.globalCompositeOperation = 'source-over';
  const id = x.getImageData(0, 0, W, H), d = id.data;
  for (let y = 0; y < H; y++) { const vy = Math.sin(y / H * Math.PI); for (let X = 0; X < W; X++) { const i = (y * W + X) * 4, v = d[i];
    d[i] = 236; d[i + 1] = 238; d[i + 2] = 240; d[i + 3] = clamp((v - 100) / 90) * 255 * vy; } }
  x.putImageData(id, 0, 0);
  const e = el('div', 'pm-fog', { opacity: String(opacity), backgroundImage: `url(${c.toDataURL()})` });
  return e;
}
export type { MatOpt };
