// 画稿、选句、留白与图像描述属于编辑资产。客户端仅接收用到的字段。
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

export const root = new URL('../../',import.meta.url);
export const pub = path => new URL('public/'+path,root);
export const source = path => readFileSync(new URL('collection/'+path,root),'utf8');
export function records(file,count){
  return source(file).trim().split(/\r?\n/).filter(Boolean).map((row,n)=>{
    const parts=row.split('|');
    assert.equal(parts.length,count,file+' 第 '+(n+1)+' 行格式有误');
    return parts;
  });
}
function keyed(file,count=2,make=([,v])=>v){
  const table=new Map();
  for(const row of records(file,count)){
    assert(!table.has(row[0]),file+' 重复画号 '+row[0]);
    table.set(row[0],make(row));
  }
  return table;
}
export function plates(){
  const volumes=JSON.parse(source('volumes.json'));
  const descriptions=keyed('alt.psv');
  const notes=keyed('notes.psv',3,([,medium,intent])=>({medium,intent}));
  const shared=keyed('companions.psv');
  const ids=new Set(), inscriptions=new Map();
  for(const [id,m,t,w,h,reason] of records('inscriptions.psv',6)){
    const [mid,top,width,height]=[m,t,w,h].map(Number);
    assert(!inscriptions.has(id)&&reason&&width>=36&&height>=28&&mid-width/2>=4&&
      mid+width/2<=96&&top>=8&&top+height<=51,'题字范围有误 '+id);
    inscriptions.set(id,{mid,top,width,height});
  }
  const list=volumes.flatMap(({file,title:section,description})=>{
    assert(section&&description&&/^[a-z0-9-]+$/.test(file));
    return records('plates/'+file+'.psv',7).map(([id,group,title,verse,slot,style,layout])=>{
      assert(/^[a-z0-9-]+$/.test(id)&&!ids.has(id),'画号有误或重复 '+id);
      ids.add(id);
      const alt=descriptions.get(id);
      assert(title&&verse&&style&&layout&&alt&&/^[LCR][dl]$/.test(slot),'画稿资料不全 '+id);
      const note=notes.get(id),companion=shared.get(id),sites=group.split(',');
      assert(note?.medium&&note.intent,'缺少构图说明 '+id);
      assert.equal(sites.length>1,!!companion,'共景说明与地点不符 '+id);
      return {id,sites,title,verse,slot,section,alt,style,layout,inscription:inscriptions.get(id),...note,companion};
    });
  });
  assert.equal(ids.size,descriptions.size,'图像描述和画作数量不同');
  for(const table of [notes,shared,inscriptions])for(const key of table.keys())
    assert(ids.has(key),'未登记的设计资料 '+key);
  return list;
}
