import { fingers, portrait, type Point } from '../ui/portrait';

/** 净画与今景共用。旋转只改变图片，手势始终在屏幕坐标中计算。 */
export function imageView(stage:HTMLElement,img:HTMLImageElement,exit:()=>void,photo=false){
  const controls=document.createElement('div');
  controls.className='ma-tools';
  controls.innerHTML='<button class="ma-rejoin">‹ '+(photo?'回画':'返回')+'</button>'+
    '<button data-rotate aria-pressed="false">旋转</button><button data-magnify>放大</button>';
  stage.before(controls);
  const [back,rotate,magnify]=controls.querySelectorAll('button');
  const controller=new AbortController(),{signal}=controller;
  const points=new Map<number,Point>();
  let turned=false,scale=1,x=0,y=0,w=0,h=0;
  let center:Point={x:0,y:0},tap:Point|undefined,last:Point|undefined,timer=0;
  const cancelTap=()=>{clearTimeout(timer);last=undefined;};
  const bound=(v:number,limit:number)=>limit>0?Math.min(limit,Math.max(-limit,v)):0;
  function draw(){
    x=bound(x,(w*scale-stage.clientWidth)/2);
    y=bound(y,(h*scale-stage.clientHeight)/2);
    img.style.transform='translate3d(calc(-50% + '+x+'px),calc(-50% + '+y+'px),0) rotate('+
      (turned?90:0)+'deg) scale('+scale+')';
    const label=scale>1?'复原':'放大';
    if(magnify.textContent!==label)magnify.textContent=label;
  }
  function fit(){
    cancelTap();points.clear();tap=undefined;
    x=y=0;scale=1;
    if(!portrait())turned=false;
    rotate.setAttribute('aria-pressed',String(turned));
    const box=stage.getBoundingClientRect();
    const ready=img.naturalWidth>0&&!img.hidden;
    rotate.disabled=magnify.disabled=!ready;
    if(!portrait()||!ready||!box.width||!box.height){
      img.removeAttribute('style');
      return;
    }
    center={x:box.left+box.width/2,y:box.top+box.height/2};
    const ratio=img.naturalWidth/img.naturalHeight;
    w=Math.min(box.width,box.height*(turned?1/ratio:ratio));
    h=w*(turned?ratio:1/ratio);
    img.style.width=(turned?h:w)+'px';
    img.style.height=(turned?w:h)+'px';
    draw();
  }
  // 双指间距决定倍率，缩放前中心对应的图上那一点跟到新中心。
  function zoom(next:number,from:Point,to=from){
    const z=Math.max(1,Math.min(5,next));
    x=to.x-center.x-(from.x-center.x-x)*z/scale;
    y=to.y-center.y-(from.y-center.y-y)*z/scale;
    scale=z;draw();
  }
  const toggle=(at:Point)=>zoom(scale>1?1:2.5,at);
  back.onclick=e=>{e.stopPropagation();exit();};
  rotate.onclick=()=>{turned=!turned;fit();};
  magnify.onclick=()=>{cancelTap();toggle(center);};
  stage.addEventListener('pointerdown',e=>{
    if(!portrait()||e.button!==0||img.hidden||!img.naturalWidth||points.size>=2)return;
    const point={x:e.clientX,y:e.clientY};
    points.set(e.pointerId,point);
    stage.setPointerCapture(e.pointerId);
    tap=points.size===1?point:undefined;
    if(!tap)cancelTap();
  },{signal});
  stage.addEventListener('pointermove',e=>{
    const prev=points.get(e.pointerId);
    if(!prev)return;
    const before=points.size===2?fingers(points):undefined;
    const next={x:e.clientX,y:e.clientY};
    points.set(e.pointerId,next);
    if(tap&&Math.hypot(next.x-tap.x,next.y-tap.y)>7){tap=undefined;cancelTap();}
    if(before){
      const after=fingers(points);
      zoom(scale*after.distance/before.distance,before,after);
    }else if(scale>1)zoom(scale,prev,next);
  },{signal});
  function release(e:PointerEvent){
    if(!points.delete(e.pointerId)||!tap)return;
    const at=tap;tap=undefined;
    if(e.type!=='pointerup'){cancelTap();return;}
    const twice=last&&Math.hypot(last.x-at.x,last.y-at.y)<36;
    cancelTap();
    if(twice){toggle(at);return;}
    last=at;
    timer=window.setTimeout(()=>{
      last=undefined;
      if(!photo&&scale===1&&!points.size)exit();
    },320);
  }
  stage.addEventListener('pointerup',release,{signal});
  stage.addEventListener('pointercancel',release,{signal});
  stage.addEventListener('lostpointercapture',release,{signal});
  const observer=new ResizeObserver(fit);
  observer.observe(stage);
  // srcset 从缩略图切换到同画幅的高清图时，保留正在查看的区域和手势。
  img.addEventListener('load',()=>{if(!img.style.transform)fit();},{signal});
  img.addEventListener('error',fit,{signal});
  fit();
  return {back,dispose(){
    cancelTap();controller.abort();observer.disconnect();controls.remove();img.removeAttribute('style');
  }};
}
