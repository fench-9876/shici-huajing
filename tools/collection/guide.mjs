// 静态图录可直接从文件夹打开。只引用项目内图片，不需要开发服务器。
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { plates, root, source, pub } from './editions.mjs';

const album=plates(), atlas=JSON.parse(readFileSync(pub('atlas.json')));
const volumes=JSON.parse(source('volumes.json'));
const styles=readFileSync(new URL('guide.css',import.meta.url),'utf8');
const places=new Map(atlas.places.map(p=>[p.id,p]));
const e=text=>text.replace(/[&<>"]/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[x]));
const serial=i=>String(i+1).padStart(3,'0');
const link=(url,title)=>'<a href="'+e(url)+'" target="_blank" rel="noopener noreferrer">'+e(title)+'</a>';
const name=id=>places.get(id).name;
const counts=album.flatMap(a=>a.sites).length;
const photos=Object.keys(atlas.photos).length;

function now(sites){
  const items=sites.filter(id=>atlas.photos[id]);
  if(!items.length)return '';
  const entries=items.map(id=>{
    const p=atlas.photos[id];
    return '<p>'+link('../public/'+p.src,p.caption)+(p.year?'　'+p.year+' 年':'')+
      '<br>'+e(p.artist)+'　'+link(p.source,'原图')+'　'+link(p.licenseURL,p.license)+'</p>';
  });
  return '<details><summary>今景　'+e(items.map(name).join(' · '))+'</summary>'+entries.join('')+'</details>';
}

function page(note){
  const i=album.indexOf(note);
  const a=atlas.paintings[i];
  assert.equal(a.id,note.id,'请先重建地图索引');
  const q=places.get(a.site).poems.find(q=>q.work===a.work);
  const src='../public/'+a.original;
  return `<article id="p-${a.id}">
<figure>
<a href="${src}" target="_blank" rel="noopener" aria-label="原画　${e(a.title)}"><img width="${a.width}" height="${a.height}" src="../public/${a.preview}" loading="lazy" alt="${e(a.alt)}"></a>
<figcaption><span>${serial(i)}　${e(a.section)}</span>·<span>${e(a.sites.map(name).join('、'))}</span><a href="${src}" download="${serial(i)}-${e(a.title)}.png">原画 ↗</a></figcaption>
</figure>
<div>
<div class="label">${e(note.medium)}</div>
<h3><a href="#p-${a.id}">${e(a.title)}</a></h3>
<blockquote>${e(a.verse)}</blockquote>
<cite><span>${e([q.era,q.a].filter(Boolean).join('　'))}</span><span>《${e(q.t)}》</span></cite>
<p class="intent">${e(note.intent)}</p>
${note.companion?'<p class="shared">'+e(note.companion)+'</p>':''}
${now(a.sites)}
</div>
</article>`;
}
const order='一二三四五六七八九十';
const sections=volumes.map(({title,description,file},i)=>{
  const group=album.filter(a=>a.section===title);
  return `<section id="v-${file}">
<header><h2><small>卷${order[i]||i+1}</small>${e(title)}<small>${group.length} 幅</small></h2><p>${e(description)}</p></header>
${group.map(page).join('\n')}
</section>`;
});
function layout(overview,content,script=''){
  const index=overview?'index.html':'';
  const first=overview?'<a href="#top" aria-current="page">总览</a>':'<a href="overview.html">总览</a>';
  return `<!doctype html>
<html lang="zh-Hans"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>诗词画境 · 百景${overview?'总览':'图录'}</title>
<style>${styles}</style></head>
<body id="top">
<header><h1>诗词地图<span>百景</span></h1>
<aside>${album.length} 幅画　${counts} 处题咏　${photos} 处今景<br><a href="../public/img/now/CREDITS.md">今景图源与许可 ↗</a></aside></header>
<nav aria-label="分卷"><div>${first}${volumes.map(v=>'<a href="'+index+'#v-'+v.file+'">'+e(v.title)+'</a>').join('')}<a href="#top">卷首 ↑</a></div></nav>
<main${overview?' class="overview"':''}>${content}</main>
<footer>画作取意于诗，采用 AI 生成。古迹形制与古今方位仅供想象。每幅原画为 1672 × 941 像素。<br>
实景照片取自 Wikimedia Commons，拍摄时间以各来源页为准。展开各条今景可查摄影署名与许可。</footer>
${script}</body></html>\n`;
}

const entries=atlas.paintings.map((a,i)=>{
  const title=e(a.sites.map(name).join('、')+'　'+a.verse);
  return `<a href="index.html#p-${a.id}" title="${title}">
<img width="${a.width}" height="${a.height}" src="../public/${a.tile}" alt="${e(a.alt)}">
<span><small>${serial(i)}</small>${e(a.title)}</span></a>`;
});
const script=`<script>
const links=Array.from(document.querySelectorAll('nav a[href^="#v-"]'));
const sections=Array.from(document.querySelectorAll('main section'));
let current=-1;
function mark(){
  let n=0;
  for(let i=0;i<sections.length;i++)if(sections[i].getBoundingClientRect().top<=innerHeight*.35)n=i;
  if(n===current)return;
  if(current!==-1)links[current].removeAttribute('aria-current');
  links[n].setAttribute('aria-current','location');
  current=n;
}
addEventListener('scroll',mark,{passive:true});addEventListener('resize',mark);mark();
</script>`;
writeFileSync(new URL('collection/index.html',root),layout(false,sections.join('\n'),script));
writeFileSync(new URL('collection/overview.html',root),layout(true,entries.join('\n')));
console.log('图录',album.length,'幅',counts,'处题咏',photos,'处今景');
