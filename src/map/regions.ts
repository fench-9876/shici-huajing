import areas from '../../collection/terrain/regions.json';
import hexi from '../../collection/terrain/hexi.json';
import type { XY } from './cities';
import { proj } from './geo';
import { rng } from '../poem/materials';

// 区域入口、寻地、比例尺与题签使用同一份取景资料。
type Key = keyof typeof areas;
const specs:Record<Key,typeof areas[Key] & {highlights?:string[]}>=areas;
export const regions=(Object.keys(areas) as Key[]).map(key=>{
  const {route,name,title,center,zoom,bounds,highlights=[]}=specs[key];
  return {key,route,name,title,zoom,c:proj(center[0],center[1]),
    a:proj(bounds[0],bounds[1]),b:proj(bounds[2],bounds[3]),
    highlights};
});
export const regionalViews=Object.fromEntries(regions.map(r=>[r.key,{c:r.c,z:r.zoom}])) as Record<Key,{c:XY;z:number}>;
export const regionAt=([x,y]:XY)=>regions.find(r=>x>r.a[0]-25&&x<r.b[0]+25&&y>r.a[1]-18&&y<r.b[1]+18);

// 山脉、水道、沙脊等均依附世界坐标。区域底图省写走势，不复原古河道。
const drawings=[hexi];
export const regionalLabels=drawings.flatMap(r=>r.labels) as [number,number,string,string][];
export const regionalRanges=drawings.flatMap(r=>r.ranges) as XY[][];
type Ink = 'sand'|'bank'|'field'|'reeds'|'water';
const strokes:Record<Ink,[string,number,string?]>={
  sand:['rgba(135,84,43,.40)',.87,'rgba(185,118,55,.18)'],
  bank:['rgba(141,86,39,.28)',.58],
  field:['rgba(85,101,54,.18)',.55,'rgba(96,123,73,.13)'],
  reeds:['rgba(61,97,82,.38)',.82,'rgba(94,133,119,.16)'],
  water:['rgba(59,111,126,.63)',1.55],
};
function landscape(data:typeof hexi){
  const shape={water:new Path2D(),sand:new Path2D(),bank:new Path2D(),field:new Path2D(),reeds:new Path2D()};
  const [e,f]=proj(0,0), [x1,y1]=proj(1,1);
  const matrix={a:x1-e,d:y1-f,e,f};
  for(const flow of data.streams)shape.water.addPath(new Path2D(flow),matrix);
  // 同一条脊有迎光、背光两笔。绿洲与苇汀用断开的淡色短笔，缩放时不重抽样。
  const scatter=(groups:number[][],kind:'sand'|'field'|'reeds',seed:number)=>{
    const path=shape[kind],random=rng(seed);
    for(const [lon,lat,w,h] of groups){
      const [cx,cy]=proj(lon,lat);
      const width=w*matrix.a,height=-h*matrix.d;
      const count=Math.round(9+Math.sqrt(width*height)*(kind==='sand'?1:2.5));
      for(let i=0;i<count;i++){
        const t=(i+random())/count*2-1;
        const x=cx+width*(random()*2-1)*Math.sqrt(1-t*t);
        const y=cy+height*t;
        const len=Math.min(width*.46,kind==='sand'?11:4.2)*(.32+random()*.68);
        const dy=Math.min(height*.45,len*(.09+random()*.11));
        path.moveTo(x-len,y);
        if(kind==='sand'){
          path.bezierCurveTo(x-.22*len,y-.14*dy,x-.26*len,y-dy,x+.08*len,y-dy);
          path.quadraticCurveTo(x+.45*len,y-.61*dy,x+len,y-.44*dy);
          path.quadraticCurveTo(x,y-1.04*dy,x-len,y);
          shape.bank.moveTo(x-len*.64,y+dy*.37);
          shape.bank.quadraticCurveTo(x,y-.39*dy,x+len*.45,y-.02*dy);
        }else{
          path.quadraticCurveTo(x,y-1.6*dy,x+len,y-dy);
          path.quadraticCurveTo(x,y+.93*dy,x-len,y);
        }
      }
    }
  };
  scatter(data.sands,'sand',17);scatter(data.oases,'field',33);scatter(data.wetlands,'reeds',84);
  return (['sand','bank','field','reeds','water'] as const).map(key=>({path:shape[key],pen:strokes[key]}));
}
let paths:ReturnType<typeof landscape>|undefined;
export function drawTerrain(k:CanvasRenderingContext2D,scale:number,zoom:number,alpha:number){
  if(alpha<.01)return;
  paths??=drawings.flatMap(landscape);
  k.save();
  k.lineCap='round';k.lineJoin='round';k.globalAlpha=alpha;
  for(const {path,pen:[stroke,size,fill]} of paths){
    if(fill){k.fillStyle=fill;k.fill(path);}
    k.lineWidth=size*Math.pow(zoom/4,.2)*Math.min(1,.48+.65*scale/zoom)/scale;
    k.strokeStyle=stroke;k.stroke(path);
  }
  k.restore();
}
