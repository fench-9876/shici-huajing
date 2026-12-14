/* 逐处检查题签和印心。不同宽高比要单独核验，不能只改变缩放倍率。 */
import assert from 'node:assert/strict';

export async function checkCityNames({page,click,settle,places,photo}){
  await page.emulateMedia({reducedMotion:'reduce'});
  const screens=[[320,568],[360,740],[375,667],[390,844],[430,932],[568,320],[667,375],[750,550],[768,1024],[844,390],[926,428],[790,610],[896,414],[915,645],[932,430],[960,650],[1024,576],[1024,768],[1180,820],[1280,720],[1366,768],[1600,900],[1920,1080]];
  const problems=[];
  for(const city of places.filter(p=>p.inner)){
    const ids=places.filter(p=>p.parent===city.id&&p.lv===3).map(p=>p.id);
    await click('[data-town="'+city.id+'"]');await page.mouse.move(1,1);await settle();
    for(const [width,height] of screens){
      await page.setViewportSize({width,height});
      await page.waitForTimeout(260);await page.evaluate(()=>document.fonts.ready);
      const bad=await page.evaluate(ids=>{
        const missed=[],boxes=[];
        const add=(name,el)=>{
          const r=el.getBoundingClientRect();
          if(!r.width||getComputedStyle(el).visibility==='hidden'||r.x<-1||r.y<-1||r.right>innerWidth+1||r.bottom>innerHeight+1)missed.push(name+' 越界');
          for(const [label,q] of boxes)if(Math.min(r.right,q.right)>Math.max(r.left,q.left)+1&&Math.min(r.bottom,q.bottom)>Math.max(r.top,q.top)+1)missed.push(name+' / '+label+' 重叠');
          boxes.push([name,r]);
        };
        for(const s of ['.mp-city-seal','.mp-zoom','.lens-sw.ls-map','.mp-title','.mp-top','.mp-city-tools button']){
          for(const e of document.querySelectorAll(s))if(e.offsetWidth&&getComputedStyle(e).visibility!=='hidden')add(s,e);
        }
        for(const id of ids){
          const mark=document.querySelector('.mk[data-id="'+id+'"]'),name=mark.querySelector('.lb.near:not(.off) .nm');
          if(!name)missed.push(id+' 未标名');
          const at=(x,y)=>document.elementFromPoint(x,y)?.closest('.mk')===mark;
          const {x,y}=mark.getBoundingClientRect();
          if(!at(x,y))missed.push(id+' 印不可点');
          if(!name)continue;
          add(id,name);
          const r=name.getBoundingClientRect();
          if(!at(r.x+r.width/2,r.y+r.height/2))missed.push(id+' 名不可点');
        }
        return missed;
      },ids);
      if(bad.length)problems.push([city.name,width,height,bad]);
      if(city.id==='changan'&&(width===320||width===568||width===844))await photo('labels-'+width);
    }
  }
  console.log('城图地名',screens.length,'种视口',JSON.stringify(problems));
  assert.deepEqual(problems,[]);
}
