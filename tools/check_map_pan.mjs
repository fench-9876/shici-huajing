/* node tools/check_map.mjs --pan。观察实际送入画布的视野和绢纹，记录手势中的每一帧。 */
import assert from 'node:assert/strict';

export async function checkPan({page,places,click,settle,wait,visible,wk}){
  await page.evaluate(()=>{
    const map=document.getElementById('map-layer'),r=map._R;
    const draw=r.draw.bind(r);
    window.framesSeen=[];
    r.draw=(v,overlay)=>{
      window.framesSeen.push({...v,city:overlay.city});
      draw(v,overlay);
    };
  });
  const frames=async()=>page.evaluate(async()=>{
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
    return window.framesSeen;
  });
  const last=async()=>(await frames()).at(-1);
  const reset=()=>page.evaluate(()=>{window.framesSeen=window.framesSeen.slice(-1);});
  const near=(a,b,epsilon=.02)=>assert(Math.abs(a-b)<epsilon,a+' ≠ '+b);
  const screen=(v,home)=>[(v.cx-home.cx)*v.z*v.f,(v.cy-home.cy)*v.z*v.f];
  function inside(v,home){
    assert.equal(v.city,home.city);
    const [x,y]=screen(v,home);
    assert(Math.abs(x)<=Math.max(0,1600*v.f*v.z/home.z-v.W)/2+.02,'横向越界 '+x);
    assert(Math.abs(y)<=Math.max(0,900*v.f*v.z/home.z-v.H)/2+.02,'纵向越界 '+y);
  }
  async function drag(x,y,X,Y,fling=false){
    await page.mouse.move(x,y);await page.mouse.down();
    await page.mouse.move(X,Y,{steps:fling?3:8});
    if(!fling)await page.waitForTimeout(130);
    await page.mouse.up();
  }
  const wheel=async(x,y,dx,dy)=>{
    await page.mouse.move(x,y);await page.mouse.wheel(dx,dy);await page.waitForTimeout(dy?720:120);
  };
  let home;
  for(const id of [...places.filter(p=>p.inner&&p.id!=='gusu').map(p=>p.id),'gusu']){
    await click('[data-town='+id+']');await settle();
    home=await last();assert.equal(home.city,id);await reset();
    await drag(850,420,1440,760,true);
    await wheel(740,500,350,0);await page.keyboard.press('ArrowUp');
    for(const v of await frames()){
      inside(v,home);near(v.ox,home.ox);near(v.oy,home.oy);
    }
  }
  // 城西向东进城，越过精绘区。甩到右边界后仍能沿边走，反向不滞留。
  await click('[data-area=gusu-west]');await settle();
  const west=await last();assert(west.z>home.z);
  await reset();
  for(let i=0;i<3;i++)await drag(1400,470,160,470);
  const east=await last();
  assert(east.cx>home.cx);
  // 最外侧地标可以移到中央，继续向外拖也能看到皋桥，不会落到城外大片空绢。
  const lastMark=Math.max(...places.filter(p=>p.parent==='gusu'&&p.xy).map(p=>p.xy[0]));
  assert((east.cx-home.cx)*home.z+800>=lastMark);
  assert((await visible()).includes('gaoqiao'));
  await drag(970,360,420,630);
  const along=await last();near(along.cx,east.cx);assert(along.cy<east.cy);
  await drag(420,630,470,630);
  assert((await last()).cx<east.cx);
  await drag(340,710,1530,140,true);
  await page.waitForTimeout(1150);
  for(const v of await frames()){
    inside(v,home);near(v.z,west.z);
    const [x,y]=screen(v,west);
    near(x,west.ox-v.ox);near(y,west.oy-v.oy);
  }
  // 窄屏城图高度已完整入屏时，只允许横向，横屏同理。
  for(const [width,height,locked] of [[390,844,1],[2200,360,0],[1600,900,-1]]){
    await page.setViewportSize({width,height});await page.waitForTimeout(190);
    const a=await last();inside(a,home);
    await page.keyboard.press('ArrowRight');await page.keyboard.press('ArrowUp');
    const b=await last();inside(b,home);
    if(locked>=0)near(screen(b,home)[locked],0);
  }
  await click('[data-town=gusu]');await settle();await reset();
  for(const dy of [-120,-120]){
    await wheel(320,365,0,dy);
    for(const v of await frames()){
      inside(v,home);
      near((home.cx+(320-800)/home.z-v.cx)*v.z+800,320);
      near((home.cy+(365-450)/home.z-v.cy)*v.z+450,365);
    }
  }
  assert((await last()).z>215);
  for(let i=0;i<7;i++)await wheel(320,365,0,120);
  const regional=await last();assert(regional.z<30&&!regional.city);
  await drag(720,450,960,450);
  near(screen(await last(),regional)[0],-240);
  // 以画面侧边的姑苏为焦点进城。城印随显影收向中央，途中不丢失、不反向。
  const region=await last();
  const [x,y]=screen(region,home);
  await reset();
  for(let i=0;i<3;i++)await wheel(800-x,450-y,0,-120);
  let offset=Math.hypot(x,y);
  for(const v of await frames()){
    const next=Math.hypot(...screen(v,home));
    if(v.z>30)assert.equal(v.city,home.city);
    assert(next<=offset+1,'偏心进城时跳位');
    offset=next;
  }
  near(offset,0);
  if(!wk){
    // 在窄屏上实际分开两指、平移，再松开。纸纹应只跟随平移的那部分行程。
    await page.setViewportSize({width:390,height:844});
    await click('[data-town=gusu]');await settle();
    const touch=await page.context().newCDPSession(page);
    await touch.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
    const send=async(type,x1,x2)=>{
      const touchPoints=type==='touchEnd'?[]:[x1,x2].map((x,id)=>({id,x,y:400}));
      await touch.send('Input.dispatchTouchEvent',{type,touchPoints});
      await page.waitForTimeout(130);
    };
    await send('touchStart',110,210);
    await send('touchMove',75,245);
    const a=await last();inside(a,home);assert(a.z>home.z);
    await send('touchMove',45,215);
    const b=await last();inside(b,home);near(b.ox-a.ox,-30);near(b.oy,a.oy);
    await send('touchEnd');await touch.detach();
    assert.equal(await page.locator('.mp.grab,.mp .mc,dialog.mp-album[open]').count(),0);
    await page.setViewportSize({width:1600,height:900});
  }
  // 诗中城外地名需要同屏，回读时保留原作。
  await page.goto('http://localhost/#/map/fengqiao/220184');
  await wait('dialog.ma-ready .ma-line');
  const link='dialog[open] .ma-line [data-to=wujiang]';
  while(!await page.locator(link).count()&&!await page.locator('dialog[open] [data-next]').isDisabled())
    await click('dialog[open] [data-next]');
  await click(link);await settle();
  assert.deepEqual((await visible()).sort(),['fengqiao','wujiang']);
  await click('.mp-recall');await wait('dialog.ma-ready .ma-line');
  assert.match(await page.locator('dialog[open] .ma-title').textContent(),/吴江放船至枫桥湾/);
}
