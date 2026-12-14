/* 验收从磁盘直接打开的图录。只读取本地文件，不访问摄影来源页。 */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export async function checkGuide({page,root,paintings,photos,screenshots}){
  const file=path=>pathToFileURL(resolve(root,path)).href;
  const summary=file('collection/overview.html'),guide=file('collection/index.html');
  const links=paintings.map(a=>guide+'#p-'+a.id);
  await page.unroute('**/*');
  await page.route(/^https?:/,r=>r.abort());
  await page.goto(summary);
  const tiles=await page.evaluate(async()=>{
    await document.fonts.ready;
    await Promise.all(Array.from(document.images,i=>i.decode()));
    return Array.from(document.querySelectorAll('main a'),a=>[a.href,a.querySelector('img').src,a.querySelector('small').textContent]);
  });
  assert.deepEqual(tiles,paintings.map((a,i)=>[links[i],file('public/'+a.tile),String(i+1).padStart(3,'0')]));
  const sizes=[[1560,980],[1400,890],[1121,844],[980,720],[846,720],[768,1024],[571,720],[390,844],[320,568]];
  for(const [width,height] of sizes){
    await page.setViewportSize({width,height});
    const ok=await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&
      document.querySelector('aside a').getClientRects().length===1&&
      Array.from(document.querySelectorAll('.overview a')).every(a=>
        a.scrollWidth<=a.clientWidth+1&&a.querySelector('span').offsetHeight<30));
    assert(ok,'总览题签或卷首越界 '+width);
    if(width===1560&&screenshots){
      mkdirSync(resolve(root,'output'),{recursive:true});
      await page.screenshot({path:resolve(root,'output/百景总览.png'),fullPage:true});
    }
  }
  const hasPhoto=a=>a.sites.some(id=>photos[id]);
  const example=paintings.find(a=>a.sites.length>1&&hasPhoto(a))||paintings.find(hasPhoto);
  const n=paintings.indexOf(example);
  assert(n>=0,'没有带今景的条目');
  await page.locator('main a').nth(n).click();
  await page.waitForURL(links[n]);
  await page.evaluate(()=>document.fonts.ready);
  const rows=await page.evaluate(()=>Array.from(document.querySelectorAll('article'),el=>({
    id:el.id,verse:el.querySelector('blockquote').textContent,
    original:el.querySelector('a[download]').href,
    photos:Array.from(el.querySelectorAll('details p a:first-child'),a=>a.href)
  })));
  assert.deepEqual(rows,paintings.map(a=>({
    id:'p-'+a.id,verse:a.verse,original:file('public/'+a.original),
    photos:a.sites.filter(id=>photos[id]).map(id=>file('public/'+photos[id].src))
  })));
  await page.locator('article').nth(n).locator('summary').click();
  assert(await page.locator('article').nth(n).locator('details[open]').count());
  await page.evaluate(()=>document.querySelectorAll('details').forEach(el=>el.open=true));
  for(const [width,height] of sizes){
    await page.setViewportSize({width,height});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&
      Array.from(document.querySelectorAll('article')).every(a=>a.scrollWidth<=a.clientWidth+1)),'图录越界 '+width);
  }
  await page.locator('nav a[href="overview.html"]').click();
  await page.waitForURL(summary);
  console.log(tiles.length,'幅',Object.keys(photos).length,'处今景',sizes.length,'种视口');
}
