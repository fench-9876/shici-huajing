import { loadAtlas } from '../map/atlas';
import { reviewButton } from '../ui/community';
import { portrait } from '../ui/portrait';
/* 诗页
 * openPoem(id, host, opts) 在 host 内建出诗页，返回一个关闭函数（关闭时播放约 1.2 秒的收起动画后移除自己的节点）。
 * opts.onClose()：用户点“返回星空”或按 Esc；opts.onGo({type:'poem'|'person', id})：走向另一首诗或另一个人。
 * 载体与时序见概念图 13–18；各载体的实现在 pages.ts。
 */
import './poem.css';
import { POEMS } from '../data/poems';
import { filters, fontsReady } from './materials';
import { el } from './carriers';
import { loadImage } from './scene';
import { INTRO, scrollPage, slipsPage, wallPage, stelePage, originalPage, sheetPage, readLayer, sm, seg, type Ctx, type Page } from './pages';

import { hasContext, contextPanel, type GoTarget } from './context';

const BACK_LABEL={map:'返回地图',story:'回到故事',sky:'返回星空'};
export interface PoemOpts { onClose: () => void; returnTo?: keyof typeof BACK_LABEL; onGo?: (t: GoTarget) => void; }

const BUILD = { scroll: scrollPage, slips: slipsPage, wall: wallPage, stele: stelePage, original: originalPage, sheet: sheetPage };
const CLOSE_MS = 1200;

export function openPoem(id: string, host: HTMLElement, opts: PoemOpts): () => void {
  filters();
  const p = POEMS[id];
  const backLabel=BACK_LABEL[opts.returnTo??'sky'];
  const root = el('div', 'pm-root'); host.appendChild(root);
  const T0 = performance.now();
  const size = () => ({ vw: host.clientWidth || innerWidth, vh: host.clientHeight || innerHeight });
  const listeners: [EventTarget, string, EventListener][] = [];
  const on = (t: EventTarget, ev: string, fn: EventListener, o?: AddEventListenerOptions) => { t.addEventListener(ev, fn, o); listeners.push([t, ev, fn]); };
  let closing = false, raf = 0;
  on(window, 'keydown', (e => { if ((e as KeyboardEvent).key === 'Escape' && !closing) {
    if (root.classList.contains('ctx-on')) { root.classList.remove('ctx-on'); root.querySelector('.pm-ctxbtn')?.classList.remove('on'); } else opts.onClose(); } }) as EventListener);

  if (!p) {
    root.classList.add('theme-dark');
    root.innerHTML = `<div class="pm-missing">未收录此诗</div><nav class="pm-nav"><button class="pm-back">${backLabel}</button></nav>`;
    root.querySelector('.pm-back')!.addEventListener('click', () => opts.onClose());
    return () => { listeners.forEach(([t, e, f]) => t.removeEventListener(e, f)); root.remove(); };
  }

  /* ── 上下文 ── */
  const tipEl = el('div', 'pm-tip');
  const { vw, vh } = size();
  const ctx: Ctx = {
    poem: p, vw, vh, s: Math.min(vw / 1600, vh / 900),
    goAuthor: () => { if (p.author && !closing) opts.onGo?.({ type: 'person', id: p.author }); },
    goQuote: () => { if (p.quote?.fromPoem && !closing) opts.onGo?.({ type: 'poem', id: p.quote.fromPoem }); },
    tip: (t, html) => {
      if (!t || !html) { tipEl.classList.remove('on'); return; }
      tipEl.innerHTML = html; tipEl.classList.add('on');
      const r = t.getBoundingClientRect(), tw = tipEl.offsetWidth, th = tipEl.offsetHeight;
      let x = r.right + 12, y = r.top + r.height / 2 - th / 2;
      if (x + tw > ctx.vw - 12) x = r.left - tw - 12;
      if(portrait()&&x<12){x=(ctx.vw-tw)/2;y=r.top-th-12;}
      y = Math.max(12, Math.min(ctx.vh - th - 12, y));
      tipEl.style.transform = `translate(${x.toFixed(0)}px,${y.toFixed(0)}px)`;
    },
  };
  const page: Page = BUILD[p.carrier](ctx);
  root.classList.add('theme-' + page.theme, 'carrier-' + p.carrier);
  root.style.setProperty('--k', String(Math.max(.9, Math.min(1.45, ctx.s))));
  root.appendChild(page.el);

  /* ── 界面：低对比，少而轻 ── */
  const chrome = el('div', 'pm-chrome');
  const nav = el('nav', 'pm-nav', {}, `<button class="pm-back" title="Esc">${backLabel}</button><i>·</i><span>${p.dyn}</span>${p.author ? `<i>·</i><button class="pm-navwho" title="去${p.author}处">${p.author}</button>` : ''}<i>·</i><b>${p.title}</b>`);
  nav.querySelector('.pm-back')!.addEventListener('click', () => { if (!closing) opts.onClose(); });
  nav.querySelector('.pm-navwho')?.addEventListener('click', ctx.goAuthor);
  chrome.appendChild(nav);
  if(opts.returnTo!=='map')void loadAtlas().then(atlas=>{
    const site=atlas.byPage.get(id), q=site?.poems.find(q=>q.id===id);
    if(!site||!q||closing)return;
    const button=el('button','pm-navwho pm-site',{},'地图 · '+site.name);
    button.addEventListener('click',()=>{location.hash='#/map/'+site.id+'/'+q.work;});
    nav.append(el('i','',{},'·'),button);
  },()=>{});
  let mode = page.startMode || (page.modes[0]?.[0] ?? 'read');
  const modeEl = el('div', 'pm-mode');
  if (page.modes.length) {
    page.modes.forEach(([k, label]) => { const b = el('button', k === mode ? 'on' : '', {}, label); b.dataset.k = k; b.addEventListener('click', () => setMode(k)); modeEl.appendChild(b); });
    chrome.appendChild(modeEl);
  }
  if (page.where) chrome.appendChild(el('div', 'pm-where', {}, page.where));
  const byline = chrome.querySelector('.pm-where') || root.querySelector('.pm-ometa') || nav;
  byline.append(reviewButton({ title:p.title, author:p.author, source:p.src, route:'#/poem/'+id }));
  /* ── 写这首诗的时候：乱中诗多一层，右侧展开，诗页让到左边 ── */
  if (hasContext(id)) {
    const btn = el('button', 'pm-ctxbtn' + (page.modes.length ? ' low' : ''), {}, '<i></i>写这首诗的时候');
    const panel = contextPanel(id, t => { if (!closing) opts.onGo?.(t); });
    // 纸笺让到左边：按纸宽算缩放，使它落在笺条以外的空处
    const fit = () => { if(portrait())return;
      const g = root.querySelector<HTMLElement>('.pm-read .pm-sheetgrp'); const pw = panel.offsetWidth || 410;
      const w = g ? g.getBoundingClientRect().width / (parseFloat(root.style.getPropertyValue('--ctxs')) || 1) : ctx.vw * .5;
      const sc = Math.min(.94, (ctx.vw - pw - 70) / w); root.style.setProperty('--ctxs', String(sc)); root.style.setProperty('--ctxx', -(pw / 2) + 'px'); };
    const toggle = (on?: boolean) => { const v = on ?? !root.classList.contains('ctx-on'); if (v) { root.style.removeProperty('--ctxs'); fit(); } root.classList.toggle('ctx-on', v); btn.classList.toggle('on', v); };
    btn.addEventListener('click', () => toggle());
    panel.insertAdjacentHTML('afterbegin', '<button class="pm-cx-x" aria-label="收起">收起</button>');
    panel.querySelector('.pm-cx-x')!.addEventListener('click', () => toggle(false));
    chrome.append(btn, panel);
  }
  if (page.pano) {
    const bl = el('div', 'pm-bl'); bl.appendChild(page.pano);
    chrome.appendChild(bl);
  }
  if(page.pano||p.original){
    const about = el('button','pm-about',{},'题记与出处');
    about.setAttribute('aria-expanded','false');
    about.onclick=()=>{
      const on=about.getAttribute('aria-expanded')!=='true';
      about.setAttribute('aria-expanded',String(on));
      about.textContent=on?'收起题记':'题记与出处';
    };
    chrome.appendChild(about);
  }
  root.append(chrome, tipEl);

  /* ── 读诗层：任何诗页都可切换 ── */
  let read: ReturnType<typeof readLayer> | null = null, readU = 0, readTarget = 0;
  function setMode(k: string) {
    if (closing || k === mode) return;
    mode = k; modeEl.querySelectorAll<HTMLElement>('button').forEach(b => b.classList.toggle('on', b.dataset.k === k));
    if (k === 'read') {
      if (!read) { read = readLayer(ctx); root.insertBefore(read.el, chrome); read.layout(); read.burn(); }
      readTarget = 1; page.el.classList.add('pm-away'); root.classList.add('reading');
      if (page.turn) { page.turn.release(); page.turn.enabled = false; }
    } else {
      readTarget = 0; page.el.classList.remove('pm-away'); root.classList.remove('reading');
      if (page.turn && introDone) page.turn.enabled = true;
      page.mode?.(k);
    }
  }

  /* ── 转看：按住拖动（松手带惯性）· 触控板横扫 · ← →；鼠标只带一点“探身” ── */
  let drag: { x: number } | null = null;
  const turn = page.turn;
  if (turn) root.classList.add('can-turn');
  on(root, 'pointermove', (e => { const ev = e as PointerEvent; const xn = ev.clientX / ctx.vw * 2 - 1;
    if (drag) { turn?.drag(ev.clientX - drag.x); drag.x = ev.clientX; } else { turn?.aim(xn); page.aim?.(xn); } }) as EventListener);
  on(root, 'pointerdown', (e => { const ev = e as PointerEvent; if (ev.button !== 0 || (ev.target as HTMLElement).closest('button,.pm-link,.pm-pano,.pm-hit,.pm-stele-hl,.pm-strip')) return;
    if(portrait()&&(ev.target as HTMLElement).closest('.pm-ctx,.pm-where,.pm-nav'))return;
    drag = { x: ev.clientX }; turn?.grab(); if (turn?.enabled) root.classList.add('dragging'); }) as EventListener);
  const up = () => { if (!drag) return; drag = null; turn?.release(); root.classList.remove('dragging'); };
  on(window, 'pointerup', up as EventListener); on(window, 'pointercancel', up as EventListener); on(window, 'blur', up as EventListener);
  on(root, 'wheel', (e => { const ev = e as WheelEvent; if (!turn?.enabled) return;
    const dx = Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : ev.shiftKey ? ev.deltaY : 0;
    if (dx) { ev.preventDefault(); turn.wheel(dx * (ev.deltaMode === 1 ? 16 : 1)); } }) as EventListener, { passive: false });
  on(window, 'keydown', (e => { const k = (e as KeyboardEvent).key; if (k === 'ArrowLeft' || k === 'ArrowRight') turn?.key(k === 'ArrowLeft' ? -1 : 1); }) as EventListener);
  on(window, 'resize', (() => { const z = size(); ctx.vw = z.vw; ctx.vh = z.vh; ctx.s = Math.min(z.vw / 1600, z.vh / 900); root.style.setProperty('--k', String(Math.max(.9, Math.min(1.45, ctx.s)))); page.layout(); read?.layout(); }) as EventListener);

  /* ── 时间线 ── */
  page.layout(); page.intro(0);
  let start = 0, last = 0, introDone = false, closeStart = 0, readAtClose = 0;
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    const dt = last ? Math.min(.05, (now - last) / 1000) : 0; last = now;
    if (closing) {
      const u = Math.min(1, (now - closeStart) / CLOSE_MS);
      if (read && readAtClose > .01) { read.sheet.reveal(readAtClose * (1 - seg(u, 0, .45))); read.sheet.drop(1 - seg(u, .4, 1)); read.el.style.opacity = String(1 - sm(seg(u, .5, 1))); }
      else page.outro(u);
      if (u >= 1) { cancelAnimationFrame(raf); root.remove(); return; }
    } else {
      const t = (now - start) / 1000;
      if (!introDone) { page.intro(Math.min(t, INTRO)); if (t >= INTRO) { introDone = true; root.classList.add('ready'); page.introDone?.(); if (page.turn && mode !== 'read') page.turn.enabled = true; } }
      chrome.style.opacity = String(sm(seg(t, .2, 1.2)));
    }
    if (read) { // 切换读诗：纸落下、字一列列显出（约 1.4 秒）；切回时淡去
      const sp = readTarget > readU ? dt / 1.5 : dt / .5;
      readU = readTarget > readU ? Math.min(readTarget, readU + sp) : Math.max(readTarget, readU - sp);
      if (!closing) { read.el.style.opacity = String(readTarget ? sm(seg(readU, 0, .25)) : sm(readU)); read.el.style.visibility = readU <= 0 ? 'hidden' : '';
        read.sheet.drop(readTarget ? seg(readU, 0, .4) : 1); read.sheet.reveal(readTarget ? seg(readU, .2, 1) : 1); }
    }
    page.frame?.(dt);
  };
  // 先把景图/原迹解码、字体载好、墨烧进画布，再开始落下——展开途中不再有解码与滤镜计算。
  // 本地几十到几百毫秒；网络慢时最多等 2.5 秒，到点照常开始（此时图仍会在后台解码）。
  const imgs = [p.scene?.img, p.stele?.img, p.original?.img].filter(Boolean) as string[];
  const fonts = fontsReady();
  const ready = Promise.all([...imgs.map(loadImage), fonts, page.decode?.()]);
  Promise.race([ready, new Promise(r => setTimeout(r, 2500))]).then(async () => {
    if (closing) return;
    page.layout();
    await Promise.race([fonts, new Promise(r => setTimeout(r, 300))]);
    if (closing) return;
    page.prepare?.();
    root.dataset.ready = String(Math.round(performance.now() - T0));
    // 再等一帧，让新的画布先上屏，第一帧动画不背这笔账
    raf = requestAnimationFrame(() => { start = performance.now(); raf = requestAnimationFrame(loop); });
  });

  return () => {
    if (closing) return; closing = true;
    listeners.forEach(([t, e, f]) => t.removeEventListener(e, f));
    // 收起动画仍可见，内部按钮和碑文热点立即退出键盘与指针交互。
    root.inert = true; root.classList.add('closing'); ctx.tip(null);
    readAtClose = readU; closeStart = performance.now();
    if (!start) { cancelAnimationFrame(raf); root.remove(); return; }
  };
}
