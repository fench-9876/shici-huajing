import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cnbDestination, correction, project, readSupport } from '../src/ui/publication.ts';
import { onRequestGet } from '../edge-functions/api/support.js';

const profile = 'https://cnb.cool/users/test-maintainer';
const site = 'https://example.org/shici-huajing/';
const current = new URL(site + '?next=https://other.example#/w/2026');

test('赞赏码和收款主页一起验证。拒绝被替换的图片、网址、预览站和截断内容', async () => {
  const bytes = (value) => new TextEncoder().encode(JSON.stringify(value)).buffer;
  const card = { profile, image: '/9j/2Q==' };
  const data = bytes(card);
  const sha = raw => createHash('sha256').update(new Uint8Array(raw)).digest('hex');
  const pin = sha(data);
  assert.equal((await readSupport(data,pin,site,current)).profile,profile);
  await assert.rejects(readSupport(data,pin,site,new URL('https://preview.example.org/')));
  await assert.rejects(readSupport(data.slice(0,8),pin,site,current));
  for (const changed of [{...card,profile:profile+'2'}, {...card,image:'/9j/FQ=='}]) {
    await assert.rejects(readSupport(bytes(changed),pin,site,current));
  }
  for (const bad of [{...card,profile:'https://evil.invalid/'}, {...card,image:'<svg/>'}]) {
    const raw=bytes(bad);
    await assert.rejects(readSupport(raw,sha(raw),site,current));
  }
});

test('腾讯云仅为 HTTPS 正式网址提供赞赏图，不转发请求头、参数或认证信息', async t => {
  const mocked=t.mock.method(globalThis, 'fetch', async () => Response.json({ok:true}));
  const request = url => onRequestGet({request:new Request(url,{headers:{Cookie:'test=example'}})});
  for (const url of ['http://www.shici-huajing.cn/api/support', 'https://preview.edgeone.dev/api/support',
    'https://www.shici-huajing.cn/api/support?profile=changed']) {
    assert.equal((await request(url)).status,404);
  }
  assert.equal(mocked.mock.callCount(),0);
  assert.equal((await request('https://www.shici-huajing.cn/api/support')).status,200);
  assert.deepEqual(mocked.mock.calls[0].arguments, ['https://fench-9876.github.io/shici-huajing/support.json',{redirect:'manual'}]);
  mocked.mock.mockImplementation(async () => new Response('<html>'));
  assert.equal((await request('https://www.shici-huajing.cn/api/support')).status,503);
});

test('CNB /u/ 个人主页保留大小写，根域和项目路径分别匹配', () => {
  const user = 'https://cnb.cool/u/cnb.Test_012-ab';
  const root = 'https://www.example.org/';
  assert.equal(cnbDestination(user,root,new URL(root+'#/')),user);
  assert.equal(cnbDestination(user,site,current),user);
  assert.equal(cnbDestination(user,root,current),null);
  assert.equal(cnbDestination(user,root,new URL('http://www.example.org/')),null);
  for (const url of [user+'/repos',user+'?next=someone',user+'#extra','https://cnb.cool/u/', 'https://cnb.cool/u/id%2Fmore', 'https://cnb.cool/group', 'https://cnb.cool/u/user/../../profile']) {
    assert.equal(cnbDestination(url,site,current),null);
  }
});

test('只有正式站可显示指定的 CNB 主页，参数和哈希不能改写收款人', () => {
  assert.equal(cnbDestination(profile,site,current),profile);
  assert.equal(cnbDestination(profile,site,new URL(site+'index.html')),profile);
  for (const url of ['https://example.org/', 'http://example.org/shici-huajing/', 'https://preview.example.org/shici-huajing/', 'https://example.org/shici-huajing-copy/']) {
    assert.equal(cnbDestination(profile,site,new URL(url)),null);
  }
});
test('不配置、拼错、异域、账号中带密码或存在跳转参数都禁用赞赏', () => {
  assert.equal(cnbDestination(profile,'',current),null);
  for (const invalid of ['', 'broken', 'https://cnb.cool.evil.invalid/u', 'https://host@cnb.cool/u', 'https://cnb.cool/', 'http://cnb.cool/u', 'https://cnb.cool/u?url=evil', 'https://cnb.cool/u#other', 'https://cnb.cool/a/b/c', 'https://cnb.cool/name/repo']) {
    assert.equal(cnbDestination(invalid,site,current),null);
  }
});
test('校勘草稿保留作品位置与出处，不发送用户所在页的查询参数', () => {
  const draft = correction({author:'苏轼', title:'题西林壁 & #', source:'卷次待考', route:'#/poem/xilin'});
  const url=new URL(draft.href);
  assert.equal(url.origin+url.pathname,project+'/issues/new');
  assert.equal(url.searchParams.get('body'),draft.body);
  assert.match(draft.body,/题西林壁 & #/);
  assert.match(draft.body,/#\/poem\/xilin/);
  assert.ok(!draft.body.includes('https://other.example'));
  assert.match(correction().body,/所据|版本/);
});
