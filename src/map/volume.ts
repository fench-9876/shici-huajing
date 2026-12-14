import type { MapPoem, Place } from '../data/places';
import { esc, num, type Atlas } from './atlas';
import { age, HIGHLIGHTS } from './guide';
import { DISTRICTS } from './districts';
import './volume.css';

/** 首折分给不同地点，每处从已有荐读开始。后面依次轮到每一处，不另抄篇目。 */
export function arrange(p:Place,rows:MapPoem[]){
  if(!p.inner)return rows;
  const groups=new Map<string,MapPoem[]>();
  const start=DISTRICTS.filter(d=>d.city===p.id).flatMap(d=>d.sites);
  for(const id of [...start,...(HIGHLIGHTS[p.id]||[]),p.id])groups.set(id,[]);
  for(const q of rows){
    const id=q.site||p.id;
    if(!groups.has(id))groups.set(id,[]);
    groups.get(id)!.push(q);
  }
  for(const group of groups.values())group.sort((a,b)=>Number(!!b.key)-Number(!!a.key));
  const out:MapPoem[]=[];
  for(let i=0;out.length<rows.length;i++)for(const group of groups.values())if(group[i])out.push(group[i]);
  return out;
}

export const byEra=(rows:MapPoem[],era:string)=>era?
  [...rows.filter(q=>age(q)===era),...rows.filter(q=>age(q)!==era)]:rows;

// 列高不足则把整题均分到相邻几列。按钮本身始终横排，避免 WebKit 裁掉竖排按钮里的笔画。
export function splitColumns(s:string,limit:number){
  const a=Array.from(s);
  const cap=Math.ceil(a.length/Math.ceil(a.length/limit));
  const out:string[]=[];
  for(let i=0;i<a.length;i+=cap)out.push(a.slice(i,i+cap).join(''));
  return out;
}
// 让字形始终按横排字度量，逐字居中成列。按码点切分，保留扩展区汉字和题内空格。
export function glyphs(s:string){
  return Array.from(s,c=>'<span class="mv-char">'+esc(c)+'</span>').join('');
}

// 地名按原文匹配一次，不在已生成的标记上替换。一个地名保留一个完整的点击目标。
export function linkedGlyphs(text:string,links:MapPoem['hl']){
  const words=(links||[]).filter(h=>h.w).sort((a,b)=>b.w.length-a.w.length);
  if(!words.length)return glyphs(text);
  let html='',start=0;
  for(let i=0;i<text.length;){
    const link=words.find(h=>text.startsWith(h.w,i));
    if(!link){i++;continue;}
    html+=glyphs(text.slice(start,i))+'<button class="hl" data-to="'+esc(link.to)+'" aria-label="'+esc(link.w)+
      '" title="在图上看'+esc(link.w)+'">'+glyphs(link.w)+'</button>';
    i+=link.w.length;start=i;
  }
  return html+glyphs(text.slice(start));
}
export function columns(s:string,limit:number){
  return splitColumns(s,limit).map(col=>'<span class="mv-col">'+glyphs(col)+'</span>').join('');
}
export function leaf(q:MapPoem,atlas:Atlas,city?:Place,pair=false){
  const site=city?(q.site===city.id?'泛咏':atlas.byId.get(q.site!)?.name):'';
  const line=q.quote||q.l||'';
  const who=(q.era?q.era+' · ':'')+q.a;
  return '<button class="mr-line" '+(pair?'data-pick="'+q.key+'"':'data-work="'+q.work+'"')+
    ' aria-label="'+esc([site,who,q.t,line].filter(Boolean).join('，'))+'">'+
    (site?'<em>'+esc(site)+'</em>':'')+
    '<span class="mv-group"><span class="mv-title">'+columns(q.t,10)+'</span>'+
    '<span class="mv-verse">'+columns(line,8)+'</span></span>'+
    '<span class="mv-who">'+esc(who)+'</span></button>';
}
// 所有分页共用同一方向。按钮、焦点和页序从左到右，诗句内部的列序由排版决定。
export const pager=()=>'<nav class="mv-pager" aria-label="翻页"><button data-prev aria-label="上一页">‹</button>'+
  '<span aria-live="polite"></span><button data-next aria-label="下一页">›</button></nav>';
export function setPager(root:HTMLElement,current:number,total:number){
  const nav=root.querySelector<HTMLElement>('.mv-pager')!;
  const prev=nav.querySelector<HTMLButtonElement>('[data-prev]')!;
  const next=nav.querySelector<HTMLButtonElement>('[data-next]')!;
  const first=current===0,last=current+1>=total;
  // 首尾按钮禁用前先把焦点留在阅读器内，反向按键仍可翻页。
  if((first&&document.activeElement===prev)||(last&&document.activeElement===next))root.focus({preventScroll:true});
  prev.disabled=first;
  next.disabled=last;
  nav.hidden=total<=1;
  nav.querySelector('span')!.textContent=num(current+1)+' / '+num(total);
}
export interface Page {
  turn(step:number):void; resize():void; dispose():void;
}
/** 笺、画共用翻页动作。一次只排完整一折，记住的是第一篇，换屏后按篇定位。 */
export function pages(root:HTMLElement,turn:(step:number)=>void,resize:()=>void):Page{
  const c=new AbortController(),signal=c.signal;
  let start:number|undefined,top=0,last=0,travel=0,block=0;
  // WebKit 点击按钮时焦点可能仍在卷页，浮层展开时统一暂停底层翻页。
  const separate=(e:Event)=>(e.target as HTMLElement).closest('input')||
    root.querySelector('.ms-src:not([hidden]),.ma-near div:not([hidden])');
  root.addEventListener('wheel',e=>{
    if(separate(e)){e.stopPropagation();return;}
    const scroll=(e.target as HTMLElement).closest('.mv-leaves');
    if(Math.abs(e.deltaY)>=Math.abs(e.deltaX)&&
       (root.scrollHeight>root.clientHeight+2||scroll&&scroll.scrollHeight>scroll.clientHeight+2)){
      e.stopPropagation();return; // 短屏先让卷内文字能上下滚动，横滚仍可换页。
    }
    e.preventDefault();e.stopPropagation();
    const dt=performance.now();
    if(dt-last>150)travel=0;
    last=dt;
    if(dt<block)return;
    travel+=(Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY)*(e.deltaMode?24:1);
    if(Math.abs(travel)>=36){turn(Math.sign(travel));travel=0;block=dt+360;}
  },{passive:false,signal});
  root.addEventListener('touchstart',e=>{
    start=!separate(e)&&e.touches.length===1?e.touches[0].clientX:undefined;
    top=e.touches[0]?.clientY;
  },{signal,passive:true});
  root.addEventListener('touchend',e=>{
    if(start==null)return;
    // 手指向左划，右侧的下一页进入视野。
    const dx=start-e.changedTouches[0].clientX,dy=e.changedTouches[0].clientY-top;
    start=undefined;
    if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.4)turn(Math.sign(dx));
  },{signal,passive:true});
  root.addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||separate(e))return;
    const s=({ArrowLeft:-1,ArrowRight:1,PageUp:-1,PageDown:1} as Record<string,number>)[e.key];
    if(s){e.preventDefault();e.stopPropagation();turn(s);}
  },{signal});
  window.addEventListener('resize',resize,{signal});
  return {turn,resize,dispose(){c.abort();}};
}

export function mountVolume(root:HTMLElement,rows:MapPoem[],initial:number,render:(q:MapPoem)=>string,remember:(first:number)=>void){
  const box=root.querySelector<HTMLElement>('.mv-leaves')!;
  let first=initial,capacity=0,count=0;
  function show(i:number){
    first=Math.min(Math.max(count-1,0),Math.max(0,i))*capacity;
    remember(first);
    const focused=box.contains(document.activeElement);
    const batch=rows.slice(first,first+capacity);
    box.innerHTML=batch.map(render).join('')||'<span class="mr-empty">卷中未寻到</span>';
    box.style.setProperty('--leaves',String(Math.max(1,batch.length)));
    box.scrollTop=0;
    setPager(root,first/capacity,count);
    if(focused)box.querySelector('button')?.focus({preventScroll:true});
  }
  const size=()=>{
    if(!box.clientWidth)return;
    const narrow=getComputedStyle(box).flexDirection==='column';
    capacity=narrow?(window.innerHeight<640?2:3):Math.min(6,Math.max(1,Math.floor(box.clientWidth/142)));
    count=Math.ceil(rows.length/capacity);
    show(Math.floor(first/capacity));
  };
  size();
  return pages(root,step=>{
    const next=first/capacity+step;
    if(next>=0&&next<count)show(next);
  },size);
}
