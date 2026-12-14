/* 各载体的诗页：纸卷 scroll · 简册 slips · 题壁 wall · 诗碑 stele · 原迹 original · 纸笺 sheet
 * 每页提供 intro(t 秒, 0–2.8)、outro(u 0–1)、layout()、frame(dt)。时序见概念图 17：
 * 落下 0–0.6 · 解带 0.6–0.9 · 展开 0.9–2.4（字一列列显出）· 景让位 2.4–2.8 · 读 */
import type { Poem } from '../data/poems';
import { paint, resFor, inkChars, inkState, texture, type Burnt, burnInk } from './materials';
import { el, Handscroll, Slips, Life, fogLayer, inkColumn, type ColSpec, type SlipItem } from './carriers';
import { Scene, Turn } from './scene';
import { buildSheet, applyGloss, type Sheet } from './sheet';
import { portrait } from '../ui/portrait';

export const INTRO = 2.8;
export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
export const sm = (t: number) => { t = clamp(t); return t * t * (3 - 2 * t); };
export const eio = (t: number) => { t = clamp(t); return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
export const eout = (t: number) => 1 - Math.pow(1 - clamp(t), 3);

export interface Ctx {
  poem: Poem; vw: number; vh: number; s: number;
  goAuthor: () => void; goQuote: () => void;
  tip: (target: HTMLElement | null, text?: string) => void;
}
export interface Page {
  el: HTMLElement; scene?: Scene; theme: 'dark' | 'light';
  modes: [string, string][]; mode?: (k: string) => void; startMode?: string;
  pano?: HTMLElement; where?: string; turn?: Turn;
  /** 字体就绪、布局完成后调用一次：把墨烧进画布等 */
  prepare?(): void;
  /** 需要先解码的图（返回 Promise） */
  decode?(): Promise<unknown>;
  introDone?(): void;
  intro(t: number): void; outro(u: number): void; layout(): void; frame?(dt: number): void; aim?(xn: number): void;
}

/** 展开时让露出的部分保持居中（两手同时向两边展开） */
const centerShift = (full: number, op: number) => (full - Math.max(16, full * op)) / 2;
/** 1600×900 设计舞台，等比放进视口 */
export function fitStage(stage: HTMLElement, vw: number, vh: number, W = 1600, H = 900) {
  const s = Math.min(vw / W, vh / H);
  stage.style.transform = `translate(${((vw - W * s) / 2).toFixed(1)}px,${((vh - H * s) / 2).toFixed(1)}px) scale(${s})`;
  return s;
}
const stageEl = () => el('div', 'pm-stage');
// 手机长卷从最右边的题名起读。外层只占实际绘制的纸宽，防止缩放前的空白也参与滚动。
function strip(content:HTMLElement) {
  const frame=el('div','pm-strip'),bed=el('div','pm-strip-bed');
  frame.appendChild(bed);
  return (w:number,h:number,min:number,left=0,top=0)=>{
    if(!portrait()){
      if(frame.parentElement)frame.replaceWith(content);
      return false;
    }
    if(content.parentElement!==bed){
      content.replaceWith(frame);bed.appendChild(content);
    }
    const scale=Math.min(1.1,frame.clientHeight/h,Math.max(min,frame.clientWidth/w));
    bed.style.width=Math.ceil(w*scale)+'px';bed.style.height=Math.ceil(h*scale)+'px';
    Object.assign(content.style,{left:-left*scale+'px',top:-top*scale+'px',transform:'scale('+scale+')'});
    frame.classList.toggle('wide',w*scale>frame.clientWidth+1);
    return true;
  };
}
function fitCarrier(stage:HTMLElement,c:Ctx,width:number,height:number,top:number,left:number){
  if(!portrait(c.vw,c.vh))return fitStage(stage,c.vw,c.vh);
  const s=Math.min((c.vw-24)/width,(c.vh-230)/height);
  const x=(c.vw-width*s)/2-left*s, y=(c.vh-height*s)/2-top*s;
  stage.style.transform='translate('+x+'px,'+y+'px) scale('+s+')';
}
function glossTips(c: Ctx, root: HTMLElement, gloss?: [string, string][]) {
  if (!gloss) return;
  root.addEventListener('pointerover', e => { const t = (e.target as HTMLElement).closest<HTMLElement>('.pm-gl'); if (t) { const g = gloss[+t.dataset.g!]; c.tip(t, `<b>${g[0]}</b>　${g[1]}`); } });
  root.addEventListener('pointerout', e => { if ((e.target as HTMLElement).closest('.pm-gl')) c.tip(null); });
}
function captionHTML(p: Poem) {
  const sc = p.scene!; const [head, ...rest] = sc.caption.split('　');
  return `<em>${sc.kind}</em><b>${head}</b>${p.context ? `<br>${p.context}` : ''}${rest.length ? `<br>${rest.join('　')}` : ''}<small>文本　${p.src}</small>`;
}

/** 载体“让开”：转头看景时，把手里的卷/简放低（只改 transform），停下一会儿再举回来 */
function holder(stage: HTMLElement) {
  const hold = el('div', 'pm-hold'); stage.appendChild(hold);
  let last = -1;
  return { el: hold, set(a: number, drop: number, lean = 0) {
    const k = +a.toFixed(3); if (k === last && !lean) return; last = k;
    hold.style.transform = k > 0 || lean ? `translate3d(${(lean).toFixed(1)}px,${(k * drop).toFixed(1)}px,0) scale(${(1 - .05 * k).toFixed(4)})` : '';
  } };
}
/* ═════ 纸卷在景中展开（登高） ═════ */
export function scrollPage(c: Ctx): Page {
  const p = c.poem, sc = p.scene!;
  const page = el('div', 'pm-page');
  const scene = new Scene(sc.img, { zoom: 1.08, mist: '200,199,192', travel: .62 });
  const life = new Life({ leaves: { n: 24, box: [.6, .98, .04, .62] }, birds: [[.47, .19, 7, .08], [.58, .27, 4, .05]], seed: 5 });
  scene.addLife(life);
  const shade = el('div', 'pm-shade', { background: 'linear-gradient(180deg, rgba(0,0,0,.2), transparent 22%, transparent 50%, rgba(10,8,6,.55))' });
  const stage = stageEl(); page.append(scene.el, shade, stage);
  const hold = holder(stage);

  const K = 1.28, colW = 48, h = 300;
  const maxLen = Math.max(...p.lines.map(l => [...l].length)), pitch = 29;
  const cols: ColSpec[] = [{ t: p.title, css: { fontSize: '27px' } },
    { t: p.author, cls: 'pm-author pm-link', css: { fontSize: '17px', paddingTop: Math.max(0, maxLen * pitch - [...p.author].length * 21 - 2) + 'px', color: '#4a3c2e' } },
    ...p.lines.map((l, i) => ({ t: l, line: i }))];
  const w = cols.length * colW + 64, full = w + 34 + 14;
  const top = 900 - 62 - h * K;
  const wrap = el('div', 'pm-carrier', { left: ((1600 - full * K) / 2 + 10) + 'px', top: top + 'px', width: full + 'px', height: h + 'px', transform: `scale(${K})` });
  const drop = el('div', '', { position: 'absolute', inset: '0' }); wrap.appendChild(drop); hold.el.appendChild(wrap);
  const res = resFor(portrait() ? .7 : c.s * K);
  const hs = new Handscroll(drop, { w, h, colW, fs: 25, ls: 4, cols, seed: 11, res });
  hs.cols[1].addEventListener('click', c.goAuthor); hs.cols[1].title = '去' + p.author + '处';
  applyGloss(hs.cols, p.gloss); glossTips(c, wrap, p.gloss);
  // 景随句动：读到“鸟飞回”，鸟群盘旋得急些；读到“落木萧萧下”，叶落渐密
  hs.cols.forEach(col => { const ln = col.dataset.line; if (ln == null) return;
    col.addEventListener('pointerenter', () => { if (ln === '1') life.birdExcite = 2.6; if (ln === '2' || ln === '3') life.leafRate = 3.2; });
    col.addEventListener('pointerleave', () => { life.birdExcite = 1; life.leafRate = 1; }); });
  let dim = 0;

  return {
    el: page, scene, turn: scene.turn, theme: 'dark', modes: [['orig', '原貌'], ['read', '读诗']],
    pano: scene.makePano(sc.img, '可左右转看'), where: captionHTML(p),
    layout() { scene.layout({ x: 0, y: 0, w: c.vw, h: c.vh }); fitCarrier(stage,c,full*K,h*K,top,wrap.offsetLeft); },
    prepare() { hs.burn(res); },
    intro(t) {
      const d = eout(seg(t, 0, .6));
      const op = eio(seg(t, .9, 2.4)); hs.setOpen(op); hs.animating(t > 0 && t < 2.4);
      drop.style.transform = `translate(${(-centerShift(full, op)).toFixed(1)}px, ${(-(1 - d) * 90).toFixed(1)}px)`; drop.style.opacity = String(seg(t, 0, .25));
      hs.setTie(1 - sm(seg(t, .6, .9)));
      dim = sm(seg(t, 2.4, 2.8));
      page.style.opacity = String(sm(seg(t, 0, .45)));
    },
    outro(u) {
      hs.textAlpha = 1 - sm(seg(u, 0, .3)); const op = 1 - eio(seg(u, .25, .92)); hs.setOpen(op); hs.animating(true); drop.style.transform = `translateX(${(-centerShift(full, op)).toFixed(1)}px)`;
      drop.style.opacity = String(1 - seg(u, .85, 1));
      scene.el.style.opacity = shade.style.opacity = String(1 - sm(seg(u, .35, 1)));
    },
    frame(dt) {
      scene.frame(dt); const a = scene.turn.actE;
      // 转头看景时：卷放低到只露轴头，景也不再压暗
      hold.set(a, 900 - top - 46); scene.setDim(dim * (1 - a), .14);
    },
  };
}

/* ═════ 简册在景中展开（蒹葭） ═════ */
export function slipsPage(c: Ctx): Page {
  const p = c.poem, sc = p.scene!;
  const page = el('div', 'pm-page');
  const scene = new Scene(sc.img, { zoom: 1.06, mist: '206,209,212', yBias: .35, travel: .95 });
  scene.veil.style.background = 'rgb(226,228,230)';
  // 雾：两层柔云缓缓往返
  const f1 = fogLayer(31, .55), f2 = fogLayer(57, .4); f2.classList.add('b');
  scene.layer.append(f1, f2);
  const fog = el('div', 'pm-shade', { background: 'linear-gradient(180deg, rgba(214,217,220,.15), rgba(214,217,220,.05) 40%, rgba(40,38,36,.28))' });
  const stage = stageEl(); page.append(scene.el, fog, stage);
  const hold = holder(stage);

  // 一简两句；章末加墨钉
  const list: SlipItem[] = [{ t: p.title }]; let st = 0;
  for (let i = 0; i < p.lines.length; i++) { const l = p.lines[i]; if (!l) { st++; continue; }
    const n = p.lines[i + 1]; if (n) { list.push({ t: l + n, line: i, stanza: st, end: !p.lines[i + 2] }); i++; } else list.push({ t: l, line: i, stanza: st, end: true }); }
  const K = 1.3, sh = 380, sw = 32, gap = 5, full = list.length * (sw + gap);
  const top = (900 - sh * K) / 2 - 6;
  const wrap = el('div', 'pm-carrier', { left: ((1600 - full * K) / 2 + 20) + 'px', top: top + 'px', width: full + 'px', height: sh + 'px', transform: `scale(${K})` });
  const drop = el('div', '', { position: 'absolute', inset: '0' }); wrap.appendChild(drop); hold.el.appendChild(wrap);
  const res = resFor(portrait() ? .8 : c.s * K);
  const sl = new Slips(drop, { list, h: sh, slipW: sw, gap, fs: 21, ls: 6, res });
  applyGloss(sl.texts, p.gloss); glossTips(c, wrap, p.gloss);

  // 三章三个时辰：读到哪一章，景里的光就跟着变（一层色罩的 opacity，不用 CSS 滤镜）
  const LIGHT = ['rgba(120,135,150,.30)', 'rgba(250,236,205,.16)', 'rgba(255,214,150,.22)'];
  const tint = el('div', 'pm-shade', { opacity: '0', transition: 'opacity 1.2s var(--ease), background-color 1.2s var(--ease)', mixBlendMode: 'soft-light' });
  page.insertBefore(tint, fog);
  const NAMES = [['一章', '白露为霜　晨雾'], ['二章', '白露未晞　日初'], ['三章', '白露未已　日升']];
  const legend = el('div', 'pm-stz', {}, NAMES.map(([a, b], i) => `<span data-s="${i}"><b>${a}</b>${b}</span>`).join(''));
  const setSt = (k: number | null) => { if (k != null) tint.style.backgroundColor = LIGHT[k]; tint.style.opacity = k == null ? '0' : '1';
    (page.parentElement || document).querySelectorAll<HTMLElement>('.pm-stz span').forEach(s => s.classList.toggle('on', +s.dataset.s! === k)); };
  sl.slips.forEach(b => { const k = b.dataset.stanza; if (k == null) return; b.addEventListener('pointerenter', () => setSt(+k)); b.addEventListener('pointerleave', () => setSt(null)); });
  let dim = 0;

  return {
    el: page, scene, turn: scene.turn, theme: 'light', modes: [['orig', '原貌'], ['read', '读诗']],
    pano: scene.makePano(sc.img, '可左右转看'), where: captionHTML(p) + legend.outerHTML,
    layout() { scene.layout({ x: 0, y: 0, w: c.vw, h: c.vh }); fitCarrier(stage,c,full*K,sh*K,top,wrap.offsetLeft); },
    prepare() { sl.burn(res); },
    intro(t) {
      const d = eout(seg(t, 0, .6));
      const op = eio(seg(t, .9, 2.4)); sl.setOpen(op); sl.animating(t > 0 && t < 2.4);
      drop.style.transform = `translate(${(-(full - full * op) / 2).toFixed(1)}px, ${(-(1 - d) * 80).toFixed(1)}px)`; drop.style.opacity = String(seg(t, 0, .25));
      sl.setTie(1 - sm(seg(t, .6, .9)));
      dim = sm(seg(t, 2.4, 2.8));
      page.style.opacity = String(sm(seg(t, 0, .45)));
    },
    outro(u) {
      sl.textAlpha = 1 - sm(seg(u, 0, .3)); const op = 1 - eio(seg(u, .25, .92)); sl.setOpen(op); sl.animating(true); drop.style.transform = `translateX(${(-(full - full * op) / 2).toFixed(1)}px)`;
      drop.style.opacity = String(1 - seg(u, .85, 1));
      scene.el.style.opacity = fog.style.opacity = String(1 - sm(seg(u, .35, 1)));
    },
    frame(dt) { scene.frame(dt); const a = scene.turn.actE; hold.set(a, 900 - top - 70); scene.setDim(dim * (1 - a), .16); },
    startMode: 'orig',
  };
}

/* ═════ 写在原处：题壁（题西林壁） ═════
 * 站在西林寺的廊下：左手是题了诗的粉壁，右手廊柱、栏杆外是庐山。
 * 整条廊是一层近景（墙、柱、檐、栏、地），转头时移得多，可以整个移出画面，让庐山铺满；远山只移一小段。 */
export function wallPage(c: Ctx): Page {
  const p = c.poem, sc = p.scene!;
  const page = el('div', 'pm-page pm-wallpage');
  const [, ...capRest] = sc.caption.split('　');
  const scene = new Scene(sc.img, { zoom: 1.04, mist: '205,214,226', yBias: .56, xBias: .06, travel: .4, start: -1 });
  scene.img.style.filter = 'saturate(.85) brightness(1.02)';
  const front = el('div', 'pm-abs pm-front', { left: '0', top: '0' });
  const floor = el('div', 'pm-abs', { background: 'linear-gradient(180deg, #5d584f, #3e3a34)' });
  const rail = el('div', 'pm-abs');
  const fill = el('div', 'pm-abs', { background: 'linear-gradient(90deg, #cfc8b9, #ddd7ca)' });
  const wall = el('div', 'pm-abs pm-wall', { overflow: 'hidden', boxShadow: '14px 0 30px rgba(0,0,0,.25)', isolation: 'isolate' });
  const lit = el('div', 'pm-abs', { inset: '0', background: 'linear-gradient(90deg, rgba(40,30,20,.22), rgba(40,30,20,0) 55%, rgba(255,250,235,.08))', zIndex: '1' });
  const verse = el('div', 'pm-verse', { zIndex: '2' });
  const colEls: HTMLElement[] = [];
  [p.title, ...p.lines].forEach((l, i) => { const d = el('div', 'pm-col' + (i === 0 ? ' tt' : '')); if (i) d.dataset.line = String(i - 1);
    inkChars(l, inkState(700 + i * 19, .3)).forEach(s => d.appendChild(s)); verse.appendChild(d); colEls.push(d); });
  applyGloss(colEls, p.gloss);
  const flk = el('canvas', 'pm-abs', { zIndex: '3', pointerEvents: 'none' }) as HTMLCanvasElement;
  wall.append(lit, verse, flk);
  const plinth = el('div', 'pm-abs', { background: 'linear-gradient(180deg, #6d675d, #4c4740)', boxShadow: 'inset 0 3px 0 rgba(255,255,255,.08), inset 0 -20px 30px rgba(0,0,0,.35)' });
  const col1 = el('div', 'pm-abs pm-pillar'), col2 = el('div', 'pm-abs pm-pillar');
  const eave = el('div', 'pm-abs pm-eave');
  const lab = el('div', 'pm-lab', {}, `<b>庐山西林寺</b><br>${p.context || ''}`);
  front.append(floor, rail, fill, wall, plinth, col1, col2, eave, lab);
  page.append(scene.el, front);
  const near = { el: front, travel: 0, ref: -1 };
  scene.near.push(near);
  let wallKey = '', burnt: { b: Burnt | null; n: number }[] = [], vk = 1, dim = 0;
  const pano = scene.makePano(sc.img, '可左右转看');

  return {
    el: page, scene, turn: scene.turn, theme: 'dark', modes: [['orig', '原貌'], ['read', '读诗']], pano,
    where: `<em>${sc.kind}</em>${capRest.join('　')}<small>文本　${p.src}</small>`,
    layout() {
      const { vw, vh } = c, s = Math.min(vw / 1600, vh / 900);
      const eaveH = 74 * s, plH = 92 * s, wallW = Math.round(Math.max(vw * .52, Math.min(vw * .62, 700 * s + 120 * s))), colW = 46 * s, wallH = Math.round(vh - plH);
      const vx = wallW + colW - 8 * s;
      // 近景要移多远：转到头时，墙和第一根柱整个出画，再多出三成屏宽；第二根柱此时停在屏右一成处
      const T = Math.round(vx + vw * .3), x2 = vw * .9 + T, W = Math.round(x2 + colW + vw * .5);
      near.travel = T; scene.turn.span = T * .95;
      scene.layout({ x: 0, y: 0, w: vw, h: vh });
      Object.assign(front.style, { width: W + 'px', height: vh + 'px' });
      Object.assign(fill.style, { left: -400 + 'px', top: '0', width: 400 + 'px', height: vh + 'px' });
      Object.assign(floor.style, { left: wallW + 'px', width: (W - wallW) + 'px', bottom: '0', height: plH + 'px' });
      Object.assign(rail.style, { left: vx + 'px', width: (W - vx) + 'px', bottom: plH + 'px', height: 120 * s + 'px' });
      rail.innerHTML = '';
      [0, 62].forEach(y => rail.appendChild(el('b', '', { top: y * s + 'px', height: 8 * s + 'px' })));
      for (let x = 0; x < W - vx; x += 27 * s) rail.appendChild(el('s', '', { left: x + 'px', width: 6 * s + 'px', height: 112 * s + 'px' }));
      Object.assign(wall.style, { left: '0', top: '0', width: wallW + 'px', height: wallH + 'px' });
      const key = wallW + 'x' + wallH;
      if (key !== wallKey) { wallKey = key; wall.querySelector('.pm-mat')?.remove(); paint(wall, 'plaster', wallW, wallH, { color: '#e4dfd2', seed: 7, damp: .7, res: Math.min(2, window.devicePixelRatio || 1) }); }
      Object.assign(plinth.style, { left: -400 + 'px', bottom: '0', width: (wallW + 400) + 'px', height: plH + 'px' });
      Object.assign(col1.style, { left: (wallW - 8 * s) + 'px', top: '0', width: colW + 'px', height: vh + 'px' });
      Object.assign(col2.style, { left: x2 + 'px', top: '0', width: colW + 'px', height: vh + 'px' });
      Object.assign(eave.style, { left: -400 + 'px', top: '0', width: (W + 400) + 'px', height: eaveH + 'px' });
      eave.innerHTML = ''; for (let x = 8 * s; x < W + 400; x += 27 * s) eave.appendChild(el('i', '', { left: x + 'px', width: 18 * s + 'px', height: 14 * s + 'px', bottom: (-12 * s) + 'px' }));
      // 字：竖排行书，在墙面居中略偏右
      const k = portrait(vw,vh)?Math.min(wallW*.88/verse.offsetWidth,(vh-235)/verse.offsetHeight):s * 1.08; vk = k;
      verse.style.transform = `scale(${k})`;
      const vwid = verse.offsetWidth, vht = verse.offsetHeight;
      const vl = (wallW - vwid * k) / 2 + 20 * s, vt = eaveH + (wallH - eaveH - vht * k) * .42;
      Object.assign(verse.style, { left: vl + 'px', top: vt + 'px' });
      Object.assign(lab.style, { left: (vx + 46 * s) + 'px', top: (eaveH + 40 * s) + 'px' });
      // 灰皮剥落：一处擦过字的边角（字仍可辨），两处在空墙
      const target = colEls[2]?.children[3] as HTMLElement | undefined;
      let fx = .55, fy = .45;
      if (target) { fx = (vl + (target.offsetLeft + target.offsetWidth * 1.05 + colEls[2].offsetLeft) * k) / wallW; fy = (vt + (target.offsetTop + target.offsetHeight * .85) * k) / wallH; }
      const fres = Math.min(2, window.devicePixelRatio || 1);
      const fc = texture('flakes', wallW, wallH, { seed: 5, res: fres, at: [[fx, fy, 20 * k], [.86, .74, 18 * s], [.1, .86, 44 * s]] });
      flk.width = fc.width; flk.height = fc.height; flk.getContext('2d')!.drawImage(fc, 0, 0);
      Object.assign(flk.style, { left: '0', top: '0', width: wallW + 'px', height: wallH + 'px' });
    },
    prepare() {
      // 字一个个写上去：每列一张画布，逐字区域重画，不再逐字改 opacity + blur
      const res = resFor(vk);
      burnt = colEls.map((d, i) => { const b = burnInk(d, { res, seed: 700 + i * 19, hidden: true, bleed: .4 }); return { b, n: b?.n || 0 }; });
      colEls.forEach(d => d.querySelectorAll<HTMLElement>('.ch').forEach(ch => ch.style.opacity = ''));
    },
    intro(t) {
      page.style.opacity = String(sm(seg(t, 0, .6)));
      scene.img.style.transform = `scale(${(1.04 - .04 * eout(seg(t, 0, 1.6))).toFixed(4)})`;
      const n = burnt.reduce((a, x) => a + x.n, 0), w = seg(t, .75, 2.45) * (n + 2);
      let i = 0; for (const { b, n: m } of burnt) for (let k = 0; k < m; k++, i++) b!.setChar(k, clamp(w - i));
      dim = sm(seg(t, 2.4, 2.8));
    },
    outro(u) {
      verse.style.opacity = String(1 - sm(seg(u, 0, .4)));
      page.style.opacity = String(1 - sm(seg(u, .3, 1)));
    },
    frame(dt) { scene.frame(dt); scene.setDim(dim * (1 - scene.turn.actE), .1); },
  };
}

/* ═════ 诗碑（枫桥夜泊）：碑在就看碑，旁出释文笺 ═════ */
export function stelePage(c: Ctx): Page {
  const p = c.poem, st = p.stele!;
  const page = el('div', 'pm-page');
  const bg = el('div', 'pm-abs pm-stele-bg', { backgroundImage: `url(${st.img.replace('stele-s', 'stele-blur')})` });
  const ph = el('div', 'pm-abs pm-stele-photo', { backgroundImage: `url(${st.img})` });
  const hl = el('div', 'pm-stele-hl', {}, '<span>诗碑</span>');
  ph.appendChild(hl);
  const shade = el('div', 'pm-abs', { inset: '0', background: 'linear-gradient(180deg, rgba(0,0,0,.25), transparent 20%, transparent 70%, rgba(0,0,0,.55))', pointerEvents: 'none' });
  // 释文笺
  const CW = 300, CH = 370;
  const card = el('div', 'pm-shiwen', { width: CW + 'px', height: CH + 'px' });
  paint(card, 'paper', CW, CH, { color: '#ece3cc', age: .3, seed: 4, res: resFor(c.s * 1.1) });
  const tx = el('div', 'pm-shiwen-tx');
  const maxLen = Math.max(...p.lines.map(l => [...l].length));
  const base = { writingMode: 'vertical-rl', textOrientation: 'upright', fontFamily: 'var(--kai)', fontSize: '22px', letterSpacing: '5px', lineHeight: '38px', color: '#211a14', mixBlendMode: 'multiply', filter: 'url(#pm-ink)' };
  const specs: ColSpec[] = [{ t: p.title }, { t: p.author, cls: 'pm-author pm-link', css: { fontSize: '14px', letterSpacing: '4px', paddingTop: (maxLen * 27 - [...p.author].length * 18) + 'px', color: '#6d5d49' } }, ...p.lines.map((l, i) => ({ t: l, line: i }))];
  const cols = specs.map((s, i) => inkColumn(s, base, 900 + i * 7, .2));
  cols.forEach(d => tx.appendChild(d)); card.appendChild(tx);
  card.appendChild(el('div', 'pm-shiwen-hd', {}, '释文 · 简体'));
  cols[1].addEventListener('click', c.goAuthor);
  applyGloss(cols, p.gloss); glossTips(c, card, p.gloss);
  const [nh, ...nr] = st.note.split('　');
  const lab = el('div', 'pm-lab pm-stele-lab', {}, `<b>寒山寺 · 诗碑</b><br>${nr.join('　') || nh}<br>实物照片，原字难辨处旁出简体`);
  // 转头：照片（近）移得多、模糊底（远）移得少；看景时释文笺与说明退到一旁变淡，停下再回来
  const turn = new Turn(0); turn.min = -1; turn.max = .35;
  const phWrap = el('div', 'pm-abs', { inset: '0', pointerEvents: 'none' }); ph.style.pointerEvents = 'auto'; phWrap.appendChild(ph);
  const cardDrop = el('div', 'pm-abs', { inset: '0', pointerEvents: 'none' }); card.style.pointerEvents = 'auto'; cardDrop.appendChild(card);
  const side = el('div', 'pm-abs', { inset: '0', pointerEvents: 'none' }); side.append(cardDrop, lab);
  page.append(bg, phWrap, shade, side);
  let zoomed = false;
  const geo = { pw: 0, phh: 0, left: 0 };
  const applyZoom = () => {
    const { vw, vh } = c;
    if (zoomed) { // 走近：碑占满视高的九成
      const phone=portrait(vw,vh);
      const k = Math.min(2.6, (phone?vh-208:vh*.9) / (.375 * geo.phh)), sx = .59 * geo.pw, sy = .70 * geo.phh;
      ph.style.transform = `translate(${(vw * (phone ? .5 : .42) - geo.left - sx * k).toFixed(1)}px, ${(vh / 2 - sy * k).toFixed(1)}px) scale(${k.toFixed(3)})`;
    } else ph.style.transform = '';
    hl.classList.toggle('on', zoomed); page.classList.toggle('zoomed', zoomed);
  };
  hl.addEventListener('click', e => { e.stopPropagation(); zoomed = !zoomed; ph.classList.add('anim'); applyZoom(); if (zoomed) turn.to(0); else turn.enabled = true; });
  hl.title = '走近看碑';
  return {
    el: page, theme: 'dark', modes: [['orig', '原貌'], ['read', '读诗']], turn,
    prepare() { const k = Math.min(c.vw / 1600, c.vh / 900) * 1.05; cols.forEach((d, i) => burnInk(d, { res: resFor(k), seed: 900 + i * 7 })); },
    where: `<b class="pm-site-title">${nh}</b><small>照片　${st.credit}<br>文本　${p.src}</small>`,
    layout() {
      const { vw, vh } = c, s = Math.min(vw / 1600, vh / 900);
      geo.phh = portrait(vw,vh)?vh-44:vh; geo.pw = geo.phh * .75;
      geo.left = portrait(vw,vh)?vw*.5-geo.pw*.59:Math.max(-geo.pw * .2, vw * .37 - geo.pw * .5);
      Object.assign(ph.style, { width: geo.pw + 'px', height: geo.phh + 'px', top: '0', left: geo.left + 'px' });
      Object.assign(hl.style, { left: '51.5%', top: '51.5%', width: '15.5%', height: '37.5%' });
      const k = s * 1.05, cl = Math.min(vw - CW * k - 60 * s, geo.left + geo.pw * .9 + 20 * s);
      Object.assign(card.style, { left: cl + 'px', top: Math.max(90 * s, (vh - CH * k) * .42) + 'px', transform: `scale(${k})` });
      Object.assign(lab.style, { left: (cl) + 'px', top: (Math.max(90 * s, (vh - CH * k) * .42) + CH * k + 28 * s) + 'px' });
      ph.classList.remove('anim'); applyZoom();
    },
    intro(t) {
      page.style.opacity = String(sm(seg(t, 0, .6)));
      ph.style.opacity = String(sm(seg(t, 0, .6)));
      bg.style.opacity = String(sm(seg(t, 0, 1)));
      hl.style.opacity = String(sm(seg(t, .55, .95)));
      const d = eout(seg(t, .7, 1.3));
      card.style.opacity = String(seg(t, .7, 1)); cardDrop.style.transform = `translate3d(0,${(-(1 - d) * 40).toFixed(1)}px,0)`;
      cols.forEach((col, i) => col.style.opacity = String(sm(seg(t, .95 + i * .22, 1.35 + i * .22))));
      lab.style.opacity = String(sm(seg(t, 2.2, 2.8)));
    },
    outro(u) {
      cols.forEach(col => col.style.opacity = String(1 - sm(seg(u, 0, .35))));
      card.style.opacity = String(1 - sm(seg(u, .25, .6)));
      page.style.opacity = String(1 - sm(seg(u, .35, 1)));
    },
    frame(dt) {
      if (zoomed && turn.enabled) turn.enabled = false;
      turn.span = c.vw * .3 * 1.35; turn.frame(dt);
      const P = turn.p, L = turn.lean, a = turn.actE;
      // 照片之外没有更宽的实景，转的范围就收在照片还看得见的地方：向左可转到碑居中（释文笺此时退开），向右只转一点
      bg.style.transform = `scale(1.15) translate3d(${(-P * c.vw * .1 - L * 14).toFixed(2)}px,0,0)`;
      phWrap.style.transform = `translate3d(${(-P * c.vw * .3 - L * 24).toFixed(2)}px,0,0)`;
      side.style.transform = a ? `translate3d(${(a * 70).toFixed(1)}px,${(a * 24).toFixed(1)}px,0)` : '';
      side.style.opacity = String(1 - .72 * a);
    },
    introDone() { if (zoomed) turn.enabled = false; },
  };
}

/* ═════ 看原迹（黄州寒食诗帖）：原迹 / 原迹·释文 / 读诗 ═════ */
export function originalPage(c: Ctx): Page {
  const p = c.poem, o = p.original!;
  const page = el('div', 'pm-page pm-origpage');
  const bgd = el('div', 'pm-abs pm-orig-bg', { inset: '0' });
  const stage = stageEl(); page.append(bgd, stage);
  const IX = 120, IY = 64, IW = 1360, IH = Math.round(1360 * 1300 / 3840);
  const box = el('div', 'pm-orig', { left: IX + 'px', top: IY + 'px', width: IW + 'px', height: IH + 'px' });
  // 展开：clip 右移 cut、图反向左移 cut（只改 transform）；不再逐帧改 left
  const clip = el('div', 'pm-orig-clip', { position: 'absolute', top: '0', bottom: '0', right: '0', left: '0', overflow: 'hidden' });
  const img = el('img', 'pm-orig-img', { width: IW + 'px', height: IH + 'px', left: '0' }) as HTMLImageElement; img.src = o.img; img.alt = o.note; img.draggable = false; clip.appendChild(img);
  const rodL = el('div', 'pm-rod l'), rodR = el('div', 'pm-rod r');
  // 投影随露出的部分伸展（原先整幅投影一开始就在，未展开处像一块浮起的空板）
  const oshadow = el('div', 'pm-orig-shadow'); box.append(oshadow, clip, rodL, rodR);
  const TY = IY + IH + 30;
  const tr = el('div', 'pm-tr');
  const marks: { k: string; ch: string; col: number }[] = [];
  const colEls = o.cols.map((s, i) => {
    const d = el('div', 'pm-trc' + (i === o.cols.length - 1 ? ' tail' : ''), { left: (IX + o.colX[i] * IW) + 'px', top: TY + 'px' });
    const re = /<(rep|del|ins|var)>(.*?)<\/\1>|(.)/g; let m: RegExpExecArray | null;
    while ((m = re.exec(s))) { const sp = el('span', 'ch' + (m[1] ? ' ' + m[1] : ''), {}, m[2] ?? m[3]); d.appendChild(sp); if (m[1] && m[1] !== 'rep') marks.push({ k: m[1], ch: m[2], col: i }); }
    tr.appendChild(d); return d;
  });
  applyGloss(colEls, p.gloss); glossTips(c, tr, p.gloss);
  const colhl = el('div', 'pm-colhl');
  const hits = el('div', 'pm-hits');
  o.colX.forEach((x, i) => { const l = i < o.colX.length - 1 ? (x + o.colX[i + 1]) / 2 : x - .03, r = i > 0 ? (x + o.colX[i - 1]) / 2 : x + .03;
    const h = el('div', 'pm-hit', { left: (IX + l * IW) + 'px', width: ((r - l) * IW) + 'px', top: IY + 'px' }); h.dataset.i = String(i); hits.appendChild(h); });
  stage.append(box, colhl, tr, hits);
  const gl = Object.fromEntries((p.gloss || []).map(([a, b]) => [a, b]));
  const MK: Record<string, string> = { del: '原迹点去', ins: '原迹旁添', var: '与通行本不同' };
  const legend = el('div', 'pm-legend', {}, `<span><i class="rep">年</i>重文符号补出的字</span><span><i class="del">子</i>原迹点去</span><span><i class="ins">病</i>原迹旁添</span><span><i class="var">须</i>与通行本不同</span>`);
  const calls = el('div', 'pm-calls', {}, '<em>本帖改动 · 指向某行可见</em>' + marks.map(m => `<span data-c="${m.col}"><b class="${m.k}">${m.ch}</b>${m.k === 'var' && gl[m.ch] ? '原迹作“' + m.ch + '”，' + gl[m.ch] : MK[m.k]}</span>`).join(''));
  const meta = el('div', 'pm-ometa', {}, `${o.note}${p.context ? '　·　' + p.context : ''}<small>图像　${o.credit}　·　释文　${p.src}，待与馆方释文核对</small>`);
  const foot = el('div', 'pm-ofoot'); foot.append(legend, calls, meta); stage.appendChild(foot);
  let mode = 'tr', reveal = 1;
  const BIG = 1480 / IW;
  const roll=strip(stage);
  function layout(){
    if(portrait()){
      if(foot.parentElement!==page)page.appendChild(foot);
      if(mode==='orig')roll(1540,560,1.1,30,170);
      else roll(1420,806,.72,90,33);
    }else{
      roll(1600,900,0);
      if(foot.parentElement!==stage)stage.appendChild(foot);
      stage.style.left=stage.style.top='';
      fitStage(stage,c.vw,c.vh);
    }
  }
  const setMode = (k: string) => { mode = k; page.dataset.mode = k;
    box.style.transform = k === 'orig' ? `translate(${(800 - IW * BIG / 2) - IX}px, ${(450 - IH * BIG / 2) - IY}px) scale(${BIG})` : '';
    hits.style.transform = colhl.style.transform = box.style.transform;
    if(page.isConnected&&portrait())layout();
  };
  const showCol = (i: number | null) => {
    colhl.style.opacity = i == null ? '0' : '1';
    colEls.forEach((d, k) => d.classList.toggle('hl', k === i));
    calls.querySelectorAll<HTMLElement>('span').forEach(s => s.classList.toggle('on', i != null && +s.dataset.c! === i));
    if (i != null) { const x = IX + o.colX[i] * IW; Object.assign(colhl.style, { left: (x - 32) + 'px', top: (IY - 8) + 'px', width: '64px', height: (mode === 'orig' ? IH + 16 : (colEls[i].offsetTop + colEls[i].offsetHeight + 14 - IY + 8)) + 'px' }); }
  };
  hits.addEventListener('pointerover', e => { const h = (e.target as HTMLElement).closest<HTMLElement>('.pm-hit'); if (h && reveal >= 1) showCol(+h.dataset.i!); });
  hits.addEventListener('pointerleave', () => showCol(null));
  setMode('tr');
  const setCut = (cut: number) => { const k = cut.toFixed(2); clip.style.transform = `translate3d(${k}px,0,0)`; img.style.transform = `translate3d(${-cut}px,0,0)`; rodL.style.transform = `translate3d(${k}px,0,0)`; oshadow.style.transform = `scaleX(${(1 - cut / IW).toFixed(4)})`; };
  const anim = (on: boolean) => { const w = on ? 'transform' : ''; if (clip.style.willChange !== w) clip.style.willChange = img.style.willChange = rodL.style.willChange = w; };
  const colA: string[] = [];
  return {
    el: page, theme: 'dark', modes: [['orig', '原迹'], ['tr', '释文'], ['read', '读诗']], startMode: 'tr',
    mode: setMode,
    // 原迹 3840×1300：开卷前在 <img> 自身上解码完（Safari 里另起的 Image 解码不一定被复用）
    decode: () => img.decode().catch(() => null),
    layout,
    intro(t) {
      bgd.style.opacity = String(sm(seg(t, 0, .6)));
      const d = eout(seg(t, 0, .6)); box.style.opacity = String(seg(t, 0, .3)); box.style.translate = `0 ${(-(1 - d) * 30).toFixed(1)}px`;
      // 自右向左展开
      const u = eio(seg(t, .9, 2.4)); reveal = u; anim(t > .5 && t < 2.4);
      setCut((1 - u) * IW);
      rodL.style.opacity = rodR.style.opacity = String(seg(t, .3, .7));
      colEls.forEach((dd, i) => { const f = String(+clamp((u * IW - (1 - o.colX[i]) * IW + 10) / 60).toFixed(3)); if (colA[i] !== f) { colA[i] = f; dd.style.opacity = f; } });
      foot.style.opacity = String(sm(seg(t, 2.4, 2.8)));
    },
    outro(u) {
      colEls.forEach(dd => dd.style.opacity = String(1 - sm(seg(u, 0, .3))));
      foot.style.opacity = String(1 - sm(seg(u, 0, .3)));
      const r = 1 - eio(seg(u, .25, .9)); anim(true); setCut((1 - r) * IW);
      page.style.opacity = String(1 - sm(seg(u, .75, 1)));
    },
  };
}

/* ═════ 读诗层（无景时；任何诗页切到“读诗”也用它） ═════ */
export function readLayer(c: Ctx, opts: { seed?: number } = {}) {
  const layer = el('div', 'pm-read');
  const veil = el('div', 'pm-read-veil');
  const stage = stageEl(); layer.append(veil, stage);
  const sheet: Sheet = buildSheet(c.poem, { res: resFor(portrait() ? .75 : c.s), onAuthor: c.goAuthor, onQuote: c.goQuote, seed: opts.seed });
  // 放进 1600×900 舞台中央，过大时等比缩小
  const k = Math.min(1, 1480 / sheet.w, 800 / sheet.h);
  const paper=strip(sheet.el);
  function layout(){
    if(paper(sheet.w,sheet.h,sheet.w*.5>c.vw-20 ? .78 : .5)){
      stage.style.transform='';
      return;
    }
    Object.assign(sheet.el.style, { left: ((1600 - sheet.w * k) / 2) + 'px', top: ((900 - sheet.h * k) / 2 + 6) + 'px', transform: `scale(${k})`, transformOrigin: '0 0' });
    fitStage(stage,c.vw,c.vh);
  }
  stage.appendChild(sheet.el);
  sheet.drop(1); sheet.reveal(0);
  return { el: layer, sheet, layout, burn() { sheet.burn(); } };
}
export function sheetPage(c: Ctx): Page {
  const r = readLayer(c, { seed: 5 });
  r.el.classList.add('pm-main');
  return {
    el: r.el, theme: 'dark', modes: [],
    where: `${c.poem.context ? `<b>${c.poem.context}</b>` : ''}<small>文本　${c.poem.src}</small>`,
    layout: r.layout, prepare: r.burn,
    intro(t) { r.sheet.drop(seg(t, 0, .6)); r.sheet.reveal(seg(t, .8, 2.6)); r.el.style.opacity = String(sm(seg(t, 0, .4))); },
    outro(u) { r.sheet.reveal(1 - seg(u, 0, .45)); r.sheet.drop(1 - seg(u, .4, 1)); r.el.style.opacity = String(1 - sm(seg(u, .5, 1))); },
  };
}
