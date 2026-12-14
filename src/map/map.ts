/* 诗词地图：一张连续缩放的绢本舆图（概念图 09–12）
 * 缩放时依次展现全国、一方、城图及局部水路。城名和地标各自领一卷。
 * 放大时叠印里的各印从原处滑向各自的位置，新印淡入，标签最后浮出；缩小时反过来收拢（概念图 12“散开时不跳”）。
 * 底图画在一张 canvas 上（render.ts）；印与字是少量 DOM 元素，只做平移与透明度。
 */
import './map.css';
import { MENTION_ONLY, type Place, type MapPoem } from '../data/places';
import { CITIES, CITY_IDS, type XY } from './cities';
import { type Atlas, esc, num, short } from './atlas';
import { createReader } from './reader';
import { createCollection } from './collection';
import { HIGHLIGHTS, age, verseAt } from './guide';
import { DISTRICTS, districtOf, type District } from './districts';
import { scalePolicy, districtView, districtAt, cityAt, cityPresence, MIN_Z, type ViewChange } from './scale';
import { paths, makeTrail, TRAIL_NAMES } from './trails';
import { proj, cityToWorld, cityCenter as centerOf, CITY_FRAME, CITY_Z, WORLD } from './geo';
import { compactCaptions } from './captions';
import { regions, regionalViews, regionalLabels, regionAt } from './regions';
import { Renderer, smooth, type View, type Overlay } from './render';
import { sealSprite, resetFonts, SEAL_MARGIN } from './tex';
import { texture } from '../poem/materials';
import { portrait } from '../ui/portrait';

export interface MapOpts { openPoem(id: string): void; goPerson(name: string): void; goStar(work:number): void; }
export interface MapApi { show(place?: string, work?:number): void; suspend(): void; hide(): void; }

/* 三级的缩放（相对：1 = 一屏见全国，与概念图 09 同尺度） */
const Z_NATION = 1, Z_REGION = 7.7, Z_CITY = CITY_Z, Z_MIN = MIN_Z;
const VIEWS = {
  nation: { c: [800, 490] as [number, number], z: Z_NATION },
  ...regionalViews,
  city: { c: centerOf('jinling'), z: Z_CITY },
};
const levelW = (z: number) => { const w1 = 1 - smooth(2.4, 3.6, z), w3 = cityPresence(z); return { w1, w3, w2: Math.max(0, 1 - w1 - w3) }; };
const TIER: Record<number, number> = { 1: 26, 2: 21, 3: 16 };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

interface Lab { el: HTMLDivElement; inner: HTMLDivElement; off: [number, number]; w: number; h: number; nw: number; nh: number; state: '' | 'min' | 'off' }
interface Node {
  p: Place; w: [number, number]; el: HTMLDivElement; seal: HTMLCanvasElement; shadow: HTMLCanvasElement; ring?: HTMLDivElement; sel: HTMLDivElement;
  far?: Lab; near: Lab; parent?: Node; children: Node[]; zIn: number; maxS: number;
  stack: Node[]; built?:boolean;
  // 每帧
  x: number; y: number; a: number; u: number; size: number; vis: boolean;
}
interface GeoLabel { area?:District; el: HTMLDivElement; w: [number, number]; lv: 1 | 2 | 3; a: number; rot: string }

export function createMap(host: HTMLElement, opts: MapOpts, atlas:Atlas): MapApi {
  const PLACES=atlas.places;
  const scale=scalePolicy(PLACES);
  let era='', eraCity='', highlighted:Node|undefined;
  host.classList.add('mp');
  host.innerHTML = `
    <canvas class="mp-cv"></canvas>
    <div class="mp-geo"></div>
    <div class="mp-marks"></div>
    <div class="mp-ui">
      <div class="mp-title">诗词地图<small></small></div>
      <nav class="mp-top" aria-label="入城与寻地">
        ${CITY_IDS.map(id=>`<button data-town="${id}">${CITIES[id].name}</button>`).join('')}
        <i></i><button data-menu="collection" aria-haspopup="dialog">百景</button><button data-menu="places">寻地</button><button data-menu="paths">行迹</button>
      </nav>
      <section class="mp-menu mp-paper" hidden></section>
      <div class="mp-legend"><span class="lg1"></span>诗篇多<br><span class="lg2"></span>多处叠印，放大后分开<br><span class="lg3"></span>偶遇　<button data-enc>换一首</button></div>
      <div class="mp-zoom">
        <button data-zoom="out" aria-label="缩小地图">−</button>
        <button data-lv="nation">全国</button><i data-lv="nation"></i><em></em>
        <i data-lv="region" title="一方"></i><button class="mp-region" data-lv="region">一方</button>
        <em></em><i data-lv="city"></i><button data-lv="city">一城</button>
        <button data-zoom="in" aria-label="放大地图">＋</button>
      </div>
      <div class="mp-hint">滚轮缩放　·　拖动平移</div>
    </div>`;
  const cvs = host.querySelector<HTMLCanvasElement>('.mp-cv')!, marks = host.querySelector<HTMLDivElement>('.mp-marks')!, geoBox = host.querySelector<HTMLDivElement>('.mp-geo')!;
  const ui = host.querySelector<HTMLDivElement>('.mp-ui')!, titleSmall = host.querySelector('.mp-title small')!, legend = host.querySelector<HTMLDivElement>('.mp-legend')!;
  const R = new Renderer(cvs);

  /* ── 视野 ── */
  let W = 0, H = 0, dpr = 1, f = 1, shortScreen=false, phone=false;
  // 按总览地印的包围盒取景，地图和各地印仍使用同一等比投影。
  const overview=PLACES.filter(p=>p.lv===1).map(p=>proj(...p.ll!));
  const xs=overview.map(p=>p[0]), ys=overview.map(p=>p[1]);
  const west=Math.min(...xs),east=Math.max(...xs),north=Math.min(...ys),south=Math.max(...ys);
  let nation=VIEWS.nation;
  const v = { cx: VIEWS.nation.c[0], cy: VIEWS.nation.c[1], z: Z_NATION, ox: 0, oy: 0 };
  let anim: null | { k: 'zoom'; tz: number; pivot: XY; anchor: XY } | { k: 'fly'; c0: [number, number]; z0: number; c1: [number, number]; z1: number; t0: number; dur: number; done?: () => void } = null;
  let vel: [number, number] | null = null, dirty = true, shown = false, raf = 0, last = 0;
  const sc = () => v.z * f;
  const toScreen = (wx: number, wy: number): [number, number] => [(wx - v.cx) * sc() + W / 2, (wy - v.cy) * sc() + H / 2];
  const toWorld = (sx: number, sy: number): [number, number] => [(sx - W / 2) / sc() + v.cx, (sy - H / 2) / sc() + v.cy];
  const fit=(center:XY,z:number)=>scale.bound(center,center,z,W,H,f);
  // 缩放、平移和惯性共用同一视口。返回实际移动量，供绢纹及松手速度使用。
  function placeView(center:XY,options?:ViewChange):XY{
    const prev:XY=[v.cx,v.cy];
    const [x,y]=scale.bound(center,prev,v.z,W,H,f,options);
    v.cx=clamp(x,0,WORLD.w);
    v.cy=clamp(y,60,WORLD.h-20);
    dirty=true;
    return [(prev[0]-v.cx)*sc(),(prev[1]-v.cy)*sc()];
  }
  const zoomTarget=(at:XY,z:number)=>scale.cap(at,z,v.z,W,H,f,[v.cx,v.cy]);

  function resize() {
    const atHome=Math.abs(v.z-nation.z)<.001&&Math.hypot(v.cx-nation.c[0],v.cy-nation.c[1])<.01;
    W = host.clientWidth || innerWidth; H = host.clientHeight || innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2, 4096 / W, 4096 / H);
    shortScreen=H<=640&&W>H;
    f = Math.min(W / CITY_FRAME.w, (shortScreen?Math.max(H*.76,H-78):H) / CITY_FRAME.h);
    phone=portrait(W,H);
    if(phone){
      const z=clamp(Math.min(W*.83/((east-west)*f), (H-290)/((south-north)*f)),1,2.08);
      const shift=Math.max(0,155-(H-(south-north)*f*z)/2);
      nation={c:[(west+east)/2,(north+south)/2-shift/(f*z)],z};
    }else nation=VIEWS.nation;
    if(atHome) { [v.cx,v.cy]=nation.c;v.z=nation.z; }
    vel=null;
    if(anim?.k==='zoom')anim=null;
    if(anim?.k!=='fly')placeView([v.cx,v.cy]);
    cvs.style.width = W + 'px'; cvs.style.height = H + 'px';
    R.resize(W, H, dpr); dirty = true;
  }

  /* ── 印与标签 ── */
  const nodes: Node[] = [], byId = new Map<string, Node>();
  const posOf = (p: Place): [number, number] => p.xy ? cityToWorld(p.xy[0], p.xy[1],p.parent) : proj(p.ll![0], p.ll![1]);
  const sizeAt = (p: Place, far: boolean) => far ? (p.kind === 'enc' ? 15 : TIER[p.tier ?? 3]) : p.lv === 3 ? 16 : p.kind === 'city' ? 24 : p.kind === 'enc' ? 15 : 13;
  let encounter: {n:Node;q:MapPoem}|undefined;
  const titles = (p: Place, n: number) => p.poems.slice(0, n).map(q => `《${esc(short(q.t,10))}》${esc(q.a)}`).join('　') + (p.poems.length > n ? '　等' : '');
  const groupCount = (p: Place) => 1 + PLACES.filter(q => q.parent === p.id && q.lv === 2).length;

  function labelHTML(p: Place, far: boolean) {
    if (far) {
      if (encounter?.n.p===p) return `<div class="nm enc">${esc(p.name)}</div><div class="rp enc">${esc(encounter.q.a+"　"+(encounter.q.l||""))}</div>`;
      const g = groupCount(p), rep = p.rep != null ? p.poems[p.rep] : null;
      return `<div class="nm t${p.tier ?? 3}">${esc(p.name)}${g > 1 ? `<i>等${num(g)}处</i>` : ''}</div>` + (rep ? `<div class="rp"><b>《${esc(rep.t)}》</b> ${esc(rep.a)}</div>` : '');
    }
    if (p.lv === 3) {
      return '<div class="nm c3">'+esc(p.name)+'</div><div class="fl">'+esc(verseAt(p,era))+'</div>';
    }
    if (encounter?.n.p===p) return `<div class="nm enc">${esc(p.name)}</div><div class="rp enc">${esc(encounter.q.a+"　"+(encounter.q.l||""))}</div>`;
    const note = p.inner ? '城中多处' : '';
    const sub = p.id === 'heze' ? '刘禹锡《金陵五题》' : titles(p,1);
    return `<div class="nm ${p.kind === 'city' ? 'c2' : 's2'}">${esc(p.name)}${note ? `<small>${note}</small>` : ''}</div>` + (sub ? `<div class="rp">${sub}${p.approx && p.note ? `　<span class="q">${esc(short(p.note,8))}</span>` : ''}</div>` : '');
  }
  function mkLabel(n: Node, far: boolean): Lab {
    const p = n.p, el = document.createElement('div'), inner = document.createElement('div');
    el.className = 'lb ' + (far ? 'far' : 'near l' + p.lv); inner.className = 'in'; inner.innerHTML = labelHTML(p, far); el.appendChild(inner); n.el.appendChild(el);
    const s = sizeAt(p, far), key = far ? 1 : (p.lv === 3 ? 3 : 2);
    const off = (p.off?.[key as 1 | 2 | 3] ?? [s / 2 + 6, -s / 2 - 3]) as [number, number];
    el.style.transform = `translate(${off[0]}px,${off[1]}px)`;
    return { el, inner, off, w: 0, h: 0, nw: 0, nh: 0, state: '' };
  }
  function buildSeal(n: Node) {
    n.built=true;
    const {p}=n;
    const text=p.lv===1||p.inner?p.ch||p.name[0]:p.kind==='site'&&p.poems.length<=3?num(p.poems.length):p.name[0];
    const r=dpr*2,S=n.maxS,ch=encounter?.n===n?'偶':text,kind=encounter?.n===n?'hollow':'solid';
    for (const [c, k] of [[n.seal, kind], [n.shadow, 'pale']] as const) {
      const src = sealSprite(k === 'pale' ? '' : ch, S, k, r), x = c.getContext('2d')!;
      c.width = src.width; c.height = src.height; x.clearRect(0, 0, c.width, c.height); x.drawImage(src, 0, 0);
      const css = S + SEAL_MARGIN * 2; c.style.width = c.style.height = css + 'px'; c.style.left = c.style.top = -css / 2 + 'px';
    }
  }
  for (const p of PLACES) {
    const el = document.createElement('div'); el.className = 'mk k-' + p.kind + (p.lv === 1 ? ' lv1' : ''); el.dataset.id = p.id;

    el.setAttribute('role','button');el.setAttribute('aria-label',p.name+' · '+atlas.collected(p).length+'篇');
    el.tabIndex=0;
    const shadow = document.createElement('canvas'); shadow.className = 'sl sh';
    const seal = document.createElement('canvas'); seal.className = 'sl';
    const sel = document.createElement('div'); sel.className = 'selring';
    el.append(shadow, seal, sel);
    const n: Node = { p, w: posOf(p), el, seal, shadow, sel, near: null as any, children: [], stack:[], zIn: 0, maxS: Math.max(sizeAt(p, true), sizeAt(p, false), p.lv === 3 ? 22 : 0), x: 0, y: 0, a: 0, u: 0, size: 0, vis: false };
    if (p.approx) { const ring = document.createElement('div'); ring.className = 'ring'; const rr = sizeAt(p, false) * 1.25; Object.assign(ring.style, { width: rr * 2 + 'px', height: rr * 2 + 'px', left: -rr + 'px', top: -rr + 'px' }); el.appendChild(ring); n.ring = ring; }
    if (p.lv === 1) n.far = mkLabel(n, true);
    n.near = mkLabel(n, false);
    marks.appendChild(el); nodes.push(n); byId.set(p.id, n);
  }
  nodes.forEach(n => { if (n.p.parent) { n.parent = byId.get(n.p.parent); n.parent?.children.push(n); } });
  // 出现的缩放：一方的地点在屏上与叠印相距满约六十像素才分开（概念图 12）；城中各处依次散开
  let i2 = 0;
  nodes.forEach(n => {
    if (n.p.lv === 2) n.zIn = n.parent ? Math.max(2.3, 60 / Math.hypot(n.w[0] - n.parent.w[0], n.w[1] - n.parent.w[1])) : (n.p.extra ? 3.7 : 2.6) + (i2++ % 5) * .12;
    else if (n.p.lv === 3) n.zIn = 30 + n.parent!.children.filter(c=>c.p.lv===3).indexOf(n) * .95;
  });
  // 横跨数百里的区域图在取景尺度内先展出卷中地点，距离过近的仍由叠印接管。
  for(const r of regions)for(const id of r.highlights){
    const n=byId.get(id);
    if(n?.p.lv===2)n.zIn=Math.min(n.zIn,r.zoom/1.6);
  }
  const prio = (n: Node) => (n.p.extra?-40:0)+(n.p.lv === 1 ? 100 - (n.p.tier ?? 3) * 10 : n.p.lv === 2 ? (n.p.kind === 'city' ? 70 : 50) : 60) + n.p.poems.length;
  const order = [...nodes].sort((a, b) => prio(b) - prio(a));

  function changeEra(city:string,value:string) {
    if(era===value&&eraCity===city)return;
    era=value;eraCity=city;
    for(const n of nodes)if(n.p.lv===3){
      n.near.el.querySelector('.fl')!.textContent=verseAt(n.p,n.p.parent===city?era:'');
      n.el.classList.toggle('mp-soft',!!era&&n.p.parent===city&&!n.p.poems.some(q=>age(q)===era));
    }
    measure();
  }
  // 只在意图明确时移去其他的题句，避免指针经过时整图闪动。
  let pendingHover=0;
  function point(n?:Node){
    clearTimeout(pendingHover);
    if(highlighted===n)return;
    highlighted=n;dirty=true;
  }
  const markerOf=(t:EventTarget|null)=>t instanceof Element?byId.get(t.closest<HTMLElement>('.mk')?.dataset.id||''):undefined;
  marks.addEventListener('pointerover',e=>{
    const n=markerOf(e.target);
    if(e.pointerType!=='mouse'||n?.p.lv!==3||n===markerOf(e.relatedTarget))return;
    clearTimeout(pendingHover);
    pendingHover=window.setTimeout(()=>point(n),150);
  });
  marks.addEventListener('pointerout',e=>{if(markerOf(e.target)!==markerOf(e.relatedTarget))point();});
  marks.addEventListener('focusin',e=>point(markerOf(e.target)));
  marks.addEventListener('focusout',()=>point());
  function measure() {
    const hidden=nodes.filter(n=>n.el.style.display==='none');
    hidden.forEach(n=>n.el.style.display='');
    for (const n of nodes) for (const l of [n.far, n.near]) if (l) {
      l.el.classList.remove('vertical');
      l.w = l.inner.offsetWidth; l.h = l.inner.offsetHeight;
      const nm = l.inner.querySelector<HTMLElement>('.nm'); l.nw = nm ? nm.offsetWidth : l.w; l.nh = nm ? nm.offsetHeight + 2 : l.h;
    }
    hidden.forEach(n=>n.el.style.display="none");
    dirty = true;
  }

  /* 山水之名（一方一级写出；全国只写海名；城中写城垣、河道、古今江岸） */
  const geoLabels: GeoLabel[] = [];
  const gl = (lv: 1 | 2 | 3, w: [number, number], html: string, cls: string, style: Partial<CSSStyleDeclaration> = {}) => {
    // 竖写用逐字换行（WebKit 对带混合模式的 vertical-rl 小元素会裁掉字形）
    if (/\bv\b/.test(cls)) html = [...html.replace(/　/g, '')].join('<br>');
    const { rotate, ...rest } = style as any;
    const el = document.createElement('div'); el.className = 'gl ' + cls; el.innerHTML = html; Object.assign(el.style, rest); geoBox.appendChild(el); geoLabels.push({ el, w, lv, a: -1, rot: rotate ? ` rotate(${rotate})` : '' });
  };
  gl(1, proj(124.6, 33), '东海', 'sea v'); gl(1, proj(117.5, 21.6), '南海', 'sea');
  gl(2, proj(120.2, 31.18), '太　湖', 'geo'); gl(2, proj(117.55, 31.62), '巢湖', 'geo'); gl(2, proj(117.6, 30.95), '大　江', 'geo', { rotate: '-28deg' } as any);
  gl(2, proj(121.75, 31.0), '东　海', 'geo v big'); gl(2, proj(118.9, 32.1), '钟山', 'mtn'); gl(2, proj(117.83, 30.42), '九华山', 'mtn'); gl(2, proj(118.1, 30.05), '黄山', 'mtn'); gl(2, proj(119.3, 30.42), '天目山', 'mtn');
  for(const [lon,lat,name,cls] of regionalLabels)gl(2,proj(lon,lat),name,cls);
  gl(2,proj(108.2,34.49),'渭　水','geo');
  gl(2,proj(108.2,33.73),'秦　岭','mtn');
  gl(2,proj(110.42,34.94),'黄河','geo v');
  for(const id of CITY_IDS)for(const [x,y,name,cls] of CITIES[id].labels)
    gl(3,cityToWorld(x,y,id),name,cls||'geo c s');

  for(const area of DISTRICTS)for(const [x,y,name,cls] of area.labels){
    gl(3,cityToWorld(x,y,area.city),name,cls||'geo c s');
    geoLabels.at(-1)!.area=area;
  }

  const boxLab = (html: string, go: () => void) => { const el = document.createElement('button'); el.className = 'boxlab'; el.innerHTML = html; el.addEventListener('click', e => { e.stopPropagation(); go(); }); geoBox.appendChild(el); return el; };
  const boxes=[
    ...regions.map(({key,name,a,b})=>({a,b,region:true,el:boxLab(name+'　放大 →',()=>goView(key))})),
    ...CITY_IDS.map(id=>({a:cityToWorld(-240,-110,id),b:cityToWorld(1840,1010,id),region:false,
      el:boxLab('进城 →',()=>town(id))})),
  ];
  const farLab=document.createElement('div');farLab.className='gl farlab';farLab.textContent='和州遥写金陵';geoBox.appendChild(farLab);
  let active='', signatureCity='';
  // 城名本身就是全城一卷，与每处地印同样点击。留在城图坐标中，随图移动。
  const signature=document.createElement('button');signature.className='mp-city-seal';
  geoBox.appendChild(signature);
  const signatureAt=(id:string)=>cityToWorld(...CITIES[id].signature,id);
  signature.addEventListener('click',()=>{if(active)openCard(byId.get(active)!,undefined,{roll:true});});

  /* 图例 */
  const lgSeal = (sel: string, ch: string, k: 'solid' | 'hollow', stack = false) => {
    const box = legend.querySelector<HTMLElement>(sel)!; box.innerHTML = '';
    const put = (c: string, kk: 'solid' | 'hollow' | 'pale', dx: number) => { const s = sealSprite(c, 15, kk, dpr * 2), el = document.createElement('canvas'); el.width = s.width; el.height = s.height; el.getContext('2d')!.drawImage(s, 0, 0);
      Object.assign(el.style, { width: 15 + SEAL_MARGIN * 2 + 'px', height: 15 + SEAL_MARGIN * 2 + 'px', left: dx - SEAL_MARGIN + 'px', top: (dx ? 3 : 0) - SEAL_MARGIN + 'px' }); box.appendChild(el); };
    if (stack) put('', 'pale', 3); put(ch, k, 0);
  };
  const buildLegend = () => { lgSeal('.lg1', '长', 'solid'); lgSeal('.lg2', '金', 'solid', true); lgSeal('.lg3', '偶', 'hollow'); };

  /* ── 点印与句中地名 ── */
  const menu=ui.querySelector<HTMLElement>('.mp-menu')!;
  const collection=createCollection(ui,atlas,(id,work)=>focus(id,work,true));
  const hideMenu=()=>{ collection.close();menu.hidden=true; menu.removeAttribute('data-menu'); };
  const recall=document.createElement('button');
  recall.className='mp-recall';
  const visit=document.createElement('button');visit.className='mp-visit';
  const returns=document.createElement('div');returns.className='mp-return mp-paper';returns.hidden=true;
  returns.append(recall,visit);
  const areaNav=document.createElement('div');areaNav.className='mp-districts';areaNav.hidden=true;
  const resetEra=document.createElement('button');resetEra.hidden=true;resetEra.className='mp-era-clear';
  resetEra.onclick=()=>{closeCard();changeEra(active,'');};
  const cityTools=document.createElement('div');cityTools.className='mp-city-tools';
  cityTools.append(areaNav,resetEra);
  const verses=document.createElement('nav');
  verses.className='mp-verses';verses.hidden=true;
  verses.setAttribute('aria-label','城中荐读');
  verses.onclick=e=>{
    const link=(e.target as HTMLElement).closest('button');
    const n=byId.get(link?.dataset.site||'');
    if(n&&link)openCard(n,Number(link.dataset.verse));
  };
  ui.append(returns,cityTools,verses);
  let verseKey='';
  areaNav.onclick=e=>{
    const id=(e.target as HTMLElement).closest('button')?.dataset.area;
    const d=DISTRICTS.find(d=>d.id===id);
    if(d)gotoArea(d);else if(id==='all')town(active);
  };
  let navKey='';
  type Camera={center:XY;z:number};
  const camera=():Camera=>({center:[v.cx,v.cy],z:v.z});
  type Card={node:Node; reader:ReturnType<typeof createReader>; readonly current?:MapPoem};
  let card:Card|null=null;
  // 句中寻地可在原笺上叠读另一处。原笺保有检索词、卷内位置和正文滚动位置。
  let origin:{card:Card;home:Camera}|undefined;
  let following: {to:string;home:Camera}|null=null;
  function target(id:string){
    const mention=MENTION_ONLY[id];
    return mention?cityToWorld(...mention.xy,mention.city):byId.get(id)!.w;
  }
  function returnToPoem(){
    if(!following||!card)return;
    const {home}=following;
    const source=card;
    const restore=()=>{
      if(card!==source)return;
      source.reader.resume();following=null;returns.hidden=true;dirty=true;
    };
    if(!anim&&v.z===home.z&&distance([v.cx,v.cy],home.center)<1e-6)restore();
    else flyTo(home.center,home.z,restore);
  }
  recall.onclick=returnToPoem;
  function visitMention(){
    if(!card||!following||visit.hidden)return;
    const dest=byId.get(following.to)!;
    const source={card,home:following.home};
    card.node.el.classList.remove('on');
    card=null;following=null;returns.hidden=true;
    openCard(dest,undefined,{source});
  }
  visit.onclick=visitMention;
  function locate(id:string){
    if(!card?.current)return;
    const q=card.current;
    following={home:camera(),to:id};
    card.reader.suspend();
    const a=target(q.site!),b=target(id);
    const d=districtOf(q.site!);
    const name=MENTION_ONLY[id]?.name||byId.get(id)!.p.name;
    visit.hidden=!!origin||!byId.has(id)||(!d?.sites.includes(id)&&!atlas.paintingAt.has(id));
    visit.textContent='读'+name;
    recall.textContent='‹ 回读《'+short(q.t,W<=600?8:14)+'》'+(visit.hidden?' · '+name:'');
    returns.hidden=false;
    if(d?.sites.includes(id)){
      const view=districtView(d,W,H,f);
      flyTo(view.center,view.z);dirty=true;return;
    }
    const mid:XY=[(a[0]+b[0])/2,(a[1]+b[1])/2];
    let z=clamp(Math.min(1000/(Math.abs(a[0]-b[0])+.01),500/(Math.abs(a[1]-b[1])+.01)),Z_MIN,Z_CITY);
    // 题中所指可能在城外。居中后仍要让连线两端同屏，例如枫桥与吴江。
    const town=cityAt(mid);
    if(town&&cityPresence(z)){
      const [cx,cy]=centerOf(town);
      for(const [x,y] of [a,b])z=Math.min(z,.44*W/(f*Math.abs(x-cx)),.39*H/(f*Math.abs(y-cy)));
    }
    flyTo(mid,z);
    dirty=true;
  }
  function closeCard(){
    if(origin){origin.card.reader.close();origin=undefined;}
    if(!card)return;
    card.node.el.classList.remove('on');
    card.reader.close();card=null;following=null;returns.hidden=true;dirty=true;
  }
  function dismiss(){
    if(!origin)return closeCard();
    const {card:prior,home}=origin;
    const to=card!.node.p.id;
    origin=undefined;closeCard();
    card=prior;card.node.el.classList.add('on');
    following={to,home};
    returnToPoem();
  }
  function openCard(n:Node,work?:number,{roll,source,shelf}:{roll?:boolean;source?:typeof origin;shelf?:boolean}={}){
    closeCard();hideMenu();origin=source;
    const hidden=[...new Set([...n.stack,...n.children.filter(c=>c.p.lv===2&&c.u<.5)])];
    let selected:MapPoem|undefined;
    const reader=createReader(ui,atlas,{
      ...opts,place:n.p,work,roll,origin:source?.card.current?.t,
      backToShelf:shelf?()=>showMenu('collection'):undefined,
      era:(n.p.inner?n.p.id:n.p.parent)===eraCity?era:'',
      chooseEra(value){changeEra(n.p.id,value);},
      encounter:encounter?.n===n?encounter.q:undefined,
      nearby:hidden.map(c=>c.p),
      change(q){selected=q;dirty=true;},
      close:dismiss, locate,site(id,i){closeCard();focus(id,i);}, city:()=>town(n.p.id),
      canTour:name=>TRAIL_NAMES.includes(name),
      tour:name=>void startTrail(name,selected?.id),
      fan(){
        const nearest=hidden.sort((a,b)=>distance(n.w,a.w)-distance(n.w,b.w))[0];
        if(!nearest)return;
        closeCard();
        const z=Math.min(scale.limit(nearest.w,W,H,f),Math.max(Z_REGION,nearest.zIn*1.7,105/(distance(n.w,nearest.w)*f)));
        flyTo([(n.w[0]+nearest.w[0])/2,(n.w[1]+nearest.w[1])/2],z);
      },
    });
    card={node:n,reader,get current(){return selected;}};
    n.el.classList.add('on');dirty=true;
  }

  /* ── 行迹、寻地、偶遇 ── */
  const distance=(a:XY,b:XY)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const nearestCity=()=>CITY_IDS.reduce((a,b)=>distance(centerOf(a),[v.cx,v.cy])<=distance(centerOf(b),[v.cx,v.cy])?a:b);
  let trail:ReturnType<typeof makeTrail>|null=null;
  let trailHome:Camera|undefined, requestId=0;
  function stopTrail(restore=false) {
    ++requestId;
    trail?.remove();trail=null;dirty=true;
    if(restore&&trailHome)flyTo(trailHome.center,trailHome.z);
    trailHome=undefined;
  }
  function leave(){point();hideMenu();closeCard();stopTrail();}
  async function startTrail(name:string, start?:string){
    const home=trailHome||camera();
    leave();const req=requestId;
    try {
      const path=(await paths(atlas)).get(name);
      if(requestId!==req||!shown)return;
      if(!path?.stops.length)throw Error('empty path');
      trailHome=home;
      trail=makeTrail(ui,path,atlas,{look:flyTo,close:()=>stopTrail(true),page:opts.openPoem,place:focus,
        star:opts.goPerson,change:()=>{if(phone)dirty=true;},start});
    }catch{
      if(requestId!==req)return;
      menu.hidden=false;menu.innerHTML=`行迹未载入　<button data-trail="${esc(name)}">再试</button>`;
    }
  }
  function gotoArea(d:District){
    const {center,z}=districtView(d,W,H,f);
    leave();point();flyTo(center,z);
  }
  function town(id:string){
    leave();flyTo(centerOf(id),Z_CITY);
  }
  function goView(k:keyof typeof VIEWS){
    if(k==='city')return town(card?.node.p.inner?card.node.p.id:active||nearestCity());
    const vista=k==='nation'?nation:VIEWS[k];leave();flyTo(vista.c,vista.z,()=>{if(k==='nation')chooseEncounter();});
  }
  function chooseEncounter(){
    const old=encounter?.n;
    const fixed=nodes.filter(n=>n.p.lv===1).map(n=>toScreen(...n.w));
    const pool=nodes.filter(n=>{
      if(!n.p.extra||n===old||n.p.lv!==2)return false;
      const [x,y]=toScreen(...n.w);
      if(phone)return x>28&&x<W-28&&y>154&&y<H-130&&fixed.every(p=>distance(p,[x,y])>40);
      return x>60&&x<W-140&&y>115&&y<H-85&&fixed.every(p=>distance(p,[x,y])>65);
    });
    if(!pool.length)return;
    const pick=<T,>(a:T[])=>a[Math.floor(Math.random()*a.length)];
    const n=pick(pool);
    encounter={n,q:pick(n.p.poems)};
    for(const item of [old,n])if(item){
      item.built=false;
      item.near.inner.innerHTML=labelHTML(item.p,false);
    }
    measure();
  }
  legend.querySelector('button')!.onclick=()=>{closeCard();chooseEncounter();};

  function search(value:string){
    const query=value.trim().replace(/[《》\s]/g,'');
    const results=menu.querySelector('.mp-results')!;
    const matched=PLACES.filter(p=>[p.name,...p.aliases||[]].some(w=>w.includes(query)));
    matched.sort((a,b)=>Number(b.name===query)-Number(a.name===query)||Number(b.inner)-Number(a.inner));
    const items=matched.map(p=>`<button data-find="${p.id}"><b>${p.name}</b><span>${p.lv===3?CITIES[p.parent!].name+' · ':''}${num(atlas.collected(p).length)}篇</span></button>`);
    if(query){
      for(const d of DISTRICTS)if((CITIES[d.city].name+d.title).includes(query))
        items.push('<button data-find="'+d.id+'"><b>'+d.title+'</b><span>'+CITIES[d.city].name+'</span></button>');
      for(const a of atlas.paintings)if(a.title.includes(query)||a.verse.includes(query)){
        const place=atlas.byId.get(a.site)!;
        items.push(`<button data-find="${a.site}" data-work="${a.work}"><b>${esc(a.title)}</b><span>${esc(place.name)} · 画</span></button>`);
      }
      const found=new Map<number,MapPoem>();
      for(const p of PLACES)for(const q of p.poems)
        if(q.a.includes(query)||q.t.replace(/\s/g,'').includes(query)){
          if(!found.has(q.work!)||atlas.byWork.get(q.work!)===p)found.set(q.work!,q);
        }
      const poems=[...found.values()].sort((a,b)=>Number(b.t===query)-Number(a.t===query));
      for(const q of poems)items.push(`<button data-find="${q.site}" data-work="${q.work}"><b title="${esc(q.t)}">${esc(short(q.t,12))}</b><span>${esc(q.a)} · ${byId.get(q.site!)!.p.name}</span></button>`);
    }
    results.innerHTML=items.join('')||'<small>未寻到，可试地名、作者、诗题或画名</small>';
    results.scrollTop=0;
  }
  function showMenu(which:string){
    if(menu.dataset.menu===which){hideMenu();return;}
    if(anim?.k==='fly'&&anim.done)anim=null;
    closeCard();
    if(which==='collection'){hideMenu();collection.show();return;}
    menu.dataset.menu=which;menu.hidden=false;
    if(which==='paths'){
      menu.innerHTML=`<div class="mp-ways">${TRAIL_NAMES.map(name=>`<button data-trail="${name}">${name}</button>`).join('')}</div><small>行迹选段　沿途可看年谱出处</small>`;
    }else{
      menu.innerHTML=`<div class="mp-regions">${regions.map(r=>'<button data-region="'+r.key+'">'+r.name+'</button>').join('')}<span>共${num(nodes.length)}处</span></div>
        <input aria-label="寻地" placeholder="地名、作者或诗题" type="search"><div class="mp-results"></div>`;
      const input=menu.querySelector('input')!;
      search('');input.focus();input.oninput=()=>search(input.value);
      input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)menu.querySelector<HTMLButtonElement>('[data-find]')?.click();};
    }
  }
  ui.querySelector('.mp-top')!.addEventListener('click',e=>{
    const d=(e.target as HTMLElement).closest('button')?.dataset;
    if(d?.town)town(d.town);else if(d?.menu)showMenu(d.menu);
  });
  menu.addEventListener('click',e=>{
    const d=(e.target as HTMLElement).closest('button')?.dataset;
    if(d?.region)goView(d.region as keyof typeof VIEWS);
    else if(d?.trail)void startTrail(d.trail);
    else if(d?.find)focus(d.find,d.work?Number(d.work):undefined);
  });
  function focus(place?:string,work?:number,shelf=false){
    // 返回地图保留视野与朝代，收起阅读器及叠读的原篇。只有明确指向作品才回读。
    if(!place){hideMenu();closeCard();return;}
    if(place==='collection')return showMenu('collection');
    const area=DISTRICTS.find(d=>d.id===place);
    if(area)return gotoArea(area);
    if(place==='nation')return goView(place);
    const region=regions.find(r=>r.route===place);
    if(region)return goView(region.key);
    if(place.endsWith('-city')&&CITY_IDS.includes(place.slice(0,-5)))return town(place.slice(0,-5));
    const n=byId.get(place); if(!n)return;
    if(work!=null)work=atlas.variants[work]??work;
    if(work!=null&&!following&&card?.current?.work===work&&
       (card.current.site===place||card.node.p.id===place)){
      card.reader.resume();dirty=true;return;
    }
    leave();
    const z=n.p.lv===3?Z_CITY:Math.min(Math.max(Z_REGION,n.zIn*1.8),scale.limit(n.w,W,H,f));
    flyTo(n.p.lv===3?centerOf(n.p.parent!):n.w,z,()=>openCard(n,work,{shelf}));
  }


  /* ── 每帧。先定叠印，再排字，最后落笺 ── */
  function nodePos(n:Node):XY{
    if(!n.parent||n.u>=1)return n.w;
    const p=nodePos(n.parent),e=n.u*n.u*(3-2*n.u);
    return [lerp(p[0],n.w[0],e),lerp(p[1],n.w[1],e)];
  }
  const set = (el:HTMLElement,k:string,val:string)=>{
    if((el as any)['_'+k]!==val){(el as any)['_'+k]=val;(el.style as any)[k]=val;}
  };
  type Rect=[number,number,number,number];
  const zoomBar=host.querySelector<HTMLElement>('.mp-zoom')!;
  const buttons=ui.querySelectorAll<HTMLElement>('[data-town]');
  const transform=(el:HTMLElement,x:number,y:number,extra='')=>set(el,'transform',`translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)${extra}`);
  const opacity=(el:HTMLElement,a:number)=>set(el,'opacity',a.toFixed(3));
  const visible=(el:HTMLElement,on:boolean)=>set(el,'display',on?'':'none');
  function frame() {
    const z=v.z,L=levelW(z);
    active=trail?'':scale.viewTown([v.cx,v.cy],z,W,H,f)?.id||'';
    if(!active){L.w3=0;L.w2=1-L.w1;}
    if(era&&active&&active!==eraCity&&!following&&!trail)changeEra('','');
    const district=active&&z>=220?districtAt(active,[v.cx,v.cy],100):undefined;
    const ov:Overlay={...L,city:active,lines:[],boxes:[]};
    const rects:Rect[]=phone?[[0,0,W,146],[0,H-72,W,H]]:shortScreen?[[0,0,W,39],[0,H-40,W,H]]:
      [[0,0,active?356:260,105],[W-408,0,W,W<=790?143:77],[0,H-65,300,H]];
    if(!shortScreen&&!active&&W>790)rects.push([W-304,H-62,W,H]);
    const fade=trail||following?0:1-(phone?smooth(nation.z,2.9,z):smooth(1.3,2.2,z));
    if(fade>.05)rects.push(phone?[0,H-122,W,H]:shortScreen?[9,42,190,121]:W<=790?[12,145,204,228]:[40,111,234,194]);
    const hit=(r:Rect)=>rects.some(q=>r[0]<q[2]&&r[2]>q[0]&&r[1]<q[3]&&r[3]>q[1]);
    const sel=card?.node;
    const fromId=following?card?.current?.site:undefined;
    const compactCity=!!active&&z*f<84;
    for(const n of nodes){
      const p=n.p;
      n.stack.length=0;
      n.u=p.lv===1||n===encounter?.n?1:clamp(Math.log(z/n.zIn)/Math.log(p.lv===3?1.7:1.6),0,1);
      let a=p.lv===1?1:smooth(0,n.parent ? .35 : 1,n.u);
      if(p.until===2)a*=1-smooth(2.3,3.3,z);
      // 从寻地、邻近与星空抵达时，即使地名尚未从叠印中分开，也能读选中一处。
      if(n===sel&&p.lv===2&&!active)n.u=a=1;
      if(p.lv===3&&p.parent!==active||trail)a=0;
      if(p.lv!==3&&active)a*=1-smooth(36,52,z);
      if(following){
        const endpoint=p.id===fromId||p.id===following.to;
        n.u=a=endpoint?1:0;
      }
      n.a=a;
      n.size=p.lv===1?lerp(sizeAt(p,false),sizeAt(p,true),L.w1):sizeAt(p,false);
      if(phone&&p.lv===1)n.size=Math.min(n.size, W<360?18:21);
      if(encounter?.n===n)n.size=15;
      if(p.lv===3&&compactCity)n.size=13;
      else if(district?.sites.includes(p.id)&&W>790)n.size=19;
      if(n===sel&&p.lv===3)n.size=22;
    }
    // 一方视野中，挤在一起的地点暂聚于较重要的印。寻地或点印后优先显出所选地点。
    const vis:Node[]=[];
    const chosen=following?byId.get(following.to):sel;
    const focusMark=chosen?.p.lv===3?chosen:!card&&highlighted?.p.parent===active?highlighted:undefined;
    const priority=[...new Set([chosen,focusMark,encounter?.n,...order])];
    for(const n of priority){
      if(!n)continue;
      const [x,y]=toScreen(...nodePos(n));
      n.x=x;n.y=y;
      n.vis=n.a>.02&&x>0&&x<W&&y>0&&y<H;
      if(phone&&!following&&n!==chosen&&(y<143||y>H-(fade>.05?114:67)))n.vis=false;
      if(!following&&n.vis&&n.p.lv===2&&n!==chosen&&n!==encounter?.n){
        let near:Node|undefined,min=Infinity;
        for(const q of vis){
          const d=Math.hypot(q.x-x,q.y-y);
          if(d<min){near=q;min=d;}
        }
        if(near&&(min<(n.p.extra?52:34)||vis.length>=30)){
          near.stack.push(n);n.vis=false;
        }
      }
      visible(n.el,n.vis);
      if(n.vis)vis.push(n);
    }
    for(const n of vis){
      if(!n.built)buildSeal(n);
      const {x,y}=n;
      transform(n.el,x,y);
      const k=n.size/n.maxS;
      set(n.seal,'transform',`scale(${k.toFixed(3)})`);opacity(n.seal,n.a);
      const st=n.stack.length?1:Math.max(0,...n.children.map(c=>1-c.u));
      transform(n.shadow,4*k,4*k,` scale(${k.toFixed(3)})`);
      opacity(n.shadow,st*n.a*.95);
      if(n.ring)opacity(n.ring,n.a*(1-L.w1));
      const r=n.size/2+2;
      if(n.a>.5)rects.push([x-r,y-r,x+r,y+r]);
    }

    // 城名印在全城视野中出现，避免与地标或城外的泛咏争夺入口。
    const signatureA=following?0:L.w3*smooth(50,80,z)*(1-smooth(156,199,z));
    visible(signature,signatureA>.02);
    let verseTop=0;
    if(active&&signatureA>.02){
      if(signatureCity!==active){
        signatureCity=active;
        const city=byId.get(active)!.p,n=atlas.collected(city).length;
        signature.setAttribute('aria-label',city.name+' · 全城题咏 '+n+'篇');
        signature.innerHTML='<b>'+esc(city.name)+'</b><span>'+num(n)+'篇</span><i>诗</i>';
      }
      const [x0,y0]=toScreen(...signatureAt(active));
      const small=W<=790&&H>=W;
      const x=small||shortScreen?W/2-signature.offsetWidth/2:x0+f*42;
      // 长屏在城图上方落款，把原本挤在地印旁的荐句移到图下，仍可直接点入原诗。
      const half=sc()*4+14;
      const above=phone&&H/2-half>=214;
      const y=above?(146+H/2-half-signature.offsetHeight)/2:
        shortScreen?H-signature.offsetHeight-3:small?Math.min(H-(phone?78+signature.offsetHeight:114),H/2+sc()*3.6):y0+f*38;
      if(phone&&!card&&signatureA>.95)verseTop=above?H/2+half:y+signature.offsetHeight+6;
      opacity(signature,signatureA);transform(signature,x,y);
      signature.classList.toggle('live',signatureA>.5);
      signature.tabIndex=signatureA>.5?0:-1;
      rects.push([x,y,x+signature.offsetWidth,y+signature.offsetHeight]);
    }
    // 虚框为区域与城图的入口，框外的标签给诗题让出空隙。
    for(const b of boxes){
      const a=trail||following?0:b.region?L.w1*(1-smooth(1.9,2.4,z)):L.w2*(1-smooth(16,28,z))*smooth(4.5,6.5,z);
      const [x,y]=toScreen(b.a[0],b.region?b.b[1]:b.a[1]);
      // 框题随可用空间移到另一角。两边都放不下时仍可在“寻地”中进入。
      const width=b.region?98:59,yy=b.region?y+1:y-25;
      const right=toScreen(...b.b)[0];
      const left=a>.05&&yy>4&&yy+24<H&&(!b.region||right-x>=width)?
        [x,right-width].find(l=>l>=4&&l+width<=W-4&&!hit([l,yy,l+width,yy+24])):undefined;
      visible(b.el,left!=null);
      if(left==null)continue;
      ov.boxes.push({x0:b.a[0],y0:b.a[1],x1:b.b[0],y1:b.b[1],a});
      opacity(b.el,a);transform(b.el,left,yy);
      rects.push([left,yy,left+width,yy+24]);
    }
    // 给每城一个固定的荐读次序。先排地名，空间不足时宁可少留一句。
    const samples=(district?.sites||HIGHLIGHTS[active]||[]).map(id=>byId.get(id)!)
      .filter(n=>n.vis&&(!era||n.p.poems.some(q=>age(q)===era)));
    const count=verseTop?clamp(Math.floor((H-80-verseTop)/48),0,samples.length):0;
    if(verses.hidden===!!count)verses.hidden=!count;
    if(count){
      const key=active+'/'+era+'/'+count;
      if(key!==verseKey){
        verseKey=key;
        verses.innerHTML=samples.slice(0,count).map(({p})=>{
          const q=era?p.poems.find(q=>age(q)===era)!:p.poems[0];
          return '<button data-site="'+p.id+'" data-verse="'+q.work+'"><b>'+esc(p.name)+'</b><span>'+
            esc(verseAt(p,era))+'</span><small>'+esc(q.a)+'</small></button>';
        }).join('');
      }
      const top=Math.round((verseTop+H-80-count*48)/2);
      set(verses,'top',top+'px');
      rects.push([0,top,W,top+count*48]);
    }
    const spotlight=focusMark?.vis?focusMark:undefined;
    const lines=new Set(spotlight?[spotlight]:compactCity||W<=790||card||following?[]:
      samples.slice(0,district||W<1280?2:3));
    // 细图题签贴近桥堍、院墙外侧。窄屏省去间距，优先保住每个地名。
    const cityScale=z*f/CITY_Z;
    const placements=compactCity&&!lines.size&&!following&&L.w3>.95?
      compactCaptions(vis.filter(n=>n.p.lv===3),rects,W,H):undefined;
    if(placements)for(const {box} of placements.values())rects.push(box);
    for(const n of new Set([...lines,...vis])){
      const labs:[Lab|undefined,number][]=n.p.lv===1?
        [[n.far,smooth(.48,.72,L.w1)],[n.near,1-smooth(.28,.52,L.w1)]]:[[n.near,1]];
      for(const [l,lw] of labs){
        if(!l)continue;
        const a=lw*n.a*smooth(.55,1,n.u);
        opacity(l.el,a);set(l.el,'visibility',a>.01?'visible':'hidden');
        if(a<.3)continue;
        const placement=placements?.get(n);
        if(placement){
          l.el.classList.toggle('vertical',placement.vertical);
          l.el.classList.remove('left','off');l.el.classList.add('min');l.state='min';
          transform(l.el,placement.dx,placement.dy);continue;
        }
        let st:Lab['state']='off';
        const pad=n.size/2+(compactCity?3:7);
        const nameOnly=n.p.lv===3?!lines.has(n):n!==chosen&&n!==encounter?.n&&
          (W<680||n.p.lv===2&&vis.length>12&&n.p.kind!=='city');
        for(const compact of nameOnly?[true]:[false,true]){
          const w=compact?l.nw:l.w,h=compact?l.nh:l.h;
          const offsets:XY[]=[[pad,-n.size/2],[-w-pad,-n.size/2],[-w/2,pad],[-w/2,-h-pad],
            [pad,-h-pad/2],[-w-pad,-h-pad/2],[pad,pad/2],[-w-pad,pad/2]];
          if(!compact&&n.p.lv!==3)offsets.unshift(l.off);
          if(n.p.lv===3){
            const pref=n.p.off?.[3];
            if(pref)offsets.unshift([pref[0]<0?-w-pad:pad,pref[1]<-25?-h-pad:-n.size/2]);
            const caption=district?.captions[n.p.id];
            if(caption){
              const [x,y,side]=caption;
              const dx=(x-n.p.xy![0])*cityScale,dy=(y-n.p.xy![1])*cityScale;
              offsets.unshift([side==='left'?Math.min(-pad,dx)-w:Math.max(pad,dx),dy-l.nh/2]);
            }
            if(compactCity)for(const y of [-h-2,2,-h/2,-h*.7,-h*.85]){
              offsets.push([pad,y],[-w-pad,y]);
            }
          }
          const found=offsets.find(([dx,dy])=>{
            const x=n.x+dx,y=n.y+dy;
            return x>5&&x+w<W-5&&y>5&&y+h<H-5&&!hit([x,y,x+w,y+h]);
          });
          if(!found)continue;
          st=compact?'min':'';
          const [dx,dy]=found;
          const left=dx+w<=0;
          l.el.classList.toggle('left',left&&!compact);
          transform(l.el,dx,dy);
          rects.push([n.x+dx-3,n.y+dy-2,n.x+dx+w+3,n.y+dy+h+2]);break;
        }
        // 横题排不下时尝试窄行竖题，仍不遮挡别处的朱印、地名。
        let vertical=false;
        if(st==='off'&&n.p.lv===3&&compactCity){
          const w=15,h=l.nw+2;
          for(const dx of [pad,-w-pad,-w/2])for(const dy of [-h/2,0,-h,pad,-h-pad]){
            const x=n.x+dx,y=n.y+dy;
            const box:Rect=[x,y,x+w,y+h];
            if(vertical||x<5||y<5||x+w>=W-5||y+h>=H-5||hit(box))continue;
            vertical=true;st='min';
            transform(l.el,dx,dy);rects.push(box);
          }
        }
        l.el.classList.toggle('vertical',vertical);
        if(l.state!==st){l.state=st;l.el.classList.toggle('min',st==='min');l.el.classList.toggle('off',st==='off');}
      }
    }
    for(const g of geoLabels){
      const a=g.area?(active===g.area.city?L.w3*smooth(...g.area.fade,z):0):g.lv===1?L.w1:g.lv===2?L.w2*(1-smooth(14,26,z)):L.w3;
      const [x,y]=toScreen(...g.w);
      const vertical=g.el.classList.contains('v'),length=g.el.textContent!.length;
      const label:Rect=[x-2,y-2,x+(vertical?20:Math.max(55,length*21)),y+(vertical?length*27:19)];
      const on=a>.01&&x>=0&&label[2]<=W&&y>=0&&label[3]<=H&&!hit(label);
      if(on)rects.push(label);
      visible(g.el,on);
      if(on){opacity(g.el,a);transform(g.el,x,y,g.rot);}
    }
    const hz=byId.get('heze')!,jl=byId.get('jinling')!;
    const aFar=hz.vis&&jl.vis?hz.a*smooth(.6,1,hz.u)*L.w2*(1-smooth(12,20,z)):0;
    visible(farLab,aFar>.02);
    if(aFar>.01){
      ov.lines.push({from:[hz.x+6,hz.y-6],to:[jl.x-12,jl.y+10],a:aFar,curve:-.22});
      const x=(hz.x+jl.x)/2-92,y=(hz.y+jl.y)/2+2;
      opacity(farLab,hit([x,y,x+87,y+12])?0:aFar);transform(farLab,x,y);
    }
    let coversLens=false;
    if(card){
      const {node:n,reader,current:q}=card;
      const detached=n.p.id===active&&L.w3>.5;
      const anchor=detached?centerOf(n.p.id):n.w;
      const [ax,ay]=toScreen(...anchor);
      if(!following&&reader.anchored){
        const el=reader.el,cw=el.offsetWidth,ch=el.offsetHeight;
        const art=district?.captions[n.p.id];
        const space=art?Math.abs(art[0]-n.p.xy![0])*cityScale+26:34;
        let x=ax+space;
        if(x+cw>W-24)x=ax-cw-space;
        x=clamp(x,12,W-cw-12);
        const inBook=el.classList.contains('mc-roll');
        if(inBook&&cw>W*.48)x=(W-cw)/2;
        const y=inBook?(H-ch)/2:W<=600 ? (ay>H*.5&&ay>ch+42?Math.max(12,ay-ch-32):Math.min(H-ch-20,Math.max(14,ay+35))) :
          clamp(ay-ch*.45,Math.min(98,H-ch-8),H-ch-32);
        // 手机上的笺留在上下两排操作之间。键盘收起/弹出时 CSS 可直接重算，不必重绘底图。
        const top=phone?`clamp(var(--paper-min), ${Math.round(y)}px, var(--paper-max) - 100%)`:`${Math.round(y)}px`;
        coversLens=!phone&&x<155&&y<104&&y+ch>72;
        el.style.setProperty('--paper-position',`translate3d(${Math.round(x)}px,${top},0)`);
        if(!n.vis&&!detached)closeCard();
      }
      if(q)for(const m of q.hl||[]){
        if(following&&following.to!==m.to)continue;
        const from=toScreen(...target(q.site!)),to=toScreen(...target(m.to));
        if(!following&&(to[0]<0||to[0]>W||to[1]<0||to[1]>H))continue;
        ov.lines.push({from,to,ring:MENTION_ONLY[m.to]?26:16,a:1,curve:.12});
      }
    }
    host.classList.toggle('covers-lens',coversLens);
    trail?.draw(ov,toScreen,phone?W:0);
    const lv=L.w3>.5?'city':L.w1>.5?'nation':'region';
    const sub=following?'诗中地名 · '+byId.get(fromId!)!.p.name+'与'+(MENTION_ONLY[following.to]?.name||byId.get(following.to)!.p.name):trail?'诗人行迹':lv==='city'?CITIES[active].name+' · '+(district?.title||CITIES[active].period)+'示意':lv==='region'?(regionAt([v.cx,v.cy])?.title||''):'全国';
    if(titleSmall.textContent!==sub)titleSmall.textContent=sub;
    for(const b of buttons)b.classList.toggle('on',lv==='city'&&b.dataset.town===active);
    cityTools.hidden=lv!=='city'||!!following;
    if(!cityTools.hidden){
      const key=active+'/'+(district?.id||'');
      if(navKey!==key){
        const areas=DISTRICTS.filter(d=>d.city===active);
        navKey=key;areaNav.hidden=!areas.length;
        areaNav.innerHTML=areas.map(d=>d===district?'<button data-area="all">全城图</button>':
          '<button data-area="'+d.id+'">'+d.title+'</button>').join('');
      }
      resetEra.hidden=!era;
      if(era&&resetEra.textContent!==era+' ×')resetEra.textContent=era+' ×';
    }
    legend.hidden=fade===0;opacity(legend,fade);
    const pos=clamp(Math.log(z/Z_NATION)/Math.log(Z_CITY/Z_NATION),0,1);
    zoomBar.querySelectorAll<HTMLElement>('i').forEach(i=>i.classList.toggle('on',i.dataset.lv===lv));
    zoomBar.querySelectorAll<HTMLElement>('button[data-lv]').forEach(b=>{
      const state=String(b.dataset.lv===lv);
      if(phone&&b.getAttribute('aria-pressed')!==state)b.setAttribute('aria-pressed',state);
      else if(!phone&&b.hasAttribute('aria-pressed'))b.removeAttribute('aria-pressed');
    });
    zoomBar.style.setProperty('--p',pos.toFixed(3));
    R.draw({...v,f,W,H,dpr} as View,ov);
  }

  /* ── 动画 ── */
  function tick(now: number) {
    raf = requestAnimationFrame(tick);
    const dt = Math.min(.05, (now - (last || now)) / 1000); last = now;
    if (anim?.k === 'zoom') {
      const a = 1 - Math.exp(-dt * 13), lz = lerp(Math.log(v.z), Math.log(anim.tz), a);
      zoomStep(anim.pivot,anim.pivot,Math.abs(lz-Math.log(anim.tz))<.002?anim.tz:Math.exp(lz),anim.anchor);
      if (v.z === anim.tz) anim = null;
    } else if (anim?.k === 'fly') {
      const t = clamp((now - anim.t0) / anim.dur, 0, 1), e = t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      // 跨城时中途退到两地可同见的尺度，临近目的地再落笔。
      const wide=Math.max(Z_MIN,Math.min(anim.z0,anim.z1,800/(distance(anim.c0,anim.c1)+.01)));
      if(wide<Math.min(anim.z0,anim.z1)*.75){
        const bound=e<.5?anim.z0:anim.z1;
        v.z=Math.exp(lerp(Math.log(wide),Math.log(bound),Math.abs(2*e-1)));
      }else v.z=Math.exp(lerp(Math.log(anim.z0),Math.log(anim.z1),e));
      const u=wide<Math.min(anim.z0,anim.z1)*.75
        ? smooth(.25,.75,e)
        : Math.abs(anim.z1-anim.z0)>1e-6 ? (1/anim.z0-1/v.z)/(1/anim.z0-1/anim.z1) : e;
      // 跨城飞行不受出发城边缘牵引。按当下屏宽计算落点，保留原定回读动作。
      const end=fit(anim.c1,anim.z1);
      const at:XY=[lerp(anim.c0[0],end[0],u),lerp(anim.c0[1],end[1],u)];
      const start=cityAt(anim.c0);
      [v.cx,v.cy]=start&&start===cityAt(end)?fit(at,v.z):at;
      dirty = true; if (t >= 1) { const d = anim.done; anim = null; d?.(); }
    } else if (vel) {
      const k = Math.exp(-dt * 5); vel = [vel[0] * k, vel[1] * k];
      const [dx,dy]=pan(vel[0]*dt,vel[1]*dt);
      if(!dx)vel[0]=0;
      if(!dy)vel[1]=0;
      if(Math.hypot(...vel)<8)vel=null;
    }
    if (dirty) { dirty = false; frame(); }
  }
  function pan(dx:number,dy:number,damp=true):XY{
    const moved=placeView([v.cx-dx/sc(),v.cy-dy/sc()],{drag:damp});
    v.ox+=moved[0];v.oy+=moved[1];
    return moved;
  }
  // 使用上一帧实际落点作支点，越过居中区再放大时不会补走此前被挡住的距离。
  function zoomStep(from:XY,to:XY,z:number,anchor:XY){
    const at=toWorld(...from),fromZ=v.z;
    v.z=z;
    placeView([at[0]-(from[0]-W/2)/sc(),at[1]-(from[1]-H/2)/sc()],{anchor,fromZ});
    if(from[0]!==to[0]||from[1]!==to[1])pan(to[0]-from[0],to[1]-from[1]);
  }
  function zoomAt(sx:number,sy:number,factor:number){
    vel=null;
    const anchor=toWorld(sx,sy);
    const tz=zoomTarget(anchor,(anim?.k==='zoom'?anim.tz:v.z)*factor);
    anim={k:'zoom',tz,pivot:[sx,sy],anchor};
  }
  function flyTo(c: [number, number], z: number, done?: () => void) {
    vel = null; const dz = Math.abs(Math.log(z / v.z));
    anim = { k: 'fly', c0: [v.cx, v.cy], z0: v.z, c1: c, z1: Math.max(Z_MIN,z), t0: performance.now(), dur: clamp(460 + dz * 175 + Math.min(450,distance([v.cx,v.cy],c)*v.z*.06), 460, 1450), done };
  }
  /* ── 输入 ── */
  let drag: null | { id: number; x: number; y: number; moved: number; t: number; vx: number; vy: number; target: HTMLElement } = null;
  const pts=new Map<number,XY>();
  let pinch: null | {d:number;mid:XY}=null;
  function fingers(){
    const [a,b]=[...pts.values()];
    return {d:Math.max(1,distance(a,b)),mid:[(a[0]+b[0])/2,(a[1]+b[1])/2] as XY};
  }
  const mapButton='.mp-city-seal, .boxlab, .mt-stop';
  host.addEventListener('pointerdown', e => {
    const target=e.target as HTMLElement;
    // 地图上的框题、城名和行迹也能作为缩放起点。单指抬起后再确认是点按。
    if(target.closest(mapButton)){
      if(!phone||e.pointerType!=='touch')return;
    }else if(target.closest('.mp-ui'))return;
    hideMenu();
    if(pts.size>=2)return;
    pts.set(e.pointerId,[e.clientX,e.clientY]);
    host.setPointerCapture(e.pointerId);
    vel=null;
    if(pts.size===2){
      anim=null;drag=null;pinch=fingers();host.classList.remove('grab');return;
    }
    if(anim?.k==='zoom')anim=null;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, t: performance.now(), vx: 0, vy: 0, target };
  });
  host.addEventListener('pointermove', e => {
    if(!pts.has(e.pointerId))return;
    pts.set(e.pointerId,[e.clientX,e.clientY]);
    if(pinch&&pts.size===2){
      const next=fingers(),anchor=toWorld(...pinch.mid);
      const z=zoomTarget(anchor,v.z*next.d/pinch.d);
      zoomStep(pinch.mid,next.mid,z,anchor);
      pinch=next;
      return;
    }
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y, now = performance.now(), dt = Math.max(1, now - drag.t);
    drag.moved += Math.abs(dx) + Math.abs(dy);
    if(drag.moved>4){
      anim=null;
      const [mx,my]=pan(dx,dy);
      if(mx||my)host.classList.add('grab');
      const speed=(last:number,delta:number,span:number)=>delta?
        lerp(last,clamp(delta/dt*1000,-2*span,2*span),.5):0;
      drag.vx=speed(drag.vx,mx,W);drag.vy=speed(drag.vy,my,H);
    }
    drag.x = e.clientX; drag.y = e.clientY; drag.t = now;
  });
  const up = (e: PointerEvent) => {
    if(!pts.delete(e.pointerId))return;
    if(pinch&&pts.size===1){
      pinch=null;
      const [[id,[x,y]]]=[...pts];
      // 双指松开一指后可以接着拖，抬手不会误开地印。
      drag={id,x,y,moved:5,t:performance.now(),vx:0,vy:0,target:host};
      return;
    }
    if (!drag || drag.id !== e.pointerId) return;
    host.classList.remove('grab');
    const d = drag; drag = null;
    if(e.type!=='pointerup')return;
    if (d.moved > 4) { if (performance.now() - d.t < 80 && Math.hypot(d.vx, d.vy) > 60) vel = [d.vx, d.vy]; return; }
    const button=d.target.closest<HTMLButtonElement>(mapButton);
    if(button){button.click();return;}
    const mk = d.target.closest<HTMLElement>('.mk');
    if(following){
      if(mk?.dataset.id===following.to&&!visit.hidden)visitMention();else returnToPoem();
      return;
    }
    let n=mk&&d.target.closest('.sl,.nm,.lb')?byId.get(mk.dataset.id!):undefined;
    if(!n&&phone&&e.pointerType==='touch'&&!card){
      // 细小地印之间共用空白。直接点中的地名优先，其余取指腹范围内最近的一印。
      let radius=21;
      for(const mark of nodes)if(mark.vis&&mark.a>.5){
        const delta=Math.hypot(mark.x-e.clientX,mark.y-e.clientY);
        if(delta<radius){radius=delta;n=mark;}
      }
    }
    if(n){if(card?.node===n)dismiss();else openCard(n);}
    else if (!d.target.closest('.mp-city-seal')) dismiss();
  };
  host.addEventListener('pointerup',up);host.addEventListener('pointercancel',up);host.addEventListener('lostpointercapture',up);
  host.addEventListener('dblclick', e => { if ((e.target as HTMLElement).closest('.mp-ui, .mp-city-seal, .boxlab')) return; e.preventDefault(); zoomAt(e.clientX, e.clientY, e.shiftKey ? 1 / 2.5 : 2.5); });
  host.addEventListener('wheel', e => {
    if((e.target as HTMLElement).closest('.mp-ui'))return;
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? H : 1, dy = e.deltaY * unit, dx = e.deltaX * unit;
    if (e.ctrlKey && gesturing) return;
    if (e.ctrlKey) zoomAt(e.clientX, e.clientY, Math.exp(-dy * .012));
    else if(Math.abs(dx)>Math.abs(dy)){anim=null;vel=null;pan(-dx,0);}
    else zoomAt(e.clientX,e.clientY,Math.exp(-clamp(dy,-120,120)*.0028));
  }, { passive: false });
  // Safari 的触控板捏合
  let gz = 1, gesturing = false;
  host.addEventListener('gesturestart', (e: any) => { e.preventDefault(); gz = v.z; gesturing = true; vel=null; });
  host.addEventListener('gesturechange', (e:any)=>{
    e.preventDefault();
    if(pinch)return;
    const pivot:XY=[e.clientX,e.clientY],anchor=toWorld(...pivot);
    anim={k:'zoom',tz:zoomTarget(anchor,gz*e.scale),anchor,pivot};
  });
  host.addEventListener('gestureend', (e: any) => { e.preventDefault(); gesturing = false; });
  const onKey = (e: KeyboardEvent) => {
    if (!shown || collection.open || card?.reader.immersive || document.querySelector('#poem-layer.on')) return;
    if (e.key === 'Escape') {
      if(!menu.hidden)hideMenu();
      else if(following)returnToPoem();
      else if(card)card.reader.back();
      else stopTrail(true);
    }
    else if((e.target as HTMLElement).closest('input,.mc,.mp-menu'))return;
    else if((e.key==='Enter'||e.key===' ')&&(e.target as HTMLElement).matches('.mk')){
      e.preventDefault();
      const id=(e.target as HTMLElement).dataset.id!;
      if(following){
        if(id===following.to&&!visit.hidden)visitMention();else returnToPoem();
      }else openCard(byId.get(id)!);
    }
    else if (e.key === '+' || e.key === '=') zoomAt(W / 2, H / 2, 1.8);
    else if (e.key === '-') zoomAt(W / 2, H / 2, 1 / 1.8);
    else if(e.key.startsWith('Arrow')){
      e.preventDefault();anim=null;vel=null;
      const d=120;
      pan(e.key==='ArrowLeft'?d:e.key==='ArrowRight'?-d:0,e.key==='ArrowUp'?d:e.key==='ArrowDown'?-d:0,false);
    }
  };
  window.addEventListener('keydown', onKey);
  zoomBar.addEventListener('click', e => {
    const {lv,zoom}=(e.target as HTMLElement).dataset;
    if(zoom)zoomAt(W/2,H/2,zoom==='in'?1.8:1/1.8);
    else if(lv==='region')goView(v.z>2?(regionAt([v.cx,v.cy])?.key||lv):lv);
    else if(lv==='nation'||lv==='city')goView(lv);
  });
  window.addEventListener('resize', () => { if (shown) { resize(); measure(); } });

  /* 字体到了再刻印、量字 */
  const fontsReady = () => { resetFonts(); nodes.forEach(n=>n.built=false); buildLegend(); measure(); };
  (document as any).fonts?.ready?.then(() => fontsReady());
  (document as any).fonts?.addEventListener?.('loadingdone', () => { if (shown) fontsReady(); });

  // 测试用：直接设视野
  (host as any)._view = (cx: number, cy: number, z: number) => { anim = null; v.cx = cx; v.cy = cy; v.z = z; dirty = true; };
  (host as any)._R = R; (host as any)._fly = (k: keyof typeof VIEWS) => flyTo(VIEWS[k].c, VIEWS[k].z);
  // 诗页覆盖地图时保留底图，停止交互与重排。切走地图时复用相同的暂停流程。
  function suspend(){
    if(!shown)return;
    shown=false;host.inert=true;
    card?.reader.suspend();point();hideMenu();
    cancelAnimationFrame(raf);anim=null;vel=null;
    host.classList.remove('grab');
    pts.clear();drag=null;pinch=null;gesturing=false;
  }
  let built = false;
  return {
    show(place?: string,work?:number) {
      const first = !shown; shown = true;
      host.inert=false;host.classList.add('on');
      resize();
      if (first && !built) {
        built = true; chooseEncounter(); fontsReady();
        const tile=texture('paper',336,280,{color:'#ebe1c9',age:.35,seed:23,res:1});
        host.style.setProperty('--map-paper','url('+tile.toDataURL()+')');
      }
      last = 0; cancelAnimationFrame(raf); raf = requestAnimationFrame(tick); dirty = true;
      focus(place,work);
    },
    suspend,
    hide(){suspend();host.classList.remove('on');},
  };
}
