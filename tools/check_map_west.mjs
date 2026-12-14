/* 由 node tools/check_map.mjs --west 调用。所有检查使用构建后的页面和真实点击。 */
import assert from 'node:assert/strict';

// 按屏幕上的左右位置点，避免只验证了 data-next 的取值，漏掉实际的排列和焦点。
async function checkPaging(page){
  const nav=page.locator('dialog[open] .mv-pager');
  const prev=nav.getByRole('button',{name:'上一页'}),next=nav.getByRole('button',{name:'下一页'});
  const counter=nav.locator('span');
  const expectPage=async n=>{
    assert.equal(await counter.textContent(),n+' / 三');
    assert.equal(await prev.isDisabled(),n==='一');
    assert.equal(await next.isDisabled(),n==='三');
  };
  const [l,m,r]=await Promise.all([prev,counter,next].map(el=>el.boundingBox()));
  assert(l.x+l.width<=m.x&&m.x+m.width<=r.x);
  assert.equal(await prev.textContent(),'‹');
  assert.equal(await next.textContent(),'›');
  await expectPage('一');
  await next.click();await expectPage('二');
  await page.keyboard.press('ArrowRight');await expectPage('三');
  await page.keyboard.press('ArrowLeft');await expectPage('二');
  await prev.click();await expectPage('一');
  await page.keyboard.press('PageDown');await expectPage('二');
  await page.keyboard.press('PageUp');await expectPage('一');
  const scroll=deltaX=>nav.evaluate((el,deltaX)=>el.dispatchEvent(new WheelEvent('wheel',{deltaX,bubbles:true,cancelable:true})),deltaX);
  await scroll(90);await expectPage('二');
  await page.waitForTimeout(400);
  await scroll(-90);await expectPage('一');
}

// 字框在画内也可能缺笔。等最后一列淡入后，比较截图中的金色笔画与同字号的横排字形。
async function checkInk(page,selector='.ma-sky'){
  const region=page.locator('dialog[open] '+selector);
  await region.evaluate(async el=>{
    await document.fonts.ready;
    await Promise.all(el.closest('dialog').getAnimations({subtree:true}).map(a=>a.finished));
  });
  const r=await region.boundingBox();
  const clip={x:Math.floor(r.x),y:Math.floor(r.y),width:Math.ceil(r.width)+1,height:Math.ceil(r.height)+1};
  const png=await page.screenshot({clip});
  const errors=await region.evaluate(async(el,{clip,png})=>{
    const image=new Image();
    image.src='data:image/png;base64,'+png;
    await image.decode();
    const canvas=document.createElement('canvas');
    canvas.width=image.width;canvas.height=image.height;
    const ctx=canvas.getContext('2d');
    ctx.drawImage(image,0,0);
    const pixels=ctx.getImageData(0,0,image.width,image.height).data;
    const scale=image.width/clip.width;
    const ref=document.createElement('canvas');
    const brush=ref.getContext('2d',{willReadFrequently:true});
    const bounds=(data,w,x0,x1,y0,y1,mid,channel,threshold)=>{
      let left=Infinity,right=-Infinity;
      for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
        if(data[4*(y*w+x)+channel]>threshold){left=Math.min(left,x);right=Math.max(right,x+1);}
      }
      return [mid-left,right-mid];
    };
    const issues=[];
    const chars=el.querySelectorAll('.mv-char');
    if(!chars.length)return ['没有可检查的题字'];
    for(const char of chars){
      const c=char.textContent;
      if(!/\p{Script=Han}/u.test(c))continue;
      const box=char.getBoundingClientRect();
      const mid=(box.left+box.width/2-clip.x)*scale;
      const size=parseFloat(getComputedStyle(char).fontSize)*scale;
      const x=Math.round((box.left-clip.x)*scale),y=Math.round((box.top-clip.y)*scale);
      // 地名左侧有 1px 细线，计入像素取整余量后，从线内侧开始找笔画。
      const inset=char.closest('.ma-line button')?Math.ceil(1.5*scale):0;
      const [l,r]=bounds(pixels,image.width,x+inset,Math.round((box.right-clip.x)*scale),y,Math.round((box.bottom-clip.y)*scale),mid,0,160);
      // WebKit 的 measureText 可能只返回字框宽度，直接取横排参考字的透明度。
      const d=Math.ceil(size);
      ref.width=ref.height=2*d;
      brush.font=size+'px MapKai';brush.textAlign='center';
      brush.fillText(c,d,1.3*d);
      const [a,b]=bounds(brush.getImageData(0,0,2*d,2*d).data,2*d,0,2*d,0,2*d,d,3,130);
      if(!Number.isFinite(l+a)||Math.max(Math.abs(l-a),Math.abs(r-b))>Math.max(3,2*scale))issues.push({c,l,r,a,b});
    }
    return issues;
  },{clip,png:png.toString('base64')});
  assert.deepEqual(errors,[],'画中笔画被遮挡或偏出字格');
}

export async function checkWest({page,places,paintings,find,click,wait,settle,photo,visible,close,seal,checkAlbum,returnMap}){
  const size=async(width,height)=>{
    await page.setViewportSize({width,height});
    await page.waitForTimeout(360);
    await page.evaluate(()=>document.fonts.ready);
  };
  const labels=()=>page.evaluate(()=>{
    const seals=[...document.querySelectorAll('.mp .mk')].filter(el=>el.style.display!=='none');
    const shown=seals.filter(el=>el.querySelector('.near.l3:not(.off):not(.min)'));
    const missing=seals.filter(el=>el.querySelector('.near.l3.off'));
    const blocked=seals.filter(el=>{
      const {x,y}=el.getBoundingClientRect();
      return document.elementFromPoint(x,y)?.closest('.mk')!==el;
    });
    return {lines:shown.length,missing:missing.map(el=>el.dataset.id),blocked:blocked.map(el=>el.dataset.id)};
  });
  const bridge=places.find(p=>p.id==='quanzhou').poems.find(q=>q.a==='王十朋'&&q.t==='洛阳桥');
  assert(bridge&&!bridge.hl?.some(h=>h.to==='luoyang'));
  assert(!places.find(p=>p.id==='luoyang').poems.some(q=>q.work===bridge.work));
  const col=places.filter(p=>p.inner);
  const openArea=async()=>{await click('.mp-districts [data-area=gusu-west]');await settle();};
  const log=console.log;
  const loaded=[],opened=new Set();
  const allowArt=id=>opened.add(paintings.find(x=>x.sites.includes(id))?.id);
  page.on('request',r=>{if(r.url().includes('/img/album/'))loaded.push(r.url());});
  assert(!await page.evaluate(()=>performance.getEntriesByType('resource').some(r=>r.name.includes('/img/album/'))));
  for(const city of col){
    const sites=places.filter(p=>p.lv===3&&p.parent===city.id).map(p=>p.id);
    await click('[data-town='+city.id+']');await settle();
    for(const [w,h] of [[1600,900],[1280,800],[390,844]]){
      await size(w,h);
      const {lines,missing,blocked}=await labels();
      log(city.name,w,'题句',lines,'避让',missing,'未命中',blocked);
      assert.deepEqual((await visible()).sort(),sites.sort());
      assert(w>790?lines>0&&lines<=3:lines===0);
      assert.deepEqual(blocked,[]);
      if(w>790)assert.deepEqual(missing,[]);
      if(w===390){
        for(const id of missing){
          allowArt(id);await seal(id);await wait('.mc-roll');await click('.mr-line');await wait('.ms-lines .ln,.ma-line');await close();
        }
      }
    }
    await size(1600,900);
    if(city.id==='changan'){
      await click('.mp-city-seal');assert.equal(await page.locator('.mr-eras').count(),0);await close();
    }
  }
  await click('[data-town=gusu]');await settle();
  await photo('gusu');
  await find('.mk[data-id=changmen]').focus();await page.waitForTimeout(240);
  assert.equal((await labels()).lines,1);
  allowArt('changmen');await page.keyboard.press('Enter');await wait('.mc-roll');await close();
  await click('.mp-city-seal');
  const n=await find('.mr-head i').textContent();
  await photo('gusu-volume');
  await click('[data-era="宋"]');
  assert.equal(await find('.mr-head i').textContent(),n);
  assert.match(await find('.mv-who').textContent(),/^宋/);
  assert.deepEqual(loaded.filter(url=>!opened.has(url.split('/').at(-1).split('.')[0])),[],'地图或全城诗卷提前请求原画');
  // WebKit 的原生竖排可能把地名绘到字框右侧，单看元素坐标无法发现。
  await close();await seal('tianping');await wait('dialog.ma-ready');
  await checkInk(page,'.ma-front strong');
  await close();await seal('fengqiao');
  await wait('dialog.ma-ready');
  assert.match(await find('.mv-title').textContent(),/宿枫桥/);
  assert(loaded.some(url=>url.includes('/fengqiao-night.')));
  await close();
  // 全城纸卷转入画册，复核孙觌的题诗和返回后的朝代选择。
  await click('.mp-city-seal');await find('.mr-head input').fill('过枫桥寺示迁老三首·其一');
  await click('.mc-roll .mr-line');await checkAlbum();
  assert.equal(await find('dialog[open] [data-person]').textContent(),'孙觌');
  await returnMap('fengqiao','dialog[open] [data-relic]');
  await click('.mp-era-clear');
  await openArea();await photo('gusu-west');
  const west=['fengqiao','hanshansi','changmen'];
  const ids=await visible();
  assert(west.every(id=>ids.includes(id)));
  const coords=()=>find('.mk[data-id=fengqiao]').evaluate(el=>el.style.transform);
  const home=await coords();
  await seal('changmen');await click('dialog[open] .mr-line');await wait('.ma-line');await click('.mc [data-pair]');
  const pair=await page.locator('dialog[open] [data-pick]').evaluateAll(items=>items.map(el=>el.getBoundingClientRect().x));
  assert(pair.length>1&&pair.every((x,i)=>!i||x>pair[i-1]),'对读按篇从左向右');
  await click('[data-pick=return]');await wait('.ma-line');
  assert.match(await find('.ma-lines').textContent(),/同来何事不同归/);
  await close();
  await seal('fengqiao');await wait('dialog.ma-ready');await settle();
  await photo('fengqiao');
  const quiet=async()=>{
    await click('dialog[open] [data-quiet]');await wait('dialog.ma-quiet');
    assert.equal(await page.locator('.ma-quiet .mc').count(),0);
    const png=await page.screenshot();
    await page.mouse.click(120,396);
    await wait('dialog[open] .mc');
    return png;
  };
  const checkCredit=async q=>{
    await page.evaluate(()=>document.fonts.ready);
    const fields=await find('dialog[open] .ma-sky').evaluate(sky=>{
      const rect=sky.getBoundingClientRect();
      const nav=sky.closest('dialog').querySelector('.ma-utility').getBoundingClientRect();
      const nodes=[...sky.querySelectorAll('.ma-title span,.ma-byline small,[data-person] span,.ma-line span')];
      const clipped=nodes.filter(el=>{
        const r=el.getBoundingClientRect();
        const b=el.closest('[data-person]')?.getBoundingClientRect()||rect;
        const overlap=r.right>nav.left&&r.left<nav.right&&r.top<nav.bottom&&r.bottom>nav.top;
        return overlap||!r.width||!r.height||r.left<b.left-1||r.right>b.right+1||r.top<b.top-1||r.bottom>b.bottom+1;
      }).map(el=>el.textContent);
      // 入画后依次是诗题、署名、正文，从右往左展开，独立于选篇和翻页的方向。
      const columns=[...sky.querySelectorAll('.ma-title .mv-col,.ma-byline,.ma-line')].map(el=>el.getBoundingClientRect());
      return {
        order:columns.length>=3&&columns.every((r,i)=>!i||r.right<=columns[i-1].left+1),
        title:sky.querySelector('.ma-title').textContent,
        era:sky.querySelector('small').textContent,
        name:sky.querySelector('[data-person]').textContent,
        kai:nodes.every(el=>getComputedStyle(el).fontFamily.startsWith('MapKai'))&&
          [...document.fonts].some(f=>f.family==='MapKai'&&f.status==='loaded'),
        clipped,
      };
    });
    assert.deepEqual(fields,{order:true,title:q.t,era:q.era,name:q.a,kai:true,clipped:[]});
  };
  const openPoem=async match=>{
    const poem=places.find(p=>p.id==='fengqiao').poems.find(match);
    const pick='dialog[open] [data-work="'+poem.work+'"]';
    while(!await find(pick).count()&&!await find('.mv-pager [data-next]').isDisabled())await click('.mv-pager [data-next]');
    assert((await find(pick+' .mv-who').textContent()).endsWith(poem.a));
    await click(pick);await wait('dialog[open] .ma-line');
    return poem;
  };
  const checkPoem=async()=>{
    const poem=await openPoem(q=>q.key==='mooring');
    await checkCredit(poem);
    assert.match(await find('.ma-lines').textContent(),/^锦带吴钩/);
    await checkInk(page);
    await photo(page.viewportSize().width<500?'mooring-mobile':'mooring');
    await click('.ma-pages [data-next]');
    await checkCredit(poem);
    await checkInk(page);
    await click('dialog[open] [data-back]');
    while(!await find('.mv-pager [data-prev]').isDisabled())await click('.mv-pager [data-prev]');
  };
  const checkName=async()=>{
    const poem=await openPoem(q=>q.a==='孙觌'&&q.l==='白首重来一梦中');
    await settle();
    const lines=await find('.ma-lines').textContent();
    assert.match(lines,/攲枕犹闻半夜钟/);
    for(const [x,y] of [[60,140],[100,164]]){
      await page.mouse.click(x,y);
      assert.equal(await page.locator('dialog.ma-quiet').count(),0);
      assert.equal(await find('.ma-lines').textContent(),lines);
    }
    await checkCredit(poem);
    await photo(page.viewportSize().width<500?'sundi-mobile':'sundi');
    await quiet();
    await checkCredit(poem);
    assert.equal(await find('.ma-lines').textContent(),lines);
    await click('dialog[open] [data-back]');
    while(!await find('.mv-pager [data-prev]').isDisabled())await click('.mv-pager [data-prev]');
  };
  const sweep=async()=>{
    const batch=await page.evaluate(()=>{
      const ids=[],errors=[];
      const visible=(el,outer)=>{
        const r=el.getBoundingClientRect(),b=outer.getBoundingClientRect();
        return r.width>0&&r.height>0&&r.x>=b.x-1&&r.y>=b.y-1&&r.right<=b.right+1&&r.bottom<=b.bottom+1;
      };
      const step=step=>document.querySelector('dialog[open] .mv-pager [data-'+step+']');
      for(let i=0;i<50;i++){
        const leaves=document.querySelector('dialog[open] .mv-leaves');
        const vertical=getComputedStyle(leaves).flexDirection==='column';
        let end=-Infinity;
        for(const el of leaves.querySelectorAll('.mr-line')){
          const title=el.querySelector('.mv-title');
          const r=el.getBoundingClientRect();
          if((vertical?r.top:r.left)<end-1)errors.push('篇序 '+title.textContent);
          end=vertical?r.bottom:r.right;
          if(!vertical&&title.getBoundingClientRect().right>el.querySelector('.mv-verse').getBoundingClientRect().left+1)
            errors.push('题位 '+title.textContent);
          ids.push([Number(el.dataset.work),title.textContent]);
          for(const part of title.querySelectorAll('span'))if(!visible(part,el))errors.push(title.textContent);
        }
        if(step('next').disabled)break;
        step('next').click();
      }
      return {ids,errors};
    });
    assert.deepEqual(batch.errors,[],'篇序、题位或题名范围异常');
    const site=places.find(p=>p.id==='fengqiao');
    assert.deepEqual(batch.ids,site.poems.map(q=>[q.work,q.t]));
    const long=site.poems.reduce((a,b)=>a.t.length>b.t.length?a:b);
    await click('dialog[open] [data-work="'+long.work+'"]');await wait('dialog[open] .ma-line');
    await checkCredit(long);
    if(page.viewportSize().width===1600){
      await size(680,510);
      await checkCredit(long);
      await size(1600,900);
    }
    if(!await find('.ma-pages [data-next]').isDisabled()){
      await click('.ma-pages [data-next]');
      await checkCredit(long);
    }
    await click('dialog[open] [data-back]');
    assert(await find('dialog[open] [data-work="'+long.work+'"]').isVisible());
    while(!await find('.mv-pager [data-prev]').isDisabled())await click('.mv-pager [data-prev]');
  };
  await page.mouse.click(400,340);
  assert.equal(await page.locator('dialog[open] .mc-roll').count(),1);
  await checkPaging(page);
  await sweep();
  await checkPoem();
  await checkName();
  await page.waitForTimeout(720);
  const original=await quiet();
  await click('dialog[open] .mr-line');await wait('dialog[open] .ma-line');
  await settle();await photo('fengqiao-night');
  const cleared=await quiet();
  assert(original.equals(cleared),'净画与选诗前的底图不同');
  await click('dialog[open] [data-pair]');await wait('[data-pick=boat]');await page.waitForTimeout(910);await photo('duidu');
  await checkInk(page,'.ma-front strong');
  const checkNow=async id=>{
    await click('dialog[open] [data-now]');
    await wait('.ma-photo .ma-print img');
    assert((await find('.ma-print img').getAttribute('src')).endsWith('/'+id+'.jpg'));
    await click('.ma-rejoin');
  };
  await click('[data-pick=echo]');await checkAlbum();
  await checkNow('hanshansi');
  await click('dialog[open] [data-back]');
  await checkNow('fengqiao');
  await click('[data-pick=pillow]');await wait('dialog[open] .ma-line');
  assert.match(await find('.ma-lines').textContent(),/客枕依然半夜钟/);
  await click('dialog[open] [data-back]');await click('[data-pick=boat]');await wait('dialog[open] .ma-line');
  await click('.ma-line [data-to=hanshansi]');await settle();
  assert.deepEqual((await visible()).sort(),['fengqiao','hanshansi']);
  await click('.mp-visit');await wait('dialog[open] .ma-front');
  await click('dialog[open] .mr-line');await wait('dialog[open] .ma-line');
  assert.match(await find('dialog[open] .ma-credit').textContent(),/周弼/);
  await click('dialog[open] [data-back]');await click('dialog[open] [data-back]');
  await wait('dialog[open] .ma-line');
  assert.equal(await coords(),home);
  assert.match(await find('dialog[open] .ma-credit').textContent(),/张继/);
  await checkAlbum();
  await returnMap('fengqiao','dialog[open] [data-relic]');
  assert.equal(await coords(),home);
  await click('[data-area=all]');await settle();
  await size(390,844);
  const smallHome=await coords();
  await click('.mp-city-seal');await click('[data-era="宋"]');
  await find('.mr-head input').fill('范仲淹');
  await click('.mv-pager [data-next]');
  const first=await find('.mr-line').getAttribute('data-work');
  await click('.mr-line');await wait('.ma-line,.ms-lines .ln');
  const heading='.mc-read .mc-hd,dialog[open] .ma-title';
  const work=await find(heading).textContent();
  await click('.mc [data-sky]');await wait('.ws-site');await click('.ws-site');
  await wait('#map-layer.on .mc-read .ms-lines .ln,dialog[open] .ma-line');
  assert.equal(await coords(),smallHome);
  assert.equal(await find(heading).textContent(),work);
  await click('.mc [data-back]');
  assert.equal(await find('.mr-head input').inputValue(),'范仲淹');
  assert.equal(await find('[data-era="宋"]').getAttribute('aria-pressed'),'true');
  assert.equal(await find('.mr-line').getAttribute('data-work'),first,'回到卷中位置');
  await close();await click('.mp-era-clear');await openArea();
  await wait('.gl:text-is("上塘河")');await photo('gusu-west-mobile');
  for(const id of west){
    await seal(id);await wait('.mc-roll');
    await page.waitForTimeout(300);
    assert.equal(await find('#map-layer').evaluate(el=>el.scrollLeft),0);
    const rect=await find('.mc').boundingBox();
    assert(rect.x>=0&&rect.x+rect.width<=391&&rect.y>=0&&rect.y+rect.height<=845,id+' '+JSON.stringify(rect));
    if(id==='fengqiao'){await settle();await photo('fengqiao-mobile');}
    await click('.mr-line');await wait('.ma-line,.ms-lines .ln');
    if(id==='fengqiao'){await settle();await photo('fengqiao-read-mobile');}
    await close();
  }
  await size(320,568);
  await seal('fengqiao');await wait('dialog.ma-ready');await sweep();await checkPoem();await checkName();
  await click('dialog[open] .mr-line');await checkAlbum();
  await returnMap('fengqiao','dialog[open] [data-relic]');
  // 两种图片都不可用，仍能读完整的正文。
  await page.route('**/img/album/*',route=>route.abort());
  await seal('fengqiao');await wait('.ma-failed [data-retry-art]');
  await click('dialog[open] .mr-line');await wait('dialog[open] .ma-line');await close();
  await page.unroute('**/img/album/*');
  await size(1600,900);
  for(const id of ['luoyang','chengdu']){
    await page.goto('http://localhost/#/map/'+id);
    await wait('.mc-preview .mc-about');await close();
    await page.mouse.move(800,450);
    for(let i=0;i<12;i++){await page.mouse.wheel(0,-120);await page.waitForTimeout(110);}
    await page.waitForTimeout(840);
    const markers=await visible();
    log(id,'放大后地印',markers.length);
    assert(markers.includes(id)&&markers.length>=2);
    await page.keyboard.press('+');await page.waitForTimeout(690);
    assert((await visible()).length>=2);
  }
  // 长题和正文展开后，窄屏首尾和横卷停靠处都应是整列。
  const long=places.find(p=>p.id==='luoyang').poems.find(q=>q.a==='王维'&&q.t.startsWith('菩提寺'));
  await size(320,568);
  await page.goto('http://localhost/#/map/luoyang/'+long.work);
  await wait('.mc-v .ms-lines .ln');
  const paper=find('.mc-v');
  const checkEdges=()=>paper.evaluate(sc=>{
    const r=sc.getBoundingClientRect();
    const clipped=[...sc.querySelectorAll('.mv-char')].filter(el=>{
      const b=el.getBoundingClientRect();
      return b.top<r.top-1||b.bottom>r.bottom+1||
        [r.left,r.right].some(x=>b.left<x-1&&b.right>x+1);
    });
    return clipped.map(el=>el.textContent);
  });
  assert.deepEqual(await checkEdges(),[]);
  await paper.hover();await page.mouse.wheel(0,54);await page.waitForTimeout(400);
  assert(await paper.evaluate(sc=>sc.scrollLeft!==0));
  assert.deepEqual(await checkEdges(),[]);
}
