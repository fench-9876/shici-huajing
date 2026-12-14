/* 只使用故事资料明记的行迹与生平表中有地点的阶段。绝不按星位年份推测下落。 */
import { PATHS, type Path, type Stop } from '../data/story-anshi';
import { POEMS } from '../data/poems';
import { cn, loadMeta } from '../stars/data';
import { proj } from './geo';
import { type Atlas, esc, short } from './atlas';
import type { XY } from './cities';
import type { Overlay } from './render';

export const TRAIL_NAMES=['杜甫','李白','白居易','苏轼','陆游','王维','高适','岑参','王昌龄','颜真卿','严武','贾至'];
const CHAPTERS:Record<string,string>={
  '白居易':'朱金城《白居易年谱》','苏轼':'孔凡礼《苏轼年谱》','陆游':'于北山《陆游年谱》',
};
const alias:Record<string,string>={'山阴':'越州','苏州':'姑苏','南郑':'汉中','临安':'杭州','严州':'建德','岳州':'岳阳楼','江夏':'黄鹤楼'};
export async function paths(atlas:Atlas){
  const result=new Map<string,Path>(PATHS.map(path=>[path.who,path]));
  const {lives}=await loadMeta();
  for(const [who,src] of Object.entries(CHAPTERS)){
    const life=lives[who]; if(!life)continue;
    const stops:Stop[]=[];
    life.st.forEach(([start, ,where,sub],i)=>{
      const p=atlas.places.find(p=>p.ll && p.name===(alias[where]||where));
      if(!p?.ll)return;
      const [lon,lat]=p.ll;
      stops.push({y:Math.floor(start),lat,lon,place:where,text:life.notes[i]||sub||where,src});
    });
    if(stops.length) result.set(who,{who,stops,note:'生平选段，年份取各阶段之始。'});
  }
  return result;
}
export function makeTrail(host:HTMLElement,path:Path,atlas:Atlas,opts:{
  look(center:XY,z:number):void; close():void; page(id:string):void; place(id:string):void;
  star(name:string):void; change():void; start?:string;
}){
  const root=document.createElement('div');root.className='mt-path';
  const sheet=document.createElement('div');sheet.className='mt-sheet mp-paper'; root.appendChild(sheet);
  const {stops,who}=path;
  const label=(s:Stop)=>s.place.split('（')[0].split(/ — |、/).pop()!.replace(/一带|军中/,'');
  const points=stops.map(s=>proj(s.lon,s.lat));
  const marks=stops.map((s,i)=>{
    const b=document.createElement('button');b.className='mt-stop';b.title=s.place;
    b.innerHTML=`<i></i><span>${esc(short(label(s),6))}</span>`;
    b.onclick=()=>go(i);root.appendChild(b);return b;
  });
  host.appendChild(root);
  let pos=0;
  function go(i:number){
    pos=i;const s=stops[i];
    const site=atlas.places.find(p=>p.ll&&p.name===(alias[label(s)]||label(s))) ??
      atlas.places.find(p=>p.ll&&Math.hypot(p.ll[0]-s.lon,p.ll[1]-s.lat)<.045);
    const poem=s.poem&&POEMS[s.poem];
    sheet.innerHTML=`<button class="mc-x" aria-label="收起行迹">×</button>
      <div class="mt-head"><button data-star>${who}</button>　${i+1} / ${stops.length}　${cn(s.y)}年　<b>${esc(s.place.split('（')[0])}</b></div>
      <p title="${esc(s.src)}">${esc(s.text)}</p>
      <div class="mt-ctrl"><button data-prev ${!i?'disabled':''}>‹ 上一程</button>
        ${poem?`<button data-page>《${esc(short(poem.title,12))}》</button>`:''}
        ${site?`<button data-site>${site.name}题咏</button>`:''}
        <button data-source aria-label="查看依据" aria-expanded="false">据</button><button data-next ${i===stops.length-1?'disabled':''}>下一程 ›</button></div>
      <div hidden class="mt-source">${esc(s.src)}　${esc(path.note||'')}　连线仅示先后，地点取大致方位。</div>`;
    sheet.querySelector('.mc-x')!.addEventListener('click',opts.close);
    sheet.querySelector('[data-star]')!.addEventListener('click',()=>opts.star(who));
    sheet.querySelector('[data-prev]')!.addEventListener('click',()=>go(i-1));
    sheet.querySelector('[data-next]')!.addEventListener('click',()=>go(i+1));
    sheet.querySelector('[data-page]')?.addEventListener('click',()=>opts.page(s.poem!));
    sheet.querySelector('[data-site]')?.addEventListener('click',()=>opts.place(site!.id));
    const source=sheet.querySelector('[data-source]')!;
    source.addEventListener('click',()=>{
      const b=sheet.querySelector<HTMLElement>('.mt-source')!; b.hidden=!b.hidden;
      source.setAttribute('aria-expanded',String(!b.hidden));
      source.setAttribute('aria-label',b.hidden?'查看依据':'收起依据');
      opts.change();
    });
    const [x,y]=points[i], other=[points[i-1],points[i+1]].filter(Boolean);
    const z=Math.max(.8,Math.min(8,...other.map(([tx,ty])=>Math.min(590/(Math.abs(tx-x)+1),214/(Math.abs(ty-y)+1)))));
    opts.look([x,y+116/z],z);
  }
  function draw(ov:Overlay,project:(x:number,y:number)=>XY,phoneWidth:number){
    const loc=points.map(([x,y])=>project(x,y));
    const visible:XY[]=[];
    const limit=phoneWidth?sheet.offsetTop-17:0;
    const captions:[number,number,number][]=[];
    const order=marks.map((_,i)=>i).sort((a,b)=>Math.abs(a-pos)-Math.abs(b-pos));
    for(const i of order){
      const [x,y]=loc[i], b=marks[i];
      if(phoneWidth){
        // 先排当前一程。右侧放不下就向左排，避开题头、行迹笺和已经排好的地名。
        const width=(b.textContent?.length||0)*(i===pos?23:19)+20;
        const west=x+width>phoneWidth-6;
        const l=x-(west?width:11),r=x+(west?11:width);
        b.hidden=l<4||r>phoneWidth-4||y<145||y>limit||captions.some(([a,b,t])=>r>a&&l<b&&Math.abs(y-t)<32);
        if(!b.hidden)captions.push([l,r,y]);
        b.classList.toggle('west',west);
      }else b.hidden=visible.some(([a,b])=>Math.abs(a-x)<94&&Math.abs(b-y)<32);
      if(b.hidden)continue;
      b.style.transform=`translate(${x}px,${y}px)`;
      b.classList.toggle('here',i===pos);visible.push([x,y]);
    }
    for(let j=1;j<loc.length;j++)if(Math.hypot(loc[j][0]-loc[j-1][0],loc[j][1]-loc[j-1][1])>4)
      ov.lines.push({from:loc[j-1],to:loc[j],a:(j===pos||j===pos+1) ? .92 : .33,curve:.085});
  }
  go(Math.max(0,stops.findIndex(s=>s.poem===opts.start&&!!s.poem)));
  return {draw,remove:()=>root.remove()};
}

