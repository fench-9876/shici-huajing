/* 读诗层：朱丝栏纸笺，竖排楷书，一句一列；化用处朱圈，原句作浮签；页边短注；此诗之地小印（见概念图 18） */
import type { Poem } from '../data/poems';
import { POEMS } from '../data/poems';
import { paint, rng, seal, inkChars, inkState, burnInk } from './materials';
import { el, inkColumn, type ColSpec } from './carriers';

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (t: number) => { t = clamp(t); return t * t * (3 - 2 * t); };

/** 在若干列的逐字 span 中找出注释词（取首次出现），加 .pm-gl 与 data-g */
export function applyGloss(cols: HTMLElement[], gloss: [string, string][] | undefined) {
  if (!gloss) return;
  gloss.forEach(([w], gi) => {
    for (const c of cols) {
      const chs = [...c.querySelectorAll<HTMLElement>('.ch')].filter(s => !s.classList.contains('del'));
      const txt = chs.map(s => s.textContent).join(''), at = txt.indexOf(w);
      if (at < 0) continue;
      for (let i = at; i < at + [...w].length; i++) { chs[i].classList.add('pm-gl'); chs[i].dataset.g = String(gi); }
      return;
    }
  });
}

export interface SheetOpts { res: number; onAuthor?: () => void; onQuote?: () => void; tip?: (target: HTMLElement | null, text?: string) => void; seed?: number }
export interface Sheet { el: HTMLElement; w: number; h: number; reveal(u: number): void; drop(u: number): void; burn(): void }

export function buildSheet(p: Poem, o: SheetOpts): Sheet {
  // 列：题、作者、诗句（章间空半列）
  type C = ColSpec & { w: number; kind: 'title' | 'author' | 'line' | 'gap' };
  const lines = p.lines, nLines = lines.filter(l => l).length, nGaps = lines.filter(l => !l).length;
  const nCols = 2 + nLines + nGaps * .5;
  const [colW, fs, ls] = nCols <= 12 ? [64, 37, 15] : nCols <= 18 ? [58, 34, 13] : [50, 29, 11];
  const pitch = fs + ls, maxLen = Math.max(...lines.map(l => [...l].length));
  const H = Math.max(maxLen, 5) * pitch + 6;
  const tLen = [...p.title].length, tp = Math.min(pitch * .8, (H - 4) / tLen), tfs = Math.round(tp * .76), tls = tp - tfs;
  const who = p.author || p.dyn.replace(/\s*·\s*/g, '　');
  const aLen = [...who].length, afs = Math.max(15, Math.round(fs * .52)), apitch = afs + 6;
  // 长题（如王维《菩提寺禁裴迪……》）：小字分行，自右而左
  const longT = tp < 22, tChunk = Math.max(1, Math.floor((H - 4) / 24)), tParts: string[] = [];
  if (longT) { const ch = [...p.title]; for (let i = 0; i < ch.length; i += tChunk) tParts.push(ch.slice(i, i + tChunk).join('')); }
  const cols: C[] = [
    ...(longT ? tParts.map(t => ({ kind: 'title' as const, w: Math.round(colW * .5), t, cls: 'pm-title', css: { fontSize: '18px', letterSpacing: '6px', lineHeight: Math.round(colW * .5) + 'px', color: '#2a2420' } }))
      : [{ kind: 'title' as const, w: colW, t: p.title, cls: 'pm-title', css: { fontSize: tfs + 'px', letterSpacing: tls + 'px', color: '#2a2420' } }]),
    { kind: 'author', w: colW, t: who, cls: 'pm-author' + (p.author ? ' pm-link' : ''), noink: true, css: { fontSize: afs + 'px', letterSpacing: '6px', color: '#5a4e42', paddingTop: Math.max(0, H - aLen * apitch - 6) + 'px', filter: 'none' } },
  ];
  lines.forEach((l, i) => cols.push(l ? { kind: 'line', w: colW, t: l, line: i, cls: p.quote && p.quote.line === i ? 'pm-quan' : '' } : { kind: 'gap', w: colW * .5, t: '' }));

  // 页边短注
  const gl = p.gloss || [];
  const glPitch = 17.5, glCap = Math.floor(H / glPitch);
  const glW = gl.length ? gl.reduce((a, [w, n]) => a + Math.ceil(([...w].length * 1.1 + [...n].length + 1.4) / glCap), 0) * 24 + 10 : 0;

  const textW = cols.reduce((a, c) => a + c.w, 0);
  const PR = 74, PL = 76 + glW, PW = Math.round(PR + textW + PL), PT = 92, PH = Math.round(PT + H + 98);
  const X0 = 54, X1 = PW - 54, Y0 = 52, Y1 = PH - 52;

  // 浮签
  const q = p.quote; const from = q?.fromPoem ? POEMS[q.fromPoem] : undefined;
  const SW = 196, sLen = q ? Math.max(...q.fromLines.map(l => [...l].length)) : 0, SH = q ? Math.max(440, 46 + sLen * 40 + 190) : 0, GAP = 46;
  const offX = q ? SW + GAP : 0, slipTop = 118;
  const GW = offX + PW, GH = Math.max(PH, q ? slipTop + SH + 10 : 0);

  const g = el('div', 'pm-sheetgrp', { position: 'absolute', width: GW + 'px', height: GH + 'px' });
  const paper = el('div', 'pm-sheet', { position: 'absolute', left: offX + 'px', top: '0', width: PW + 'px', height: PH + 'px', isolation: 'isolate' });
  paint(paper, 'paper', PW, PH, { color: '#ece2cb', age: .38, seed: o.seed ?? 5, res: o.res });
  // 投影：固定的一层，落下时只随纸平移与淡入（原先逐帧改 box-shadow，大面积模糊每帧重画）
  const shadow = el('div', '', { position: 'absolute', left: offX + 'px', top: '0', width: PW + 'px', height: PH + 'px', boxShadow: '0 34px 70px rgba(0,0,0,.6), 0 3px 8px rgba(0,0,0,.35)', opacity: '0', pointerEvents: 'none' });
  g.append(shadow, paper);

  // 朱丝栏：双边栏，列线略有起伏
  const r = rng(9); let path = '';
  const wob = (x: number, y0: number, y1: number) => { let d = `M${(x + (r() - .5) * .6).toFixed(1)},${y0}`; for (let y = y0 + 40; y <= y1 + 39; y += 40) d += ` L${(x + (r() - .5) * .9).toFixed(1)},${Math.min(y, y1)}`; return d; };
  let xr = PW - PR;
  cols.forEach((c, i) => { xr -= c.w; if (i < cols.length - 1 || glW) path += wob(xr, Y0 + 8, Y1 - 8) + ' '; });
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${PW} ${PH}`); Object.assign(svg.style, { position: 'absolute', inset: '0', width: PW + 'px', height: PH + 'px', mixBlendMode: 'multiply', pointerEvents: 'none' });
  svg.innerHTML = `<g filter="url(#pm-paint)">
    <rect x="${X0}" y="${Y0}" width="${X1 - X0}" height="${Y1 - Y0}" fill="none" stroke="#a3412e" stroke-width="2.6" opacity=".55"/>
    <rect x="${X0 + 6}" y="${Y0 + 6}" width="${X1 - X0 - 12}" height="${Y1 - Y0 - 12}" fill="none" stroke="#a3412e" stroke-width=".9" opacity=".5"/>
    <path d="${path}" stroke="#a3412e" stroke-width=".9" opacity=".38" fill="none"/></g>`;
  paper.appendChild(svg);

  // 正文
  const tx = el('div', '', { position: 'absolute', right: PR + 'px', top: PT + 'px', height: H + 'px', display: 'flex', flexDirection: 'row-reverse' });
  const base = { writingMode: 'vertical-rl', textOrientation: 'upright', fontFamily: 'var(--kai)', color: '#1f1a16', fontSize: fs + 'px', letterSpacing: ls + 'px', lineHeight: colW + 'px', mixBlendMode: 'multiply', filter: 'url(#pm-ink)' };
  const colEls: HTMLElement[] = [];
  cols.forEach((c, i) => { const d = inkColumn(c, Object.assign({}, base, { width: c.w + 'px' }), 77 + i * 17, .26); colEls.push(d); tx.appendChild(d); });
  paper.appendChild(tx);
  const authorEl = colEls[cols.findIndex(c => c.kind === 'author')];
  if (p.author && o.onAuthor) { authorEl.addEventListener('click', o.onAuthor); authorEl.title = '去' + p.author + '处'; }
  applyGloss(colEls, p.gloss);

  // 注
  let notes: HTMLElement | null = null;
  if (gl.length) {
    notes = el('div', 'pm-notes', { position: 'absolute', left: (X0 + 18) + 'px', top: PT + 'px', height: H + 'px' });
    gl.forEach(([w, n], i) => { const s = el('span', 'pm-note', {}, `<b>${w}</b>　${n}`); s.dataset.g = String(i); notes!.appendChild(s); });
    paper.appendChild(notes);
    const hl = (gi: string | undefined, on: boolean) => { if (gi == null) return;
      notes!.querySelectorAll<HTMLElement>(`.pm-note[data-g="${gi}"]`).forEach(n => n.classList.toggle('on', on));
      paper.querySelectorAll<HTMLElement>(`.pm-gl[data-g="${gi}"]`).forEach(n => n.classList.toggle('on', on)); };
    paper.addEventListener('pointerover', e => { const t = (e.target as HTMLElement).closest<HTMLElement>('.pm-gl,.pm-note'); if (t) hl(t.dataset.g, true); });
    paper.addEventListener('pointerout', e => { const t = (e.target as HTMLElement).closest<HTMLElement>('.pm-gl,.pm-note'); if (t) hl(t.dataset.g, false); });
  }

  // 此诗之地
  let place: HTMLElement | null = null;
  if (p.place) {
    place = el('div', 'pm-place', { position: 'absolute', left: (X0 + 16) + 'px', top: (PT + H + 12) + 'px' });
    place.append(seal(22, [...p.place][0]), el('span', '', {}, `${p.place}　此诗之地`));
    paper.appendChild(place);
  }

  // 浮签与牵线
  const slipCols: HTMLElement[] = [];
  let slip: HTMLElement | null = null, thread: SVGPathElement | null = null, threadLen = 0;
  if (q) {
    slip = el('div', 'pm-fslip', { position: 'absolute', left: '0', top: slipTop + 'px', width: SW + 'px', height: SH + 'px' });
    paint(slip, 'paper', SW, SH, { color: '#ddd0b2', age: .6, seed: 17, res: o.res });
    const stx = el('div', '', { position: 'absolute', right: '30px', top: '46px', display: 'flex', flexDirection: 'row-reverse', gap: '10px' });
    q.fromLines.forEach((l, i) => { const c = el('div', 'pm-col pm-scol' + (i === q.hit ? ' pm-quan' : ' dim'));
      inkChars(l, inkState(500 + i * 7, .2)).forEach(s => c.appendChild(s)); stx.appendChild(c); slipCols.push(c); });
    slip.appendChild(stx);
    slip.appendChild(el('div', 'pm-go', {}, from ? '读其全篇' : ''));
    slip.appendChild(el('div', 'pm-who', {}, `${from?.dyn || ''}　${q.from}${from ? '<br>' + from.title : ''}`));
    if (from && o.onQuote) { slip.classList.add('pm-link'); slip.addEventListener('click', o.onQuote); slip.title = '去读' + q.from + '《' + from.title + '》'; }
    g.appendChild(slip);
    // 牵线：从浮签右缘到正文中被圈的那一列
    let xRight = PW - PR; for (let i = 0; i < cols.length; i++) { xRight -= cols[i].w; if (cols[i].line === q.line) break; }
    const ty = PT + H * .48, sy = slipTop + 46 + 40 * 2.6;
    const tg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    Object.assign(tg.style, { position: 'absolute', left: '0', top: '0', width: GW + 'px', height: GH + 'px', pointerEvents: 'none', overflow: 'visible' });
    const x0 = SW + 4, x1 = offX + xRight - 6;
    tg.innerHTML = `<path d="M ${x0} ${sy} C ${x0 + 60} ${sy + 18}, ${x1 - 90} ${ty + 10}, ${x1} ${ty}" stroke="rgba(190,80,56,.62)" stroke-width="1" fill="none" stroke-dasharray="2 4"/>`;
    g.appendChild(tg); thread = tg.querySelector('path'); threadLen = 0;
    void threadLen;
  }

  let dropU = -1;
  return {
    el: g, w: GW, h: GH,
    // 墨烧进画布（须已入文档）；纸的投影不再逐帧改 box-shadow，改为一层预先画好的影子只调 opacity
    burn() {
      const t0 = paper.style.transform, t1 = slip?.style.transform || ''; paper.style.transform = ''; if (slip) slip.style.transform = 'none';
      colEls.forEach((c, i) => burnInk(c, { res: o.res, seed: 77 + i * 17 }));
      slipCols.forEach((c, i) => burnInk(c, { res: o.res, seed: 500 + i * 7 }));
      paper.style.transform = t0; if (slip) slip.style.transform = t1;
    },
    // 纸落下：u 0–1
    drop(u: number) { if (u === dropU) return; dropU = u; const e = ease(u); paper.style.opacity = shadow.style.opacity = String(clamp(u * 2.2)); const tf = `translateY(${(-(1 - e) * 46).toFixed(1)}px) rotate(${((1 - e) * -.6).toFixed(2)}deg)`;
      paper.style.transform = tf; shadow.style.transform = tf + ` translateY(${(-(1 - e) * 20).toFixed(1)}px)`; },
    // 字一列列显出：u 0–1（前 80% 正文，后 20% 浮签、注、印）
    reveal(u: number) {
      const n = colEls.length;
      colEls.forEach((c, i) => { const t0 = i / n * .72, a = String(+ease((u - t0) / .14).toFixed(3)); if (c.style.opacity !== a) c.style.opacity = a; });
      const x = ease((u - .78) / .22);
      if (notes) notes.style.opacity = String(x);
      if (place) place.style.opacity = String(x);
      if (slip) { slip.style.opacity = String(x); slip.style.transform = `translate(${(-(1 - x) * 30).toFixed(1)}px, ${((1 - x) * 8).toFixed(1)}px) rotate(-1.4deg)`; }
      if (thread) thread.style.opacity = String(ease((u - .9) / .1));
    },
  };
}
