import assert from 'node:assert/strict';
import { records } from './editions.mjs';

// 只整理展示用读本。星表底本保留异文、夹注、残篇和原始字形。
export function collectReadings({places,byAuthor,titles,body,han}){
  const selected=new Map(),edits=new Map();
  const completeText=text=>!!text&&!/[□�{}<>〖■\uE000-\uF8FF]/.test(text);
  for(const [site,author,start,title,role,note] of records('verses.psv',6)){
    assert(places.has(site),site);
    const matches=(byAuthor.get(author)||[]).filter(i=>han(body[i].slice(0,80)).startsWith(han(start))&&titles[i]===title);
    assert.equal(matches.length,1,'请复核画册选篇 '+site+' '+author+' '+title);
    const [i]=matches;
    if(!selected.has(site))selected.set(site,new Map());
    assert(!selected.get(site).has(i),'重复选篇 '+site+' '+title);
    selected.get(site).set(i,{role,note:note||undefined});
  }
  for(const [author,title,before,after,note] of records('readings.psv',5)){
    const matches=(byAuthor.get(author)||[]).filter(i=>body[i].includes(before)&&titles[i]===title);
    assert.equal(matches.length,1,'请复核读本 '+author+' '+title);
    const [i]=matches;
    const entry=edits.get(i)||{text:body[i],note:''};
    entry.text=entry.text.replace(before,after);
    entry.note+=note;
    edits.set(i,entry);
  }
  const excerpts=new Map();
  for(const [site,author,title,first,last,note] of records('excerpts.psv',6)){
    const matches=(byAuthor.get(author)||[]).filter(i=>titles[i]===title&&body[i].includes(first));
    assert(places.has(site)&&matches.length===1,'请复核节选 '+author+title);
    const [i]=matches, lines=body[i].split('\n');
    const start=lines.findIndex(s=>s.startsWith(first)),end=lines.findIndex(s=>s.endsWith(last));
    assert(start>=0&&start<=end&&end-start+1<lines.length&&note,'节选范围无效 '+title);
    const text=lines.slice(start,end+1).join('\n');
    assert(completeText(text)&&!completeText(body[i]),'请复核节选底本 '+title);
    if(!excerpts.has(site))excerpts.set(site,[]);
    excerpts.get(site).push({i,t:title+'·节选',note,excerpt:text});
  }
  const cache=new Map();
  function reading(i){
    if(cache.has(i))return cache.get(i);
    const original=body[i], edit=edits.get(i);
    // 底本把卷末出处与正文合存。仅抽离独立成段的文献附注和行内校语。
    const text=(edit?.text||original).split(/\n（/)[0]
      .replace(/（(?:一作|原作)[^（）]*?）/g,'').replace(/\[([^\[\]]+?)\]（微）/g,'$1').replace(/[\[\]]/g,'').trim();
    const short=original.includes('\n（')&&Array.from(han(text)).length<15;
    const note=(edit?.note||'')+(short?'底本仅录所示诗句，原注见星空。':text!==(edit?.text||original).trim()?'夹注与校记见星空底本。':'');
    const complete=completeText(text);
    const row={text,note,complete};
    cache.set(i,row);
    return row;
  }
  return {selected,reading,excerpts};
}

// 同一首有时既在本集、又在乐府或其他总集。旧星号只作跳转，不增加卷内篇数。
// 要求同名作者、题名相含、逐字相同的整段正文。短句、无名氏、歧义不自动归并。
export function alternateWorks({counts,who,titles,body}){
  const variants={},chosen=new Map();
  const signature=i=>{
    const text=body[i].split('\n（')[0].replace(/[^\p{Script=Han}]/gu,'');
    if(text.length>=18&&!/佚名|无名氏/.test(who(i)))return who(i)+'|'+text;
  };
  for(const i of counts){
    const key=signature(i);
    if(key)chosen.set(key,chosen.has(key)?null:i);
  }
  for(let i=0;i<titles.length;i++){
    if(counts.has(i))continue;
    const n=chosen.get(signature(i));
    if(n!=null&&(titles[i].includes(titles[n])||titles[n].includes(titles[i])))variants[i]=n;
  }
  return variants;
}
