/* 离线验收。先 npm run build，再 node tools/check_map.mjs [--west | --pan | --regions | --captions | --collection | --guide | --layout [--all]] [--webkit] [--shots] [--retina]。
 * 浏览器测试依赖 playwright-core，只在开发环境使用。
 * 浏览器程序可用 MAP_BROWSER 指定。所有 HTTP 请求均由本地 dist 拦截，不启动服务器。 */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright-core';

const west=process.argv.includes('--west');
const root=fileURLToPath(new URL('..',import.meta.url));
const dist=resolve(root,'dist'), images=resolve(root,west?'shots/map-west':'shots/map-round1');
const {places,paintings,photos,shard}=JSON.parse(readFileSync(resolve(dist,'atlas.json')));
const wk=process.argv.includes('--webkit'), screenshots=process.argv.includes('--shots');
const installed=process.env.HOME+'/Library/Caches/ms-playwright/chromium_headless_shell-1217/chrome-headless-shell-mac-arm64/chrome-headless-shell';
const executablePath=process.env.MAP_BROWSER||(!wk&&existsSync(installed)?installed:undefined);
const browser=await (wk?webkit:chromium).launch({
  headless:true,executablePath,args:wk?[]:['--enable-unsafe-swiftshader'],
});
try{
  const page=await browser.newPage({viewport:{width:1600,height:900},deviceScaleFactor:process.argv.includes('--retina')?2:1});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.setDefaultTimeout(9000);
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    const name=url.pathname==='/'?'index.html':decodeURIComponent(url.pathname.slice(1));
    const path=resolve(dist,name);
    if(url.origin!=='http://localhost'||!path.startsWith(dist+sep))return route.abort();
    if(!existsSync(path))return route.fulfill({status:404,body:''});
    await route.fulfill({path});
  });
  const find=selector=>page.locator(selector).first();
  const click=selector=>find(selector).click();
  const wait=selector=>find(selector).waitFor({state:'visible'});
  const settle=()=>page.waitForTimeout(1650);
  const photo=async name=>{
    if(!screenshots)return;
    mkdirSync(images,{recursive:true});
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForTimeout(400);
    await page.screenshot({path:resolve(images,(wk?'wk-':'')+name+'.png')});
  };
  const visible=()=>page.evaluate(()=>[...document.querySelectorAll('.mp .mk')].filter(e=>e.style.display!=='none').map(e=>e.dataset.id));
  const close=async()=>{
    if(!await page.locator('dialog.mp-album[open]').count())return click('.mp .mc .mc-x');
    for(let i=0;i<6&&await page.locator('dialog.mp-album[open]').count();i++)await page.keyboard.press('Escape');
    assert.equal(await page.locator('dialog.mp-album[open]').count(),0);
  };
  const seal=id=>click(`.mk[data-id="${id}"] .sl:not(.sh)`);
  // 局部字框都在诗区内时，整层仍可能被纸笺的地图坐标移出画框。
  const checkAlbum=async()=>{
    await wait('dialog[open] .ma-line');
    const rects=await page.evaluate(()=>['.ma-frame','.mc'].map(selector=>{
      const r=document.querySelector('dialog[open] '+selector).getBoundingClientRect();
      return [r.x,r.y,r.width,r.height];
    }));
    assert.deepEqual(rects[0],rects[1],'画上前景偏离画幅');
  };
  const returnMap=async(id,trigger,escape=false)=>{
    const mark=find('.mk[data-id="'+id+'"]');
    const before=await mark.evaluate(el=>el.style.transform);
    await click(trigger);await wait('#poem-layer.on .pm-back');
    assert.equal(await find('.pm-back').textContent(),'返回地图');
    assert.equal(await page.locator('dialog.mp-album[open]').count(),0);
    if(escape)await page.keyboard.press('Escape');
    else {await wait('.pm-root.ready');await click('.pm-back');}
    await page.waitForURL('http://localhost/#/map');
    await wait('#map-layer.on:not([inert])');
    assert.equal(await page.locator('#poem-layer .pm-root:not([inert])').count(),0,'收起中的诗页仍可交互');
    await page.locator('#poem-layer .pm-root').first().waitFor({state:'detached'});
    assert.equal(await page.locator('dialog.mp-album,#map-layer .mc,.mp-return:not([hidden])').count(),0);
    assert.equal(await mark.evaluate(el=>el.style.transform),before,'返回时视野改变');
    assert(await mark.evaluate(el=>{
      const {x,y}=el.getBoundingClientRect();
      return document.elementFromPoint(x,y)?.closest('.mk')===el;
    }),'返回后地印不可点击');
  };
  await page.goto('http://localhost/#/map');
  await wait('.mk[data-id=changan] .sl:not(.sh)');
  await settle();
  assert((await visible()).length<=16);
  if(process.argv.includes('--guide')){
    const {checkGuide}=await import('./check_map_guide.mjs');
    await checkGuide({page,root,paintings,photos,screenshots});
    assert.deepEqual(errors,[]);
    console.log(wk?'WebKit':'Chromium','通过。离线总览与分卷图录');
  }else if(process.argv.includes('--layout')){
    const {checkLayout}=await import('./check_map_layout.mjs');
    await checkLayout({page,paintings,places,shard,all:process.argv.includes('--all')});
    assert.deepEqual(errors,[]);
    console.log(wk?'WebKit':'Chromium','通过。画面题签与正文排版');
  }else if(process.argv.includes('--collection')){
    const {checkCollection}=await import('./check_map_collection.mjs');
    await checkCollection({page,paintings,photos,places,click,wait,find,photo});
    assert.deepEqual(errors,[]);
    console.log(wk?'WebKit':'Chromium','通过。百景、选诗、今景与返回');
  }else if(process.argv.includes('--captions')){
    const {checkCityNames}=await import('./check_map_captions.mjs');
    await checkCityNames({page,places,click,settle,photo});
    assert.deepEqual(errors,[]);
    console.log(wk?'WebKit':'Chromium','通过。城图地名与朱印');
  }else if(process.argv.includes('--regions')){
    const {checkRegions}=await import('./check_map_regions.mjs');
    await checkRegions({page,click,find,wait,visible,seal,settle,photo});
    assert.deepEqual(errors,[]);
    console.log(wk?'WebKit':'Chromium','通过。河西、框题、叠印和浮层');
  }else if(process.argv.includes('--pan')){
    const {checkPan}=await import('./check_map_pan.mjs');
    await checkPan({page,places,click,settle,wait,visible,wk});
    assert.deepEqual(errors,[]);
    console.log(wk?'WebKit':'Chromium','通过。城图平移、缩放与回读');
  }else if(west){
    const {checkWest}=await import('./check_map_west.mjs');
    await checkWest({page,places,paintings,find,click,wait,settle,photo,visible,close,seal,checkAlbum,returnMap});
    assert.deepEqual(errors,[]);
    console.log(wk?'WebKit':'Chromium','通过。城西水路与全图回归');
  }else await checkOriginal();
  async function checkOriginal(){
    await click('[data-enc]');
    await click('.nm.enc');
    await wait('.mc-preview,dialog[open] .mc-roll');await close();
    for(const region of ['关中','江南']){
      await click(`.boxlab:has-text("${region}")`);await settle();
      const n=(await visible()).length;
      assert(n>=10&&n<=30,region+' '+n);
      await click('button[data-lv=nation]');await settle();
    }
    for(const city of places.filter(p=>p.inner)){
      const sites=places.filter(p=>p.lv===3&&p.parent===city.id);
      await click(`button[data-town="${city.id}"]`);await settle();
      assert.deepEqual((await visible()).sort(),sites.map(p=>p.id).sort());
      assert.equal(await page.evaluate(()=>[...document.querySelectorAll('.near.off')].filter(e=>e.parentElement.style.display!=='none').length),0);
      await photo(city.id);
      for(const site of sites){
        await seal(site.id);
        await wait('.mc-roll .mr-line');
        assert.equal(await find('.mv-title').textContent(),site.poems[0].t);
        await click('.mc-roll .mr-line');
        if(await page.locator('dialog.mp-album[open]').count()){
          await wait('.ma-line');
          assert.equal(await find('.ma-sky .ma-title').textContent(),site.poems[0].t);
          assert.equal(await find('.ma-sky [data-person]').textContent(),site.poems[0].a);
        }else{
          await wait('.mc-read .ms-lines .ln');
          assert((await find('.mc-read .mc-hd').textContent()).startsWith(site.poems[0].t));
        }
        if(site.id==='fenghuangtai'){
          assert.equal(await page.locator('dialog[open] .ma-line').count(),8);
          await photo('phoenix');
        }
        if(site.id==='chengxilou'){
          await returnMap(site.id,'.mc [data-page]',true);
          continue;
        }
        if(site.id==='fengqiao'){
          await click('.ma-line [data-to=hanshansi]');await settle();
          await click('.mp-recall');await wait('dialog[open] .ma-line');
          await returnMap(site.id,'dialog[open] [data-relic]');
          await seal(site.id);await click('dialog[open] .mr-line');await checkAlbum();
          await click('.mc [data-sky]');await wait('.ws-site');await click('.ws-site');
          await checkAlbum();
          assert.match(await find('.mc-read').textContent(),/枫桥夜泊/);
        }
        await close();
      }
      const n=new Set([city,...sites].flatMap(p=>p.poems.map(q=>q.work))).size;
      await click('.mp-city-seal');
      const ids=await page.evaluate(()=>{
        const list=[];
        do{
          list.push(...Array.from(document.querySelectorAll('.mr-line'),e=>+e.dataset.work));
          const next=document.querySelector('.mv-pager [data-next]');
          if(next.disabled)break;
          next.click();
        }while(list.length<=300);
        return list;
      });
      assert.equal(ids.length,n);assert.equal(new Set(ids).size,n);
      assert.deepEqual(new Set(ids),new Set([city,...sites].flatMap(p=>p.poems.map(q=>q.work))));
      if(city.id==='hangzhou'){
        await find('.mr-head input').fill('苏轼');
        assert((await page.locator('.mr-line').count())>=2);
        await photo('hangzhou-roll');
        await click('.mr-line');await wait('.ms-lines .ln,dialog[open] .ma-line');
        await click('.mc-read [data-back]');assert.equal(await find('.mr-head input').inputValue(),'苏轼');
      }
      await close();await click('.mp-city-seal');await click('[data-general]');
      const general=await page.evaluate(()=>{
        const ids=[];
        do{
          ids.push(...Array.from(document.querySelectorAll('.mr-line'),e=>+e.dataset.work));
          const next=document.querySelector('.mv-pager [data-next]');
          if(next.disabled)break;
          next.click();
        }while(ids.length<100);
        return ids;
      });
      assert.deepEqual(new Set(general),new Set(city.poems.filter(q=>q.site===city.id).map(q=>q.work)));
      await close();
      console.log(city.name,sites.length,'处',n,'篇');
    }
    await click('button[data-menu=places]');
    await find('.mp-menu input').fill('闻官军收河南河北');
    await page.keyboard.press('Enter');await wait('.mc-read .ms-lines .ln');
    await click('.ms-links [data-to=luoyang]');await settle();
    assert.deepEqual((await visible()).sort(),['luoyang','zizhou']);
    await click('.mp-recall');await wait('.mc-read .ms-lines .ln');
    await click('.mc [data-walk]');await wait('.mt-head');
    assert.match(await find('.mt-head').textContent(),/梓州/);
    await click('button[data-menu=paths]');
    const names=await page.locator('.mp-ways button').allTextContents();
    for(const who of names){
      await click(`[data-trail="${who}"]`);
      await wait(`.mt-head:has-text("${who}")`);
      await click('.mt-sheet [data-next]');await click('.mt-sheet [data-source]');
      await wait('.mt-source');await click('button[data-menu=paths]');
    }
    assert.deepEqual(errors,[]);
    console.log(wk?'WebKit':'Chromium','通过。行迹',names.length,'人');
  }
}finally{
  await browser.close();
}

