/* 诗词地图 · 底图绘制（canvas）
 * 每次视野变化时整屏重画：绢 → 墨色层（海纹、海岸、湖、河、山、城图）→ 颜料斑驳 → 正片叠底到绢上 → 四周暗角。
 * 线宽随缩放缓慢增长（不按地理比例放大），山形与水纹保持“画”的尺度。
 */
import { CITIES } from './cities';
import { DISTRICTS, type DetailLayer } from './districts';
import { geo, JR, GR, RANGES, proj, cityToWorld, CITY_Z, type GeoLayer } from './geo';
import { silkTile, stainTile, waveTile, mottleTile, peakSprites, cv, type PeakSprite } from './tex';
import { drawTerrain, regionalRanges } from './regions';
import { rng } from '../poem/materials';

// 局部图的笔墨沿用城图的绢、石青水纹和赭墨。粗细随缩放略收。
interface Brush {fill?:string;line?:string;size?:number;opacity:number;}
const detailBrushes:Record<DetailLayer,Brush>={
  field:{line:'#866d47',size:.52,opacity:.32},
  lane:{line:'#755330',size:.85,opacity:.44},
  brook:{line:'#4f7888',size:1.75,opacity:.42},
  bank:{line:'#59432c',size:.78,opacity:.68},
  stone:{fill:'#ecdfbf',line:'#52422f',size:1.05,opacity:.96},
  ink:{line:'#372e20',size:.72,opacity:.8},
  wash:{fill:'#b7a077',line:'#58452b',size:.8,opacity:.64},
  ridge:{line:'#563c26',size:1.35,opacity:.62},
  tile:{fill:'#9f8463',line:'#493220',size:1.15,opacity:.97},
  boat:{fill:'#d2ae78',line:'#483321',size:.82,opacity:.96},
  leaf:{fill:'#748062',line:'#574e2b',size:.53,opacity:.53},
  grove:{line:'#46503a',size:1.05,opacity:.72},
};

export interface View { cx: number; cy: number; z: number; f: number; W: number; H: number; dpr: number; ox: number; oy: number }
export interface Overlay { city?: string; w1: number; w2: number; w3: number; lines: { from: [number, number]; to: [number, number]; ring?: number; curve?: number; a: number }[]; boxes: { x0: number; y0: number; x1: number; y1: number; a: number }[] }

export const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/* ── 山：按 mapkit.js 的取样法，在某一缩放下摆好，再换算回世界坐标 ── */
interface Peak { x: number; y: number; v: number; sc: number }
function genPeaks(ranges: [number, number][][], z0: number, S: number, seed: number, toWorld = (lo: number, la: number) => proj(lo, la)): Peak[] {
  const r = rng(seed), out: Peak[] = [];
  const add = (x: number, y: number, s: number) => out.push({ x: x / z0, y: y / z0, v: (r() * 16) | 0, sc: s });
  for (const rg of ranges) {
    const pts = rg.map(([lo, la]) => { const [x, y] = toWorld(lo, la); return [x * z0, y * z0]; });
    if (pts.length === 1) { const [x, y] = pts[0]; add(x - 8 * S, y + 4, .8 * S); add(x, y, 1.05 * S); add(x + 9 * S, y + 5, .7 * S); continue; }
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], L = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.round(L / (17 * S)));
      for (let k = 0; k < n; k++) { const t = (k + r() * .6) / n; add(x0 + (x1 - x0) * t + (r() - .5) * 10 * S, y0 + (y1 - y0) * t + (r() - .5) * 12 * S, (.6 + r() * .55) * S); }
    }
  }
  return out.sort((a, b) => a.y - b.y);
}
const inJR = (p: { x: number; y: number }) => p.x > JR.x0 && p.x < JR.x1 && p.y > JR.y0 && p.y < JR.y1;
let PEAKS: { nat: Peak[]; nat2: Peak[]; regional: Peak[]; jn: Peak[]; city: Peak[] } | null = null;
let SPR: PeakSprite[] | null = null;
function peaks() {
  if (PEAKS) return PEAKS;
  const nat = genPeaks(RANGES.nat, 1, 1.05, 3), nat2 = genPeaks(RANGES.nat, 3.2, 1.25, 4).filter(p => !inJR(p));
  const regional = genPeaks(regionalRanges, 4.4, 1.08, 17);
  const jn = genPeaks(RANGES.jn, 7.7, 1.5, 8);
  // 城图上的山（概念图 11：钟山一组、石头城、宫城北）
  const R = rng(19), city: Peak[] = ([[1150, 250, 1.9], [1205, 232, 2.6], [1262, 218, 3.1], [1318, 236, 2.5], [1372, 258, 1.8], [1235, 282, 1.6], [1300, 290, 1.5], [1180, 296, 1.2],
    [398, 356, 1.35], [420, 366, 1.0], [748, 172, 1.0], [1110, 300, 1.0]] as const).map(([x, y, s]) => { const [wx, wy] = cityToWorld(x, y); return { x: wx, y: wy, v: (R() * 16) | 0, sc: s }; }).sort((a, b) => a.y - b.y);
  return PEAKS = { nat, nat2, regional, jn, city };
}

/* ── 金陵城图（概念图 11 的路径，画面坐标） ── */
const C = {
  RIVER: new Path2D('M -90,780 C 60,720 170,640 215,540 S 280,330 345,235 S 455,50 545,-70'),
  TODAY: new Path2D('M -60,560 C 0,520 50,470 80,400 S 150,230 215,140 S 310,10 370,-70'),
  QINHUAI: new Path2D('M 1660,660 C 1520,640 1420,712 1290,680 S 1090,600 1000,618 S 865,646 790,624 S 650,592 600,604 S 488,566 432,522 S 372,500 336,470'),
  WALL: new Path2D('M 432,322 L 560,300 L 690,296 L 905,306 L 1012,360 L 1032,470 L 1028,566 L 1002,700 L 820,742 L 640,734 L 474,694 L 446,600 L 440,470 Z'),
  BRIDGE: new Path2D('M 772,612 q 8,-9 18,0 M 772,632 q 8,9 18,0'),
};

export class Renderer {
  main: HTMLCanvasElement; ink: HTMLCanvasElement; tmp: HTMLCanvasElement;
  private m: CanvasRenderingContext2D; private k: CanvasRenderingContext2D; private t: CanvasRenderingContext2D;
  private vig: HTMLCanvasElement | null = null; private res = 1;
  private pat: Record<string, CanvasPattern> = {};
  private tile: Record<string, number | [number, number]> = {};
  constructor(main: HTMLCanvasElement) {
    this.main = main; this.ink = cv(1, 1); this.tmp = cv(1, 1);
    this.m = main.getContext('2d')!; this.k = this.ink.getContext('2d')!; this.t = this.tmp.getContext('2d')!;
  }
  resize(W: number, H: number, dpr: number) {
    for (const c of [this.main, this.ink, this.tmp]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    if (this.res !== dpr || !this.pat.silk) {
      this.res = dpr;
      const s = silkTile(Math.min(2, Math.round(dpr * 2) / 2)), st = stainTile(), wv = waveTile(Math.min(2, Math.ceil(dpr))), mo = mottleTile(Math.min(2, Math.ceil(dpr)));
      this.pat.silk = this.m.createPattern(s.canvas, 'repeat')!; this.tile.silk = s.canvas.width / s.css;
      this.pat.stain = this.m.createPattern(st.canvas, 'repeat')!; this.tile.stain = st.canvas.width / st.css;
      this.pat.wave = this.k.createPattern(wv.canvas, 'repeat')!; this.tile.wave = wv.canvas.width / wv.css[0];
      this.pat.mottle = this.k.createPattern(mo.canvas, 'repeat')!; this.tile.mottle = mo.canvas.width / mo.css;
      this.pat.wave2 = this.t.createPattern(wv.canvas, 'repeat')!;
    }
    // 暗角（屏幕空间，绢面受光不匀）
    const v = this.vig = cv(W * dpr / 2, H * dpr / 2), x = v.getContext('2d')!, w = v.width, h = v.height;
    const g = x.createRadialGradient(w / 2, h * .46, Math.min(w, h) * .35, w / 2, h / 2, Math.max(w, h) * .78);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(150,118,74,.55)'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    const lg = x.createLinearGradient(0, 0, w, h); lg.addColorStop(0, 'rgba(255,250,235,0)'); lg.addColorStop(1, 'rgba(120,90,50,.16)'); x.fillStyle = lg; x.fillRect(0, 0, w, h);
    peaks(); if (!SPR) SPR = peakSprites();
  }
  /** 图案平移（绢、水纹随拖动一起走；缩放时不变尺度） */
  private setPat(p: CanvasPattern, res: number, ox: number, oy: number, scale = 1) {
    p.setTransform(new DOMMatrix().translate(ox, oy).scale(scale / res));
  }

  draw(v: View, ov: Overlay) {
    const { W, H, dpr } = v, s = v.z * v.f, m = this.m, k = this.k;
    // 1 绢
    m.setTransform(dpr, 0, 0, dpr, 0, 0); m.globalCompositeOperation = 'source-over'; m.globalAlpha = 1;
    this.setPat(this.pat.silk, this.tile.silk as number, v.ox, v.oy); m.fillStyle = this.pat.silk; m.fillRect(0, 0, W, H);
    this.setPat(this.pat.stain, this.tile.stain as number, v.ox * .5, v.oy * .5, 1); m.fillStyle = this.pat.stain; m.fillRect(0, 0, W, H);

    // 2 墨色层
    k.setTransform(1, 0, 0, 1, 0, 0); k.globalCompositeOperation = 'source-over'; k.globalAlpha = 1; k.clearRect(0, 0, this.ink.width, this.ink.height);
    const geoA = 1 - .82 * ov.w3;
    const wt = (wx: number, wy: number): [number, number] => [(wx - v.cx) * s + W / 2, (wy - v.cy) * s + H / 2];
    const G = geo(), useJ = v.z >= 2.0;
    const view = { x0: v.cx - W / 2 / s, y0: v.cy - H / 2 / s, x1: v.cx + W / 2 / s, y1: v.cy + H / 2 / s };
    const details = useJ ? [{b:JR,layer:G.jn},{b:GR,layer:G.gz}].filter(({b})=>
      b.x1>=view.x0 && b.x0<=view.x1 && b.y1>=view.y0 && b.y0<=view.y1) : [];
    if(geoA>.01){
      k.globalAlpha=geoA;
      if(!details.some(({b})=>b.x0<=view.x0&&b.x1>=view.x1&&b.y0<=view.y0&&b.y1>=view.y1))
        this.geoLayer(v,G.nat,details.map(d=>d.b),view,false);
      for(const {b,layer} of details)this.geoLayer(v,layer,[b],view,true);
      k.globalAlpha=1;
    }
    const terrainAlpha=geoA*smooth(1.9,3.75,v.z);
    if(terrainAlpha>.01){
      k.setTransform(dpr*s,0,0,dpr*s,dpr*(W/2-v.cx*s),dpr*(H/2-v.cy*s));
      drawTerrain(k,s,v.z,terrainAlpha);
    }
    // 山
    if (SPR) {
      const P = PEAKS!, zr = v.z;
      // 视野按画幅等比缩放，山形也要给窄屏上的地名让出位置。
      const density=smooth(.2,.85,v.f);
      const ps = (z0: number) => Math.pow(zr / z0, .2)*(.52+.48*density);
      const wNat2 = smooth(2.2, 3.6, zr)*smooth(.85,2.7,s);
      this.peaks(v, P.nat, ps(1), geoA, p => !(useJ && inJR(p)));
      if (wNat2 > 0) this.peaks(v, P.nat2, ps(3.2), geoA * wNat2, () => true);
      if(terrainAlpha>.01)this.peaks(v,P.regional,ps(4.4),terrainAlpha*(.46+.39*density),()=>true);
      if (useJ) this.peaks(v, P.jn, ps(7.7), geoA, () => true);
    }
    if (ov.w3 > .01 && ov.city) {
      if(ov.city==='jinling') this.city(v,ov.w3);
      else this.town(v,ov.city,ov.w3);
      this.details(v,ov.city,ov.w3);
    }
    // 虚框、虚线
    k.setTransform(dpr, 0, 0, dpr, 0, 0);
    k.strokeStyle = '#8a3a28'; k.lineWidth = 1;
    for (const b of ov.boxes) if (b.a > .01) {
      const [x0, y0] = wt(b.x0, b.y0), [x1, y1] = wt(b.x1, b.y1); k.globalAlpha = .6 * b.a; k.setLineDash([4, 4]); k.strokeRect(x0, y0, x1 - x0, y1 - y0);
    }
    for (const l of ov.lines) if (l.a > .01) {
      const [x0, y0] = l.from, [x1, y1] = l.to; k.globalAlpha = .75 * l.a; k.setLineDash([3, 5]); k.strokeStyle = '#a3412e'; k.beginPath(); k.moveTo(x0, y0);
      const cvv = l.curve ?? .18, mx = (x0 + x1) / 2 - (y1 - y0) * cvv, my = (y0 + y1) / 2 + (x1 - x0) * cvv; k.quadraticCurveTo(mx, my, x1, y1); k.stroke();
      if (l.ring) { k.setLineDash([]); k.globalAlpha = .55 * l.a; k.beginPath(); k.arc(x1, y1, l.ring, 0, 7); k.stroke(); }
    }
    k.setLineDash([]); k.globalAlpha = 1;
    // 3 颜料斑驳：墨色层上挖去细碎的点，让线色不死
    k.setTransform(dpr, 0, 0, dpr, 0, 0); k.globalCompositeOperation = 'destination-out'; k.globalAlpha = .5;
    this.setPat(this.pat.mottle, this.tile.mottle as number, v.ox, v.oy); k.fillStyle = this.pat.mottle; k.fillRect(0, 0, W, H);
    k.globalCompositeOperation = 'source-over'; k.globalAlpha = 1;
    // 4 叠到绢上
    m.setTransform(1, 0, 0, 1, 0, 0); m.globalCompositeOperation = 'multiply'; m.drawImage(this.ink, 0, 0);
    if (this.vig) m.drawImage(this.vig, 0, 0, this.main.width, this.main.height);
    m.globalCompositeOperation = 'source-over';
  }

  private geoLayer(v: View, L: GeoLayer, boxes: (typeof JR)[], view: { x0: number; y0: number; x1: number; y1: number }, fine: boolean) {
    const k = this.k, s = v.z * v.f, { W, H, dpr } = v, a0 = k.globalAlpha;
    const worldT = () => k.setTransform(dpr * s, 0, 0, dpr * s, dpr * (W / 2 - v.cx * s), dpr * (H / 2 - v.cy * s));
    const zr = v.z, px = 1 / s;
    k.save(); worldT();
    // 范围：江南框内/外；同时裁去数据外框（避免把裁切边当成海岸画出来）
    const [bx0, by0, bx1, by1] = L.box, clip = new Path2D();
    clip.rect(bx0 + .5, by0 + .5, bx1 - bx0 - 1, by1 - by0 - 1);
    k.clip(clip);
    if(boxes.length){
      const clip2=new Path2D();
      if(!fine)clip2.rect(view.x0-10,view.y0-10,view.x1-view.x0+20,view.y1-view.y0+20);
      for(const b of boxes)clip2.rect(b.x0,b.y0,b.x1-b.x0,b.y1-b.y0);
      k.clip(clip2,'evenodd');
    }
    // 海：先铺一层石青淡色，再画水纹（屏幕尺度）
    k.save();
    const sea = new Path2D(); sea.rect(view.x0 - 10, view.y0 - 10, view.x1 - view.x0 + 20, view.y1 - view.y0 + 20); sea.addPath(L.landRings);
    k.clip(sea, 'evenodd');
    k.fillStyle = 'rgba(127,154,160,.17)'; k.fillRect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);
    k.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.setPat(this.pat.wave, this.tile.wave as number, v.ox, v.oy); k.fillStyle = this.pat.wave; k.globalAlpha = a0 * .95; k.fillRect(0, 0, W, H);
    k.restore(); worldT(); k.globalAlpha = a0;
    k.lineJoin = 'round'; k.lineCap = 'round';
    const cw = fine ? 1.6 : 1.5;
    // 海岸：一道淡赭宽晕 + 一道墨线
    k.strokeStyle = 'rgba(138,115,80,.13)'; k.lineWidth = cw * 4 * px; k.stroke(L.land);
    k.strokeStyle = 'rgba(74,61,48,.72)'; k.lineWidth = cw * px; k.stroke(L.land);
    // 湖
    k.fillStyle = 'rgba(93,129,145,.30)'; k.fill(L.lakes);
    k.save(); k.clip(L.lakes); k.setTransform(dpr, 0, 0, dpr, 0, 0); k.globalAlpha = a0 * .6; k.fillStyle = this.pat.wave; k.fillRect(0, 0, W, H); k.restore(); k.globalAlpha = a0; worldT();
    k.strokeStyle = 'rgba(62,98,116,.6)'; k.lineWidth = .9 * px; k.stroke(L.lakes);
    // 河：石青，大河两道（宽淡 + 窄深）
    const majW = 3.4 * Math.pow(zr, .35), minW = 1.2 * Math.pow(zr, .14);
    k.strokeStyle = 'rgba(79,117,134,.55)'; k.lineWidth = minW * px; k.stroke(L.minor);
    k.strokeStyle = 'rgba(79,117,134,.5)'; k.lineWidth = majW * px; k.stroke(L.major);
    k.strokeStyle = 'rgba(47,83,99,.58)'; k.lineWidth = majW * .35 * px; k.stroke(L.major);
    k.restore();
  }

  private peaks(v: View, list: Peak[], scale: number, alpha: number, keep: (p: Peak) => boolean) {
    if (alpha < .01 || !SPR) return;
    const k = this.k, s = v.z * v.f, { W, H, dpr } = v;
    k.setTransform(dpr, 0, 0, dpr, 0, 0); k.globalAlpha = alpha;
    for (const p of list) {
      const X = (p.x - v.cx) * s + W / 2, Y = (p.y - v.cy) * s + H / 2;
      if (X < -80 || X > W + 80 || Y < -20 || Y > H + 100 || !keep(p)) continue;
      const sp = SPR[p.v], sc = p.sc * scale / sp.res;
      k.drawImage(sp.c, X - sp.ax * sp.res * sc, Y - sp.ay * sp.res * sc, sp.c.width * sc, sp.c.height * sc);
    }
    k.globalAlpha = 1;
  }

  private readonly townPaths=new Map<string,Path2D>();
  private path(svg:string){
    let path=this.townPaths.get(svg);
    if(!path){path=new Path2D(svg);this.townPaths.set(svg,path);}
    return path;
  }
  private details(v:View,id:string,a:number){
    const k=this.k,s=v.f*v.z,q=s/CITY_Z;
    const [x,y]=cityToWorld(0,0,id);
    const ox=(x-v.cx)*s+v.W/2,oy=(y-v.cy)*s+v.H/2;
    for(const d of DISTRICTS){
      if(d.city!==id||v.z<=d.fade[0])continue;
      const [l,t,r,b]=d.bounds;
      if(ox+r*q<0||oy+b*q<0||ox+l*q>v.W||oy+t*q>v.H)continue;
      const alpha=smooth(...d.fade,v.z)*a;
      k.save();
      k.setTransform(q*v.dpr,0,0,q*v.dpr,ox*v.dpr,oy*v.dpr);
      k.lineJoin='round';k.lineCap='round';k.setLineDash([]);
      for(const [kind,svg] of d.paths){
        const p=this.path(svg),brush=detailBrushes[kind];
        k.globalAlpha=alpha*brush.opacity;
        if(brush.fill){k.fillStyle=brush.fill;k.fill(p);}
        if(brush.line){
          k.strokeStyle=brush.line;k.lineWidth=brush.size!*Math.pow(q,-.35);k.stroke(p);
        }
      }
      k.restore();
    }
  }
  private town(v: View, id:string, a:number) {
    const k=this.k, city=CITIES[id], s=v.z*v.f, q=s/CITY_Z;
    const [wx,wy]=cityToWorld(0,0,id);
    const ox=(wx-v.cx)*s+v.W/2, oy=(wy-v.cy)*s+v.H/2;
    const lw=Math.pow(q,-.45);
    const water='#4f7586', ink='#443628';
    const transform=()=>k.setTransform(q*v.dpr,0,0,q*v.dpr,ox*v.dpr,oy*v.dpr);
    // 城图主体下淡去现代河网，边缘保留过渡。
    k.save(); transform();
    k.globalCompositeOperation='destination-out';
    const g=k.createRadialGradient(800,450,700,800,450,1140);
    g.addColorStop(0,'rgba(0,0,0,.99)'); g.addColorStop(1,'rgba(0,0,0,0)');
    k.globalAlpha=a;k.fillStyle=g;k.fillRect(-400,-800,2400,2500);
    k.globalCompositeOperation='source-over';
    k.lineJoin='round'; k.lineCap='round';
    // 先统一描外岸，再盖水色。同一条水系的交汇处不留封口线。
    k.setLineDash([]);k.strokeStyle=ink;k.globalAlpha=.5*a;
    for(const [kind,svg,span] of city.paths||[]){
      if(kind!=='river')continue;
      k.lineWidth=(span??21)+3*lw;
      k.stroke(this.path(svg));
    }
    for(const [kind,svg,span] of city.paths||[]){
      const path=this.path(svg);
      const draw=(color:string,width:number,alpha:number,dash:number[]=[])=>{
        k.setLineDash(dash);k.lineWidth=width;k.strokeStyle=color;k.globalAlpha=alpha*a;k.stroke(path);
      };
      switch(kind){
        case 'lake': case 'island':
          k.fillStyle=kind==='lake'?water:'#e6d6b5';k.globalAlpha=a*(kind==='lake' ? .25 : 1);k.fill(path);
          if(kind==='lake'){
            k.save(); k.clip(path); k.setTransform(v.dpr,0,0,v.dpr,0,0);
            this.setPat(this.pat.wave,this.tile.wave as number,v.ox,v.oy);
            k.globalAlpha=.63*a;k.fillStyle=this.pat.wave;k.fillRect(0,0,v.W,v.H);k.restore();
          }
          draw(kind==='lake'?water:ink,1.6*lw,.8);break;
        case 'river': {
          const width=span??21;
          draw('#e6d7b6',width,1);draw('#7498a5',width,.46);
          this.setPat(this.pat.wave,this.tile.wave as number,(v.ox-ox)/q,(v.oy-oy)/q,1/q);
          k.strokeStyle=this.pat.wave;k.globalAlpha=.77*a;k.stroke(path);break;
        }
        case 'canal': draw(water,6*lw,.42);draw('#34596a',1.9*lw,.55);break;
        case 'wall': draw(ink,2.1*lw,.82);draw(ink,5.3*lw,.5,[1.8,5.4]);break;
        case 'lost': draw(ink,1.4*lw,.66,[5,6]);break;
        case 'court': draw(ink,1.6*lw,.72);draw(ink,4.4*lw,.32,[2,6]);break;
        case 'street': draw(ink,.95*lw,.26);break;
        case 'dike': draw(ink,6*lw,.6);draw('#decc9f',4*lw,1);break;
        case 'bridge': draw(ink,1.55*lw,.87);break;
      }
    }
    k.restore();
    const ridges=(city.ridges||[]).map(([x,y,sc],i)=>{
      const [wx,wy]=cityToWorld(x,y,id);return {x:wx,y:wy,v:i%16,sc};
    });
    this.peaks(v,ridges,Math.pow(q,.35),a,()=>true);
  }

  /** 金陵城图：画面坐标 → 屏幕；地理线条在城图处淡去 */
  private city(v: View, a: number) {
    const k = this.k, t = this.t, s = v.z * v.f, { W, H, dpr } = v;
    const [ox, oy] = cityToWorld(0, 0), q = s / CITY_Z;          // 画面 1px = q 屏幕 px
    const X0 = (ox - v.cx) * s + W / 2, Y0 = (oy - v.cy) * s + H / 2;
    const bt = (c: CanvasRenderingContext2D) => c.setTransform(dpr * q, 0, 0, dpr * q, dpr * X0, dpr * Y0);
    const lw = (n: number) => n * Math.pow(q, -.45);              // 线宽随缩放缓慢增长
    // 城图范围内擦去今日地理
    k.setTransform(dpr, 0, 0, dpr, 0, 0); k.globalCompositeOperation = 'destination-out';
    const cx = X0 + 760 * q, cy = Y0 + 470 * q, R = 1000 * q;
    const g = k.createRadialGradient(cx, cy, R * .55, cx, cy, R); g.addColorStop(0, `rgba(0,0,0,${a * .95})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    k.fillStyle = g; k.fillRect(0, 0, W, H); k.globalCompositeOperation = 'source-over';
    // 六朝大江：一条宽带——淡石青底、水纹、两岸墨线（水纹与岸线先在 tmp 上裁好）
    bt(k); k.lineCap = 'butt'; k.globalAlpha = a; k.strokeStyle = 'rgba(127,154,160,.22)'; k.lineWidth = 152; k.stroke(C.RIVER);
    const band = (inner: () => void) => { t.setTransform(1, 0, 0, 1, 0, 0); t.globalCompositeOperation = 'source-over'; t.clearRect(0, 0, this.tmp.width, this.tmp.height); bt(t); t.lineCap = 'butt'; inner(); t.globalCompositeOperation = 'source-over'; k.setTransform(1, 0, 0, 1, 0, 0); k.globalAlpha = a; k.drawImage(this.tmp, 0, 0); };
    band(() => { t.strokeStyle = '#000'; t.lineWidth = 150; t.stroke(C.RIVER); t.globalCompositeOperation = 'source-in'; t.setTransform(dpr, 0, 0, dpr, 0, 0); this.setPat(this.pat.wave2, this.tile.wave as number, v.ox, v.oy); t.fillStyle = this.pat.wave2; t.fillRect(0, 0, W, H); });
    band(() => { t.strokeStyle = 'rgba(74,61,48,.72)'; t.lineWidth = 150 + 8 / q * Math.pow(q, .5); t.stroke(C.RIVER); t.globalCompositeOperation = 'destination-out'; t.strokeStyle = '#000'; t.lineWidth = 150; t.stroke(C.RIVER); });
    bt(k); k.lineCap = 'round'; k.lineJoin = 'round';
    // 今江岸（虚线）
    k.globalAlpha = a * .55; k.strokeStyle = '#4f7586'; k.lineWidth = lw(1.2); k.setLineDash([7 / q, 6 / q].map(n => n * Math.pow(q, .55))); k.stroke(C.TODAY); k.setLineDash([]);
    // 白鹭洲
    k.globalAlpha = a * .95; k.save(); k.translate(214, 556); k.rotate(-62 * Math.PI / 180); k.beginPath(); k.ellipse(0, 0, 58, 13, 0, 0, 7);
    k.fillStyle = '#d9c9a0'; k.fill(); k.strokeStyle = 'rgba(74,61,48,.9)'; k.lineWidth = lw(1.2); k.stroke(); k.restore();
    // 玄武湖
    k.globalAlpha = a; k.beginPath(); k.ellipse(868, 98, 128, 58, 0, 0, 7); k.fillStyle = 'rgba(93,129,145,.3)'; k.fill(); k.strokeStyle = 'rgba(62,98,116,.7)'; k.lineWidth = lw(1.2); k.stroke();
    // 秦淮
    k.strokeStyle = 'rgba(79,117,134,.5)'; k.lineWidth = 10; k.stroke(C.QINHUAI);
    k.strokeStyle = 'rgba(47,83,99,.55)'; k.lineWidth = 3; k.stroke(C.QINHUAI);
    // 城垣：一道实线 + 一道雉堞点
    k.strokeStyle = 'rgba(63,51,40,.75)'; k.lineWidth = lw(2.2); k.stroke(C.WALL);
    k.globalAlpha = a * .45; k.lineWidth = lw(6); k.lineCap = 'butt'; k.setLineDash([2.5, 5]); k.stroke(C.WALL); k.setLineDash([]); k.lineCap = 'round';
    // 六朝宫城（今无）
    k.globalAlpha = a * .7; k.strokeStyle = '#5a4a38'; k.lineWidth = lw(1.2); k.setLineDash([5, 5]); k.strokeRect(704, 176, 146, 98); k.setLineDash([]);
    // 朱雀桥
    k.globalAlpha = a * .7; k.strokeStyle = '#3f3328'; k.lineWidth = lw(1.6); k.stroke(C.BRIDGE);
    k.globalAlpha = 1;
    // 城中山
    this.peaks(v, PEAKS!.city, Math.pow(q, .35), a, () => true);
  }
}
