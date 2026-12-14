import { esc, num, type Atlas } from './atlas';
import type { Painting } from './guide';
import { mediaURL } from './media';
import './collection.css';

// 一画可通往几处。画面进主地点的诗卷，地名进各自的诗卷，摘句直达这一篇。
// 只记目录的选择和滚动位置。返回、回读、星空跳转都交还给地图和同一套阅读器。
export function createCollection(host:HTMLElement,atlas:Atlas,visit:(id:string,work?:number)=>void){
  const dialog=document.createElement('dialog');
  dialog.className='mp-collection mp-paper';
  dialog.setAttribute('aria-label','百景');
  const sections=['',...new Set(atlas.paintings.map(a=>a.section))];
  dialog.innerHTML='<header><strong>百景</strong>'+
    '<nav aria-label="分卷">'+sections.map(s=>'<button data-section="'+esc(s)+'">'+(esc(s)||'全部')+'</button>').join('')+'</nav>'+
    '<span aria-live="polite"></span><button data-real>有今景</button>'+
    '<button data-close aria-label="合上百景">×</button></header><div class="mp-sheets"></div>';
  host.append(dialog);
  const list=dialog.querySelector<HTMLElement>('.mp-sheets')!;
  const count=dialog.querySelector<HTMLElement>('header span')!;
  const name=(id:string)=>esc(atlas.byId.get(id)!.name);
  let section='',real=false,offset=0;
  function leaf(a:Painting){
    const sites=a.sites.filter(id=>!real||atlas.photos[id]);
    if(!sites.length)return '';
    const main=sites.includes(a.site)?a.site:sites[0];
    const q=atlas.byId.get(a.site)!.poems.find(q=>q.work===a.work)!;
    const places=sites.map(id=>'<button data-where="'+id+'">'+name(id)+'</button>').join('<i>·</i>');
    const line=a.verse.split(/[，。！？、；]/).filter(Boolean).at(-1)!;
    const caption='<small>'+esc(q.a)+'</small>'+esc(line);
    return '<article data-plate="'+a.id+'">'+
      '<button class="mp-tile" data-where="'+main+'" aria-label="'+name(main)+'，'+esc(a.title)+'">'+
      '<img loading="lazy" decoding="async" width="448" height="252" src="'+mediaURL(a.tile)+'" alt="'+esc(a.alt)+'"></button>'+
      '<div class="mp-sites">'+places+'<em>'+esc(a.title)+'</em></div>'+
      (sites.includes(a.site)?'<button class="mp-excerpt" data-where="'+a.site+'" data-work="'+a.work+
        '" title="'+esc(q.a+'《'+q.t+'》')+'">'+caption+'</button>':'<span class="mp-excerpt">'+caption+'</span>')+'</article>';
  }
  function draw(){
    for(const b of dialog.querySelectorAll<HTMLElement>('[data-section]'))
      b.setAttribute('aria-pressed',String(b.dataset.section===section));
    dialog.querySelector('[data-real]')!.setAttribute('aria-pressed',String(real));
    list.innerHTML=atlas.paintings.filter(a=>!section||a.section===section).map(leaf).join('');
    count.textContent=num(list.childElementCount)+'幅　'+num(list.querySelectorAll('.mp-sites button').length)+'处';
    list.scrollTop=0;
  }
  function close(){
    if(!dialog.open)return;
    offset=list.scrollTop;
    dialog.close();
  }
  dialog.oncancel=e=>{e.preventDefault();close();};
  dialog.onclick=e=>{
    if(e.target===dialog){
      const b=dialog.getBoundingClientRect();
      if(e.clientX<b.left||e.clientY<b.top||e.clientX>b.right||e.clientY>b.bottom)close();
      return;
    }
    const d=(e.target as HTMLElement).closest('button')?.dataset;
    if(!d)return;
    if('close' in d)close();
    else if('real' in d){real=!real;draw();}
    else if(d.section!=null){section=d.section;draw();}
    else if(d.where){close();visit(d.where,d.work==null?undefined:Number(d.work));}
  };
  return {close,get open(){return dialog.open;},show(){
    if(dialog.open)return;
    if(!list.childElementCount)draw();
    dialog.showModal();
    list.scrollTop=offset;
  }};
}
