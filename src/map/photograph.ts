import { esc } from './atlas';
import type { Photograph } from './guide';
import { markFailed, mediaURL } from './media';
import { imageView } from './imageView';

// 今景始终属于当前地点。复用顶层画框，切换时保留诗卷、翻页位置和键盘焦点。
export function photograph(frame:HTMLElement,layer:HTMLElement,photo?:Photograph){
  let figure:HTMLElement|undefined;
  let detail:ReturnType<typeof imageView>|undefined;
  function close(restore=true){
    if(!figure)return;
    detail?.dispose();detail=undefined;figure.remove();
    figure=undefined;
    layer.inert=false;
    if(restore)layer.querySelector<HTMLButtonElement>('[data-now]')?.focus({preventScroll:true});
  }
  function show(){
    if(!photo||figure)return;
    const fig=figure=document.createElement('figure');
    fig.className='ma-photo';
    const link=(href:string,text:string)=>'<a href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">'+esc(text)+'</a>';
    fig.innerHTML='<div class="ma-print"><img draggable="false" alt="'+esc(photo.caption)+'"><button hidden>重新载入</button></div>'+
      '<figcaption><strong>'+esc(photo.caption)+'</strong>'+(photo.year?'　'+photo.year+' 年':'')+
      '<small>'+esc(photo.artist)+'　'+link(photo.source,'原图')+'　'+link(photo.licenseURL,photo.license)+'</small></figcaption>';
    const img=fig.querySelector('img')!;
    const retry=fig.querySelector<HTMLButtonElement>('.ma-print button')!;
    detail=imageView(fig.querySelector<HTMLElement>('.ma-print')!,img,close,true);
    const {back}=detail;
    img.onerror=()=>{
      if(fig!==figure)return;
      img.hidden=true;retry.hidden=false;
      markFailed(photo.src);
    };
    const load=()=>{
      if(document.activeElement===retry)back.focus({preventScroll:true});
      retry.hidden=true;img.hidden=false;img.src=mediaURL(photo.src);
    };
    retry.onclick=load;
    frame.appendChild(fig);layer.inert=true;back.focus({preventScroll:true});load();
  }
  return {show,close,get open(){return !!figure;}};
}
