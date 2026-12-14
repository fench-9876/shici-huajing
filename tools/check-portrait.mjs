// 手机竖屏交互验收。默认拦截到本地 dist，--live 只读访问已发布的 Pages。
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { chromium, webkit } from 'playwright-core';

const wk=process.argv.includes('--webkit'), live=process.argv.includes('--live');
const base=live?'https://fench-9876.github.io/shici-huajing/':'https://example.org/shici-huajing/';
const output=resolve('dist'),engine=wk?webkit:chromium;
const bin=process.env.HOME+'/Library/Caches/ms-playwright/chromium_headless_shell-1217/chrome-headless-shell-mac-arm64/chrome-headless-shell';
const browser=await engine.launch({
  executablePath:process.env.SITE_BROWSER||(!wk&&existsSync(bin)?bin:undefined),
  args:wk?[]:['--enable-unsafe-swiftshader'],
});
const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,isMobile:true,reducedMotion:'reduce'});
const dir=resolve('shots/portrait',live?'live':'local',engine.name());
const errors=[];
page.setDefaultTimeout(live?60000:18000);
page.on('pageerror',e=>errors.push(e.message));
if(!live)await page.route('**/*',route=>{
  const u=new URL(route.request().url());
  const file=resolve(output,decodeURIComponent(u.pathname.slice(new URL(base).pathname.length))||'index.html');
  if(u.href.startsWith(base)&&file.startsWith(output+sep)&&existsSync(file))return route.fulfill({path:file});
  errors.push(u.pathname);return route.abort();
});
const first=s=>page.locator(s).first();
const tap=s=>first(s).tap();
const wait=s=>first(s).waitFor({state:'visible'});
const gone=s=>first(s).waitFor({state:'hidden'});
const pause=ms=>page.waitForTimeout(ms);
const go=hash=>page.evaluate(h=>{location.hash=h;},hash);
const size=async(width,height)=>{await page.setViewportSize({width,height});await pause(250);};
async function shot(name){
  if(!process.argv.includes('--shots')&&name!=='failure')return;
  mkdirSync(dir,{recursive:true});
  await page.evaluate(()=>document.fonts.ready);
  await page.screenshot({path:resolve(dir,name+'.png'),scale:'css',animations:'disabled'});
}
const client=wk?null:await page.context().newCDPSession(page);
// 由 Chromium 分发真实的多点触控序列，覆盖松开一指后继续移动的路径。
async function gesture(x,y,dx,dy,pinch=false){
  if(!client)return;
  const emit=(type,points,firstId=1)=>client.send('Input.dispatchTouchEvent',{type,
    touchPoints:points.map(([x,y],id)=>({x,y,id:id+firstId,radiusX:4,radiusY:4}))});
  const at=t=>pinch?[[x-36-dx*t,y-dy*t],[x+36+dx*t,y+dy*t]]:[[x+dx*t,y+dy*t]];
  await emit('touchStart',at(0));
  for(let i=1;i<=8;i++){await emit('touchMove',at(i/8));await pause(18);}
  if(pinch){
    await emit('touchEnd',[at(1)[1]],2);
    await emit('touchMove',[[x-24-dx,y-dy+8]]);
  }
  await pause(110);await emit('touchEnd',[]);await pause(320);
}
async function sky(){
  await page.goto(base);
  await page.waitForFunction(()=>window.__ws?.titles.ready);
  await wait('.ws-lb.on');
  for(const [w,h] of [[320,568],[360,740],[430,932],[390,844]]){
    await size(w,h);
    await page.waitForFunction(()=>window.__ws.view.W===innerWidth&&window.__ws.view.H===innerHeight);
    const layout=await page.evaluate(()=>{
      const {view,R}=window.__ws;
      const c=document.querySelector('.ws-hz'),ctx=c.getContext('2d');
      const row=ctx.getImageData(0,c.height-Math.round(70*view.dpr),c.width,1).data;
      const boxes=[...document.querySelectorAll('.ws-lb.on,.ws-search,.lens-sw,.hj-brand')].map(el=>el.getBoundingClientRect());
      const collisions=boxes.some((b,i)=>b.x<0||b.right>innerWidth+1||b.bottom>innerHeight-65||
        boxes.slice(0,i).some(a=>a.x<b.right&&b.x<a.right&&a.top<b.bottom&&b.top<a.bottom));
      return {rise:view.H*view.bend,ground:row.some((v,i)=>i%4===3&&v>150),collisions,
        aligned:R.U.uHy.value===view.hy&&R.U.uBend.value===view.bend};
    });
    assert(layout.rise<=16&&!layout.ground&&!layout.collisions&&layout.aligned,w+' 星空 '+JSON.stringify(layout));
  }
  await shot('sky');
  const star=await first('.ws-lb.on').getAttribute('data-star');
  await tap('.ws-lb.on[data-star="'+star+'"]');
  await page.waitForFunction(()=>location.hash.startsWith('#/w/')||location.hash.startsWith('#/poem/'));
  if(page.url().includes('#/w/')){
    assert(page.url().endsWith('#/w/'+star));await tap('.ws-card.on .ws-x');await gone('.ws-card');
  }else{await tap('.pm-back');await gone('.pm-root');}
  if(client){
    const z=await page.evaluate(()=>window.__ws.view.z);
    await gesture(195,385,65,0,true);
    assert(await page.evaluate(()=>window.__ws.view.z)>z*1.5,'双指放大星空');
    assert.equal(await page.locator('.ws-card,.pm-root').count(),0,'缩放后误点开诗页');
  }
  const search=async term=>{
    await tap('.ws-search input');await first('.ws-search input').fill(term);
    await tap('.ws-sug.on [data-n="0"]');await wait('.ws-pill.on .ws-takebtn');
    assert.equal(await first('.ws-pill b').textContent(),term);
  };
  await search('李白');await tap('.ws-takebtn');await wait('.sp-works button');
  await tap('.sp-chronicle summary');await wait('.sp-chronicle details[open] li');
  if(client){
    await gesture(198,620,2,-190);
    assert(await first('.sp-head').evaluate(e=>e.scrollTop>40),'生平应可上下滑读');
  }
  await tap('.sp-chronicle summary');await tap('.sp-chronicle [data-tier="1"]');
  await tap('.sp-works button');await wait('.ws-card.on,.pm-root');
  await tap('.ws-card.on .ws-x,.pm-root .pm-back');await gone('.ws-card,.pm-root');
  await tap('.sp-back');await gone('.ws-spread');await tap('.ws-pill .ws-x');
  await search('安史之乱');await tap('.ws-takebtn');await wait('.sp-chronicle');
  await first('.sp-find input').fill('杜甫');await first('.sp-find input').press('Enter');
  await page.waitForFunction(()=>document.querySelector('.sp-works button')?.textContent.includes('杜甫'));
  await tap('.sp-back');await gone('.ws-spread');await tap('.ws-pill .ws-x');
  await search('月');await tap('.ws-takebtn');await wait('.ws-row .ws-tk');
  if(client){
    await gesture(296,497,-184,0);
    assert(await first('.ws-row').evaluate(e=>e.scrollLeft>50),'意象应可左右滑读');
  }
  await tap('.ws-back');await tap('.ws-pill .ws-x');
  console.log('通过星空浅弧、地景、标题点选、诗人、事件和意象');
}
async function checkImage(photo){
  const mode=photo?'.ma-photo':'.ma-quiet';
  const image=first(mode+(photo?' .ma-print img':' .ma-picture'));
  await wait(mode);
  await image.evaluate(img=>img.decode());await pause(200);
  const toggle=mode+' [data-magnify]';
  const base=await image.boundingBox();
  assert(base.width>=388&&base.width>base.height,'横幅应等比铺到两边');
  await tap(mode+' [data-rotate]');
  const turned=await image.boundingBox();
  assert(turned.height>base.width&&Math.abs(turned.height/turned.width-base.width/base.height)<.02,'旋转不变形');
  await shot(photo?'photo-turn':'painting-turn');
  await tap(toggle);
  assert((await image.boundingBox()).width>=turned.width*2);
  await tap(toggle);
  if(client){
    await gesture(195,382,60,0,true);
    const zoomed=await image.boundingBox();
    assert(zoomed.width>turned.width*1.5,'双指放大画面');
    await gesture(275,400,-180,-40);
    assert((await image.boundingBox()).x<zoomed.x-60,'放大后单指平移');
    await tap(toggle);
  }
  await tap(mode+' [data-rotate]');
  await page.touchscreen.tap(205,396);await page.touchscreen.tap(205,396);
  await pause(360);
  assert((await image.boundingBox()).width>base.width*2,'双击后仍应处于查看模式');
  await tap(toggle);
  assert(Math.abs((await image.boundingBox()).width-base.width)<1,'复原');
  await tap(mode+' .ma-rejoin');await gone(mode);
}
async function mapAndAlbum(){
  await tap('.lens-sw [data-m=map]');
  await wait('.mp .mk[data-id=changan] .sl');await pause(900);
  await shot('map');
  const selected=lv=>wait('.mp-zoom button[data-lv="'+lv+'"][aria-pressed=true]');
  await selected('nation');await tap('.mp-zoom [data-zoom=in]');await selected('region');
  await tap('.mp-zoom [data-zoom=out]');await selected('nation');await pause(650);
  if(client){
    await gesture(195,409,72,0,true);
    await selected('region');
    assert.equal(await page.locator('.mp .mc,.mp-album').count(),0,'缩放地图时误开诗卷');
  }
  await tap('button[data-town=gusu]');await selected('city');
  await wait('.mp-verses [data-site=fengqiao]');await pause(1100);
  await shot('gusu');
  if(client){
    const seal=await first('.mp-city-seal.live').boundingBox();
    await gesture(195,seal.y+seal.height/2,-28,0,true);
    await selected('region');
    assert.equal(await page.locator('.mp .mc,.mp-album').count(),0,'在城名上捏合不应打开诗卷');
    await tap('button[data-town=gusu]');await wait('.mp-verses [data-site=fengqiao]');await pause(850);
  }
  await tap('.mp-verses [data-site=fengqiao]');
  await wait('.ma-ready .ma-line');
  const text=()=>first('.ma-lines').textContent();
  const poem=await text();
  assert.match(poem,/夜半钟声到客船/);
  const before=await first('.ma-lines').boundingBox();
  await tap('.ma-top [data-now]');await checkImage(true);
  assert.equal(await text(),poem);
  await tap('.ma-top [data-quiet]');await checkImage(false);
  assert.equal(await text(),poem);
  assert.deepEqual(await first('.ma-lines').boundingBox(),before,'返回后文字不应跳动');
  await shot('read');
  await tap('.ma-top [data-back]');await wait('.ma-front');
  const number=()=>first('.ma-volume .mv-pager span').textContent();
  const start=await number();
  if(client)await gesture(302,550,-168,0);else await tap('.ma-volume [data-next]');
  const next=await number();assert.notEqual(start,next,'翻到第二页');
  await tap('.ma-peek');await wait('.ma-quiet');await tap('.ma-tools [data-rotate]');
  await size(844,390);await gone('.ma-tools [data-rotate]');
  await size(390,844);await wait('.ma-tools [data-rotate]');
  assert.equal(await first('.ma-tools [data-rotate]').getAttribute('aria-pressed'),'false');
  await tap('.ma-tools .ma-rejoin');assert.equal(await number(),next);
  await tap('.ma-top [data-back]');await gone('.mp-album');
  await tap('.mp-top [data-menu=collection]');await wait('.mp-collection[open]');
  await tap('.mp-collection [data-real]');
  const list=first('.mp-sheets'),tile=page.locator('.mp-collection .mp-tile').nth(5);
  await tile.scrollIntoViewIfNeeded();await pause(300);
  const offset=await list.evaluate(el=>el.scrollTop);
  assert(offset>10);await tile.tap();await wait('.ma-ready .ma-front');
  await tap('.ma-top [data-shelf]');await wait('.mp-collection[open]');
  assert(Math.abs(await list.evaluate(el=>el.scrollTop)-offset)<3,'回百景时恢复目录位置');
  assert.equal(await first('.mp-collection [data-real]').getAttribute('aria-pressed'),'true');
  await tap('.mp-collection [data-close]');
  console.log('通过地图缩放、城图荐读、今景和净画、旋转与缩放、分页和百景返回');
}
async function mapSheets(){
  await size(320,568);
  const clearBars=async s=>{
    await wait(s);await pause(480);
    const [head,sheet,bar]=await Promise.all(['.mp-top',s,'.mp-zoom'].map(k=>first(k).boundingBox()));
    assert(sheet.y>=head.y+head.height&&sheet.y+sheet.height<=bar.y&&sheet.x>=0&&sheet.x+sheet.width<=321,
      s+' 应在导航与缩放栏之间 '+JSON.stringify(sheet));
  };
  await tap('.mp-top [data-menu=paths]');await tap('[data-trail="杜甫"]');
  await wait('.mt-stop.here');await pause(1300);
  assert((await first('.mt-stop.here').boundingBox()).width>=36,'行迹地标应可点按');
  await clearBars('.mt-sheet');
  assert(await first('.mt-sheet').evaluate(el=>el.scrollHeight<=el.clientHeight+1),'翻页应始终可见');
  await shot('trail');
  await tap('.mt-ctrl [data-next]');await tap('.mt-ctrl [data-source]');await wait('.mt-source');
  await tap('.mt-sheet .mc-x');
  await tap('button[data-town=gusu]');await wait('.mp-city-seal');await pause(1400);
  await tap('.mp-city-seal');await clearBars('.mc-roll');
  await tap('.mr-eras [data-era="宋"]');
  await wait('.mr-eras [data-era="宋"][aria-pressed=true]');
  await clearBars('.mc-roll');await shot('city-roll');
  await tap('.mc-roll .mc-x');await go('#/map/luoyang');await clearBars('.mc-preview');
  await tap('.mc-preview [data-work]');await clearBars('.mc-read');
  await tap('.mc-read [data-info]');await wait('.mc-read .ms-src');await clearBars('.mc-read');
  await shot('poem-source');await tap('.mc-read .mc-x');
  console.log('通过短屏行迹、朝代筛选、地点诗笺与出处');
}
async function poemPages(){
  await size(320,568);
  await go('#/poem/fengqiao');await wait('.pm-root.ready');
  await tap('.pm-mode [data-k=read]');await pause(1750);
  const strip=first('.pm-strip');
  const bounds=await first('.pm-sheetgrp').boundingBox();
  assert(bounds.width>=290&&bounds.x>=0&&bounds.x+bounds.width<=321,'短诗应铺满可用宽度');
  await shot('stele-read');
  await go('#/poem/denggao');await wait('.pm-root.ready:not(.closing)');
  await tap('.pm-mode [data-k=read]');await pause(1800);
  assert(await strip.evaluate(el=>el.scrollWidth>el.clientWidth&&el.scrollHeight<=el.clientHeight+1),'长卷高度应适配短屏');
  if(client){
    await gesture(58,308,205,-2);
    assert(await strip.evaluate(el=>el.scrollLeft < -50),'从右到左滑读长卷');
  }
  await tap('.pm-ctxbtn');await wait('.pm-root.ctx-on');await tap('.pm-cx-x');
  await tap('.pm-back');await gone('.pm-root');
  console.log('通过短屏诗碑、横卷和背景资料');
}
try{
  await sky();await mapAndAlbum();await mapSheets();await poemPages();
  assert.deepEqual(errors,[]);
}catch(e){
  await shot('failure');
  console.error(page.url(),errors);
  throw e;
}finally{await browser.close();}
