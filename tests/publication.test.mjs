import test from 'node:test';
import assert from 'node:assert/strict';
import { cnbDestination, correction, project } from '../src/ui/publication.ts';

const profile = 'https://cnb.cool/users/test-maintainer';
const site = 'https://example.org/shici-huajing/';
const current = new URL(site + '?next=https://other.example#/w/2026');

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
