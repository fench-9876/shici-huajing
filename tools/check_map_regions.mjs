/* 从全国到河西，缩回一方时检查框题、叠印和浮层的交互边界。 */
import assert from 'node:assert/strict';
import { source } from './collection/editions.mjs';

export async function checkRegions({page,click,find,wait,visible,seal,settle,photo}){
  const regions=Object.values(JSON.parse(source('terrain/regions.json')));
  await page.emulateMedia({reducedMotion:'reduce'});
  for(const [width,height] of [[1600,900],[1440,850],[1280,720],[1024,768],[768,1024],[390,844],[320,568],[568,320]]){
    await page.setViewportSize({width,height});
    await page.waitForTimeout(250);
    const clashing=await page.evaluate(()=>{
      const nodes=[...document.querySelectorAll('.mp .boxlab,.mp-legend,.mp-top,.mp-title,.lens-sw.ls-map,.mp-zoom')]
        .filter(e=>e.offsetWidth&&getComputedStyle(e).visibility!=='hidden'&&Number(getComputedStyle(e).opacity)>.1);
      const overlaps=(a,b)=>Math.min(a.right,b.right)>Math.max(a.left,b.left)&&Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top);
      return nodes.flatMap((e,i)=>nodes.slice(i+1).filter(q=>overlaps(e.getBoundingClientRect(),q.getBoundingClientRect()))
        .map(q=>[e.textContent,q.textContent]));
    });
    assert.deepEqual(clashing,[],'区域题签重叠 '+width+' × '+height);
  }
  await page.setViewportSize({width:1600,height:900});
  await page.waitForTimeout(350);
  const hexi=regions.find(r=>r.route==='hexi');
  await click('.boxlab:has-text("河西")');await settle();
  assert.equal(await find('.mp-title small').textContent(),hexi.title);
  const marks=await visible();
  for(const id of hexi.highlights)assert(marks.includes(id),id+' 未显示');
  await photo('hexi');
  await seal('yumen');await wait('.ma-ready .ma-front');
  assert.equal(await find('.ma-front strong').textContent(),'玉门关');
  await click('.ma-top [data-back]');await wait('.mp-title');
  assert.equal(await find('.mp-title small').textContent(),hexi.title);
  await click('button[data-lv=nation]');await settle();
  await page.setViewportSize({width:390,height:844});
  await click('[data-menu=places]');
  assert.deepEqual(await page.locator('[data-region]').allTextContents(),regions.map(r=>r.name));
  await click('[data-region=hexi]');await settle();
  await seal('shazhou');await wait('.ma-ready [data-neighbors]');
  const number=()=>find('.ma-volume .mv-pager span').textContent();
  const start=await number();
  await click('[data-neighbors]');
  const target='.ma-near [data-near=yumen]';
  await wait(target);
  await find(target).dispatchEvent('wheel',{deltaY:120,bubbles:true,cancelable:true});
  assert.equal(await number(),start,'滚动邻近菜单不应翻页');
  await page.keyboard.press('ArrowRight');
  assert.equal(await number(),start,'邻近菜单展开时不应响应翻页键');
  await page.keyboard.press('Escape');
  assert.equal(await find('[data-neighbors]').getAttribute('aria-expanded'),'false');
  await click('[data-neighbors]');await click(target);await wait('.ma-ready .ma-front');
  assert.equal(await find('.ma-front strong').textContent(),'玉门关');
  await click('.ma-volume [data-work]');await wait('.ma-line');
  const text=await find('.ma-lines').textContent();
  await click('[data-info]');await wait('.ms-src');
  await page.keyboard.press('Escape');
  assert(!await find('.ms-src').isVisible());
  assert.equal(await find('.ma-lines').textContent(),text);
  await page.keyboard.press('Escape');await wait('.ma-volume');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.mp-album').count(),0);
  await page.goto('http://localhost/#/map/hexi');await settle();
  assert.equal(await find('.mp-title small').textContent(),hexi.title);
}
