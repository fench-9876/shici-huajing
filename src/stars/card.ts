import { loadAtlas } from '../map/atlas';
import { reviewButton } from '../ui/community';
/* 诗页（通用）：任何一颗星点开，展开成一张朱丝栏纸笺，竖排楷书，一句一列。
 * 下方是「人 / 事 / 象」三个入口；页脚如实写出文本出处与系年依据。
 * 有专页（景、原迹）的作品不走这里，直接进入原有诗页。 */
import { paint } from '../poem/materials';

export interface CardInfo {
  id: number; title: string; author: string; dates: string; yearText: string; basis: string; basisNote: string;
  src: string; via?: string; notes?: string[]; doubt?: boolean; text: string; prose: boolean; footBasis: string; events: string[]; xiang: string[]; side: 'left' | 'right'; selfAuthor: boolean; page?: string;
}
export interface CardApi { el: HTMLElement; rect(): DOMRect | null; close(): void }

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const PUNCT = /[，。、；：？！,.;:?!「」『』“”‘’（）()《》〈〉—…·\s]/;

/** 一句一列：按句读分开；文（无格律）每段按标点切成短列 */
function clauses(text: string, prose: boolean): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let cur = '';
    for (const ch of para) {
      if (PUNCT.test(ch)) { if (cur) { out.push(cur); cur = ''; } continue; }
      cur += ch;
    }
    if (cur) out.push(cur);
    if (prose) out.push('');   // 文：段落之间留半列；诗词一句一列，不空
  }
  while (out.length && !out[out.length - 1]) out.pop();
  return out;
}

export function openCard(host: HTMLElement, info: CardInfo, act: { filter(kind: 'ren' | 'shi' | 'xiang', key: string): void; close(): void; page?(): void }): CardApi {
  const cl = clauses(info.text, info.prose);
  const nCols = cl.filter(c => c).length, maxLen = Math.max(5, ...cl.map(c => [...c].length));
  const vh = innerHeight, vw = innerWidth, compact = vw <= 680;
  // 字号随篇幅：短诗大字，长篇小字并可横向卷动
  const usual = nCols <= 8 ? 34 : nCols <= 16 ? 30 : nCols <= 40 ? 26 : 23;
  // 窄屏保留题、作者与四句的位置，长篇仍可横向翻读。
  const fs = compact ? Math.min(usual, Math.max(20, Math.floor(((vw - 92) / 6 - 1) / 1.7))) : usual;
  const colW = Math.round(fs * (compact ? 1.7 : 1.86));
  const perCol = Math.max(5, Math.min(maxLen, Math.floor((Math.min(vh * .56, 520) - 20) / (fs * 1.16))));
  const textH = Math.round(perCol * fs * 1.16 + 8);
  const tLen = [...info.title].length;
  const titleFs = Math.min(fs * 1.02, Math.max(17, Math.floor(textH / Math.max(1, tLen) / 1.12)));
  const PH = textH + 150;
  const colsW = cl.reduce((a, c) => a + (c ? Math.ceil([...c].length / perCol) * colW : colW * .5), 0) + colW * 2.2;
  const maxW = compact ? vw - 32 : Math.min(vw * .5, 900);
  const PW = compact ? maxW : Math.round(Math.min(maxW, Math.max(360, colsW + 120)));
  const scroll = compact || colsW + 120 > maxW;

  const el = document.createElement('div');
  el.className = 'ws-card ' + info.side;
  el.innerHTML = `
    <div class="ws-paper" style="width:${PW}px;height:${PH}px">
      <div class="ws-frame"></div>
      <div class="ws-cols${scroll ? ' scroll' : ''}" style="height:${textH}px;--cw:${colW}px;--fs:${fs}px">
        <div class="ws-col ws-ttl" style="font-size:${titleFs}px">${esc(info.title)}</div>
        <div class="ws-col ws-who"><span>${esc(info.author)}</span></div>
        ${cl.map(c => c ? `<div class="ws-col">${esc(c)}</div>` : '<div class="ws-col gap"></div>').join('')}
      </div>
      <div class="ws-foot"><span class="ws-yr">${esc(info.yearText)}</span><span>${esc(info.footBasis)}</span>${scroll ? '<span class="ws-more">‹ 卷动读下去</span>' : ''}</div>
      <button class="ws-x" aria-label="收起">×</button>
    </div>
    <div class="ws-chips">
      <button data-k="ren" data-v="${esc(info.author)}"><i>人</i>${esc(info.author)}</button>
      ${info.events.map(e => `<button data-k="shi" data-v="${esc(e)}"><i>事</i>${esc(e)}</button>`).join('')}
      ${info.xiang.length ? `<span class="ws-xg"><i>象</i>${info.xiang.map(x => `<button data-k="xiang" data-v="${esc(x)}">${esc(x)}</button>`).join('<em>·</em>')}</span>` : ''}
      ${info.page ? `<button class="ws-page" data-page="1">展开全页　›</button>` : ''}
    </div>
    ${info.notes?.length || info.doubt ? `<div class="ws-anno">${info.doubt ? '<b>作者存疑</b>' : ''}${(info.notes || []).map(n => `<p>${esc(n)}</p>`).join('')}</div>` : ''}
    <div class="ws-note">文本：${esc(info.src)}，${esc(info.via || '据 chinese-poetry 整理本转为简体')}，未经校对。系年：${esc(info.basisNote)}</div>`;
  el.querySelector('.ws-note')!.append(reviewButton({
    title: info.title, author: info.author, source: info.src, route: '#/w/' + info.id
  }));
  host.appendChild(el);
  void loadAtlas().then(atlas=>{
    const site=atlas.byWork.get(info.id);
    if(!site||!el.isConnected)return;
    const b=document.createElement('button');
    b.className='ws-site';b.innerHTML='<i>地</i>'+esc(site.name);
    b.title='在地图上读这首作品';
    b.onclick=()=>{location.hash='#/map/'+site.id+'/'+info.id;};
    el.querySelector('.ws-chips')!.firstElementChild!.after(b);
  },()=>{ /* 地图索引缺失时仍可独立阅读作品。 */ });
  const paper = el.querySelector<HTMLElement>('.ws-paper')!;
  const mat = paint(paper, 'paper', PW, PH, { color: '#ebe1c9', age: .34, seed: 11 + (info.id % 7) });
  mat.style.width = '100%';
  const cols = el.querySelector<HTMLElement>('.ws-cols')!;
  const more = el.querySelector<HTMLElement>('.ws-more');
  function measure() { if (more) more.hidden = cols.scrollWidth <= cols.clientWidth + 1; }
  const measurePaper = new ResizeObserver(measure);
  measurePaper.observe(cols);
  void document.fonts.ready.then(measure);
  if (scroll) cols.addEventListener('wheel', e => { e.preventDefault(); e.stopPropagation(); cols.scrollLeft -= (Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : -e.deltaX); }, { passive: false });
  el.addEventListener('wheel', e => e.stopPropagation());
  el.querySelector('.ws-x')!.addEventListener('click', () => act.close());
  el.querySelectorAll<HTMLElement>('[data-k]').forEach(b => b.addEventListener('click', () => act.filter(b.dataset.k as any, b.dataset.v!)));
  el.querySelector('.ws-page')?.addEventListener('click', () => act.page?.());
  el.addEventListener('pointerdown', e => e.stopPropagation());
  requestAnimationFrame(() => el.classList.add('on'));
  let closed = false;
  return {
    el,
    rect: () => closed ? null : paper.getBoundingClientRect(),
    close() { if (closed) return; closed = true; measurePaper.disconnect(); el.classList.remove('on'); el.classList.add('off'); setTimeout(() => el.remove(), 520); },
  };
}
