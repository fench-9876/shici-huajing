import type { MapPoem } from '../data/places';
import { esc } from './atlas';
import type { Painting, Photograph } from './guide';
import { photograph } from './photograph';
import { imageView } from './imageView';
import { portrait } from '../ui/portrait';
import { markFailed, mediaURL as url } from './media';
import { columns, linkedGlyphs, pager, pages, setPager, splitColumns } from './volume';
import './painting.css';


/** 只管理画布与前景的生命周期。篇目、翻页、读诗与返回均留给同一个地点阅读器。 */
export function createPainting(art:Painting,photo:Photograph|undefined,layer:HTMLElement,back:()=>void,reflow:()=>void){
  const viewer=document.createElement('dialog');
  viewer.className='mp-album';
  viewer.setAttribute('aria-label',layer.getAttribute('aria-label')!);
  viewer.innerHTML='<div class="ma-frame"><img class="ma-picture" alt="'+esc(art.alt)+'" draggable="false" decoding="async"></div>';
  const frame=viewer.querySelector<HTMLElement>('.ma-frame')!;
  const image=viewer.querySelector('img')!;
  viewer.style.setProperty('--aspect',String(art.width/art.height));
  const now=photograph(frame,layer,photo);
  viewer.dataset.art=art.id;
  viewer.dataset.slot=art.slot[0];
  if(art.inscription){
    const {mid,top,width,height}=art.inscription;
    viewer.style.setProperty('--sky-mid',mid+'%');
    viewer.style.setProperty('--sky-y',top+'%');
    viewer.style.setProperty('--sky-w',width+'%');
    viewer.style.setProperty('--sky-h',height+'%');
  }
  viewer.classList.toggle('ma-light',art.slot[1]==='l');
  document.body.appendChild(viewer);
  let fallback=false,disposed=false,idle=0;
  const wake=()=>{
    clearTimeout(idle);
    viewer.classList.remove('ma-idle');
    if(viewer.open&&matchMedia('(hover:hover) and (pointer:fine)').matches)
      idle=window.setTimeout(()=>viewer.classList.add('ma-idle'),3200);
  };
  viewer.addEventListener('pointermove',wake);
  viewer.addEventListener('keydown',wake);
  viewer.addEventListener('click',wake);
  const load=()=>{
    fallback=false;
    viewer.classList.remove('ma-failed');
    image.sizes='(max-aspect-ratio: '+art.width+'/'+art.height+') 100vw, '+100*art.width/art.height+'vh';
    image.srcset=url(art.preview)+' '+art.thumbWidth+'w, '+url(art.screen)+' '+art.width+'w';
    image.src=url(art.preview);
  };
  image.onload=()=>{
    if(!viewer.open)return;
    viewer.classList.add('ma-ready');viewer.classList.remove('ma-failed');
  };
  image.onerror=()=>{
    if(disposed||!viewer.open)return;
    if(!fallback){
      fallback=true;
      markFailed(art.preview);markFailed(art.screen);
      image.removeAttribute('src');image.removeAttribute('srcset');
      image.src=url(art.original);return;
    }
    markFailed(art.original);
    viewer.classList.add('ma-failed');viewer.classList.remove('ma-ready');
  };
  // 净画时移走整层，包括所有竖排字、投影和遮罩。保留原节点，复原时页码和焦点不丢。
  let former:HTMLElement|null=null;
  let detail:ReturnType<typeof imageView>|undefined;
  function stopDetail(){
    detail?.dispose();detail=undefined;
  }
  function quiet(on:boolean){
    if(on&&!viewer.classList.contains('ma-ready'))return;
    viewer.classList.toggle('ma-quiet',on);
    if(on){
      former=document.activeElement as HTMLElement;
      layer.remove();viewer.focus({preventScroll:true});
      if(portrait())image.sizes=art.width+'px';
      detail=imageView(frame,image,()=>quiet(false));
    }else{
      stopDetail();
      frame.appendChild(layer);
      reflow(); // 净画期间可能转屏，或正文刚载入。
      (former?.isConnected?former:layer).focus({preventScroll:true});
      former=null;
    }
  }
  const resume=()=>{
    if(disposed||viewer.open)return;
    layer.hidden=false;frame.appendChild(layer);
    viewer.classList.remove('ma-quiet');
    viewer.showModal();layer.focus({preventScroll:true});load();wake();
  };
  const suspend=()=>{
    if(!viewer.open)return;
    now.close(false);stopDetail();former=null;
    clearTimeout(idle);viewer.close();viewer.classList.remove('ma-ready','ma-quiet','ma-idle');
    image.removeAttribute('src');image.removeAttribute('srcset');
  };
  viewer.oncancel=e=>{
    e.preventDefault();
    if(now.open)now.close();
    else if(viewer.classList.contains('ma-quiet'))quiet(false);
    else back();
  };
  viewer.onclick=e=>{
    const el=e.target as HTMLElement;
    if(detail){if(!portrait())quiet(false);}
    else if(el.closest('[data-now]'))now.show();
    else if(el.closest('[data-quiet],.ma-peek'))quiet(true);
    else if(el.closest('[data-retry-art]'))load();
  };
  viewer.onkeydown=e=>{
    if(detail&&e.target===viewer&&(e.key==='Enter'||e.key===' ')){e.preventDefault();quiet(false);}
  };
  resume();
  return {resume,suspend,get open(){return viewer.open;},close(){
    disposed=true;suspend();viewer.remove();layer.remove();
  }};
}

export const artNav=(art:Painting,label:string,photo?:Photograph,shelf=false)=>'<div class="ma-top"><button data-back>‹ '+esc(label)+'</button>'+
  (shelf?'<button data-shelf>‹ 百景</button>':'')+
  '<div class="ma-utility"><button data-retry-art>重新载画</button>'+
  (photo?'<button data-now>今景</button>':'')+'<button data-quiet>净画</button>'+
  '<a download="'+esc(art.title)+'.png" href="'+url(art.original)+'">存画</a></div></div>'+
  '<button class="ma-peek" aria-label="查看大图"></button>';

export function inscription(q:MapPoem){
  return '<div class="ma-sky"><div class="ma-credit">'+
    '<span class="ma-title">'+columns(q.t,9)+'</span><div class="ma-byline">'+
    (q.era?'<small>'+esc(q.era)+'</small>':'')+
    '<button data-person="'+esc(q.a)+'" title="在星空中看'+esc(q.a)+'"><span>'+esc(q.a)+'</span></button>'+
    '</div></div><div class="ma-lines"></div></div><div class="ma-pages">'+pager()+'</div>';
}

/** 正文按句排入画稿指定的留白；长篇在句间翻页，长句只在必要时折列。 */
export function inscribe(root:HTMLElement,q:MapPoem,text:string){
  const sky=root.querySelector<HTMLElement>('.ma-sky')!;
  const credit=sky.querySelector<HTMLElement>('.ma-credit')!;
  const title=credit.querySelector<HTMLElement>('.ma-title')!;
  const area=sky.querySelector<HTMLElement>('.ma-lines')!;
  const lines=text.split(/[\n，。、？！；：,.;:!?]+/).map(s=>s.trim()).filter(Boolean);
  let start=0,cap=1,parts:string[]=[];
  const show=(from:number)=>{
    start=Math.max(0,Math.min(from,Math.max(0,Math.ceil(parts.length/cap)-1)*cap));
    const batch=parts.slice(start,start+cap);
    if(area.contains(document.activeElement))root.focus({preventScroll:true});
    area.innerHTML=batch.map((s,i)=>
      '<div class="ma-line" style="--delay:'+i*180+'ms"><span class="mv-col">'+
      linkedGlyphs(s,q.hl)+'</span></div>'
    ).join('');
    setPager(root,Math.floor(start/cap),Math.ceil(parts.length/cap));
    if(portrait()){
      const free=sky.clientHeight-Math.max(credit.offsetHeight,area.offsetHeight);
      sky.style.setProperty('--ink-offset',Math.max(0,Math.floor(free/2))+'px');
    }
  };
  const size=()=>{
    const {clientWidth:width,clientHeight:h}=sky;
    if(!width||!h)return;
    // 先在右侧为题名和完整署名留位。长题均分到相邻列，正文只取余下的宽度。
    const heading=Math.max(15,Math.min(28,h/11,width/17));
    const titleLength=Array.from(q.t).length||1;
    const minHeading=Math.max(14,heading*.78);
    const cols=Math.ceil(titleLength*1.13*minHeading/Math.max(1,h-3));
    const rows=Math.ceil(titleLength/cols);
    title.innerHTML=columns(q.t,rows);
    credit.style.fontSize=Math.min(heading,(h-3)/(rows*1.13))+'px';
    const w=Math.max(1,width-credit.offsetWidth);
    const longest=Math.max(...lines.map(l=>Array.from(l).length),1);
    const max=Math.max(7,Math.floor(h/23)); // 七言在小横屏也保持一句一列
    const letters=Math.min(Math.max(5,longest),max,11);
    const font=Math.min(47,h/(letters*1.09+.14),w/6.5);
    area.style.setProperty('--brush',font+'px');
    parts=lines.flatMap(s=>splitColumns(s,letters));
    cap=Math.max(1,Math.min(8,Math.floor(w/(font*1.52))));
    if(parts.length>cap)cap=Math.ceil(parts.length/Math.ceil(parts.length/cap));
    show(Math.floor(start/cap)*cap);
  };
  size();
  return pages(root,step=>{
    const next=start+cap*step;
    if(next>=0&&next<parts.length)show(next);
  },size);
}
