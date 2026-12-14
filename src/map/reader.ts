import { POEMS } from '../data/poems';
import { reviewButton } from '../ui/community';
import type { MapPoem, Place } from '../data/places';
import { loadText, cn } from '../stars/data';
import { esc, num, short, type Atlas } from './atlas';
import { arrange, byEra, glyphs, leaf, linkedGlyphs, mountVolume, pager, type Page } from './volume';
import { artNav, createPainting, inscribe, inscription } from './painting';
import { READINGS, DESCRIPTIONS, age } from './guide';
import { texture } from '../poem/materials';

export interface ReaderOptions {
  place:Place; work?:number; roll?:boolean; encounter?:MapPoem;
  nearby?:Place[];
  backToShelf?():void;
  openPoem(id:string):void; goPerson(name:string):void; goStar(i:number):void;
  city():void; site(id:string,work?:number):void; fan():void; close():void; locate(id:string):void;
  change(q?:MapPoem):void;
  era:string; chooseEra(era:string):void;
  origin?:string;
  tour?(author:string):void; canTour(author:string):boolean;
}
const date=(q:MapPoem)=>q.year!=null?(q.approxYear?'约':'')+cn(q.year)+'年':q.era||'作年不详';
const ranks:Record<string,number>={'先唐':0,'唐':1,'唐五代':1,'宋':2};
function lines(q:MapPoem,text:string){
  return text.split(/[\n，。、？！；：,.;:!?]+/).filter(x=>x.trim()).map(l=>`<div class="ln">${linkedGlyphs(l,q.hl)}</div>`).join('');
}
export function createReader(host:HTMLElement,atlas:Atlas,o:ReaderOptions){
  const p=o.place;
  const all=atlas.collected(p);
  const sorted=arrange(p,o.encounter?[o.encounter,...all.filter(q=>q!==o.encounter)]:all);
  const eras=[...new Set(sorted.map(age))].filter(Boolean).sort((a,b)=>ranks[a]-ranks[b]);
  let era=o.era;
  const guide=READINGS[p.id];
  const startsWithBook=!!(o.roll||p.lv===3||atlas.paintingAt.has(p.id));
  // 诗笺、画面共享卷内位置和返回栈，画作只是相应地点的呈现方式。
  let albumSite='',album:ReturnType<typeof createPainting>|undefined;
  let pagination:Page|undefined;
  const root=document.createElement('section'); root.className='mc';
  root.setAttribute('aria-label',p.name+'诗笺');
  const paper=texture('paper',600,368,{color:'#ebe1c9',age:.36,seed:11,res:1.5});
  root.innerHTML='<canvas class="mc-paper"></canvas><div class="mc-content"></div><button class="mc-x" aria-label="关上">×</button>';
  const canvas=root.querySelector('canvas')!; canvas.width=paper.width; canvas.height=paper.height;
  canvas.getContext('2d')!.drawImage(paper,0,0);
  const box=root.querySelector<HTMLElement>('.mc-content')!;
  host.appendChild(root);
  root.tabIndex=-1;
  let mode='preview', fromRoll=false, seq=0, firstIndex=0, current:MapPoem|undefined;
  function medium(site=''){
    const art=atlas.paintingAt.get(site);
    if((art?site:'')===albumSite)return;
    albumSite=art?site:'';
    if(album){album.close();album=undefined;host.appendChild(root);}
    if(art)album=createPainting(art,atlas.photos[site],root,back,()=>pagination?.resize());
  }
  const navigation=(label:string,shelf=false)=>artNav(atlas.paintingAt.get(albumSite)!,label,atlas.photos[albumSite],shelf);
  function suspend(){if(album)album.suspend();else root.hidden=true;}
  function resume(){
    root.hidden=false;
    if(album)album.resume();
    pagination?.resize();
  }
  const first=o.encounter?sorted:all;
  const label=p.name;
  const dir=()=>box.querySelector<HTMLElement>('.mc-scroll');
  let pairSource:{site:string;work?:MapPoem;roll:boolean}|undefined;
  let inPair=false;
  const author=(q:MapPoem)=>`<button class="au" data-person="${esc(q.a)}" title="在星空中看${esc(q.a)}" aria-label="${esc(q.a)}">${glyphs(q.a)}</button>`;
  const readButton=(q:MapPoem,len=11)=>`<button class="t go" data-work="${q.work}" title="${esc(q.t)}">${glyphs(short(q.key&&q.t.length>9?q.t.split('·')[0]:q.t,len))}</button>`;
  function mount(kind:string,inner:string,q?:MapPoem){
    pagination?.dispose();pagination=undefined;
    seq++; mode=kind;current=q;
    box.classList.remove('ma-receding');
    root.className='mc in mc-'+mode;
    box.innerHTML=(o.origin&&!album?'<div class="mc-origin"><button data-origin>‹ 回读《'+esc(short(o.origin,14))+'》</button></div>':'')+inner;
    root.scrollTop=0;
    const scrollBox=dir();
    if(scrollBox)scrollBox.scrollLeft=0;
    if(album||kind==='roll')root.focus({preventScroll:true});
    o.change(q);
  }
  function preview(){
    medium();
    fromRoll=false;inPair=false;pairSource=undefined;
    const picks=byEra(first,era);
    const note=guide?guide.kind:o.encounter?'偶遇':p.approx?'方位约略':p.inner?'城中多处':p.kind==='city'?'城':'';
    const sample=picks.slice(0,3);
    const heads=sample.map(q=>`<div class="mc-p"><div class="tt">${readButton(q)}${author(q)}</div>
      <div class="fl">${glyphs(q.quote||q.l||'')}</div>
      ${q.role==='遥写'?'<div class="nt">遥写</div>':''}</div>`).join('');
    const description=guide?.description||DESCRIPTIONS[p.id];
    const about=description?'<div class="mc-about">'+esc(description)+'</div>':'';
    mount('preview',`${about}<div class="mc-v mc-scroll"><div class="mc-hd">${glyphs(label)}<small>${note}</small></div>${heads}</div>
      ${o.nearby?.length?`<div class="mc-near">邻近　${o.nearby.slice(0,4).map(x=>`<button data-near="${x.id}">${esc(x.name)}</button>`).join(' · ')}${o.nearby.length>4?' 等':''}</div>`:''}
      <div class="mc-ft">
        <button class="act" data-roll>历代题咏　${num(all.length)}篇 ›</button>
        ${p.inner&&!o.roll?'<button class="act" data-enter>进城 →</button>':''}
        ${o.nearby?.length?'<button class="act" data-fan>散开叠印</button>':''}
      </div>`);
  }
  const siteName=(q:MapPoem)=>atlas.byId.get(q.site!)?.name||'';
  let filter='',general=false;
  const filtered=(query:string)=>byEra(sorted.filter(q=>(!general||q.site===p.id)&&
    [q.t,q.a,q.l,q.quote,siteName(q),q.era].some(w=>w?.includes(query.trim()))),era);
  function shelves(rows:MapPoem[],compare=false){
    pagination?.dispose();
    pagination=mountVolume(root,rows,compare?0:firstIndex,q=>leaf(q,atlas,p.inner&&!compare?p:undefined,compare),
      i=>{if(!compare)firstIndex=i;});
  }
  function paintedRoll(site:Place,rows:MapPoem[],compare=false){
    const section=atlas.paintingAt.get(site.id)!.section;
    const label=compare?'返回':o.origin?'回读':'地图';
    mount(compare?'pair':'roll',navigation(label,!compare&&!!o.backToShelf)+
      '<div class="ma-front"><strong>'+glyphs(site.name)+'</strong><small><i>'+esc(section)+'</i><span>'+
      (compare?'对读':num(rows.length)+'篇')+'</span></small></div>'+
      (!compare&&!o.origin&&o.nearby?.length?'<div class="ma-near"><button data-neighbors aria-expanded="false">邻近</button>'+
        '<div hidden>'+o.nearby.map(n=>'<button data-near="'+n.id+'">'+esc(n.name)+'</button>').join('')+
        '<button data-fan>散开叠印</button></div></div>':'')+
      '<div class="ma-volume"><div class="mv-leaves"></div>'+pager()+'</div>');
    shelves(rows,compare);
  }
  function roll(){
    fromRoll=false;inPair=false;pairSource=undefined;
    medium(p.id);
    const rows=filtered(filter);
    if(album)return paintedRoll(p,rows);
    root.style.setProperty('--book-width',Math.max(400,Math.min(922,all.length*175+90))+'px');
    const eraTools=eras.length>1&&p.inner?'<div class="mr-eras" role="group" aria-label="优先读">'+
      ['',...eras].map(v=>'<button data-era="'+v+'" aria-pressed="'+(v===era)+'">'+(v||'历代')+'</button>').join('')+'</div>':'';
    const group=p.inner?'<div class="mv-tabs"><button data-general aria-pressed="'+general+'">泛咏</button></div>':'';
    const description=guide?.description||DESCRIPTIONS[p.id];
    mount('roll','<div class="mr-head"><b>'+esc(p.name)+'</b><span><i>'+num(rows.length)+'</i>篇</span>'+
      eraTools+group+(all.length>18?'<input type="search" aria-label="卷中寻诗" placeholder="诗题、作者或地名" value="'+esc(filter)+'">':'')+'</div>'+
      (description?'<div class="mc-about">'+esc(description)+'</div>':'')+
      '<div class="mv-leaves"></div><div class="mv-foot">'+(guide?.pair?'<button data-pair="'+p.id+'">对读</button>':'')+
      pager()+'</div>');
    shelves(rows);
    const field=box.querySelector('input');
    if(field)field.oninput=()=>{
      filter=field.value;firstIndex=0;
      const rows=filtered(filter);
      box.querySelector('.mr-head i')!.textContent=num(rows.length);
      shelves(rows);o.change();
    };
  }
  function pair(site:string){
    if(mode!=='pair'&&!inPair)pairSource={site,work:current,roll:fromRoll};
    inPair=true;
    const list=READINGS[site].pair.map(key=>atlas.byKey.get(key)!);
    medium(site); // 从共景另一地点的诗返回时，今景也应归回原卷。
    if(album)return paintedRoll(atlas.byId.get(site)!,list,true);
    const cols=list.map(q=>'<button class="mc-pair-item" data-pick="'+q.key+'">'+
      '<b class="mv-col">'+glyphs(q.quote!)+'</b><small>'+esc(q.era!)+' · '+esc(q.a)+'</small><span>'+esc(short(q.t,10))+'</span></button>').join('');
    mount('pair','<div class="ms-top"><button data-back>‹ 返回</button><span>'+esc(atlas.byId.get(site)!.name)+' · 对读</span></div>'+
      '<div class="mc-pair-list mc-scroll">'+cols+'</div>');
  }
  async function read(q:MapPoem){
    if(mode==='roll')fromRoll=true;
    const page=q.id?POEMS[q.id]:undefined;
    const at=atlas.byId.get(q.site!)||p;
    medium(at.id);
    const series=inPair?READINGS[pairSource!.site].pair:filtered(fromRoll?filter:'');
    const pairLink=READINGS[at.id]&&!inPair?'<button data-pair="'+at.id+'">对读</button>':'';
    const context=(q.role==='题中有地'?'据题名归入此处，同名地待核，未定写作地点。':q.role==='遥写'?'诗人身在别处。':'')+
      (q.id==='wenguanjun'?'归途为诗中设想。':'')+(q.note||'')+(at.note&&!at.inner?' '+at.note:'');
    const site=at!==p?` · <button data-site title="去此地">${esc(at.name)} ↗</button>`:'';
    const targets=(q.hl||[]).map(h=>`<button class="ms-target" data-to="${h.to}">${esc(h.w)}</button>`).join('');
    const painted=!!album;
    if(painted){
      const relic=READINGS[at.id]?.page;
      const to=inPair?'对读':p.name;
      mount('read',navigation(to)+inscription(q)+
        '<div class="ma-actions">'+pairLink+(relic?'<button data-relic="'+relic+'">诗碑</button>':
          page?'<button data-page>诗页</button>':'')+
        '<button data-info aria-expanded="false">出处</button><button data-sky>星空</button>'+
        (o.canTour(q.a)?'<button data-walk>随他行</button>':'')+
        '<div class="ms-src" hidden></div></div>',q);
    }else mount('read',`<div class="ms-top"><button data-back>‹ ${inPair?'对读':fromRoll?'回到卷中':p.name}</button><span>${date(q)}　${q.role||''}${site}</span></div>
      <div class="mc-v mc-scroll" tabindex="0"><div class="mc-hd">${glyphs(q.t)}${author(q)}</div><div class="mc-p ms-lines">展卷中…</div></div>
      ${targets?`<div class="ms-links">${q.id==='wenguanjun'?'诗中归途':'句中地名'}　${targets}</div>`:''}
      ${pairLink?'<div class="mc-actions">'+pairLink+'</div>':''}
      <div class="ms-src" hidden></div>
      <div class="mc-ft"><button data-info aria-expanded="false">出处</button>${page?'<button class="act" data-page>'+(page.stele?'看诗碑':'展开诗页')+'</button>':''}
      <button data-sky>看星空</button>${o.canTour(q.a)?'<button data-walk>随他行</button>':''}
      ${all.length>1?'<button data-roll>全卷</button>':''}${series.length>1?'<button data-another>下一篇 ›</button>':''}</div>`,q);
    const key=seq;
    let text='',src='';
    try{
      if(page&&!page.src.includes('节选')&&q.id!=='beizheng'){text=page.lines.join('\n');src=page.src;}
      else if(q.full){text=q.full.join('\n');src='通行读本';}
      else if(q.reading){text=q.reading;src=q.src;}
      else {
        [text,src]=await loadText(q.work!,atlas.shard);
        src=(src||q.src)+'　整理本，未经逐字校对。';
      }
    }catch{
      if(key===seq)box.querySelector(painted?'.ma-lines':'.ms-lines')!.innerHTML='<button data-retry>正文未载入，重试</button>';
      return;
    }
    if(key!==seq)return;
    box.querySelector('.ms-src')!.textContent=[READINGS[at.id]?.description,date(q),q.role,src,context].filter(Boolean).join('　');
    box.querySelector('.ms-src')!.append(reviewButton({
      title:q.t, author:q.a, source:src, route:'#/map/'+at.id+'/'+q.work
    }));
    if(painted){pagination=inscribe(root,q,text);return;}
    box.querySelector('.ms-lines')!.innerHTML=lines(q,text);
    const sc=dir()!; sc.scrollLeft=0;
    if(sc.scrollWidth>sc.clientWidth+4)box.querySelector('.ms-top')!.insertAdjacentHTML('beforeend','<small>向左卷读</small>');
    o.change(q);
  }
  async function select(q:MapPoem){
    if(album&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
      if(box.classList.contains('ma-receding'))return;
      const token=++seq;
      box.classList.add('ma-receding');
      await new Promise(resolve=>setTimeout(resolve,390));
      if(seq!==token)return;
    }
    void read(q);
  }
  function closePopup(restore:boolean){
    const panel=box.querySelector<HTMLElement>('.ma-near div:not([hidden]),.ms-src:not([hidden])');
    if(!panel)return false;
    const trigger=box.querySelector<HTMLElement>(panel.classList.contains('ms-src')?'[data-info]':'[data-neighbors]');
    panel.hidden=true;
    trigger?.setAttribute('aria-expanded','false');
    if(restore)trigger?.focus({preventScroll:true});
    return true;
  }
  function back(){
    if(closePopup(true))return;
    if(inPair&&pairSource){
      if(mode==='read'){pair(pairSource.site);return;}
      const origin=pairSource;
      inPair=false;pairSource=undefined;fromRoll=origin.roll;
      if(origin.work)void read(origin.work);else if(startsWithBook)roll();else preview();
    }else if(mode==='read'&&(fromRoll||startsWithBook))roll();
    else if(mode==='preview'||startsWithBook)o.close();else preview();
  }
  let wheelRemainder=0,lastWheel=0;
  root.addEventListener('wheel',e=>{
    if(pagination)return;
    e.stopPropagation();
    if((e.target as HTMLElement).closest('.ms-src'))return;
    const s=dir();
    const horizontal=Math.abs(e.deltaX)>Math.abs(e.deltaY);
    if(!s||(!horizontal&&root.scrollHeight>root.clientHeight+2&&
       (s.scrollWidth<=s.clientWidth||!s.contains(e.target as HTMLElement))))return;
    e.preventDefault();
    // 横向滚动跟随设备；竖滚按实际列序前进，选篇向右、长卷正文向左。
    const rtl=getComputedStyle(s).writingMode==='vertical-rl';
    const delta=(horizontal?e.deltaX:rtl?-e.deltaY:e.deltaY)*(e.deltaMode===1?20:1);
    if(!s.classList.contains('mc-v')){s.scrollLeft+=delta;return;}
    // 单次触控板位移可能不足一列，累积后再移动，避免吸附反复吞掉小位移。
    const step=parseFloat(getComputedStyle(s).getPropertyValue('--cell'));
    if(e.timeStamp-lastWheel>180)wheelRemainder=0;
    lastWheel=e.timeStamp;
    wheelRemainder+=delta;
    const distance=Math.round(wheelRemainder/step)*step;
    wheelRemainder-=distance;
    if(distance)s.scrollLeft+=distance;
  },{passive:false});
  root.addEventListener('click',e=>{
    const target=e.target as HTMLElement;
    if(!target.closest('.ma-near,.ms-src,[data-info]'))closePopup(false);
    const b=target.closest('button');if(!b)return;
    const d=b.dataset;
    if(b.classList.contains('mc-x')||'origin' in d)o.close();
    else if(d.work){const q=all.find(q=>q.work===Number(d.work));if(q)void select(q);}
    else if(d.pair)pair(d.pair);
    else if(d.pick)void select(atlas.byKey.get(d.pick)!);
    else if(d.relic)o.openPoem(d.relic);
    else if('general' in d){general=!general;firstIndex=0;roll();}
    else if(d.era!=null){era=d.era;firstIndex=0;o.chooseEra(era);roll();}
    else if('neighbors' in d){
      const list=b.nextElementSibling as HTMLElement;
      list.hidden=!list.hidden;b.setAttribute('aria-expanded',String(!list.hidden));
      if(!list.hidden)list.querySelector('button')?.focus({preventScroll:true});
    }
    else if(d.near)o.site(d.near);
    else if(d.person)o.goPerson(d.person);
    else if('roll' in d){if(filter)firstIndex=0;filter='';roll();}
    else if('shelf' in d)o.backToShelf?.();
    else if('back' in d)back();
    else if('enter' in d)o.city();
    else if('fan' in d)o.fan();
    else if(d.to)o.locate(d.to);
    else if('prev' in d||'next' in d)pagination?.turn('next' in d?1:-1);
    else if(current){
      if('site' in d)o.site(current.site!,current.work!);
      else if('page' in d&&current.id)o.openPoem(current.id);
      else if('sky' in d)o.goStar(current.work!);
      else if('walk' in d)o.tour?.(current.a);
      else if('another' in d){
        const rows=inPair?READINGS[pairSource!.site].pair.map(key=>atlas.byKey.get(key)!):filtered(fromRoll?filter:'');
        void read(rows[(rows.indexOf(current)+1)%rows.length]);
      }
      else if('retry' in d)void read(current);
      else if('info' in d){const src=box.querySelector<HTMLElement>('.ms-src')!;src.hidden=!src.hidden;b.setAttribute('aria-expanded',String(!src.hidden));o.change(current);}
    }
  });
  const selected=o.work==null?undefined:all.find(q=>q.work===o.work);
  if(selected){
    firstIndex=Math.max(0,filtered('').indexOf(selected));
    void read(selected);
  }else if(startsWithBook)roll();else preview();
  return {el:root,back,suspend,resume,
    get anchored(){return !album&&!root.hidden;},
    get immersive(){return !!album?.open;},
    close(){seq++;pagination?.dispose();album?.close();root.remove();}};
}

