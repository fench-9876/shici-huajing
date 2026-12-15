// 用本地构建模拟项目子路径和正式网址。所有网络请求拦截在测试内，绝不打开真实收款页。
import { chromium, webkit } from 'playwright-core';
import { build } from 'vite';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';

const output=resolve('dist'), capture=process.argv.includes('--shots');
const shots=resolve('shots/site');
if(capture)mkdirSync(shots,{recursive:true});
const site='https://example.org/shici-huajing/';
const sample='https://cnb.cool/u/cnb.Test_012-ab';
const engine=process.argv.includes('--webkit')?webkit:chromium;
const bin=process.env.HOME+'/Library/Caches/ms-playwright/chromium_headless_shell-1217/chrome-headless-shell-mac-arm64/chrome-headless-shell';
const browser=await engine.launch({
  executablePath:process.env.SITE_BROWSER||(engine===chromium&&existsSync(bin)?bin:undefined),
  headless:true,args:engine===chromium?['--enable-unsafe-swiftshader']:[]
});
const fixture=mkdtempSync(resolve(tmpdir(),'huajing-check-'));
const errors=[];
async function open({mobile=false,base=site,hash='',demo=false,slowTitles,badStars=false,withoutGL=false}={}){
  const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:900},hasTouch:mobile});
  page.setDefaultTimeout(16000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{
    if(withoutGL && m.text().includes('Error creating WebGL context'))return;
    if(m.type()==='error')console.warn('console',m.text().slice(0,150));
  });
  if (withoutGL) await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(name, ...args) {
      return name.startsWith('webgl') ? null : getContext.call(this, name, ...args);
    };
  });
  await page.route('**/*',async route=>{
    const path=new URL(route.request().url());
    if(!path.href.startsWith(base)){errors.push('站外请求 '+path.origin+path.pathname);return route.abort();}
    const name=decodeURIComponent(path.pathname.slice(new URL(base).pathname.length))||'index.html';
    if (slowTitles && name === 'data/titles-0.txt') await slowTitles;
    if (badStars && name === 'data/stars.bin') return route.fulfill({status:200,body:'<html>not a star table</html>'});
    for(const folder of demo?[fixture,output]:[output]){
      const item=resolve(folder,name);
      if(item.startsWith(folder+sep)&&existsSync(item))return route.fulfill({path:item});
    }
    errors.push('缺失 '+name);return route.abort();
  });
  await page.goto(base+hash);
  assert.equal(await page.title(),'诗词画境');
  return page;
}
const picture=async(p,n)=>{ if(capture)await p.screenshot({path:resolve(shots,n+'.png')}); };
const visible=(page,selector)=>page.locator(selector).waitFor({state:'visible'});
const hidden=async(p,s)=>assert.equal(await p.locator(s).isVisible(),false,s+' 不应显示');
async function ready(page) {
  await page.waitForSelector('.ws-sky.ready');
  await page.waitForFunction(()=>window.__ws?.titles?.ready);
  await page.evaluate(()=>document.fonts.ready);
}
try{
  const first=await open();
  await ready(first);
  await hidden(first,'.hj-tip');
  await first.locator('.hj-brand').click();
  await visible(first,'dialog[open] a[href="./credits.html"]');
  await first.keyboard.press('Escape');
  await first.waitForFunction(()=>document.activeElement?.className==='hj-brand');
  await first.locator('.hj-edit').click();
  assert.match(await first.locator('.hj-panel footer a').getAttribute('href'),/^https:\/\/github.com\/fench-9876\/shici-huajing\/issues\/new\?/);
  await first.getByRole('button',{name:'继续阅读'}).click();
  await first.mouse.move(670,470);
  await first.mouse.wheel(0,-320);
  await first.waitForFunction(()=>window.__ws.view.z>1);
  await first.evaluate(()=>{location.hash='#/w/14660'});
  await visible(first,'.ws-card.on .hj-review');
  await hidden(first,'.hj-brand');
  await first.locator('.ws-card.on .hj-review').click();
  const href=await first.locator('.hj-panel footer a').getAttribute('href');
  assert.match(new URL(href).searchParams.get('body'),/#\/w\/14660/);
  await first.keyboard.press('Escape');
  await visible(first,'.ws-card.on');
  await first.evaluate(()=>{location.hash='#/map/fengqiao/14659'});
  await first.locator('button[data-info]').first().click();
  await first.locator('.ms-src .hj-review').click();
  assert.match(new URL(await first.locator('.hj-panel footer a').getAttribute('href')).searchParams.get('body'),/#\/map\/fengqiao\/14659/);
  await first.keyboard.press('Escape');
  await first.close();
  console.log('通过：无收款设置、校勘、诗笺、地图、子路径。');
  const delayed=Promise.withResolvers();
  const shared=await open({hash:'#/w/14660',slowTitles:delayed.promise});
  await shared.waitForFunction(()=>window.__ws?.titles?.done===3);
  await hidden(shared,'.ws-card.on');
  delayed.resolve();
  await visible(shared,'.ws-card.on .ws-ttl');
  assert.match(await shared.locator('.ws-card.on .ws-ttl').innerText(),/宇文晁/);
  await shared.evaluate(()=>{location.hash='#/w/999999999'});
  await shared.waitForFunction(()=>location.hash==='#/');
  await hidden(shared,'.ws-card.on');
  await shared.close();
  const waiting=Promise.withResolvers();
  const abandoned=await open({hash:'#/w/14660',slowTitles:waiting.promise});
  await abandoned.waitForFunction(()=>window.__ws?.titles?.done===3);
  await abandoned.evaluate(()=>{location.hash='#/'});
  await visible(abandoned,'.hj-brand');
  waiting.resolve();
  await ready(abandoned);
  await abandoned.waitForFunction(()=>window.__ws.frames()>5);
  await hidden(abandoned,'.ws-card.on');
  await abandoned.close();
  for(const options of [{badStars:true},{withoutGL:true}]){
    const failed=await open(options);
    await visible(failed,'.ws-retry');
    assert.match(await failed.locator('.ws-retry p').innerText(),options.withoutGL?/浏览器/:/网络/);
    await failed.getByRole('button',{name:'去地图读诗'}).click();
    await visible(failed,'.mp-collection[open]');
    assert.equal(await failed.locator('.mp-collection[open] [data-plate]').count(),100);
    await failed.close();
  }
  console.log('通过：题录延迟、离开旧链接、无效编号、错误星表与无 WebGL 时改用画册。');
  process.env.VITE_SUPPORT_SITE=site;
  process.env.VITE_SUPPORT_CNB=sample;
  process.env.VITE_SUPPORT_MOBILE='0';
  // 测试使用已有的山水画，不使用真实赞赏码。
  const testImage=readFileSync(resolve(output,'img/now/huangshan.jpg'));
  const record=JSON.stringify({profile:sample,image:testImage.toString('base64')});
  process.env.VITE_SUPPORT_DIGEST=createHash('sha256').update(record).digest('hex');
  await build({logLevel:'error',build:{outDir:fixture,copyPublicDir:false,emptyOutDir:false}});
  writeFileSync(resolve(fixture,'support.json'),record);
  const p=await open({demo:true});
  await ready(p);
  await visible(p,'.hj-tip span');
  await hidden(p,'.hj-tip i');
  await p.waitForFunction(()=>Number(getComputedStyle(document.querySelector('.ws-gl')).opacity)>.98);
  await picture(p,'first');
  assert.equal(await p.locator('.hj-code img').count(),0);
  assert.equal(await p.evaluate(()=>performance.getEntriesByType('resource').some(r=>r.name.endsWith('support.json'))),false);
  await p.locator('.hj-tip').click();
  await visible(p,'.hj-code img');
  assert.ok(await p.locator('.hj-code img').evaluate(el=>el.complete && el.naturalWidth>0));
  assert.equal(await p.locator('.hj-panel footer a').getAttribute('href'),sample);
  assert.equal(await p.locator('.hj-panel footer a').getAttribute('target'),'_blank');
  await picture(p,'support');
  const z=await p.evaluate(()=>window.__ws.view.z);
  await p.keyboard.press('+');
  assert.equal(await p.evaluate(()=>window.__ws.view.z),z);
  await p.keyboard.press('Escape');
  await p.keyboard.press('+');
  await visible(p,'.hj-tip i');
  await hidden(p,'.hj-edit');
  await p.keyboard.press('-');
  await visible(p,'.hj-tip i');
  const box=await p.locator('.hj-tip').boundingBox();
  assert.ok(box.width>=44 && box.height>=44);
  await picture(p,'explore');
  await p.route('**/support.json',route => route.fulfill({json:{profile:sample,image:'bad'}}));
  await p.locator('.hj-tip').click();
  await visible(p,'.hj-code.unavailable');
  assert.equal(await p.locator('.hj-code img').count(),0);
  assert.equal(await p.locator('.hj-panel footer a').getAttribute('href'),sample);
  await p.keyboard.press('Escape');
  await p.evaluate(()=>{location.hash='#/poem/fengqiao'});
  await visible(p,'.pm-root .hj-review');
  await hidden(p,'.hj-tip');
  await p.close();
  const mobile=await open({mobile:true,demo:true});
  await ready(mobile);
  await hidden(mobile,'.hj-tip');
  await mobile.waitForFunction(()=>Number(getComputedStyle(document.querySelector('.ws-gl')).opacity)>.98);
  await picture(mobile,'phone');
  await mobile.locator('.ws-search input').fill('李白');
  await mobile.locator('.ws-search input').press('Enter');
  await visible(mobile,'.ws-pill.on');
  assert(await mobile.locator('#sky-layer.exploring').count());
  await mobile.waitForFunction(()=>window.__ws.view.z>1);
  await picture(mobile,'phone-search');
  for (const width of [320, 360, 390, 430, 680]) {
    await mobile.setViewportSize({width,height:width===320?568:844});
    await mobile.evaluate(()=>document.fonts.ready);
    assert(await mobile.locator('.ws-pill b').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'人名被裁切 '+width);
    assert(await mobile.evaluate(()=>{
      const edges=[...document.querySelectorAll('.ws-edge.on')].map(el=>el.getBoundingClientRect());
      return edges.length<2||edges[0].right<edges[1].left;
    }),'东西提示重叠 '+width);
    await mobile.evaluate(()=>{location.hash='#/w/14659'});
    await visible(mobile,'.ws-card.on .ws-ttl');
    await hidden(mobile,'.lens-sw');
    await mobile.waitForFunction(()=>getComputedStyle(document.querySelector('.ws-card.on')).opacity==='1');
    await mobile.evaluate(()=>document.fonts.ready);
    await picture(mobile,'phone-verse-'+width);
    const sizes=await mobile.locator('.ws-card.on').evaluate(el=>{
      const paper=el.querySelector('.ws-paper'),canvas=el.querySelector('.pm-mat'),scroller=el.querySelector('.ws-cols');
      return {card:el.clientWidth,paper:paper.clientWidth,canvas:canvas.clientWidth,excess:scroller.scrollWidth-scroller.clientWidth};
    });
    assert.equal(sizes.card,sizes.paper,'纸张与诗笺宽度不一 '+width);
    assert.equal(sizes.paper,sizes.canvas,'纹理与纸张宽度不一 '+width);
    assert(sizes.excess<=1,'枫桥绝句应在一屏读完 '+width+' 溢出 '+sizes.excess);
    await mobile.locator('.ws-card.on .ws-x').tap();
    await mobile.waitForFunction(()=>!document.querySelector('.ws-card'));
    await visible(mobile,'.lens-sw');
  }
  console.log('通过：320、360、390、430、680 像素宽度的题名、纸张、正文、搜索和地平线提示。');
  await mobile.close();
  const fork=await open({base:'https://preview.example.org/',demo:true});
  await hidden(fork,'.hj-tip');await fork.close();
  const deep=await open({hash:'#/map/collection',demo:true});
  await visible(deep,'#map-layer.on');await hidden(deep,'.hj-tip');await deep.close();
  assert.deepEqual(errors,[]);
  console.log('通过：仅正式站显示、赞赏弹窗、探索收起、移动端、搜索、分享直达与预览禁用。');
} catch(error) {
  console.error('页面异常',errors);
  for (const context of browser.contexts()) for (const page of context.pages()) await picture(page,'failure');
  throw error;
} finally {
  await browser.close();
  rmSync(fixture,{recursive:true,force:true});
}
