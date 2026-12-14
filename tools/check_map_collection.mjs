/* 从生产包的目录实际进入每一个地点，包括共景的次地点。 */
import assert from 'node:assert/strict';

export async function checkCollection({page,paintings,photos,places,click,wait,find,photo}){
  const sites=paintings.flatMap(a=>a.sites);
  const byId=new Map(places.map(p=>[p.id,p]));
  const shelf='.mp-collection[open]';
  const viewer='dialog.mp-album[open]';
  const images=[];
  page.on('request',r=>{
    if(/\/img\/(album|now)\//.test(r.url()))images.push(r.url());
  });
  await page.emulateMedia({reducedMotion:'reduce'});
  const open=async()=>{await click('[data-menu=collection]');await wait(shelf);};
  const pick=async selector=>{
    await click(shelf+' '+selector);
    await wait(viewer+'.ma-ready');
  };
  const count=async()=>page.locator(shelf+' [data-plate]').count();
  const allSites=()=>page.locator(shelf+' .mp-sites button').evaluateAll(list=>list.map(b=>b.dataset.where));
  await open();
  assert.equal(await count(),paintings.length);
  assert.deepEqual(await allSites(),sites);
  const sections=[...new Set(paintings.map(a=>a.section))];
  await photo('directory');
  for(const section of sections){
    await click(shelf+' [data-section="'+section+'"]');
    assert.equal(await count(),paintings.filter(a=>a.section===section).length);
  }
  await click(shelf+' [data-section=""]');
  await click(shelf+' [data-real]');
  assert.deepEqual((await allSites()).sort(),Object.keys(photos).sort());
  await click(shelf+' [data-real]');
  assert(images.every(s=>s.endsWith('.tile.webp')),'只翻目录不应下载画稿或实景');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator(shelf).count(),0);
  // 首次请求就模拟断线，避免 WebKit 直接命中已经解码的实景图。
  const test=Object.keys(photos)[0];
  await open();await click(shelf+' [data-section=""]');
  await pick('.mp-sites [data-where="'+test+'"]');
  await page.route('**/img/now/*',route=>route.abort(),{times:1});
  await click(viewer+' [data-now]');await wait('.ma-print button:not([hidden])');
  await click('.ma-print button');await wait('.ma-print img');
  await find('.ma-print img').evaluate(img=>img.decode());
  assert.match(await find('.ma-print img').getAttribute('src'),/retry=/);
  await click('.ma-rejoin');await click(viewer+' [data-back]');
  // 未缓存的浅色画面也能断线阅读，恢复网络后重试。
  const light=paintings.find(a=>a.slot.endsWith('l')&&!a.sites.includes(test));
  const artRoutes='**/img/album/'+light.id+'.*';
  await page.route(artRoutes,route=>route.abort());
  await open();await click('[data-plate="'+light.id+'"] .mp-tile');
  await wait('.ma-failed [data-retry-art]');
  await click(viewer+' .mr-line');await wait('.ma-line');
  await page.unroute(artRoutes);
  await click('[data-retry-art]');await wait('.ma-ready .ma-line');
  assert.match(await find('.ma-picture').evaluate(img=>img.currentSrc),/retry=/);
  await page.keyboard.press('Escape');await page.keyboard.press('Escape');
  images.length=0;
  const counts={sites:0,photos:0,works:0};
  for(const art of paintings){
    for(const id of art.sites){
      const p=byId.get(id),record=photos[id];
      await open();
      await pick('.mp-sites [data-where="'+id+'"]');
      const d=find(viewer);
      assert.equal(await d.getAttribute('data-art'),art.id);
      assert.equal(await find('.ma-front strong').textContent(),p.name,id);
      assert((await find('.ma-utility a').evaluate(a=>new URL(a.href).pathname)).endsWith('/'+art.original));
      assert.equal(await find('.ma-utility a').getAttribute('download'),art.title+'.png');
      const url=await find('.ma-picture').evaluate(async img=>{await img.decode();return img.currentSrc;});
      const path=new URL(url).pathname;
      assert(path.endsWith(art.screen)||path.endsWith(art.preview),id+' '+url);
      assert.equal(await d.locator('[data-now]').count(),Number(!!record));
      const entries=await d.evaluate(async root=>{
        await document.fonts.ready;
        const result=[];
        const move=k=>root.querySelector('[data-'+k+']');
        for(let i=0;i<50;i++){
          for(const b of root.querySelectorAll('.mr-line')){
            result.push([+b.dataset.work,b.querySelector('.mv-title').textContent,b.querySelector('.mv-who').textContent]);
          }
          if(move('next').disabled)break;
          move('next').click();
        }
        while(!move('prev').disabled)move('prev').click();
        return result;
      });
      assert.deepEqual(entries,p.poems.map(q=>[q.work,q.t,(q.era?q.era+' · ':'')+q.a]),id+' 诗卷错配');
      counts.works+=entries.length;
      const work=id===art.site?art.work:p.poems[0].work;
      const expected=p.poems.find(q=>q.work===work);
      const button=viewer+' [data-work="'+work+'"]';
      for(let i=0;i<30&&!await find(button).count();i++)await click(viewer+' [data-next]');
      const pageNo=await find(viewer+' .mv-pager span').textContent();
      await click(button);await wait(viewer+' .ma-line');
      assert.equal(await find('.ma-title').textContent(),expected.t,id);
      assert.equal(await find('.ma-byline button').textContent(),expected.a,id);
      const reading=()=>find('.ma-lines').textContent();
      const text=await reading();
      assert(text.length,id);
      if(record){
        await click(viewer+' [data-now]');
        await wait('.ma-print img');
        const src=await find('.ma-print img').evaluate(async img=>{await img.decode();return img.currentSrc;});
        assert(new URL(src).pathname.endsWith(record.src),id);
        const fig=find('.ma-photo');
        for(const label of [record.caption,record.artist,record.license])assert((await fig.textContent()).includes(label));
        const links=await fig.locator('a').evaluateAll(list=>list.map(a=>a.getAttribute('href')));
        assert.deepEqual(links,[record.source,record.licenseURL]);
        if(counts.photos%2===0)await page.keyboard.press('Escape');else await click('.ma-rejoin');
        assert.equal(await page.locator('.ma-photo').count(),0);
        assert.equal(await reading(),text);
        counts.photos++;
      }
      await click(viewer+' [data-quiet]');
      assert.equal(await page.locator(viewer+' .mc').count(),0);
      await page.keyboard.press('Escape');
      assert.equal(await reading(),text);
      await click(viewer+' [data-back]');
      assert.equal(await find(viewer+' .mv-pager span').textContent(),pageNo);
      await click(viewer+' [data-back]');
      assert.equal(await page.locator('.mp-album,.mp .mc').count(),0,id+' 未回到地图');
      counts.sites++;
    }
    if((paintings.indexOf(art)+1)%10===0)console.log(art.section,art.title,counts);
  }
  assert.equal(counts.photos,Object.keys(photos).length);
  assert.equal(counts.sites,sites.length);
  assert(!images.some(s=>s.endsWith('.png')),'阅读时不应加载印刷稿');
  console.log('逐处校验',counts);
  // 在小屏卷末点选摘句，返回后保留筛选和翻到的位置。
  await page.setViewportSize({width:390,height:844});
  await open();
  const last=paintings.at(-1);
  await click(shelf+' [data-section="'+last.section+'"]');
  const which='[data-plate="'+last.id+'"] .mp-excerpt';
  await find(which).scrollIntoViewIfNeeded();
  const scroll=()=>find('.mp-sheets').evaluate(el=>el.scrollTop);
  const y=await scroll();
  await pick(which);
  await wait('.ma-line');
  assert.equal(await find('.ma-title').textContent(),byId.get(last.site).poems.find(q=>q.work===last.work).t);
  await page.keyboard.press('Escape');await page.keyboard.press('Escape');
  await open();
  assert(Math.abs(await scroll()-y)<3,'目录滚动位置丢失');
  assert.equal(await find(shelf+' [data-section][aria-pressed=true]').textContent(),last.section);
  await click(shelf+' [data-close]');
  await page.goto('http://localhost/#/map/collection');await wait(shelf);
  await page.keyboard.press('Escape');
  await page.goto('http://localhost/#/map/fenghuangtai/59210');await wait('.ma-line');
  assert.match(await find('.ma-title').textContent(),/凤凰台/);
  assert.equal(await find('.ma-byline button').textContent(),'朱存');

  // 常规浏览只会命中浏览器选中的尺寸。另逐幅解码三档成品，含未滚进视口的图录末页。
  const assets=paintings.flatMap(p=>[[p.tile,448],[p.preview,p.thumbWidth],[p.screen,p.width]]);
  const bad=await page.evaluate(async files=>{
    const failures=[];
    for(let i=0;i<files.length;i+=4){
      await Promise.all(files.slice(i,i+4).map(async ([url,width])=>{
        const img=new Image();
        img.src=url;
        try{
          await img.decode();
          if(img.naturalWidth!==width||Math.abs(img.naturalHeight-width*9/16)>1)failures.push(url);
        }catch{failures.push(url);}
      }));
    }
    return failures;
  },assets);
  assert.deepEqual(bad,[],'画册浏览用图解码失败');
  console.log('解码核验',assets.length,'张');
}
