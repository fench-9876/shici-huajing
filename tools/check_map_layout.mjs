/* 横纵屏等比校样。目录、导航和媒体由 --collection 验收，这里直接触发地印的键盘入口，避免逐篇等待镜头飞行。 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { runnerImport } from 'vite';
import { pub } from './collection/editions.mjs';

export async function checkLayout({page,paintings,places,shard,all}){
  const {module:{POEMS}}=await runnerImport('./src/data/poems.ts');
  const texts=new Map();
  function body(q){
    const page=POEMS[q.id];
    if(page&&!page.src.includes('节选')&&q.id!=='beizheng')return page.lines.join('\n');
    if(q.full)return q.full.join('\n');
    if(q.reading)return q.reading;
    const n=Math.floor(q.work/shard);
    if(!texts.has(n))texts.set(n,JSON.parse(gunzipSync(readFileSync(pub('data/text/'+String(n).padStart(3,'0')+'.bin')))));
    return texts.get(n)[q.work%shard][0];
  }
  const samples=paintings.flatMap(art=>art.sites.map(id=>{
    const p=places.find(s=>s.id===id);
    return {id,rows:p.poems.map(q=>({work:q.work,t:q.t,a:q.a,body:body(q)}))};
  }));
  const screens=[[1600,900],[320,568],[844,390],[1024,768],[390,844],[568,320],[680,510],[768,1024],[1280,720],[900,600],[1366,768],[720,720],[1040,800]];
  const errors=[];
  await page.emulateMedia({reducedMotion:'reduce'});
  const targets=new Set(['fengqiao','longjing','baqiao','tianping','kunming','xihu','changgan','wuyixiang','lingyin','daming','changmen','qinhuai','wuxia','jingting','tengwang','shenyuan','yumen','guanwa','lengquan']);
  for(const [width,height] of screens){
    const batch=all||width===1600||width===320?samples:samples.filter(p=>targets.has(p.id));
    await page.setViewportSize({width,height});
    await page.waitForTimeout(100);
    const checks=await page.evaluate(async sites=>{
      const errors=new Map(), rect=el=>el.getBoundingClientRect();
      const inside=(a,b)=>a.width&&a.height&&a.left>=b.left-1.1&&a.right<=b.right+1.1&&a.top>=b.top-1.1&&a.bottom<=b.bottom+1.1;
      const cross=(a,b)=>a.width&&b.width&&a.height&&b.height&&a.left<b.right-1&&a.right>b.left+1&&a.top<b.bottom-1&&a.bottom>b.top+1;
      const compact=t=>t.replace(/[\s，。、？！；：,.;:!?]+/g,'');
      function fail(key,msg){
        const list=errors.get(key)||[];
        if(list.length<4&&!list.includes(msg))list.push(msg);
        errors.set(key,list);
      }
      let books=0,works=0,pages=0,smallest=100;
      const frame=()=>new Promise(r=>setTimeout(r,12));
      for(const {id,rows} of sites){
        document.querySelector('.mp .mk[data-id="'+id+'"]').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
        const d=document.querySelector('.mp-album[open]');
        if(!d)throw Error('地点未入画 '+id);
        const one=s=>d.querySelector(s),many=s=>[...d.querySelectorAll(s)];
        const btn=s=>one('['+s+']');
        await document.fonts.ready;
        await one('.ma-picture').decode();
        const book=rect(d);
        const front=rect(one('.ma-front'));
        if(!inside(front,book)||cross(front,rect(one('.ma-volume'))))fail('卷首与书目重叠',id);
        if(many('.ma-front strong,.ma-front i,.ma-front small span').some(el=>!inside(rect(el),front)))fail('卷首折行',id);
        const heading=one('.ma-front strong'),glyphs=many('.ma-front strong .mv-char').map(rect);
        const vertical=getComputedStyle(one('.ma-front')).flexDirection==='row-reverse';
        if(glyphs.length!==Array.from(heading.textContent).length||
           glyphs.some((r,i)=>!inside(r,rect(heading))||i&&
             (vertical?r.top<glyphs[i-1].bottom-1:r.left<glyphs[i-1].right-1)))fail('地名字格越界或错序',id);
        const nav=many('.ma-top button,.ma-top a,.ma-near>button');
        if(nav.some((a,i)=>nav.slice(i+1).some(b=>cross(rect(a),rect(b)))))fail('操作重叠',id);
        const ids=[];
        for(let leaf=0;leaf<rows.length;leaf++){
          for(const b of many('.mr-line')){
            const area=rect(b);
            const text=b.querySelector('.mv-title').textContent;
            if(!inside(area,book)&&one('.mv-leaves').scrollHeight<=one('.mv-leaves').clientHeight+1)fail('卷页超界',id+' '+text);
            if([...b.querySelectorAll('.mv-char,.mv-who')].some(c=>c.textContent.trim()&&!inside(rect(c),area)))
              fail('题签超界',id+' '+text);
            ids.push(+b.dataset.work);
          }
          if(btn('data-next').disabled)break;
          btn('data-next').click();
        }
        const expected=rows.map(q=>q.work);
        if(ids.length!==expected.length||ids.some(i=>!expected.includes(i)))fail('漏题',id);
        for(const q of rows){
          let b=btn('data-work="'+q.work+'"');
          if(!b){
            for(let i=0;i<rows.length&&!btn('data-prev').disabled;i++)btn('data-prev').click();
            for(let i=0;i<rows.length&&!b;i++){
              b=btn('data-work="'+q.work+'"');
              if(!b)btn('data-next').click();
            }
          }
          if(!b){fail('缺篇',id+' '+q.t);continue;}
          b.click();
          for(let i=0;i<300&&!one('.ma-line');i++)await frame();
          if(!one('.ma-line'))throw Error('正文未载入 '+id+' '+q.t);
          const msg=id+' '+q.work+' '+q.t;
          if(one('.ma-title').textContent!==q.t||one('.ma-byline button').textContent!==q.a)fail('署名题名',msg);
          const sky=rect(one('.ma-sky'));
          if(!inside(sky,book))fail('诗区超界',msg);
          const controls=many('.ma-utility>* ,.ma-top>button,.ma-pages nav,.ma-actions>button').map(rect);
          if(controls.some((c,i)=>c.width&&(!inside(c,book)||controls.slice(i+1).some(o=>cross(c,o)))))fail('阅读控件超界',msg);
          let body='';
          smallest=Math.min(smallest,parseFloat(getComputedStyle(one('.ma-line .mv-col')).fontSize));
          for(let k=0;k<400;k++){
            const parts=many('.ma-title .mv-col,.ma-byline,.ma-line').map(rect);
            if(parts.some((r,i)=>!inside(r,sky)||i&&r.right>parts[i-1].left+1))fail('字列超界',msg);
            if(parts.some(r=>controls.some(b=>cross(r,b))))fail('诗与按键重叠',msg);
            if(many('.ma-sky .mv-char,.ma-byline span,.ma-byline small').some(g=>!inside(rect(g),sky)))fail('题字超界',msg);
            body+=one('.ma-lines').textContent;
            pages++;
            if(btn('data-next').disabled)break;
            btn('data-next').click();
          }
          if(compact(body)!==compact(q.body))fail('正文缺失',msg);
          btn('data-back').click();
          works++;
        }
        btn('data-back').click();
        books++;
      }
      return {books,works,pages,smallest:smallest.toFixed(2),errors:Object.fromEntries(errors)};
    },batch);
    console.log(width,height,checks.books,'卷',checks.works,'篇次',checks.pages,'页','最小正文字号',checks.smallest,JSON.stringify(checks.errors));
    if(Object.keys(checks.errors).length)errors.push([width,checks.errors]);
  }
  assert.deepEqual(errors,[],'画中文字排版检查');
}
