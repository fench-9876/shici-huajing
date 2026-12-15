// 只检查实际公开的静态目录。多余文件、错误分片或签名不一致都会阻断部署。
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, lstatSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { resolve } from 'node:path';
import { cnbDestination } from '../src/ui/publication.ts';

const root=resolve('dist');
const read=key=>readFileSync(resolve(root,key));
const json=key=>JSON.parse(read(key));
const index=read('index.html').toString();
assert(index.includes('<title>诗词画境</title>'));
assert(!/(?:href|src)="(?:\/|https?:\/\/(?!github\.com\/))/.test(index),'入口依赖了域名根路径或外站资源');
const allow=new Set(['index.html','credits.html','seal.svg','atlas.json','img/CREDITS.md','img/now/CREDITS.md',
  'fonts/map-ext-LICENSE.txt','fonts/x/slices.css','data/authors.json','data/titles-bright.json','data/meta.json','data/stars.bin',
  ...['AGPL-3.0','poetry-license','three','noto','wenkai','zhimang'].map(n=>'licenses/'+n+'.txt'),
  ...['map-ext','map-kai','wenkai','song-400','song-600','xing'].map(n=>'fonts/'+n+'.woff2'),
  ...['stele-blur','stele-s','reeds-s','lushan-s','kuimen-autumn','hanshi-poem'].map(n=>'img/'+n+'.jpg')]);
// 只在正式发布步骤合成。二维码分片不进入 Vite、源码或测试产物。
if (process.argv.includes('--support')) {
  const { VITE_SUPPORT_CNB: profile, VITE_SUPPORT_SITE: site, VITE_SUPPORT_DIGEST: digest } = process.env;
  assert(site && profile && cnbDestination(profile,site,new URL(site))===profile,'请核对正式网址与赞赏主页');
  const image = ['A','B','C'].map(s => process.env['SUPPORT_QR_'+s] || '').join('');
  const jpeg = Buffer.from(image,'base64');
  assert(jpeg.length > 0 && jpeg.toString('base64') === image && jpeg.readUInt16BE(0) === 0xffd8
    && jpeg.readUInt16BE(jpeg.length-2) === 0xffd9, '缺少有效的 JPEG 赞赏码');
  const record = JSON.stringify({profile,image});
  assert(record.length <= 180000 && createHash('sha256').update(record).digest('hex') === digest,'赞赏码或主页指纹不符');
  writeFileSync(resolve(root,'support.json'),record);
  allow.add('support.json');
}
for (const [,file] of read('fonts/x/slices.css').toString().matchAll(/url\("\.\/((?:kai|song)-\d+\.woff2)"\)/g)) allow.add('fonts/x/'+file);
const meta=json('data/meta.json'), atlas=json('atlas.json'), stars=read('data/stars.bin');
assert.equal(stars.toString('ascii',0,4),'STAR');
assert.equal(stars.readUInt32LE(4),meta.n);
assert.equal(stars.length,16+13*meta.n);
assert.equal(atlas.n,meta.n);
assert.equal(meta.n,meta.basisCounts.reduce((a,b)=>a+b,0));
let textCount=0;
for(let i=0;i*meta.shard<meta.n;i++) {
  const path='data/text/'+String(i).padStart(3,'0')+'.bin';
  allow.add(path);
  const rows=JSON.parse(gunzipSync(read(path)));
  assert.equal(rows.length,Math.min(meta.shard,meta.n-textCount),path);
  textCount+=rows.length;
}
assert.equal(textCount,meta.n);
assert.equal(meta.titleChunks,Math.ceil(meta.n/meta.titlesPer),'题录分片数错误');
for(let i=0;i<meta.titleChunks;i++){
  const name='data/titles-'+i+'.txt';
  assert.equal(read(name).toString().split('\n').length,Math.min(meta.titlesPer,meta.n-i*meta.titlesPer),name);
  allow.add(name);
}
assert.equal(new Set(atlas.paintings.map(art=>art.original)).size,atlas.paintings.length,'原画文件重复');
assert(atlas.paintings.length>=100,'原画数不足百幅');
for(const n of meta.xiangWords.keys())allow.add('data/xiang/'+n+'.bin');
for(const p of atlas.paintings) for(const field of ['original','tile','preview','screen']){
  assert(/^img\/album\/[a-z0-9-]+(?:\.tile|\.screen)?\.(?:png|webp)$/.test(p[field]));
  allow.add(p[field]);
}
for(const p of Object.values(atlas.photos)){
  assert(/^img\/now\/[a-z0-9-]+\.jpg$/.test(p.src));
  allow.add(p.src);
}
const hashes=[];
let bytes=0;
for(const path of readdirSync(root,{recursive:true}).sort()){
  const stat=lstatSync(resolve(root,path));
  assert(!stat.isSymbolicLink(),path);
  if(path==='SHA256SUMS.txt'){assert(stat.isFile());continue;}
  if(stat.isDirectory())continue;
  assert(stat.isFile() && stat.size>0 && stat.size<=25*1024*1024, path+' 不是常规文件或超过上限');
  assert(allow.delete(path) || /^assets\/[a-zA-Z0-9_.-]+-[\w-]{6,}\.(?:js|css)$/.test(path), '未审核的文件 '+path);
  const buf=read(path);
  if(/\.(js|html|css|md|json)$/.test(path)){
    assert(!/(?:\/Users\/|\/private\/tmp\/|gh[pousr]_[A-Za-z0-9]{32}|BEGIN [A-Z ]*PRIVATE KEY|xhs[ _-]*publi)/i.test(buf.toString()),'疑似包含本地信息 '+path);
  }
  hashes.push(createHash('sha256').update(buf).digest('hex')+'  '+path);
  bytes+=stat.size;
}
assert.equal(allow.size,0,'缺少文件 '+[...allow].slice(0,4).join(', '));
assert(hashes.length<20000 && bytes < 1e9);
writeFileSync(resolve(root,'SHA256SUMS.txt'),hashes.join('\n')+'\n');
console.log('已核验',hashes.length,'个文件，'+(bytes/2**20).toFixed(1)+' MiB，',meta.n,'篇诗文。');
