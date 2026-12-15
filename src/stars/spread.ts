/* 展开：把一人的全部作品（或一件事的作品）铺在一条时间轴上
 * - 横轴：生平（生—卒，标生平阶段与年岁）或事件的始末（标阶段）；事件右侧另留「多年以后」一段放回响
 * - 每首作品是一枚竖排的小题签，落在它的年份那一列，同列由上往下叠（名篇在上）；纵向可卷动、拖动
 * - 有系年的实写，估置的淡写；只画看得见的部分（陆游九千多首也不卡） */
import { cn, type Moment } from './data';
import { T, alpha } from './tokens';
import { type Tier, tierStyle } from './tiers';
import { portrait } from '../ui/portrait';
import { chronicle } from './chronicle';

/** tier：强调层（见 tiers.ts）；why：为何算「相关」（悬停时写出） */
export interface SpreadItem {
  id: number; title: string; author?: string;
  /** year 是横屏星图排布坐标。年表用 recordedYear 与 basis 判断系年依据。 */
  year: number; recordedYear: number; basis: number; dated: boolean;
  b: number; tier: Tier; why?: string; tail?: boolean;
}
export interface Segment { a: number; b: number; name: string; sub?: string; approx?: boolean; note?: string }
export interface SpreadOpts {
  kind: '人' | '事'; name: string; dates?: string; period?: string; info: string;
  y0: number; y1: number; birth?: number; segs: Segment[]; segNote?: string;
  intro?: string[]; moments?: Moment[];
  /** 三层各叫什么（图例与计数），如 ['名篇', '与生平要事相关', '其他'] */
  tierNames: [string, string, string];
  items: SpreadItem[]; note: string; empty?: string;
  poets?: string[]; searchHint?: string;
  onOpen(id: number, sx: number): void; onClose(): void; onSearch?(q: string): void; onReset?(): void;
  quote(id: number): Promise<string>; yearText(id: number): string;
}
export interface SpreadApi {
  readonly portrait: boolean;
  el: HTMLElement;
  close(): void;
  setItems(items: SpreadItem[], info: string, note: string, empty?: string, tag?: string, tierNames?: [string, string, string]): void;
}

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const AGE = ['', '十', '二十', '三十', '四十', '五十', '六十', '七十', '八十', '九十'];
const CW = 20, GAP = 3, STEP = 17, MAXC = 6;

export function openSpread(host: HTMLElement, o: SpreadOpts): SpreadApi {
  const el = document.createElement('div'); el.className = 'ws-spread';
  el.innerHTML = `
    <canvas></canvas>
    <div class="sp-head">
      <span class="sp-k">${o.kind}</span><b>${esc(o.name)}</b>${o.dates ? `<span class="sp-d">${esc(o.dates)}</span>` : ''}
      <div class="sp-info"></div>
      ${o.intro?.length ? `<div class="sp-intro">${o.intro.map(l => `<p>${esc(l)}</p>`).join('')}</div>` : ''}
      <div class="sp-tiers"></div>
      ${o.onSearch ? `<div class="sp-find"><input type="text" spellcheck="false" autocomplete="off" placeholder="${esc(o.searchHint || '寻一人')}"><span class="sp-poets">${(o.poets || []).map(p => `<button data-p="${esc(p)}">${esc(p)}</button>`).join('')}</span><button class="sp-reset">名篇</button></div><div class="sp-msg"></div>` : ''}
    </div>
    <button class="sp-back">回到星空视图　↑</button>
    <div class="sp-tip"></div>
    <div class="sp-note"></div>
    <div class="sp-more"></div>`;
  host.appendChild(el);
  // 不让底下的星空接到这些手势
  for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'gesturestart', 'gesturechange']) el.addEventListener(ev, e => e.stopPropagation());
  const cv = el.querySelector('canvas')!, c = cv.getContext('2d')!;
  const tip = el.querySelector<HTMLElement>('.sp-tip')!, info = el.querySelector<HTMLElement>('.sp-info')!, noteEl = el.querySelector<HTMLElement>('.sp-note')!, more = el.querySelector<HTMLElement>('.sp-more')!;
  const msg = el.querySelector<HTMLElement>('.sp-msg'), tiersEl = el.querySelector<HTMLElement>('.sp-tiers')!, headEl = el.querySelector<HTMLElement>('.sp-head')!;
  let tierNames = o.tierNames;
  let W = 0, H = 0, dpr = 1, scroll = 0, maxScroll = 0, raf = 0, hoverK = -1, alive = true;
  let items: SpreadItem[] = [], tag = '';
  let book: ReturnType<typeof chronicle> | undefined;
  let bookDirty = true, mobile = false;
  // 布局结果
  let rects: { x: number; y: number; h: number; t: string; it: SpreadItem }[] = [];
  let hist: number[] = [], cols = 0, xL = 0, xR = 0, tailL = 0, tailR = 0, tailY0 = 0, tailY1 = 0;
  // 题签区从页头下方开始：留出斜写的短段名、段线、说明与时间轴的位置
  let headBottom = 200;
  const TOP = () => Math.max(360, headBottom + 222);
  let segHit: { x0: number; x1: number; s: Segment }[] = [], momHit: { x: number; m: Moment }[] = [], hoverSeg = -1, hoverMom = -1;
  const xOf = (y: number) => xL + (y - o.y0) / Math.max(1e-6, o.y1 - o.y0) * (xR - xL);

  const viewport = window.visualViewport;
  function fitViewport() {
    if (!mobile) return;
    const visible = viewport && viewport.scale === 1 ? viewport : null;
    el.style.top = (visible?.offsetTop ?? 0) + 'px';
    el.style.height = Math.min(innerHeight, visible?.height ?? innerHeight) + 'px';
  }
  function layout() {
    // 部分手机的输入法会压缩整个布局视口。只有高度变化时不要把正在阅读的竖版切成桌面画布。
    const wasMobile = mobile;
    const typing = mobile && innerWidth === W && (H < W || !!book?.page.querySelector('input:focus'));
    mobile = portrait() || typing;
    W = innerWidth; H = innerHeight; dpr = Math.min(2, devicePixelRatio || 1);
    el.classList.toggle('sp-portrait', mobile);
    if (mobile) {
      fitViewport();
      if (bookDirty) {
        book ??= chronicle(el, o);
        book.update(items, tierNames, tag, msg?.textContent || '');
        bookDirty = false;
      } else book?.reflow();
      return;
    }
    if (wasMobile) {
      el.style.removeProperty('top'); el.style.removeProperty('height');
      tip.classList.remove('on');
    }
    headBottom = headEl.getBoundingClientRect().bottom || 200;
    cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    const hasTail = items.some(i => i.tail);
    xL = W * .075; xR = hasTail ? W * .74 : W * .925; tailL = W * .8; tailR = W * .94;
    const cell = CW + GAP;
    cols = Math.floor((W * .95) / cell);
    const colOf = (x: number) => Math.round(x / cell);
    const next = new Map<number, number>(); rects = []; hist = [];
    const tails = items.filter(i => i.tail);
    if (tails.length) { tailY0 = Math.min(...tails.map(i => i.year)); tailY1 = Math.max(...tails.map(i => i.year)); }
    // 同一列里由上往下：先按强调层，再按亮度（有系年者略优先）
    const ord = items.slice().sort((a, b) => a.tier - b.tier || (b.b + (b.dated ? 40 : 0)) - (a.b + (a.dated ? 40 : 0)) || a.year - b.year);
    for (const it of ord) {
      const x = it.tail ? tailL + (tailY1 > tailY0 ? (it.year - tailY0) / (tailY1 - tailY0) : .5) * (tailR - tailL) : xOf(clamp(it.year, o.y0, o.y1));
      const col = colOf(x), y = next.get(col) ?? 0;
      const t = [...it.title.replace(/^(相和歌辞|杂曲歌辞|横吹曲辞|鼓吹曲辞|琴曲歌辞|清商曲辞|郊庙歌辞|燕射歌辞|舞曲歌辞|杂歌谣辞|近代曲辞|新乐府辞|乐府杂曲|乐府)\s*/, '').replace(/[（(].*$/, '').split(/[·\s]/)[0]].slice(0, MAXC + 1);
      const s = t.length > MAXC ? t.slice(0, MAXC - 1).join('') + '︙' : t.join('');
      const h = [...s].length * STEP + 16;
      rects.push({ x: col * cell, y, h, t: s, it });
      next.set(col, y + h + 9);
      hist[col] = (hist[col] || 0) + 1;
    }
    const maxH = Math.max(0, ...next.values());
    maxScroll = Math.max(0, maxH - (H - TOP() - 70));
    scroll = clamp(scroll, 0, maxScroll);
    more.innerHTML = maxScroll > 0 ? `向下卷动　·　共 ${items.length.toLocaleString('en-US')} 首` : '';
    more.classList.toggle('on', maxScroll > 0 && scroll < maxScroll - 4);
    draw();
  }

  function draw() {
    if (!alive || mobile) return;
    const k = T();
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    const top = TOP(), segY = top - 152, axY = top - 56;
    // 阶段：段线、段名、小注；有说明的可指
    c.textAlign = 'center'; c.textBaseline = 'top';
    const rot: { mx: number; ly: number; end: number }[] = []; segHit = [];
    for (const s of o.segs) {
      const x0 = xOf(Math.max(o.y0, s.a)), x1 = xOf(Math.min(o.y1, s.b)), w = x1 - x0, mx = (x0 + x1) / 2;
      if (w <= 0) continue;
      const hs = s.note && segHit.length === hoverSeg; if (s.note) segHit.push({ x0, x1, s });
      if (hs) { c.fillStyle = 'rgba(255,240,210,.05)'; c.fillRect(x0 + 1.5, segY - 14, w - 3, 54); }
      c.strokeStyle = alpha(k.ink2, hs ? .8 : .5); c.lineWidth = 1; c.setLineDash(s.approx ? [3, 3] : []);
      c.beginPath(); c.moveTo(x0 + 1.5, segY); c.lineTo(x1 - 1.5, segY); c.stroke(); c.setLineDash([]);
      c.beginPath(); c.moveTo(x0 + 1.5, segY - 4); c.lineTo(x0 + 1.5, segY + 4); c.moveTo(x1 - 1.5, segY - 4); c.lineTo(x1 - 1.5, segY + 4); c.stroke();
      const name = s.name;
      c.fillStyle = k.ink1;
      if (w >= name.length * 16 + 8) {
        c.font = `${w < 64 ? 14 : k.fsHead}px ${k.kai}`; c.fillText(w > 64 ? [...name].join(' ') : name, mx, segY + 9);
        if (s.sub && w > s.sub.length * 12.5 + 10) { c.font = `${k.fsMeta}px ${k.read}`; c.fillStyle = k.ink3; c.fillText(s.sub, mx, segY + 32); }
      } else {
        // 太短的一段：名字斜写在上方；与已写的斜字相距不足一行时抬高一级
        const len = [...name].length * 14 * .81 + 6, S = Math.sin(Math.PI / 5), C = Math.cos(Math.PI / 5);
        let rotLv = 0, ly = segY - 8;
        for (; rotLv < 5; rotLv++) { ly = segY - 8 - rotLv * 22; if (rot.every(p => mx > p.end || mx + len < p.mx || Math.abs((mx - p.mx) * S + (ly - p.ly) * C) >= 18)) break; }
        rot.push({ mx, ly, end: mx + len });
        if (rotLv) { c.strokeStyle = alpha(k.ink4, .8); c.beginPath(); c.moveTo(mx, segY - 3); c.lineTo(mx, ly + 3); c.stroke(); }
        c.font = `14px ${k.kai}`; c.save(); c.translate(mx, ly); c.rotate(-Math.PI / 5); c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(name, 0, 0); c.restore();
      }
    }
    // 时间轴：年与年岁
    c.strokeStyle = alpha(k.ink3, .55); c.lineWidth = 1; c.beginPath(); c.moveTo(xL, axY); c.lineTo(xR, axY); c.stroke();
    const span = o.y1 - o.y0, pxY = (xR - xL) / span;
    const step = [1, 2, 5, 10, 20, 50].find(s => s * pxY >= 76) ?? 50, minor = [1, 2, 5, 10].find(s => s * pxY >= 9) ?? step;
    c.font = `12px ${k.read}`; c.textBaseline = 'top';
    for (let y = Math.ceil(o.y0 / minor) * minor; y <= o.y1; y += minor) {
      const x = xOf(y), major = y % step === 0;
      c.strokeStyle = major ? alpha(k.ink3, .7) : alpha(k.ink4, .7); c.beginPath(); c.moveTo(x, axY - (major ? 5 : 2.5)); c.lineTo(x, axY + (major ? 5 : 2.5)); c.stroke();
      if (major) { c.fillStyle = k.ink3; c.fillText(cn(y), x, axY + 8); }
    }
    if (o.birth != null) {
      c.fillStyle = k.moment; c.font = `12px ${k.read}`;
      for (let a = 10; a < 100; a += 10) { const y = o.birth + a; if (y < o.y0 || y > o.y1) continue; const x = xOf(y); c.fillText(AGE[a / 10] + '岁', x, axY + 24); c.fillRect(x - .5, axY - 2, 1, 4); }
    }
    // 关键时刻：轴上一枚暖金点，短名写在轴上方；挨得近的错开一行；指上去看一句说明
    momHit = [];
    if (o.moments) {
      c.font = `${k.fsMeta}px ${k.read}`; c.textAlign = 'center'; c.textBaseline = 'bottom';
      let lastR = -1e9, lv = 0;
      for (const m of o.moments) {
        if (m[0] < o.y0 || m[0] > o.y1) continue; const x = xOf(m[0]), i = momHit.length; momHit.push({ x, m });
        const on = i === hoverMom, hw = [...m[1]].length * 6.5 + 5;
        lv = x - hw < lastR && lv === 0 ? 1 : 0; lastR = x + hw;
        c.fillStyle = k.moment; c.beginPath(); c.arc(x, axY, on ? 3.6 : 2.8, 0, 7); c.fill();
        if (lv) { c.strokeStyle = alpha(k.moment, .5); c.beginPath(); c.moveTo(x, axY - 4); c.lineTo(x, axY - 22); c.stroke(); }
        c.fillStyle = on ? k.ink1 : k.moment; c.fillText(m[1], x, axY - 6 - lv * 17);
      }
      c.textBaseline = 'top';
    }
    // 疏密：每列多少首（对数），画在轴下
    c.fillStyle = alpha(k.ink4, .55);
    const cell = CW + GAP, mh = Math.max(1, ...hist.filter(Boolean));
    hist.forEach((n, col) => { if (!n) return; const h = 1.5 + 9 * Math.sqrt(n / mh); c.fillRect(col * cell + CW / 2 - 1.5, top - 5 - h, 3, h); });
    // 「多年以后」
    if (items.some(i => i.tail)) {
      c.strokeStyle = alpha(k.ink4, .8); c.setLineDash([2, 5]); c.beginPath(); c.moveTo(xR + 12, axY); c.lineTo(tailL - 12, axY); c.stroke(); c.setLineDash([]);
      c.strokeStyle = alpha(k.ink3, .55); c.beginPath(); c.moveTo(tailL, axY); c.lineTo(tailR, axY); c.stroke();
      c.textAlign = 'center'; c.fillStyle = k.ink1; c.font = `${k.fsHead}px ${k.kai}`; c.fillText('多 年 以 后', (tailL + tailR) / 2, segY + 9);
      c.font = `${k.fsMeta}px ${k.read}`; c.fillStyle = k.ink3; c.fillText(`${cn(Math.round(tailY0))} — ${cn(Math.round(tailY1))}　后世回响`, (tailL + tailR) / 2, segY + 32);
    }
    // 题签：字号、字色、记号都由强调层决定（tiers.ts）
    const pad = Math.max(44, noteEl.offsetHeight + 30);   // 页脚说明占的高度
    c.save(); c.beginPath(); c.rect(0, top - 4, W, H - top - pad); c.clip();
    const y0 = scroll - 20, y1 = scroll + H - top;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let q = 0; q < rects.length; q++) {
      const r = rects[q]; if (r.y + r.h < y0 || r.y > y1) continue;
      const sx = r.x + CW / 2, sy = top + r.y - scroll, hi = q === hoverK, it = r.it, ts = tierStyle(it.tier);
      if (hi) { c.fillStyle = 'rgba(255,246,226,.1)'; c.fillRect(r.x - 1, sy - 4, CW + 2, r.h + 2); }
      // 星点：实点有系年，空圈为估置
      const strong = it.tier === 1;
      if (it.dated) { const R = strong ? 7 : 5.5, g = c.createRadialGradient(sx, sy + 3, 0, sx, sy + 3, R); g.addColorStop(0, strong ? 'rgba(255,240,208,1)' : alpha(k.ink2, .85)); g.addColorStop(.35, strong ? 'rgba(255,214,160,.55)' : alpha(k.ink2, .3)); g.addColorStop(1, 'rgba(255,214,160,0)'); c.fillStyle = g; c.fillRect(sx - R, sy + 3 - R, R * 2, R * 2); }
      else { c.strokeStyle = strong ? alpha(k.ink1, .85) : alpha(k.ink3, .8); c.lineWidth = 1; c.beginPath(); c.arc(sx, sy + 3, strong ? 2.6 : 2.1, 0, 7); c.stroke(); }
      if (ts.mark === 'bar') { c.fillStyle = it.tail ? alpha(k.silver, .8) : ts.markColor; c.fillRect(r.x - 1.5, sy + 11, 2, r.h - 16); }
      c.font = ts.font;
      c.fillStyle = hi ? '#fff6e0' : it.tail && it.tier === 2 ? k.ink2 : ts.color;
      let yy = sy + 18; for (const ch of r.t) { c.fillText(ch, sx, yy); yy += STEP; }
    }
    c.restore();
    // 下缘淡出
    const g = c.createLinearGradient(0, H - pad - 76, 0, H - pad); g.addColorStop(0, 'rgba(5,7,11,0)'); g.addColorStop(1, 'rgba(5,7,11,.94)'); c.fillStyle = g; c.fillRect(0, H - pad - 76, W, 76);
    more.classList.toggle('on', maxScroll > 0 && scroll < maxScroll - 4);
  }
  const redraw = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); };

  function hit(mx: number, my: number) {
    const top = TOP(); if (my < top - 4 || my > H - 40) return -1;
    const y = my - top + scroll;
    for (let k = 0; k < rects.length; k++) { const r = rects[k]; if (mx >= r.x - 1 && mx <= r.x + CW + 1 && y >= r.y - 4 && y <= r.y + r.h) return k; }
    return -1;
  }
  let qTok = 0;
  async function showTip(k: number, mx: number, my: number) {
    if (k < 0) { tip.classList.remove('on'); return; }
    const it = rects[k].it, tok = ++qTok;
    tip.innerHTML = `<b>${esc(it.title)}</b><small>${it.author ? esc(it.author) + '　·　' : ''}${o.yearText(it.id)}${it.dated ? '' : '　（估置）'}</small><p></p>`;
    tip.style.transform = `translate(${clamp(mx + 18, 10, W - 380)}px,${clamp(my - 20, 80, H - 140)}px)`; tip.classList.add('on');
    if (it.why) tip.querySelector('small')!.insertAdjacentHTML('afterend', `<small class="why">${esc(it.why)}</small>`);
    const q = await o.quote(it.id); if (tok === qTok) tip.querySelector('p')!.textContent = q;
  }

  // 卷动与拖动
  let drag: { y: number; s: number; moved: boolean } | null = null;
  cv.addEventListener('wheel', e => { e.preventDefault(); scroll = clamp(scroll + e.deltaY, 0, maxScroll); tip.classList.remove('on'); hoverK = -1; redraw(); }, { passive: false });
  cv.addEventListener('pointerdown', e => { drag = { y: e.clientY, s: scroll, moved: false }; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', e => {
    if (drag) { const dy = e.clientY - drag.y; if (Math.abs(dy) > 4) drag.moved = true; if (drag.moved) { scroll = clamp(drag.s - dy, 0, maxScroll); tip.classList.remove('on'); redraw(); return; } }
    // 阶段与关键时刻：指上去显示一句说明
    {
      const top = TOP(), segY = top - 152, axY = top - 56, mx = e.clientX, my = e.clientY;
      let sm = -1; if (my > axY - 42 && my < axY + 8) momHit.forEach((h, k) => { if (Math.abs(mx - h.x) < 16) sm = k; });
      let ss = -1; if (sm < 0 && my > segY - 30 && my < segY + 50) segHit.forEach((h, k) => { if (mx >= h.x0 && mx <= h.x1) ss = k; });
      if (sm !== hoverMom || ss !== hoverSeg) {
        hoverMom = sm; hoverSeg = ss; redraw();
        if (sm >= 0) { const m = momHit[sm].m; tip.innerHTML = `<small>${cn(Math.floor(m[0]))}　·　${esc(m[1])}</small><p class="ev">${esc(m[2])}</p>`; }
        else if (ss >= 0) { const g = segHit[ss].s; tip.innerHTML = `<small>${esc(g.name)}</small><p class="ev">${esc(g.note!)}</p>`; }
        if (sm >= 0 || ss >= 0) { tip.style.transform = `translate(${clamp(mx + 16, 10, W - 380)}px,${clamp(my + 18, 80, H - 140)}px)`; tip.classList.add('on'); hoverK = -1; }
        else tip.classList.remove('on');
      }
      if (sm >= 0 || ss >= 0) { cv.style.cursor = 'default'; return; }
    }
    const k = hit(e.clientX, e.clientY);
    if (k !== hoverK) { hoverK = k; cv.style.cursor = k >= 0 ? 'pointer' : drag ? 'grabbing' : 'grab'; showTip(k, e.clientX, e.clientY); redraw(); }
  });
  cv.addEventListener('pointerup', e => { const d = drag; drag = null; if (d && !d.moved) { const k = hit(e.clientX, e.clientY); if (k >= 0) { tip.classList.remove('on'); o.onOpen(rects[k].it.id, e.clientX); } } });
  cv.addEventListener('pointerleave', () => { hoverK = -1; hoverSeg = hoverMom = -1; tip.classList.remove('on'); redraw(); });
  el.querySelector('.sp-back')!.addEventListener('click', () => o.onClose());
  // 事件中寻人
  const inp = el.querySelector<HTMLInputElement>('.sp-find input');
  if (inp && o.onSearch) {
    inp.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Enter' && !e.isComposing && inp.value.trim()) {
        if (portrait()) inp.blur();
        o.onSearch!(inp.value.trim());
      }
    });
    headEl.querySelectorAll<HTMLElement>('[data-p]').forEach(b => b.addEventListener('click', () => { inp.value = b.dataset.p!; o.onSearch!(b.dataset.p!); }));
    el.querySelector('.sp-reset')!.addEventListener('click', () => { inp.value = ''; o.onReset?.(); });
  }
  const onResize = () => layout(); addEventListener('resize', onResize);
  viewport?.addEventListener('resize', fitViewport);
  viewport?.addEventListener('scroll', fitViewport);

  function setItems(list: SpreadItem[], inf: string, note: string, empty?: string, t = '', names?: [string, string, string]) {
    bookDirty = true;
    items = list; tag = t; scroll = 0; hoverK = -1; tip.classList.remove('on');
    if (names) tierNames = names;
    info.innerHTML = inf; noteEl.textContent = note;
    if (inp && (mobile || book)) inp.value = tag;
    // 图例与计数：三层各几首（没有的层不写）
    const cnt = [0, 0, 0]; for (const it of list) cnt[it.tier - 1]++;
    tiersEl.innerHTML = list.length ? cnt.map((n, i) => n && tierNames[i] ? `<span class="t${i + 1}"><i></i>${esc(tierNames[i])} ${n.toLocaleString('en-US')} 首</span>` : '').join('') : '';
    if (msg) { msg.textContent = empty || ''; msg.classList.toggle('on', !!empty); }
    headEl.querySelectorAll<HTMLElement>('[data-p]').forEach(b => b.classList.toggle('on', b.dataset.p === tag));
    el.querySelector('.sp-reset')?.classList.toggle('on', !tag);
    layout();
  }
  // 截图脚本用：阶段与关键时刻的位置
  (el as any).__dbg = () => ({ mom: momHit.map(h => h.x), seg: segHit.map(h => (h.x0 + h.x1) / 2), top: TOP() });
  setItems(o.items, o.info, o.note, o.empty);
  requestAnimationFrame(() => el.classList.add('on'));
  return {
    el, setItems,
    get portrait() { return mobile; },
    close() {
      book?.destroy();
      alive = false; removeEventListener('resize', onResize);
      viewport?.removeEventListener('resize', fitViewport);
      viewport?.removeEventListener('scroll', fitViewport);
      el.inert = true; el.classList.remove('on');
      if (mobile) el.remove(); else setTimeout(() => el.remove(), 600);
    },
  };
}
