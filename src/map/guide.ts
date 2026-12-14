import type { MapPoem, Place } from '../data/places';

// 画作与照片由 collection 生成。对读和诗碑按地点键登记，和有无配画无关。
export interface Painting {
  id:string; title:string; alt:string; section:string; verse:string;
  sites:string[]; work:number; site:string; slot:string;
  inscription?:{mid:number;top:number;width:number;height:number};
  tile:string; preview:string; screen:string; original:string;
  width:number; height:number; thumbWidth:number;
}
export interface Photograph {
  src:string; caption:string; year?:number; artist:string;
  source:string; license:string; licenseURL:string;
}
export interface Reading {
  kind:string; description:string; pair:string[]; page?:string;
}
export const DESCRIPTIONS:Record<string,string>={
  luoyang:'今河南洛阳一带。诗中亦称洛城。',
  chengdu:'今四川成都一带。诗中亦称锦城、锦官城。',
};
export const READINGS:Record<string,Reading>={
  fengqiao:{kind:'桥',description:'姑苏城西。水分两路，东通阊门，南过寒山寺。',pair:['boat','pillow','echo'],page:'fengqiao'},
  hanshansi:{kind:'寺',description:'枫桥南，枫江东岸。旧称枫桥寺。',pair:['echo','boat','pillow'],page:'fengqiao'},
  changmen:{kind:'城门',description:'姑苏西北门。出城沿上塘河西行，可到枫桥。',pair:['gate','return','night']},
};
export const HIGHLIGHTS:Record<string,string[]>={
  jinling:['fenghuangtai','wuyixiang','taicheng'],
  gusu:['fengqiao','huqiu','canglang'],
  hangzhou:['xihu','jingci','lingyin'],
  changan:['leyou','qujiang','daming'],
};
export function age(q:MapPoem){return q.era==='唐'?'唐五代':q.era||'';}
export function verseAt(p:Place,era:string) {
  const q=(era && p.poems.find(q=>age(q)===era))||p.poems[0];
  return q?.quote || q?.l || '';
}
