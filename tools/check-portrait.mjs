// 手机竖屏交互验收。默认拦截到本地 dist，--live 只读访问已发布的站点。
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { chromium, webkit } from 'playwright-core';

const wk=process.argv.includes('--webkit'), live=process.argv.includes('--live');
const base=live?(process.env.SITE_URL||'https://fench-9876.github.io/shici-huajing/'):'https://example.org/shici-huajing/';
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
const emit=(type,points,firstId=1)=>client.send('Input.dispatchTouchEvent',{type,
  touchPoints:points.map(([x,y],id)=>({x,y,id:id+firstId,radiusX:4,radiusY:4}))});
// 由 Chromium 分发真实的多点触控序列，覆盖松开一指后继续移动的路径。
async function gesture(x,y,dx,dy,pinch=false){
  if(!client)return;
  const at=t=>pinch?[[x-36-dx*t,y-dy*t],[x+36+dx*t,y+dy*t]]:[[x+dx*t,y+dy*t]];
  await emit('touchStart',at(0));
  for(let i=1;i<=8;i++){await emit('touchMove',at(i/8));await pause(18);}
  if(pinch){
    await emit('touchEnd',[at(1)[1]],2);
    await emit('touchMove',[[x-24-dx,y-dy+8]]);
  }
  await pause(110);await emit('touchEnd',[]);await pause(320);
}

// 从当前视野里选取无题签遮挡的实际星点，用触屏坐标点选，核对打开的作品编号。
async function starTaps(){
  const zoom=async z=>{
    await page.evaluate(z=>window.__ws.flyTo({cx:window.__ws.xOfYear(750),vy:.38*(1-1/z),z},1),z);
    await page.waitForFunction(z=>Math.abs(window.__ws.R.U.uZ.value-z)<.001,z);
    await pause(350);
  };
  const sample=kind=>page.evaluate(kind=>{
    const {st,view,proj,R,meta}=window.__ws;
    const points=[],threshold=R.U.uThr.value-.05;
    for(let id=0;id<st.n;id++){
      if(Math.abs(st.x[id]-view.cx)*view.H*view.hy*view.z>view.W/2)continue;
      const {x,y}=proj(id);
      if(y>90&&y<view.H-50)points.push({id,x,y,b:st.b[id]/255});
    }
    for(const p of points.sort((a,b)=>b.b-a.b)){
      if(p.x<45||p.x>view.W-50||p.y<145||p.y>view.H-100||meta.curated[p.id])continue;
      const dx=kind==='offset'?19:kind==='nearer'?3:0;
      if(!document.elementFromPoint(p.x+dx,p.y)?.matches('.ws-gl'))continue;
      const near=points.filter(q=>q!==p&&Math.hypot(q.x-p.x,q.y-p.y)<(dx?50:10));
      if(kind==='nearer'){
        // 指尖离暗星 3px，亮星更远。旧的亮度加权仍可能选到亮星。
        const distance=q=>Math.hypot(q.x-p.x-dx,q.y-p.y);
        if(p.b>=threshold||near.some(q=>distance(q)<4.5)||!near.some(q=>q.b>=threshold&&distance(q)<6))continue;
      }
      if(kind==='dim'&&!(p.b<threshold&&near.length===0))continue;
      if(kind==='dense'&&!(p.b>=threshold&&near.filter(q=>q.b>=threshold).length>=2))continue;
      if(kind==='offset'&&(near.length||!document.elementFromPoint(p.x+26,p.y)?.matches('.ws-gl')))continue;
      if(near.some(q=>Math.hypot(q.x-p.x,q.y-p.y)<2))continue;
      if(kind==='slide'){
        const to=near.find(q=>!meta.curated[q.id]&&Math.hypot(q.x-p.x,q.y-p.y)>5&&
          !points.some(r=>r!==q&&Math.hypot(q.x-r.x,q.y-r.y)<2));
        if(!to)continue;
        return {...p,to};
      }
      return {...p,dx};
    }
  },kind);
  async function read(kind,drift=false){
    const p=await sample(kind);
    assert(p,'应能找到测试星点 '+kind);
    const {x,y,id}=p, before=await page.evaluate(()=>({...window.__ws.view}));
    const preview=page.waitForFunction(id=>{
      const el=document.querySelector('.ws-preview:not([hidden])');
      if(!el||el.dataset.star!==String(id))return false;
      const {x,y}=window.__ws.proj(id),box=el.getBoundingClientRect();
      return {visible:box.left>=0&&box.right<=innerWidth&&box.top>0&&box.bottom<innerHeight&&
        (box.bottom<y-40||box.top>y+40),title:el.querySelector('b').textContent,author:el.querySelector('small').textContent};
    },id);
    if(drift&&client){
      await emit('touchStart',[[x,y]]);
      for(const dx of [2,-2,2,-2,1])await emit('touchMove',[[x+dx,y+1]]);
      await emit('touchEnd',[]);
    }else await page.touchscreen.tap(x+p.dx,y);
    const seen=await (await preview).jsonValue();
    assert(seen.visible&&seen.title&&seen.author,'抬手后应在指尖之外看见对应的篇名与作者');
    await page.waitForFunction(()=>location.hash.startsWith('#/w/'));
    assert.equal(await page.evaluate(()=>location.hash),'#/w/'+id,'应点中目标作品 '+kind);
    await wait('.ws-card.on');await tap('.ws-card.on .ws-x');await gone('.ws-card');
    await gone('.ws-preview:not([hidden])');
    assert.deepEqual(await page.evaluate(()=>({...window.__ws.view})),before,'点星读诗不应改变视野');
    return p;
  }
  // Chromium 从捏合结束的位置直接点星，WebKit 先推至相同量级。
  if(client){
    await zoom(1);
    const z=await page.evaluate(()=>window.__ws.view.z);
    await gesture(195,385,65,0,true);
    assert(await page.evaluate(()=>window.__ws.view.z)>z*1.5,'双指放大星空');
    assert(await page.evaluate(()=>window.__ws.R.U.uBend.value<window.__ws.view.bend*.8),'推近时减小弧度');
    assert.equal(await page.locator('.ws-card,.pm-root').count(),0,'缩放后误点开诗页');
  }else await zoom(3);
  await read('dim');
  await zoom(5);
  await read('dense',true);
  await read('nearer');
  if(client){
    const {x,y,id,to}=await sample('slide');
    const before=await page.evaluate(()=>({...window.__ws.view}));
    const shown=i=>wait('.ws-preview[data-star="'+i+'"]:not([hidden])');
    await emit('touchStart',[[x,y]]);await shown(id);await pause(320);
    await emit('touchMove',[[to.x,to.y]]);await shown(to.id);
    await shot('sky-aim');
    await emit('touchEnd',[]);
    await wait('.ws-card.on');
    assert.equal(await page.evaluate(()=>location.hash),'#/w/'+to.id,'松手打开最后预览的作品');
    await tap('.ws-card.on .ws-x');await gone('.ws-card');
    assert.deepEqual(await page.evaluate(()=>({...window.__ws.view})),before,'滑选不应平移星图');
    await emit('touchStart',[[x,y]]);await shown(id);await emit('touchCancel',[]);
    await gone('.ws-preview:not([hidden])');await pause(320);
    assert.equal(await page.evaluate(()=>location.hash),'#/','取消手势不应打开诗页');
  }
  await zoom(26);
  const isolated=await read('offset');
  await page.touchscreen.tap(isolated.x+26,isolated.y);await pause(150);
  await page.touchscreen.tap(90,798);await pause(150);
  assert.equal(await page.evaluate(()=>location.hash),'#/','点空白和地景不应选中星点');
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
        aligned:R.U.uPortrait.value&&R.U.uHy.value===view.hy&&R.U.uBend.value===view.bend};
    });
    assert(layout.rise>4&&layout.rise<=9.01&&!layout.ground&&!layout.collisions&&layout.aligned,w+' 星空 '+JSON.stringify(layout));
  }
  await shot('sky');
  const star=await first('.ws-lb.on').getAttribute('data-star');
  assert.equal(await first('.ws-lb.on').evaluate(el=>getComputedStyle(el,'::before').pointerEvents),'none','题签光晕不能遮住星点');
  await tap('.ws-lb.on[data-star="'+star+'"]');
  await page.waitForFunction(()=>location.hash.startsWith('#/w/')||location.hash.startsWith('#/poem/'));
  if(page.url().includes('#/w/')){
    assert(page.url().endsWith('#/w/'+star));await tap('.ws-card.on .ws-x');await gone('.ws-card');
  }else{await tap('.pm-back');await gone('.pm-root');}
  if(client){
    const track=()=>page.evaluate(i=>window.__ws.proj(Number(i)),star);
    const before=await track();
    await gesture(292,410,-164,0);
    const after=await track();
    const arc=({x})=>{const d=x/195-1;return 390*.018*2*d*d/(1+d*d);};
    assert(before.x-after.x>120&&Math.abs(before.y-arc(before)-after.y+arc(after))<.05,'星位横移须沿浅弧，边缘不能突然下坠');
  }
  const search=async term=>{
    await tap('.ws-search input');await first('.ws-search input').fill(term);
    await tap('.ws-sug.on [data-n="0"]');await wait('.ws-pill.on .ws-takebtn');
    assert.equal(await first('.ws-pill b').textContent(),term);
  };
  const offset=()=>first('.sc-body').evaluate(e=>e.scrollTop);
  const closeBook=async()=>{await tap('.sc-back');await gone('.ws-spread');await tap('.ws-pill .ws-x');};
  const entry=name=>page.locator('.sc-years li').filter({has:page.getByRole('heading',{name,exact:true})}).first();
  const jump=async name=>{
    const index=await first('.sc-jump').evaluate((el,n)=>[...el.options].findIndex(o=>o.text.includes(n)),name);
    assert(index>0,'可跳至'+name);
    await first('.sc-jump').selectOption({index});await pause(150);
  };
  const checkBook=async()=>{
    await wait('.sc-book');
    const good=await page.evaluate(()=>{
      const sky=document.querySelector('.ws-sky');
      sky.scrollTo(80,80);
      const box=s=>document.querySelector(s).getBoundingClientRect();
      const page=box('.sp-portrait'),top=box('.sc-head'),body=box('.sc-body');
      return sky.scrollLeft===0&&sky.scrollTop===0&&Math.abs(page.left)<1&&Math.abs(page.right-innerWidth)<1&&
        Math.abs(page.top-(visualViewport?.offsetTop||0))<1&&top.bottom<=body.top+1&&body.bottom<=innerHeight+1&&
        !document.querySelector('.sp-head').offsetWidth&&document.querySelectorAll('.sc-body').length===1&&
        [...document.querySelectorAll('.sc-body,.sc-title,.sc-tools,.sc-years li')].every(e=>e.scrollWidth<=e.clientWidth+1)&&
        [...document.querySelectorAll('.sc-rail')].every(rail=>rail.clientWidth>100&&rail.scrollHeight<=rail.clientHeight+1);
    });
    assert(good,'年表应与屏幕对齐，标题和正文互不遮挡，每段作品独立横向排布');
  };
  await search('李白');await tap('.ws-takebtn');await wait('.sc-years li');
  await checkBook();await shot('life');
  assert.match(await entry('遇赦').innerText(),/早发白帝城/);
  await jump('安陆');
  const row=entry('安陆'),rail=row.locator('.sc-rail');
  const positions=()=>row.evaluate(li=>({
    y:li.querySelector('h3').getBoundingClientRect().top,
    left:li.querySelector('.sc-rail').scrollLeft,
    others:[...document.querySelectorAll('.sc-rail')].filter(r=>!li.contains(r)).map(r=>r.scrollLeft),
  }));
  const start=await positions(),reading=await offset(),box=await rail.boundingBox();
  assert(reading>100 && box.y>70 && box.y+box.height<844);
  await row.locator('[data-work]').first().tap();await wait('.pm-root[data-ready]');
  await tap('.pm-back');await gone('.pm-root');
  assert(Math.abs(await offset()-reading)<3,'从完整诗页返回应保留当前经历');
  if(client)await gesture(box.x+box.width*.8,box.y+70,-box.width*.64,0);
  else await row.getByRole('button',{name:'下一首'}).tap();
  await pause(200);
  const end=await positions();
  assert(end.left>box.width*.75&&Math.abs(start.y-end.y)<1,'翻作品时纵轴应保持原位 '+JSON.stringify(end));
  assert.deepEqual(end.others,start.others,'其他阶段不应一起横移');
  assert.match(await row.locator('.sc-num').innerText(),/2 \/ 2/);
  await shot('life-compare');
  await row.locator('[data-work]').nth(1).tap();await wait('.ws-card.on,.pm-root');
  await tap('.ws-card.on .ws-x,.pm-root .pm-back');await gone('.ws-card,.pm-root');
  assert(Math.abs(await offset()-reading)<3&&Math.abs((await positions()).left-end.left)<2,'读诗返回时保留两个方向的阅读位置');
  if(client){
    await gesture(box.x+80,box.y+110,2,-148);
    assert(await offset()>reading+65,'从诗笺上也可以纵向阅读年表');
    assert(Math.abs((await positions()).left-end.left)<2,'竖滑不应换诗');
  }
  await jump('作年待考');
  const tail=entry('作年待考');
  await tail.locator('input').evaluate(e=>{e.value=e.max;e.dispatchEvent(new Event('input'));});
  await pause(180);
  assert(await tail.locator('.sc-rail').evaluate(e=>e.scrollLeft>100000&&Math.abs(e.scrollLeft+e.clientWidth-e.scrollWidth)<2&&e.childElementCount<=7),'大集可直达末首且只渲染邻近作品');
  const tailY=await offset();
  await size(844,390);await wait('.sp-head');await size(390,844);await checkBook();
  assert(Math.abs(await offset()-tailY)<2,'旋转后应回到原先阅读的年表段落');
  assert(await tail.locator('.sc-rail').evaluate(e=>Math.abs(e.scrollLeft+e.clientWidth-e.scrollWidth)<2),'旋转后仍在末首');
  assert(Math.abs((await positions()).left-end.left)<2,'已翻过的段落也应恢复');
  await first('.sc-filter').selectOption('1');
  assert(await entry('蜀中').isVisible()&&await entry('遇赦').isVisible(),'筛选名篇保留生平');
  await closeBook();
  await search('王之涣');await tap('.ws-takebtn');await checkBook();
  assert.match(await first('.sc-rail').innerText(),/登鹳雀楼/);
  await closeBook();
  await search('安史之乱');await tap('.ws-takebtn');await wait('.sc-years li');
  await size(320,568);await checkBook();await shot('event');
  assert.match(await entry('长安陷落').locator('.sc-rail').innerText(),/旧历八月.*长安/);
  const input=first('.sc-find input');
  if(!live){
    // 截留全文请求，确保较晚到达的结果不会覆盖读者的重置。
    const delayed='**/data/text/*.bin',gate=Promise.withResolvers();
    await page.route(delayed,async route=>{await gate.promise;await route.fallback();},{times:1});
    const pending=page.waitForResponse(delayed);
    try{
      await tap('.sc-poets [data-p=杜甫]');
      assert.match(await first('.sc-status').textContent(),/正在查找/);
      await tap('.sc-reset');
    }finally{gate.resolve();}
    await pending;await pause(350);
    assert(await entry('后世回响').isVisible(),'重置后回到事件选篇');
  }
  await input.fill('杜甫');
  await size(320,278);await checkBook();await shot('event-input');
  await input.press('Enter');await size(320,568);
  await page.waitForFunction(()=>document.querySelector('.sc-rail button')?.textContent.includes('杜甫'));
  await checkBook();await jump('长安陷落');await shot('event-search');
  assert(await entry('长安陷落').locator('.sc-rail').isVisible(),'事件经过和诗应能同屏对照');
  await input.fill('古今無此人');await tap('.sc-find button');await wait('.sc-status');
  await gone('.sc-rail');assert(await entry('长安陷落').isVisible(),'无结果也要能读事件');
  await input.fill('');await wait('.sc-rail');
  await tap('.sc-poets [data-p=杜甫]');await tap('.sc-reset');
  await size(1280,800);await wait('.sp-head');await gone('.sc-book');
  assert(await page.evaluate(()=>window.__ws.view.bend===.085&&!window.__ws.R.U.uPortrait.value),'横版仍使用穹顶曲率');
  await size(390,844);await checkBook();assert.equal(await input.inputValue(),'');
  assert(await entry('后世回响').isVisible(),'已重置的搜索不会被旧结果覆盖');
  await closeBook();
  await search('月');await tap('.ws-takebtn');await wait('.ws-row .ws-tk');
  if(client){
    await gesture(296,497,-184,0);
    assert(await first('.ws-row').evaluate(e=>e.scrollLeft>50),'意象应可左右滑读');
  }
  await tap('.ws-back');await tap('.ws-pill .ws-x');
  // 点星会缓存正文分片，放在上面的延迟请求测试之后。
  await starTaps();
  console.log('通过星空浅弧、地景、题名与放大后点星、年表对读、横纵滑动与返回、输入法、事件搜索与意象');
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
  await tap('.pm-ctxbtn');await wait('.pm-root.ctx-on');await tap('.pm-cx-go[data-t=event]');
  await gone('.pm-root');await wait('.st-reader');
  console.log('通过短屏诗碑、横卷和背景资料');
}
async function stories(){
  const pager=first('.st-chapters select');
  const jump=async n=>{await pager.selectOption({index:n-1});assert(page.url().endsWith('/'+n));};
  const top=()=>first('.st-reader').evaluate(e=>e.scrollTop);
  const layout=async()=>{
    const boxes=await page.evaluate(()=>{
      const rect=s=>document.querySelector(s).getBoundingClientRect();
      const title=rect('.st-top'),body=rect('.st-reader'),bar=rect('.st-chapters'),
        map=rect('.st-map'),article=rect('.st-card'),reader=document.querySelector('.st-reader');
      return title.bottom<=body.top+1&&body.bottom<=bar.top+1&&bar.bottom<=innerHeight+1&&
        map.bottom<=article.top+1&&reader.scrollWidth<=reader.clientWidth+1&&rect('.st-axis').height===0;
    });
    assert(boxes,'故事标题、地图、正文、翻页栏互不遮挡');
  };
  await jump(1);await layout();assert(await first('.st-chapters .st-prev').isDisabled());
  await tap('.st-chapters .st-next');assert(page.url().endsWith('/2'));
  await jump(6);await pause(850);await shot('story');
  const who=first('.st-pp:not([data-nopath])');
  await who.scrollIntoViewIfNeeded();const old=await top();
  await who.tap();await wait('.st-path');await layout();assert.equal(await top(),0);
  await pause(980);await shot('story-person');
  await tap('.st-chapters .st-back');assert(Math.abs(await top()-old)<3,'返回行迹前的位置');
  await jump(12);await layout();
  await tap('.st-read');await wait('.pm-root.ready');await gone('.st-reader');
  await tap('.pm-back');await gone('.pm-root');await wait('.st-reader');
  assert(page.url().endsWith('/12'),'读诗返回原段落');
  await size(1280,800);await wait('.st-axis');await gone('.st-reader');
  await size(390,844);await wait('.st-reader');await layout();
  await go('#/story/t/dufu-libai/1');await wait('.st.thread');await layout();
  await tap('.st-pp[data-who=杜甫]');await tap('.st-star');await gone('.st-reader');
  await wait('.ws-pill.on .ws-takebtn');assert.equal(await first('.ws-pill b').textContent(),'杜甫');
  console.log('通过诗页进入故事、选段、行迹、返回、横竖屏切换和星空定位');
}
try{
  await sky();await mapAndAlbum();await mapSheets();await poemPages();await stories();
  assert.deepEqual(errors,[]);
}catch(e){
  await shot('failure');
  console.error(page.url(),errors);
  throw e;
}finally{await browser.close();}
