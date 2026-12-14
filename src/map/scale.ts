import type { Place } from '../data/places';
import { CITY_IDS, type XY } from './cities';
import { CITY_FRAME, CITY_Z, cityCenter, cityToWorld, proj } from './geo';
import { DISTRICTS, type District } from './districts';

export const MIN_Z=.72;
export interface ViewChange {
  drag?:boolean;
  anchor?:XY;
  fromZ?:number;
}
const range=(n:number,min:number,max:number)=>Math.min(max,Math.max(min,n));
// 城图显影与视野收紧共用同一个过渡，退回区域图时完全释放。
export function cityPresence(z:number){
  const t=range((z-30)/(55-30),0,1);
  return t*t*(3-2*t);
}
const centers=CITY_IDS.map(id=>({id,point:cityCenter(id)}));
const local=({point}:typeof centers[number],w:XY):XY=>[CITY_FRAME.w/2+(w[0]-point[0])*CITY_Z,CITY_FRAME.h/2+(w[1]-point[1])*CITY_Z];
const TOWN_RADIUS=10;
function nearTown(w:XY,radius=TOWN_RADIUS){
  let result:typeof centers[number]|undefined;
  for(const c of centers){
    const d=Math.hypot(w[0]-c.point[0],w[1]-c.point[1]);
    if(d<radius){result=c;radius=d;}
  }
  return result;
}
export const cityAt=(w:XY)=>nearTown(w)?.id;

// 手势可能从屏边的城名进入。城图淡入时扩大识别范围，让地印和底图同时出现。
function viewTown(w:XY,z:number,width:number,height:number,f:number){
  const phase=cityPresence(z);
  if(!phase)return;
  const half=(1-phase)/(2*z*f);
  return nearTown(w,TOWN_RADIUS+Math.hypot(width,height)*half);
}

// 以屏幕像素计算剩余行程。最后一小段逐渐减速，反向拖动不必先抵消越界距离。
// 在缓冲段内按剩余距离的平方根减速，快慢拖动和不同事件频率下的落点一致。
function moveAxis(from:number,to:number,lo:number,hi:number,span:number,s:number,drag:boolean){
  if((hi-lo)*s<.02)return (lo+hi)/2;
  if(!drag||from<lo||from>hi||from===to)return range(to,lo,hi);
  const direction=Math.sign(to-from);
  // 直接减去同一边界，避免城心大坐标的舍入误差使剩余行程变负。
  const remaining=(direction>0?hi-from:from-lo)*s;
  const zone=Math.min(36,span*.05,(hi-lo)*s*.2);
  const travel=Math.abs(to-from)*s-Math.max(0,remaining-zone);
  if(travel<=0)return to;
  const left=Math.max(0,Math.sqrt(Math.min(remaining,zone))-travel/(2*Math.sqrt(zone)))**2;
  return (direction>0?hi:lo)-direction*(left<.25?0:left)/s;
}

const nearby=(d:District,[x,y]:XY,pad=0)=>{
  const [l,t,r,b]=d.bounds;
  return l-pad<=x&&x<=r+pad&&t-pad<=y&&y<=b+pad;
};
export function districtAt(city:string,point:XY,pad=0){
  const c=centers.find(c=>c.id===city);
  return c&&DISTRICTS.find(d=>d.city===city&&nearby(d,local(c,point),pad));
}
export function districtView(d:District,width:number,height:number,f:number) {
  const [l,t,r,b]=d.bounds;
  const q=Math.min(width*.9/(r-l),height*.84/(b-t));
  return {center:cityToWorld((l+r)/2,(t+b)/2,d.city),z:range(q*CITY_Z/f,255,480)};
}

// 整城共用一个可浏览范围，包含所有地印和精绘区。最外一处之外留一点余白。
// 使用固定城图坐标，继续放大时不会把视野反向推回；以后增补地名会自动扩展。
function contentRange(id:string,places:Place[]){
  const points:XY[]=places.filter(p=>p.parent===id&&p.xy).map(p=>p.xy!);
  for(const area of DISTRICTS)if(area.city===id){
    const [l,t,r,b]=area.bounds;
    points.push([l,t],[r,b]);
  }
  const axis=(i:0|1,length:number):XY=>{
    if(!points.length)return [-Infinity,Infinity];
    const values=points.map(p=>p[i]-length/2);
    const margin=length*.04;
    return [(Math.min(0,...values)-margin)/CITY_Z,(Math.max(0,...values)+margin)/CITY_Z];
  };
  return [axis(0,CITY_FRAME.w),axis(1,CITY_FRAME.h)];
}

// 在指向的地点决定可用尺度。没有城图时按周围地点的间距停住，不能把另一座城吸过来。
export function scalePolicy(places:Place[]){
  const coverage=new Map(CITY_IDS.map(id=>[id,contentRange(id,places)]));
  const refs=places.filter(p=>p.ll&&p.until!==2).map(p=>proj(...p.ll!));
  function limit(at:XY,width:number,height:number,f:number) {
    const town=nearTown(at);
    if(town){
      const [x,y]=local(town,at);
      const d=districtAt(town.id,at,22);
      if(d)return width<791?620:515;
      return x>=-32&&x<=CITY_FRAME.w+32&&y>=-30&&y<=CITY_FRAME.h+30 ? 215: CITY_Z;
    }
    // 忽略紧贴焦点、仍会叠印的近邻。给两处可分辨的地名和周边留白预留空间。
    let first=Infinity,second=Infinity;
    for(const [x,y] of refs){
      const dx=Math.abs(x-at[0]),dy=Math.abs(y-at[1]);
      if(dx+dy<4)continue;
      const d=Math.max(dx*f/width,dy*f/height);
      if(d<first){second=first;first=d;}else if(d<second)second=d;
    }
    return range(.38/second,4.8,21);
  }
  function cap(at:XY,requested:number,previous:number,width:number,height:number,f:number,center:XY){
    const inCity=viewTown(center,previous,width,height,f);
    // 将指针移到本图边缘时只止进，不突然反向缩小。
    return range(requested,MIN_Z,Math.max(previous,inCity?CITY_Z:0,limit(at,width,height,f)));
  }
  // 细部只决定可放大的尺度。整城是连续画幅，按两个轴分别扣去半屏。
  // 缩放从屏幕边缘的城名进入时，镜头中心可能还在城外，保留手势指向的城。
  function bound(center:XY,previous:XY,z:number,width:number,height:number,f:number,
                 {drag=false,anchor=previous,fromZ=z}:ViewChange={}):XY{
    const phase=cityPresence(z);
    if(!phase)return center;
    const town=viewTown(previous,fromZ,width,height,f)||nearTown(anchor);
    if(!town)return center;
    const s=f*z,prior=cityPresence(fromZ);
    const limits=coverage.get(town.id)!;
    const axis=(i:0|1,frame:number,span:number)=>{
      const half=span/(2*s),mid=town.point[i];
      const extent=Math.max(0,frame/(2*CITY_Z)-half);
      const slack=(1-phase)*(TOWN_RADIUS/Math.SQRT2+half);
      let to=center[i];
      if(phase<1&&phase!==prior){
        // 只施加本帧新增的居中比例，不按帧重复吸附。缩出城时逐步还给指针。
        const keep=phase>prior?(1-phase)/(1-prior):1;
        to=mid+(previous[i]-mid)*keep+(to-previous[i])*(1-phase);
      }
      const [start,end]=limits[i];
      const lo=mid+Math.max(-extent,start)-slack,hi=mid+Math.min(extent,end)+slack;
      return moveAxis(previous[i],to,lo,hi,span,s,drag);
    };
    return [axis(0,CITY_FRAME.w,width),axis(1,CITY_FRAME.h,height)];
  }
  return {cap,limit,bound,viewTown};
}
