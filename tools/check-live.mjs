// 用户可从仓库之外打开的页面，使用无登录状态的新浏览器。不会提交校勘或打开收款页。
import { chromium } from 'playwright-core';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import assert from 'node:assert/strict';

const base = new URL(process.env.SITE_URL || 'https://fench-9876.github.io/shici-huajing/');
assert(base.protocol === 'https:' && base.pathname.endsWith('/') && !base.search && !base.hash);
const hash = data => createHash('sha256').update(data).digest('hex');
const bin = process.env.HOME + '/Library/Caches/ms-playwright/chromium_headless_shell-1217/chrome-headless-shell-mac-arm64/chrome-headless-shell';
const browser = await chromium.launch({
  executablePath: process.env.SITE_BROWSER || (existsSync(bin) ? bin : undefined),
  args: ['--enable-unsafe-swiftshader']
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', acceptDownloads: true });
  page.setDefaultTimeout(60000);
  const failures = [];
  page.on('pageerror', e => failures.push(e.message));
  page.on('response', r => { if (r.status() >= 400) failures.push(r.status() + ' ' + new URL(r.url()).pathname); });
  await page.route('**/*', route => {
    if (route.request().url().startsWith(base.href)) return route.continue();
    failures.push('跨站请求 ' + new URL(route.request().url()).origin);
    return route.abort();
  });
  const sums = await page.request.get(new URL('SHA256SUMS.txt', base).href, { maxRedirects: 0 });
  assert.equal(sums.status(), 200);
  const manifest = await sums.text();
  const expected = new Map(manifest.trim().split('\n').map(row => [row.slice(66), row.slice(0,64)]));
  assert.equal([...expected.keys()].filter(k => /^img\/album\/.*\.png$/.test(k)).length, 100);
  if (process.argv.includes('--compare')) {
    assert.equal(hash(manifest),hash(readFileSync('dist/SHA256SUMS.txt')),'本地与线上清单不同，请核对提交、构建环境变量及 CDN 缓存。');
    console.log('本地与线上清单完全一致，',expected.size,'项。');
  }
  const home = await page.goto(base.href, {waitUntil: 'domcontentloaded'});
  assert.equal(home.status(), 200);
  assert.equal(hash(await home.body()), expected.get('index.html'));
  assert.equal(await page.title(), '诗词画境');
  await page.waitForFunction(() => window.__ws?.titles.ready && window.__ws.frames() > 0);
  const n = await page.evaluate(() => window.__ws.st.n);
  assert(n > 0);
  await page.locator('.hj-brand').click();
  const source = await page.locator('.hj-copy a').first().getAttribute('href');
  assert.match(source, /^https:\/\/github\.com\/fench-9876\/shici-huajing(?:\/tree\/[0-9a-f]{40})?$/);
  console.log('主页与星图已载入，共', n, '篇。源码', source);
  await page.keyboard.press('Escape');
  if (process.env.VITE_SUPPORT_CNB || process.env.VITE_SUPPORT_DIGEST) {
    assert.equal(await page.locator('.hj-tip').innerText(),'赏');
    const clicked = [];
    page.on('request',r=>{if(/\/(?:api\/support|support\.json)$/.test(r.url())) clicked.push(r.url());});
    assert.equal(await page.evaluate(()=>performance.getEntriesByType('resource').some(r=>/\/(?:api\/support|support\.json)$/.test(r.name))),false);
    await page.locator('.hj-tip').click();
    if (process.env.VITE_SUPPORT_DIGEST) {
      const img=page.locator('.hj-code img');
      await img.waitFor({timeout:16000});
      assert.equal(clicked.length,1);
      const info=await img.evaluate(el=>[el.naturalWidth,el.naturalHeight,el.getBoundingClientRect().width]);
      assert.ok(info[0]>0 && info[1]>0 && info[2]>=200);
      const bytes=Buffer.from((await img.getAttribute('src')).split(',')[1],'base64');
      const profile=await page.locator('.hj-panel footer a').getAttribute('href');
      assert.equal(hash(JSON.stringify({profile,image:bytes.toString('base64')})),process.env.VITE_SUPPORT_DIGEST);
      if (process.env.CHECK_QR_SHA) assert.equal(hash(bytes),process.env.CHECK_QR_SHA);
      console.log('单击展示赞赏码，原图指纹和主页均匹配。尺寸', info.join(' / '));
    }
    if (process.env.VITE_SUPPORT_CNB) assert.equal(await page.locator('.hj-panel footer a').getAttribute('href'), process.env.VITE_SUPPORT_CNB);
    await page.keyboard.press('Escape');
    await page.keyboard.press('+');
    await page.locator('.hj-tip i').waitFor();
    if (process.env.VITE_SUPPORT_DIGEST) {
      await page.locator('.hj-tip').click();
      await page.locator('.hj-code img').waitFor({timeout:16000});
      await page.keyboard.press('Escape');
    }
  } else {
    assert.equal(await page.locator('.hj-tip').isVisible(), false, '若正式站已开启赞赏，请提供 VITE_SUPPORT_CNB 核对链接');
  }
  await page.goto(base.href + '#/w/14659');
  await page.locator('.ws-card.on .hj-review').click();
  const issue = new URL(await page.locator('.hj-panel footer a').getAttribute('href'));
  assert.match(issue.searchParams.get('title'), /张继《枫桥夜泊》/);
  assert.match(issue.searchParams.get('body'), /#\/w\/14659/);
  assert.match(await page.locator('.ws-card.on').innerText(), /月落乌啼/);
  await page.keyboard.press('Escape');
  console.log('已读《枫桥夜泊》，校勘草稿正确。');
  await page.goto(base.href + '#/map/collection');
  const shelf = page.locator('.mp-collection[open]');
  await shelf.waitFor();
  assert.equal(await shelf.locator('[data-plate]').count(),100);
  await shelf.locator('[data-plate="fengqiao-night"] .mp-excerpt').click();
  const viewer = page.locator('dialog.mp-album[open].ma-ready');
  await viewer.waitFor();
  const download = page.waitForEvent('download');
  await viewer.locator('a[download]').click();
  const png = await download;
  const file = readFileSync(await png.path());
  assert.equal(hash(file),expected.get('img/album/fengqiao-night.png'));
  console.log('画册共 100 幅。存画成功，原图及 SHA-256 一致。',png.suggestedFilename(),file.length,'bytes');
  await png.delete();
  await page.goto(base.href+'credits.html');
  assert.match(await page.locator('body').innerText(), /诗词画境/);
  assert.deepEqual(failures, []);
  console.log('未发现站外加载、页面异常或 HTTP 错误。');
} finally {
  await browser.close();
}
