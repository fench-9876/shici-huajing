// 只有画稿或对应的输出文件发生变化时，才重新制作三个尺寸的 WebP。
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { plates, pub, source, root } from './editions.mjs';

export const digest=bin=>createHash('sha256').update(bin).digest('hex');
export const formats=[
  {key:'tile',suffix:'.tile.webp',quality:84,width:448},
  {key:'preview',suffix:'.webp',quality:89,width:1120},
  {key:'screen',suffix:'.screen.webp',quality:93,width:0},
];

function prepare(){
  const manifest=new URL('collection/images.json',root);
  const prior=existsSync(manifest)?JSON.parse(source('images.json')):{};
  const sums={};
  for(const {id} of plates()){
    const file=suffix=>fileURLToPath(pub('img/album/'+id+suffix));
    const original=file('.png'),previous=prior[id];
    const row=sums[id]={original:digest(readFileSync(original))};
    for(const {key,suffix,quality,width} of formats){
      const target=file(suffix);
      if(!process.argv.includes('--force')&&previous?.original===row.original&&existsSync(target)){
        const now=digest(readFileSync(target));
        if(now===previous[key]){row[key]=now;continue;}
      }
      const args=['-quiet','-metadata','icc','-q',String(quality),'-m','5'];
      if(width)args.push('-resize',String(width),'0');
      const r=spawnSync('cwebp',[...args,original,'-o',target+'.tmp'],{stdio:'inherit'});
      if(r.status!==0)throw r.error||new Error('生成预览失败 '+id);
      renameSync(target+'.tmp',target);
      row[key]=digest(readFileSync(target));
    }
  }
  const temp=new URL('images.tmp',manifest);
  writeFileSync(temp,JSON.stringify(sums,null,2)+'\n');
  renameSync(temp,manifest);
  console.log('已核对',Object.keys(sums).length,'幅原画及三个尺寸的浏览用图');
}
if(import.meta.main)prepare();
