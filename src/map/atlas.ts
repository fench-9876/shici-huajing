import type { Painting, Photograph } from './guide';
import type { Place, MapPoem } from '../data/places';

interface AtlasData {
  shard:number;
  places:Place[];
  variants:Partial<Record<number,number>>;
  paintings:Painting[];
  photos:Partial<Record<string,Photograph>>;
}
export interface Atlas extends AtlasData {
  paintingAt:Map<string,Painting>;
  byId: Map<string,Place>;
  byWork: Map<number,Place>;
  byPage: Map<string,Place>;
  byKey:Map<string,MapPoem>;
  collected(p: Place): MapPoem[];
}
let request: Promise<Atlas> | undefined;
export function loadAtlas() {
  return request ??= fetch(((import.meta as any).env?.BASE_URL ?? './')+'atlas.json')
    .then(r=>{if(!r.ok) throw Error('地图篇目未载入');return r.json();})
    .then(({places,shard,paintings,photos,variants={}}:AtlasData):Atlas=>{
      const paintingAt=new Map(paintings.flatMap(art=>art.sites.map(site=>[site,art] as const)));
      const byId = new Map(places.map(p=>[p.id,p]));
      const byWork = new Map<number,Place>(), byPage = new Map<string,Place>();
      const byKey=new Map<string,MapPoem>();
      const collection = new Map<string,MapPoem[]>();
      // 同篇可以有多个落点。星空优先指向有创作依据的位置，其次才是所咏之地。
      const scores=new Map<number,number>();
      for(const p of places){
        for(const q of p.poems){
          const site=byId.get(q.site!)||p;
          if(q.key)byKey.set(q.key,q);
          const rank=q.role==='作于此地'?5:q.role==='行经'?4:q.role==='写此地'?3:q.role==='遥写'?2:q.role==='题中有地'?0:1;
          const score=rank*10+site.lv;
          if(score>(scores.get(q.work!)??-1)){
            scores.set(q.work!,score);
            byWork.set(q.work!,site);
            if(q.id)byPage.set(q.id,site);
          }
        }
        if(!p.inner)continue;
        const at = places.filter(s=>s.lv===3&&s.parent===p.id);
        const set = new Map<number,MapPoem>();
        for (const q of [...p.poems,...at.flatMap(s=>s.poems)]) if(!set.has(q.work!))set.set(q.work!,q);
        collection.set(p.id,Array.from(set.values()));
      }
      for(const [alt,work] of Object.entries(variants)){
        const site=byWork.get(work!);
        if(site)byWork.set(Number(alt),site);
      }
      return {places,shard,paintings,photos,variants,paintingAt,byId,byWork,byPage,byKey,collected:p=>collection.get(p.id)??p.poems};
    }).catch(err=>{request=undefined;throw err;});
}
export const esc = (s:string) => s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]!));
export function short(s:string,limit=10){
  const chars=Array.from(s);
  return chars.length>limit?chars.slice(0,limit).join('')+'…':s;
}
export function num(n:number):string{
  const d='零一二三四五六七八九';
  if(n<10)return d[n];
  if(n>=1000)return String(n);
  if(n>=100)return d[Math.floor(n/100)]+'百'+(n%100?(n%100<10?'零':n%100<20?'一':'')+num(n%100):'');
  return (n<20?'':d[Math.floor(n/10)])+'十'+(n%10?d[n%10]:'');
}

