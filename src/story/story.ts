/* 故事模式：星空退为背景；右侧一幅绢本小图（人物小印随时间移动、拖出行迹）；底部年月轴；左侧一段一段的片段签。
 * 路由：#/story/anshi[/n] 安史之乱 · #/story/t/<牵连>[/n] 一段牵连的小故事（n 从 1 起）
 * 步进时用 history.replaceState 改地址，不触发整页路由。 */
import './story.css';
import { Renderer, type View, type Overlay } from '../map/render';
import { proj } from '../map/geo';
import { sealSprite, resetFonts, SEAL_MARGIN } from '../map/tex';
import { byName } from '../data/people';
import { POEMS } from '../data/poems';
import { STEPS, STOPS, MAIN, SEAL_CH, PATH_NOTE, WAR_EVENTS, EV_BY, TH_BY, THREADS, whereAt, threadSteps, dateCN, cnY, cnN, hasDispute, disputeTag, T, type Step, type PStop } from './data';
import type { WorkSkyApi as SkyApi } from '../stars/sky6';
import { portrait } from '../ui/portrait';
import { mapLabels, type LabelBox } from './mapLabels';

export interface StoryApi { show(kind: 'anshi' | 't', id: string, step: number): void; hide(): void; openClue(mode: 'sky' | 'map'): void; closeClue(): void; readonly on: boolean }
interface StoryOpts { sky(): SkyApi | null; openPoem(id: string): void; goPerson(name: string): void; exit(): void; go(hash: string): void }

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const ease = (t: number) => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const firstSent = (s: string) => (s.match(/^[^。]*。?/) || [s])[0];
const W2 = (lon: number, lat: number) => proj(lon, lat);
const shortPlace = (s: string) => s.replace(/（.*?）/g, '');

/* 图上常写的地名（坐标取自 story-anshi.ts 中同名地点） */
const CITIES: [string, number, number, number][] = [
  ['长安', 108.94, 34.27, 1], ['洛阳', 112.45, 34.62, 1], ['范阳', 116.35, 39.88, 1], ['成都', 104.06, 30.66, 1],
  ['潼关', 110.30, 34.60, 2], ['凤翔', 107.39, 34.52, 2], ['灵武', 106.33, 38.10, 2], ['鄜州', 109.37, 35.99, 2], ['秦州', 105.72, 34.58, 2],
  ['浔阳', 116.00, 29.71, 2], ['广陵', 119.42, 32.39, 2], ['江陵', 112.19, 30.35, 3], ['夔州', 109.53, 31.04, 3], ['睢阳', 115.62, 34.38, 3],
  ['相州', 114.35, 36.10, 3], ['梓州', 105.09, 31.10, 3], ['当涂', 118.49, 31.56, 3], ['岳州', 113.10, 29.37, 3], ['平原', 116.58, 37.33, 3], ['龙标', 109.83, 27.22, 3], ['常山', 114.57, 38.15, 3],
];
const BOX = { x0: W2(102.6, 41)[0], x1: W2(120.6, 41)[0], y0: W2(110, 40.9)[1], y1: W2(110, 26.6)[1] };

type Seg = { a: number; b: number; w: number; label?: string };
interface Story { kind: 'anshi' | 't'; id: string; title: string; q: string; steps: Step[]; segs: Seg[]; who: string[]; hash: string }

export function createStory(host: HTMLElement, opts: StoryOpts): StoryApi {
  host.classList.add('st');
  host.innerHTML = `
    <div class="st-top"><button class="st-exit" title="Esc">退出故事</button><div class="st-ttl"><small></small><span></span></div></div>
    <div class="st-card"><div class="st-cin"></div></div>
    <div class="st-map"><canvas class="st-base"></canvas><canvas class="st-ov"></canvas><div class="st-mh"></div><div class="st-mnote"></div></div>
    <div class="st-axis"><svg></svg><div class="st-atip"></div></div>
    <div class="st-clue"></div>`;
  const $ = <E extends Element = HTMLElement>(s: string) => host.querySelector(s) as unknown as E;
  const card = $('.st-card'), cin = $('.st-cin'), mapEl = $('.st-map'), base = $<HTMLCanvasElement>('.st-base'), ovc = $<HTMLCanvasElement>('.st-ov'), mh = $('.st-mh'), mnote = $('.st-mnote');
  const axis = $('.st-axis'), svg = $<SVGSVGElement>('.st-axis svg'), atip = $('.st-atip'), clue = $('.st-clue');
  const octx = ovc.getContext('2d')!;
  const R = new Renderer(base);

  let st: Story | null = null, idx = 0, shown = false, person: string | null = null;
  let MW = 0, MH = 0, dpr = 1, raf = 0, last = 0;
  let phone = false, returnScroll = 0;
  // 竖屏用同一段滚动区域盛放图和正文，操作栏始终留在滚动区域之外。
  const reader = document.createElement('div'), pager = document.createElement('nav');
  reader.className = 'st-reader'; pager.className = 'st-chapters';
  pager.setAttribute('aria-label', '故事分段');
  pager.innerHTML = '<button class="st-prev">‹ 上一段</button><label><span></span><select aria-label="跳至一段"></select></label>' +
    '<button class="st-next">下一段 ›</button><button class="st-back"></button>';
  const [prev, next, back] = pager.querySelectorAll('button');
  const select = pager.querySelector('select')!, progress = pager.querySelector('span')!;
  prev.onclick = () => setStep(idx - 1);
  next.onclick = () => setStep(idx + 1);
  back.onclick = () => showPerson(null);
  select.onchange = () => setStep(select.selectedIndex);
  let book: Story | null = null;
  const mapNote = '图据今日海岸与水系示意；点小印看其人这几年的行迹';
  function syncPager() {
    mnote.textContent = !phone ? mapNote : '水系依今图示意　·　' + (person ? '连线只表示先后' : '点朱印看行迹');
    if (!phone || !st) return;
    if (book !== st) {
      book = st;
      select.replaceChildren(...st.steps.map((s, i) => new Option(
        (i + 1) + '　' + dateCN(s.y, s.m) + '　' + (s.kind === 'beat' ? s.place : s.title)
      )));
    }
    prev.disabled = idx === 0; next.disabled = idx === st.steps.length - 1;
    select.selectedIndex = idx;
    progress.textContent = (idx + 1) + ' / ' + st.steps.length + '　⌄';
    pager.classList.toggle('person', !!person);
    back.textContent = '‹ 回到第' + cnN(idx + 1) + '段';
  }

  /* ── 故事 ── */
  const SEG_ANSHI: Seg[] = [{ a: 750.6, b: 752, w: .07, label: '乱前' }, { a: 755, b: 764, w: .82 }, { a: 766.6, b: 768.2, w: .07, label: '乱后' }];
  function makeStory(kind: 'anshi' | 't', id: string): Story | null {
    if (kind === 'anshi') return { kind, id: 'anshi', title: '安史之乱中的诗人', q: '战乱八年，这些诗人各自在哪里？', steps: STEPS, segs: SEG_ANSHI, who: MAIN, hash: '#/story/anshi' };
    const th = TH_BY.get(id); if (!th) return null;
    const steps = threadSteps(th), ys = steps.map(s => s.y), a = Math.min(...ys), b = Math.max(...ys) + 1;
    return { kind, id, title: `${th.a} · ${th.b}`, q: th.title, steps, segs: [{ a: a - .3, b: b + .3, w: 1 }], who: [th.a, th.b], hash: '#/story/t/' + id };
  }

  /* ── 年月轴 ── */
  let AX = { x0: 0, w: 0, y: 34 };
  function xOf(t: number) {
    const segs = st!.segs, gap = .025 * (segs.length - 1), tot = segs.reduce((s, g) => s + g.w, 0) + gap;
    let u = 0;
    for (let i = 0; i < segs.length; i++) { const g = segs[i];
      if (t <= g.b || i === segs.length - 1) { const k = clamp((t - g.a) / (g.b - g.a), 0, 1); return AX.x0 + (u + k * g.w) / tot * AX.w; }
      u += g.w + .025; }
    return AX.x0 + AX.w;
  }
  function buildAxis() {
    if (!st) return;
    const w = axis.clientWidth, h = axis.clientHeight; AX = { x0: 18, w: w - 36, y: h - 30 };
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.setAttribute('width', String(w)); svg.setAttribute('height', String(h));
    let g = '';
    const segs = st.segs, gap = .025, tot = segs.reduce((s, q) => s + q.w, 0) + gap * (segs.length - 1);
    let u = 0;
    segs.forEach((sg, i) => {
      const x0 = AX.x0 + u / tot * AX.w, x1 = AX.x0 + (u + sg.w) / tot * AX.w; u += sg.w + gap;
      g += `<line x1="${x0}" y1="${AX.y}" x2="${x1}" y2="${AX.y}" class="ln${sg.label ? ' stub' : ''}"/>`;
      if (sg.label) g += `<text x="${(x0 + x1) / 2}" y="${AX.y + 22}" class="yl stub">${sg.label}</text>`;
      if (i > 0) g += `<text x="${x0 - (gap / tot * AX.w) / 2}" y="${AX.y + 4}" class="brk">⋯</text>`;
      if (!sg.label) for (let y = Math.ceil(sg.a); y <= Math.floor(sg.b); y++) {
        const x = xOf(y); g += `<line x1="${x}" y1="${AX.y - 4}" x2="${x}" y2="${AX.y + 4}" class="yt"/>`;
        const span = sg.b - sg.a, every = span > 14 ? 5 : span > 9 ? 2 : 1;
        if (y < sg.b - .2 && (y % every === 0 || st!.steps.some(s => s.y === y))) g += `<text x="${x + (span > 14 ? 0 : (xOf(y + 1) - x) / 2)}" y="${AX.y + 22}" class="yl">${cnY(y)}</text>`;
      }
    });
    // 事件：轴上的朱点
    const evs = st.kind === 'anshi' ? [...WAR_EVENTS, EV_BY.get('jian-hedong')!] : WAR_EVENTS.filter(e => T(e.y, e.m) >= segs[0].a && T(e.y, e.m) <= segs[segs.length - 1].b);
    for (const e of evs) g += `<circle cx="${xOf(T(e.y, e.m))}" cy="${AX.y}" r="${st.kind === 'anshi' ? 3.2 : 2.4}" class="ev${st.kind === 't' ? ' faint' : ''}" data-ev="${e.id}"/>`;
    // 片段：轴上的细刻
    st.steps.forEach((s, i) => { const x = xOf(s.t); g += `<line x1="${x}" y1="${AX.y - 9}" x2="${x}" y2="${AX.y - (s.kind === 'poem' || s.poem ? 17 : 13)}" class="sp${s.kind === 'poem' || s.poem ? ' poem' : ''}" data-i="${i}"/>`; });
    g += `<g class="cur"><line x1="0" y1="${AX.y - 24}" x2="0" y2="${AX.y + 6}"/><circle cx="0" cy="${AX.y}" r="5.5"/><text x="0" y="${AX.y - 31}"></text></g>`;
    svg.innerHTML = g;
    markAxis(false);
  }
  function markAxis(anim = true) {
    if (!st) return; const s = st.steps[idx], g = svg.querySelector<SVGGElement>('.cur'); if (!g) return;
    g.style.transition = anim ? 'transform .6s cubic-bezier(.2,.7,.2,1)' : 'none';
    g.style.transform = `translateX(${xOf(s.t)}px)`;
    const tx = g.querySelector('text')!; tx.textContent = dateCN(s.y, s.m).replace('　旧历', ' · ');
    const x = xOf(s.t); tx.setAttribute('text-anchor', x < 70 ? 'start' : x > AX.w - 50 ? 'end' : 'middle');
    svg.querySelectorAll<SVGLineElement>('.sp').forEach(l => l.classList.toggle('on', +l.dataset.i! === idx));
    svg.querySelectorAll<SVGCircleElement>('.ev').forEach(c => c.classList.toggle('on', s.ev?.id === c.dataset.ev));
  }
  const nearestStep = (x: number) => { let b = 0, bd = 1e9; st!.steps.forEach((s, i) => { const d = Math.abs(xOf(s.t) - x); if (d < bd) { bd = d; b = i; } }); return b; };
  let adrag = false;
  axis.addEventListener('pointerdown', e => { if (!st) return; adrag = true; axis.setPointerCapture(e.pointerId); axis.classList.add('drag'); const r = svg.getBoundingClientRect(); setStep(nearestStep(e.clientX - r.left)); });
  axis.addEventListener('pointermove', e => {
    if (!st) return; const r = svg.getBoundingClientRect(), x = e.clientX - r.left;
    if (adrag) { const i = nearestStep(x); if (i !== idx) setStep(i); return; }
    const t = (e.target as Element).closest?.('[data-ev]') as SVGElement | null;
    const ev = t ? EV_BY.get(t.dataset.ev!) : null;
    if (ev) { atip.innerHTML = `${esc(ev.title)}<small>${dateCN(ev.y, ev.m)}</small>`; atip.style.transform = `translate(${xOf(T(ev.y, ev.m)) - 60}px, 0)`; atip.classList.add('on'); }
    else atip.classList.remove('on');
  });
  const aup = () => { adrag = false; axis.classList.remove('drag'); };
  axis.addEventListener('pointerup', aup); axis.addEventListener('pointercancel', aup);
  axis.addEventListener('pointerleave', () => atip.classList.remove('on'));

  /* ── 片段签 ── */
  function chipP(n: string) { return `<button class="st-pp" data-who="${esc(n)}"${STOPS[n] ? '' : ' data-nopath="1"'}>${esc(n)}</button>`; }
  function renderCard() {
    if (!st) return;
    if (person) return renderPerson(person);
    const s = st.steps[idx], n = st.steps.length;
    const head = s.kind === 'poem' ? `<div class="st-h poem">${esc(s.title)}<small>${esc(s.who!)}</small></div>`
      : s.kind === 'stop' ? `<div class="st-h who">${esc(s.title)}</div>` : s.kind === 'beat' ? `<div class="st-h beat">${esc(st.q)}</div>` : `<div class="st-h${s.title.length > 7 ? ' long' : ''}">${esc(s.title)}</div>`;
    const kindTag = s.kind === 'event' ? '事' : s.kind === 'poem' ? '诗' : s.kind === 'stop' ? '行迹' : s.kind === 'roll' ? '众人' : '牵连';
    let body = '';
    if (s.kind === 'roll') body = `<ul class="st-roll">${s.roll!.map(r => `<li><button class="st-pp" data-who="${esc(r.who)}">${esc(r.who)}</button><div><span>${esc(r.place)}</span>${esc(firstSent(r.text))}</div></li>`).join('')}</ul>`;
    else body = `<p class="st-text">${esc(s.text)}</p>`;
    const q = s.quote ? `<blockquote><span>${esc(s.quote.line)}</span><cite>${esc(s.quote.poem)}</cite></blockquote>` : '';
    const ppl = s.kind !== 'roll' && s.people.length ? `<div class="st-ppl"><span>${s.kind === 'event' ? '卷入其中' : '其人'}</span>${s.people.map(chipP).join('')}<em>点人名看他这几年的行迹</em></div>` : '';
    const act = s.poem && POEMS[s.poem] ? `<button class="st-read" data-poem="${s.poem}"><i></i>读这一首</button>` : '';
    cin.innerHTML = `
      <div class="st-prog"><span>${kindTag}</span><b>${cnN(idx + 1)}</b> / ${cnN(n)}</div>
      <div class="st-date">${dateCN(s.y, s.m)}</div>${head}
      <div class="st-place">${esc(s.place)}</div>
      ${body}${q}${act}${ppl}
      <div class="st-src"><b>凭据</b>${esc(s.src)}${s.dispute ? `<em class="st-tag">${disputeTag(s.text, s.place, s.src) || '异说'}</em>` : ''}</div>
      <div class="st-nav"><button class="st-prev"${idx ? '' : ' disabled'}>‹　上一段</button><span>← →</span><button class="st-next"${idx < n - 1 ? '' : ' disabled'}>下一段　›</button></div>`;
    card.classList.remove('person');
  }
  function renderPerson(who: string) {
    const stops = STOPS[who] || [], p = byName(who);
    cin.innerHTML = `
      <div class="st-prog"><span>行迹</span><button class="st-back">‹　回到第${cnN(idx + 1)}段</button></div>
      <div class="st-h who">${esc(who)}</div>${p?.dates ? `<div class="st-place">${esc(p.dyn || '')}　${esc(p.dates)}</div>` : ''}
      <ol class="st-path">${stops.map((s, i) => `<li><b>${dateCN(s.y, s.m).replace('年　旧历', '年 · ')}</b><span class="pl">${esc(s.place)}</span><p>${esc(s.text)}${disputeTag(s.text) ? `<em class="st-tag">${disputeTag(s.text)}</em>` : ''}</p>${s.poem && POEMS[s.poem] ? `<button class="st-read sm" data-poem="${s.poem}"><i></i>《${esc(POEMS[s.poem].title.length > 12 ? POEMS[s.poem].title.slice(0, 9) + '……' : POEMS[s.poem].title)}》</button>` : ''}<small>${esc(s.src)}</small></li>`).join('')}</ol>
      ${PATH_NOTE[who] ? `<div class="st-src"><b>说明</b>${esc(PATH_NOTE[who]!)}</div>` : ''}
      ${byName(who) ? `<button class="st-star" data-star="${esc(who)}">在星空里找到${esc(who)}　→</button>` : ''}`;
    card.classList.add('person');
    cin.scrollTop = 0;
  }
  card.addEventListener('click', e => {
    const t = e.target as HTMLElement;
    const b = t.closest<HTMLElement>('button'); if (!b || !st) return;
    if (b.dataset.poem) { opts.openPoem(b.dataset.poem); return; }
    if (b.classList.contains('st-prev')) return setStep(idx - 1);
    if (b.classList.contains('st-next')) return setStep(idx + 1);
    if (b.classList.contains('st-back')) return showPerson(null);
    if (b.dataset.who) { if (!b.dataset.nopath) showPerson(b.dataset.who); return; }
    if (b.dataset.star) {
      if (phone) opts.goPerson(b.dataset.star);
      else opts.sky()?.storyLook([b.dataset.star], undefined, region());
    }
  });
  card.addEventListener('wheel', e => e.stopPropagation(), { passive: true });

  /* ── 小地图 ── */
  const view = { cx: 0, cy: 0, z: 1 }, vFrom = { cx: 0, cy: 0, z: 1 }, vTo = { cx: 0, cy: 0, z: 1 };
  let vt0 = 0, vDur = 900, baseDirty = true, ovDirty = true;
  interface Mark { who: string; x: number; y: number; tx: number; ty: number; a: number; ta: number; dead: boolean }
  const marks = new Map<string, Mark>();
  const fitZ = (w: number, h: number) => Math.min((MW - 40) / w, (MH - 60) / h);
  function setView(cx: number, cy: number, z: number, now = false) {
    Object.assign(vFrom, view); Object.assign(vTo, { cx, cy, z }); vt0 = performance.now();
    if (now) { Object.assign(view, vTo); vt0 = 0; } baseDirty = true;
  }
  function viewForStep(s: Step) {
    const z0 = fitZ(BOX.x1 - BOX.x0, BOX.y1 - BOX.y0), c = [(BOX.x0 + BOX.x1) / 2, (BOX.y0 + BOX.y1) / 2];
    if (s.kind === 'roll' || !st || st.kind === 'anshi') return { cx: c[0], cy: c[1], z: z0 };
    const [px, py] = W2(s.lon, s.lat), z = z0 * 1.15;
    const hw = MW / 2 / z, hh = MH / 2 / z;
    return { cx: clamp(c[0] + (px - c[0]) * .75, BOX.x0 + hw - 20, BOX.x1 - hw + 20), cy: clamp(c[1] + (py - c[1]) * .75, BOX.y0 + hh - 20, BOX.y1 - hh + 20), z };
  }
  const toS = (wx: number, wy: number): [number, number] => [(wx - view.cx) * view.z + MW / 2, (wy - view.cy) * view.z + MH / 2];
  function targets() {
    if (!st) return;
    const s = st.steps[idx], t = s.t;
    const seen = new Set<string>();
    for (const who of st.who) {
      let w = whereAt(who, st.kind === 't' ? T(s.y, s.m) : t);
      // 牵连的片段常只记年：同年里恰在此地的一站优先
      if (st.kind === 't') { const here = (STOPS[who] || []).find(q => Math.abs(q.y - s.y) <= (s.m ? 0 : 1) && Math.hypot(q.lat - s.lat, q.lon - s.lon) < .5 && (!s.m || !q.m || Math.abs(q.m - s.m) <= 2)); if (here) w = here; }
      let dead = false, at: PStop | null = w;
      if (!w) { const all = STOPS[who] || [], lastS = all.filter(q => q.t <= t).pop(); if (lastS?.dies) { dead = true; at = lastS; } }
      if (!at) continue;
      seen.add(who);
      const [x, y] = W2(at.lon, at.lat);
      let m = marks.get(who); if (!m) { m = { who, x, y, tx: x, ty: y, a: 0, ta: 1, dead }; marks.set(who, m); }
      m.tx = x; m.ty = y; m.ta = dead ? .45 : 1; m.dead = dead;
    }
    for (const m of marks.values()) if (!seen.has(m.who)) m.ta = 0;
    ovDirty = true;
  }
  const trailOf = (who: string, t: number) => (STOPS[who] || []).filter(q => q.t <= t + 1e-6);
  function drawCities(labels?: ReturnType<typeof mapLabels>) {
    const c = octx;
    const busy = person || labels ? [] : [...marks.values()].filter(m => m.a > .1).map(m => clampPt(toS(m.x, m.y)));
    for (const [n, lon, lat, tier] of CITIES) { const [x, y] = toS(...W2(lon, lat)); if (x < 6 || x > MW - 6 || y < 56 || y > MH - 26) continue; if (tier === 3 && view.z < .95 && !person) continue;
      if (busy.some(([bx, by]) => x + 30 > bx - 14 && x - 4 < bx + 60 && Math.abs(y - by) < 16)) continue;
      c.font = `${tier === 1 ? 14 : 12}px PoemKai, serif`;
      if (labels && !labels.reserve(x - 5, x + 9 + c.measureText(n).width, y, 10)) continue;
      c.globalAlpha = tier === 1 ? .78 : .58; c.fillStyle = '#3a2e24'; c.beginPath(); c.arc(x, y, tier === 1 ? 2 : 1.4, 0, 7); c.fill();
      c.fillText(n, x + 5, y + 1); }
    c.globalAlpha = 1;
  }
  function drawOverlay() {
    const c = octx; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, MW, MH);
    if (!st) return;
    const s = st.steps[idx], labels = phone ? mapLabels(MW, MH) : undefined;
    c.font = `13px ${getComputedStyle(document.documentElement).getPropertyValue('--kai')}`; c.textBaseline = 'middle';
    if (!labels) drawCities();
    if (person) {
      drawPersonPath(person, labels);
      if (labels) drawCities(labels);
      return;
    }
    // 此刻之地：朱圈
    const [px, py] = toS(...W2(s.lon, s.lat)), pulse = 1 + .08 * Math.sin(performance.now() / 500);
    c.strokeStyle = 'rgba(163,65,46,.8)'; c.lineWidth = 1.3; c.beginPath(); c.arc(px, py, 15 * pulse, 0, 7); c.stroke();
    c.strokeStyle = 'rgba(163,65,46,.3)'; c.lineWidth = 5; c.beginPath(); c.arc(px, py, 15 * pulse, 0, 7); c.stroke();
    // 行迹（虚淡的朱线）
    const t = st.kind === 't' ? T(s.y, s.m) : s.t;
    for (const m of marks.values()) { if (m.a < .02) continue; const tr = trailOf(m.who, t); if (!tr.length) continue;
      c.save(); c.globalAlpha = .55 * m.a; c.strokeStyle = 'rgba(150,58,40,.6)'; c.lineWidth = 1.2; c.setLineDash([1.5, 3.5]); c.lineJoin = 'round'; c.beginPath();
      tr.forEach((q, i) => { const [x, y] = clampPt(toS(...W2(q.lon, q.lat))); i ? c.lineTo(x, y) : c.moveTo(x, y); }); const [mx, my] = clampPt(toS(m.x, m.y)); c.lineTo(mx, my); c.stroke(); c.restore(); }
    // 小印（同处者排开）
    const pts = [...marks.values()].filter(m => m.a > .02).map(m => ({ m, p: toS(m.x, m.y) }));
    if (labels) {
      labels.reserve(px - 18, px + 18, py, 18, true);
      phoneSeals(pts, labels);
      drawCities(labels);
    } else placeSeals(pts);
  }
  const clampPt = ([x, y]: [number, number]): [number, number] => phone
    ? [clamp(x, 19, MW - 19), clamp(y, 55, MH - 43)]
    : [clamp(x, 18, MW - 60), clamp(y, 62, MH - 34)];
  let sealHits: { who: string; x: number; y: number; box?: LabelBox }[] = [];
  function phoneSeals(pts: { m: Mark; p: [number, number] }[], labels: ReturnType<typeof mapLabels>) {
    const c = octx;
    sealHits = [];
    c.save(); c.font = '13px PoemSong, serif'; c.lineJoin = 'round';
    const seals = pts.flatMap(({ m, p: [px, py] }) => {
      if (!m.ta) return [];
      const name = m.who + (m.dead ? '·卒' : px < 0 || px > MW || py < 0 || py > MH ? '·图外' : '');
      const pos = labels.seal(px, py, c.measureText(name).width);
      if (!pos) return [];
      if (Math.hypot(pos.x - px, pos.y - py) > 14) {
        c.globalAlpha = m.a * .6; c.strokeStyle = '#883923'; c.lineWidth = 1;
        c.beginPath(); c.moveTo(px, py); c.lineTo(pos.x, pos.y); c.stroke();
      }
      return [{ ...pos, m, name }];
    });
    for (const { m, name, x, y, left, box } of seals) {
      const spr = sealSprite(SEAL_CH[m.who] || m.who[0], 21, m.dead ? 'pale' : 'solid', dpr * 2), css = 21 + SEAL_MARGIN * 2;
      c.globalAlpha = m.a; c.globalCompositeOperation = 'multiply'; c.drawImage(spr, x - css / 2, y - css / 2, css, css);
      c.globalCompositeOperation = 'source-over'; c.fillStyle = '#2b221b'; c.textAlign = left ? 'right' : 'left';
      c.lineWidth = 4; c.strokeStyle = 'rgba(224,207,173,.9)';
      const tx = x + (left ? -15 : 15);
      c.strokeText(name, tx, y); c.fillText(name, tx, y);
      sealHits.push({ who: m.who, x, y, box });
    }
    c.restore();
  }
  function placeSeals(pts: { m: Mark; p: [number, number] }[]) {
    const c = octx, S = 20; sealHits = [];
    const groups: { x: number; y: number; ms: Mark[] }[] = [];
    for (const { m, p } of pts) { const g = groups.find(g => Math.abs(g.x - p[0]) < 40 && Math.abs(g.y - p[1]) < 22 + g.ms.length * 12); if (g) g.ms.push(m); else groups.push({ x: p[0], y: p[1], ms: [m] }); }
    for (const g of groups) {
      g.ms.forEach((m, i) => {
        // 同处者竖排成一列，名字都在右边
        const n = g.ms.length;
        let [x, y] = [g.x, g.y + (i - (n - 1) / 2) * 25];
        const out = x < 18 || x > MW - 60 || y < 62 || y > MH - 34; const ox = x, oy = y;
        [x, y] = clampPt([x, y]);
        const spr = sealSprite(SEAL_CH[m.who] || m.who[0], S, m.dead ? 'pale' : 'solid', dpr * 2), css = S + SEAL_MARGIN * 2;
        c.save(); c.globalAlpha = m.a; c.globalCompositeOperation = 'multiply'; c.drawImage(spr, x - css / 2, y - css / 2, css, css); c.restore();
        c.save(); c.globalAlpha = m.a * (m.dead ? .5 : .85); c.fillStyle = '#2b221b'; c.font = '11px PoemSong, serif'; c.textBaseline = 'middle';
        const left = x > MW - 90, lx = left ? x - 14 : x + 14, label = m.who + (m.dead ? '　卒' : ''); c.lineWidth = 3; c.strokeStyle = 'rgba(214,200,166,.85)'; c.lineJoin = 'round'; c.textAlign = left ? 'right' : 'left'; c.strokeText(label, lx, y + 1); c.fillText(label, lx, y + 1); c.restore();
        const [bx0, by0] = toS(BOX.x0, BOX.y0);
        if (out && (m.tx < BOX.x0 || m.ty < BOX.y0) && (ox < bx0 + 30 || oy < by0 + 30)) { // 图外之地：朝外的小箭头与说明
          const a = Math.atan2(oy - y, ox - x); c.save(); c.globalAlpha = m.a * .8; c.strokeStyle = '#8a3a28'; c.lineWidth = 1; c.translate(x, y); c.rotate(a);
          c.beginPath(); c.moveTo(14, 0); c.lineTo(24, 0); c.moveTo(20, -3.5); c.lineTo(24, 0); c.lineTo(20, 3.5); c.stroke(); c.restore();
          const st0 = STOPS[m.who]?.find(q => Math.abs(W2(q.lon, q.lat)[0] - m.tx) < 1 && Math.abs(W2(q.lon, q.lat)[1] - m.ty) < 1);
          if (st0) { c.save(); c.globalAlpha = m.a * .7; c.fillStyle = '#6a3a2a'; c.font = '10.5px PoemSong, serif'; c.fillText(`${shortPlace(st0.place)}　在图外`, x + 14, y + 15); c.restore(); }
        }
        sealHits.push({ who: m.who, x, y });
      });
    }
  }
  function drawPersonPath(who: string, labels?: ReturnType<typeof mapLabels>) {
    const c = octx, stops = STOPS[who] || [];
    const P = stops.map(q => clampPt(toS(...W2(q.lon, q.lat))));
    if (!P.length) return;
    if (labels) for (const [x, y] of P) labels.reserve(x - 6, x + 6, y, 6, true);
    c.save(); c.strokeStyle = 'rgba(150,52,34,.75)'; c.lineWidth = 1.5; c.lineJoin = 'round'; c.beginPath(); P.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke(); c.restore();
    // 同处的站合并标注年份
    const done: { x: number; y: number; n: number }[] = [];
    stops.forEach((q, i) => { const [x, y] = P[i];
      c.fillStyle = q.poem ? '#a3412e' : '#f1e6cf'; c.strokeStyle = '#8a3a28'; c.lineWidth = 1.2;
      if (q.poem) { c.fillRect(x - 4, y - 4, 8, 8); } else { c.beginPath(); c.arc(x, y, 3.4, 0, 7); c.fill(); c.stroke(); }
      if (labels) {
        // 题目与史料在图下逐站列全，图上只在有空位的方向标年。
        const year = cnY(q.y);
        c.font = '12px PoemSong, serif'; c.lineWidth = 3; c.strokeStyle = '#e0cfad'; c.fillStyle = '#5a2a1c';
        const w = c.measureText(year).width;
        for (const tx of [x + 9, x - w - 9]) {
          if (!labels.reserve(tx - 2, tx + w + 2, y, 9)) continue;
          c.strokeText(year, tx, y); c.fillText(year, tx, y); break;
        }
        return;
      }
      const d = done.find(o => Math.hypot(o.x - x, o.y - y) < 6); const k = d ? ++d.n : 0; if (!d) done.push({ x, y, n: 0 });
      c.fillStyle = '#5a2a1c'; c.font = '10.5px PoemSong, serif'; c.lineWidth = 3; c.lineJoin = 'round'; c.strokeStyle = 'rgba(214,200,166,.9)';
      const lab = cnY(q.y).slice(1) + (q.poem && POEMS[q.poem] ? `　《${POEMS[q.poem].title.length > 6 ? POEMS[q.poem].title.slice(0, 5) + '…' : POEMS[q.poem].title}》` : '');
      c.strokeText(lab, x + 8, y - 8 + k * 13); c.fillText(cnY(q.y).slice(1) + (q.poem && POEMS[q.poem] ? `　《${POEMS[q.poem].title.length > 6 ? POEMS[q.poem].title.slice(0, 5) + '…' : POEMS[q.poem].title}》` : ''), x + 8, y - 8 + k * 13); });
    if (labels) return;
    // 人印在末站
    const [x, y] = P[P.length - 1]; if (x != null) { const spr = sealSprite(SEAL_CH[who] || who[0], 22, 'solid', dpr * 2), css = 22 + SEAL_MARGIN * 2; c.save(); c.globalCompositeOperation = 'multiply'; c.drawImage(spr, x - css / 2 - 16, y - css / 2 + 16, css, css); c.restore(); }
  }
  function fitPerson(who: string) {
    const P = (STOPS[who] || []).map(q => W2(q.lon, q.lat)).filter(([x, y]) => phone || (x > BOX.x0 - 40 && y > BOX.y0 - 40));
    if (!P.length) return;
    const xs = P.map(p => p[0]), ys = P.map(p => p[1]); const w = Math.max(...xs) - Math.min(...xs) + 120, h = Math.max(...ys) - Math.min(...ys) + 120;
    setView((Math.max(...xs) + Math.min(...xs)) / 2 + (phone ? 0 : 20), (Math.max(...ys) + Math.min(...ys)) / 2, Math.min(fitZ(w, h), 2.2));
  }
  function showPerson(who: string | null) {
    if (phone && !person && who) returnScroll = reader.scrollTop;
    if (phone) sealHits = [];
    person = who; mapEl.classList.toggle('person', !!who);
    if (who) { fitPerson(who); opts.sky()?.storyLook([who], undefined, region()); mh.innerHTML = `${esc(who)}<small>行迹　${cnY((STOPS[who] || [])[0]?.y ?? 755)} — ${cnY((STOPS[who] || []).slice(-1)[0]?.y ?? 763)}</small>`; }
    else { const v = viewForStep(st!.steps[idx]); setView(v.cx, v.cy, v.z); lookSky(); headMap(); }
    renderCard(); ovDirty = true; syncPager();
    if (phone) reader.scrollTop = who ? 0 : returnScroll;
  }
  function headMap() { if (!st) return; const s = st.steps[idx]; mh.innerHTML = `${st.kind === 'anshi' ? '行迹图' : esc(st.title)}<small>${dateCN(s.y, s.m).replace('　旧历', ' · ')}</small>`; }
  function hitSeal(e: MouseEvent) {
    const r = ovc.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    return sealHits.find(({box, x: sx, y: sy}) => box
      ? x >= box.left && x <= box.right && y >= box.top && y <= box.bottom
      : Math.hypot(sx - x, sy - y) < 13);
  }
  ovc.addEventListener('pointermove', e => { ovc.style.cursor = hitSeal(e) ? 'pointer' : 'default'; });
  ovc.addEventListener('click', e => {
    const h = hitSeal(e);
    if (h) showPerson(person === h.who ? null : h.who); else if (person) showPerson(null);
  });

  function resize() {
    const isPhone = portrait();
    if (phone !== isPhone) {
      phone = isPhone; sealHits = [];
      if (phone) {
        host.insertBefore(reader, axis); host.insertBefore(pager, axis);
        reader.append(mapEl, card);
      } else {
        host.insertBefore(card, axis); host.insertBefore(mapEl, axis);
        reader.remove(); pager.remove();
      }
    }
    MW = mapEl.clientWidth; MH = mapEl.clientHeight; dpr = Math.min(window.devicePixelRatio || 1, 2);
    for (const c of [ovc]) { c.width = Math.round(MW * dpr); c.height = Math.round(MH * dpr); c.style.width = MW + 'px'; c.style.height = MH + 'px'; }
    base.style.width = MW + 'px'; base.style.height = MH + 'px';
    R.resize(MW, MH, dpr); baseDirty = true; ovDirty = true;
    syncPager();
    if (!phone) buildAxis();
  }

  /* ── 步进 ── */
  /** 星空里留给镜头的区间：片段签右缘到地图左缘 */
  const region = (): [number, number] => [card.getBoundingClientRect().right + 20, mapEl.getBoundingClientRect().left - 20];
  function lookSky() { if (!st) return; const s = st.steps[idx]; opts.sky()?.storyLook(s.people, s.ev?.id, region()); }
  function setStep(i: number, first = false) {
    if (!st) return; i = clamp(i, 0, st.steps.length - 1);
    const changed = i !== idx || first || !!person; idx = i; person = null; mapEl.classList.remove('person');
    if (!changed) return;
    history.replaceState(null, '', `${st.hash}/${idx + 1}`);
    card.classList.remove('in'); void card.offsetWidth;
    renderCard(); card.classList.add('in'); cin.scrollTop = 0;
    const v = viewForStep(st.steps[idx]); setView(v.cx, v.cy, v.z, first);
    targets(); if (first) for (const m of marks.values()) { m.x = m.tx; m.y = m.ty; }
    if (phone) { reader.scrollTop = 0; syncPager(); } else markAxis(!first);
    headMap(); lookSky();
  }

  /* ── 每帧 ── */
  function tick(now: number) {
    raf = requestAnimationFrame(tick);
    const dt = Math.min(.05, (now - (last || now)) / 1000); last = now;
    if (vt0) { const u = clamp((now - vt0) / vDur, 0, 1), e = ease(u);
      view.cx = vFrom.cx + (vTo.cx - vFrom.cx) * e; view.cy = vFrom.cy + (vTo.cy - vFrom.cy) * e; view.z = Math.exp(Math.log(vFrom.z) + (Math.log(vTo.z) - Math.log(vFrom.z)) * e);
      baseDirty = true; if (u >= 1) vt0 = 0; }
    const k = 1 - Math.exp(-dt * 2.6);
    for (const m of marks.values()) { const d = Math.hypot(m.tx - m.x, m.ty - m.y) + Math.abs(m.ta - m.a);
      if (d > .05) { m.x += (m.tx - m.x) * k; m.y += (m.ty - m.y) * k; m.a += (m.ta - m.a) * Math.min(1, k * 1.6); ovDirty = true; } }
    if (baseDirty) { baseDirty = false; ovDirty = true;
      const ov: Overlay = { w1: 1, w2: 0, w3: 0, lines: [], boxes: [] };
      R.draw({ cx: view.cx, cy: view.cy, z: view.z, f: 1, W: MW, H: MH, dpr, ox: -view.cx * view.z, oy: -view.cy * view.z } as View, ov); }
    if (ovDirty || (!phone && !person)) { ovDirty = false; drawOverlay(); }
  }

  /* ── 键 ── */
  window.addEventListener('keydown', e => {
    if (!shown || document.querySelector('#poem-layer.on') || e.target === select) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); setStep(idx + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); setStep(idx - 1); }
    else if (e.key === 'Escape') { if (person) showPerson(null); else opts.exit(); }
  });
  window.addEventListener('resize', () => {
    if (!shown || !st) return;
    const wasPhone = phone;
    resize();
    if (phone || wasPhone) {
      if (person) fitPerson(person);
      else {
        const v = viewForStep(st.steps[idx]);
        setView(v.cx, v.cy, v.z, true);
      }
    }
  });
  $('.st-exit').addEventListener('click', () => opts.exit());
  host.addEventListener('pointerdown', e => { if (!(e.target as HTMLElement).closest('.st-clue, [data-clue]')) closeClue(); });

  /* ── 线索 ── */
  const SOON: [string, string][] = [['李白与杜甫，分别之后还见过吗？', '李杜'], ['被贬到远方的人，在那里写了什么？', '被贬的人'], ['乌台诗案之后，苏轼在黄州怎样度日？', '苏轼在黄州']];
  clue.innerHTML = `<h4>线索<small>带着一个问题去走</small></h4>
    <button class="q" data-go="#/story/anshi"><b>战乱八年，这些诗人各自在哪里？</b><span>安史之乱中的诗人　七五五 — 七六三　${cnN(STEPS.length)}段</span></button>
    <div class="sub">或从一段牵连看起</div>
    <div class="ths">${THREADS.map(t => `<button data-go="#/story/t/${t.id}"><b>${esc(t.a)} · ${esc(t.b)}</b>${esc(t.title)}</button>`).join('')}</div>
    <div class="sub">以后</div>
    ${SOON.map(([q, n]) => `<div class="q off"><b>${q}</b><span>${n}　以后</span></div>`).join('')}`;
  clue.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-go]'); if (b) { closeClue(); opts.go(b.dataset.go!); } });
  clue.addEventListener('pointerdown', e => e.stopPropagation());
  clue.addEventListener('wheel', e => e.stopPropagation(), { passive: true });
  let clueOn = false;
  function closeClue() { if (!clueOn) return; clueOn = false; clue.classList.remove('on'); host.classList.remove('clue'); }
  const docDown = (e: PointerEvent) => { if (clueOn && !(e.target as HTMLElement).closest('.st-clue, [data-clue]')) closeClue(); };
  document.addEventListener('pointerdown', docDown, true);
  window.addEventListener('keydown', e => { if (clueOn && e.key === 'Escape') { e.stopImmediatePropagation(); closeClue(); } }, true);

  (document as any).fonts?.ready?.then(() => { resetFonts(); ovDirty = true; });

  return {
    get on() { return shown; },
    show(kind, id, step) {
      const same = st && st.kind === kind && st.id === (kind === 'anshi' ? 'anshi' : id);
      if (!same) { const s = makeStory(kind, id); if (!s) { opts.exit(); return; } st = s; marks.clear(); idx = 0; }
      const first = !shown || !same; shown = true;
      host.classList.add('on'); host.classList.toggle('thread', kind === 't');
      $('.st-ttl small').textContent = kind === 'anshi' ? '线索' : '牵连';
      $('.st-ttl span').textContent = kind === 'anshi' ? st!.q : `${st!.title}　${st!.q}`;
      opts.sky()?.story(true);
      resize();
      cancelAnimationFrame(raf); last = 0; raf = requestAnimationFrame(tick);
      if (first) setStep(step, true); else if (step !== idx) setStep(step); else { lookSky(); }
    },
    hide() {
      if (!shown) return; shown = false; person = null; host.classList.remove('on'); cancelAnimationFrame(raf); opts.sky()?.story(false);
    },
    openClue(mode) { clueOn = true; clue.classList.add('on'); clue.classList.toggle('light', mode === 'map'); host.classList.add('clue'); },
    closeClue,
  };
}
