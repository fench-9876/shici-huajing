// 构建时把编辑资料和本次星表对齐。浏览器不加载创作稿、大图或外站照片。
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { digest as hash, formats } from './images.mjs';
import assert from 'node:assert/strict';
import { plates, pub, source } from './editions.mjs';

const safe=name=>name.replaceAll('|','\\|').replace(/[<>]/g,'');
const read=src=>readFileSync(pub(src));
function webp(src,width,expected){
  const bin=read(src);
  assert.equal(hash(bin),expected,src+' 与登记不符，请运行 npm run atlas:images');
  assert.equal(bin.toString('ascii',0,4),'RIFF',src);
  assert.equal(bin.toString('ascii',8,12),'WEBP',src);
  const extended=bin.toString('ascii',12,16)==='VP8X';
  const w=extended?bin.readUIntLE(24,3)+1:bin.readUInt16LE(26)&0x3fff;
  const h=extended?bin.readUIntLE(27,3)+1:bin.readUInt16LE(28)&0x3fff;
  assert.equal(w,width,src+' 宽度不符');
  assert(Math.abs(h-width*9/16)<=1,src+' 比例不符');
  return src;
}

export function catalog({lookup,body,han}){
  const art=plates(), seen=new Set(), owners=new Set(), photos={};
  const sums=JSON.parse(source('images.json'));
  assert.equal(Object.keys(sums).length,art.length,'画稿变动，请运行 npm run atlas:images');
  const paintings=art.map(({id,title,verse,slot,section,sites,alt,inscription})=>{
    const rows=sites.flatMap(site=>{
      assert(!owners.has(site),'同一地点多次分配画稿 '+site);
      owners.add(site);
      const place=lookup.get(site);
      assert(place?.poems.length,'缺少诗卷 '+site);
      return place.poems;
    });
    const anchor=rows.find(q=>han(q.full?.join('')||q.reading||body[q.work]).includes(han(verse)));
    assert(anchor,'画作选句未命中本地读本 '+id+' '+verse);
    // 题名下只摘一句。原有对读短句和归属始终优先。
    const excerpt=verse.split(/[，。！？、；]/).at(-1);
    if(!anchor.quote&&Array.from(excerpt).length<=8)anchor.quote=excerpt;
    const stem='img/album/'+id, original=stem+'.png';
    const bin=read(original), digest=hash(bin);
    assert.equal(digest,sums[id]?.original,original+' 已更换，请运行 npm run atlas:images');
    assert(!seen.has(digest),'原画重复 '+id);
    seen.add(digest);
    assert.equal(bin.readUInt32BE(0),0x89504e47,original);
    const width=bin.readUInt32BE(16),height=bin.readUInt32BE(20);
    assert(width>=1672&&height>=940&&Math.abs(width*9/16-height)<=1,original+' 尺寸不符');
    const sizes=Object.fromEntries(formats.map(f=>[f.key,webp(stem+f.suffix,f.width||width,sums[id][f.key])]));
    return {id,title,verse,section,alt,sites,slot,inscription,work:anchor.work,site:anchor.site,
      width,height,original,...sizes,thumbWidth:formats.find(f=>f.key==='preview').width};
  });
  const filesInAlbum=readdirSync(pub('img/album'));
  assert.equal(filesInAlbum.filter(n=>n.endsWith('.png')).length,paintings.length,'存在未登记原画');
  assert.equal(filesInAlbum.filter(n=>n.endsWith('.webp')).length,paintings.length*formats.length,'存在未登记预览');

  const credits=['# 诗词地图 · 今景','',
    '照片选自 Wikimedia Commons。这里使用原文件或平台提供的等比预览，未经裁切、调色、合成。拍摄年代据来源页，部分建筑是后世重建或遗址展示。点击原文件名可查阅图片历史与完整署名。','',
    '| 地点 | 摄影对象 | 年份 | 作者 | 原文件 | 许可 |','|---|---|---|---|---|---|'];
  const files=new Set();
  for(const [site,photo] of Object.entries(JSON.parse(source('photos/sources.json')))){
    assert(owners.has(site),'照片没有对应的画卷 '+site);
    const {caption,artist,title,source:page,year,license,licenseURL,sha256,download}=photo;
    assert([caption,artist,title,license].every(v=>typeof v==='string'&&v.length),'实景资料缺项 '+site);
    assert(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/.test(page)&&
      /^https:\/\/creativecommons\.org\//.test(licenseURL)&&
      /^https:\/\/(?:thumb|upload)\.wikimedia\.org\//.test(download),'出处或许可无效 '+site);
    const src='img/now/'+site+'.jpg',bin=read(src);
    assert.equal(bin.readUInt16BE(0),0xffd8,site+' 实景格式');
    assert.equal(hash(bin),sha256,site+' 实景校验失败');
    assert(!files.has(sha256),'重复实景 '+site);
    files.add(sha256);
    photos[site]={src,caption,year,artist,source:page,license,licenseURL};
    credits.push('| ['+lookup.get(site).name+']('+site+'.jpg) | '+safe(caption)+' | '+(year||'')+' | '+safe(artist)+' | ['+safe(title)+'](<'+page+'>) | ['+license+']('+licenseURL+') |');
  }
  assert.equal(files.size,readdirSync(pub('img/now')).filter(n=>n.endsWith('.jpg')).length,'存在未登记实景');
  assert(paintings.length>=100&&files.size>=50,'画册或今景数量不足');
  writeFileSync(pub('img/now/CREDITS.md'),credits.join('\n')+'\n');
  console.log('独立原画',paintings.length,'入画地点',owners.size,'今景地点',files.size);
  return {paintings,photos};
}
