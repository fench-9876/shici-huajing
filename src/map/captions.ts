// 城图缩在小屏里时，先给选择最少的地印排字。只移动地名，印和地图都留在原处。
type Box=[number,number,number,number];
interface Mark {
  x:number; y:number; size:number;
  p:{name:string};
  near:{nw:number;nh:number};
}
interface Position {dx:number;dy:number;vertical:boolean;box:Box}
const crosses=(a:Box,b:Box)=>a[0]<b[2]&&a[2]>b[0]&&a[1]<b[3]&&a[3]>b[1];

export function compactCaptions<T extends Mark>(marks:T[],reserved:Box[],width:number,height:number){
  const result=new Map<T,Position>();
  const options=marks.map(mark=>{
    const {x,y,size,near:{nw,nh}}=mark;
    const pad=size/2+4,choices:Position[]=[];
    const tryAt=(dx:number,dy:number,vertical=false)=>{
      const w=vertical?15:nw,h=vertical?Array.from(mark.p.name).length*15:nh;
      const box:Box=[x+dx-1,y+dy-1,x+dx+w+1,y+dy+h+1];
      if(box[0]<4||box[1]<4||box[2]>width-4||box[3]>height-4||reserved.some(r=>crosses(box,r)))return;
      choices.push({dx,dy,vertical,box});
    };
    for(const dx of [pad,-nw-pad])tryAt(dx,-nh/2);
    for(const dy of [pad,-nh-pad])tryAt(-nw/2,dy);
    for(const dx of [pad,-nw-pad])for(const dy of [-nh,0,4,-nh-4])tryAt(dx,dy);
    for(const dy of [pad,-nh-pad])for(const dx of [-nw*.77,-nw*.23,-nw+3,-3])tryAt(dx,dy);
    const h=Array.from(mark.p.name).length*15;
    for(const dx of [pad,-pad-15])for(const dy of [-h/2,-h,0])tryAt(dx,dy,true);
    for(const dy of [pad,-pad-h])for(const dx of [-7.5,-15,0,-11.5,-3.5])tryAt(dx,dy,true);
    return {mark,choices};
  }).sort((a,b)=>a.choices.length-b.choices.length);
  // 限制动画帧内的试排次数。空间仍不足时退回常规避让，保留所有地印。
  const occupied:Box[]=[];
  let budget=180;
  function fit(index:number):boolean{
    if(index===options.length)return true;
    if(--budget<0)return false;
    // 邻近地点选定后重新比较余下的空间，避免把最后一个位置挤掉。
    let next=index,available:Position[]|undefined;
    for(let i=index;i<options.length;i++){
      const candidates=options[i].choices.filter(p=>!occupied.some(box=>crosses(p.box,box)));
      if(!candidates.length)return false;
      if(!available||candidates.length<available.length){next=i;available=candidates;}
    }
    [options[index],options[next]]=[options[next],options[index]];
    const {mark}=options[index];
    for(const p of available!){
      occupied.push(p.box);
      if(fit(index+1)){result.set(mark,p);return true;}
      occupied.pop();
      if(budget<0)break;
    }
    [options[index],options[next]]=[options[next],options[index]];
    return false;
  }
  fit(0);
  return result;
}
