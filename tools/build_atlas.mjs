/* 离线编诗词地图。只读本次星表，不保存会随星表重排而失效的人工编号。
 * 运行 npm run atlas。普通词只作检索，须有明确的题名字样或人工指定才入图。
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { PLACES, UNPLACED, MENTION_ONLY } from '../src/data/places.ts';
import { INNER, OUTER, ALIASES } from '../src/data/atlas-places.ts';
import { EDITIONS, EDITOR_ONLY } from '../src/data/map-editions.ts';
import { READINGS, HIGHLIGHTS } from '../src/map/guide.ts';
import { DISTRICTS } from '../src/map/districts.ts';
import { WAR_POEMS } from '../src/data/story-anshi.ts';
import assert from 'node:assert/strict';
import { catalog } from './collection/catalog.mjs';
import { alternateWorks, collectReadings } from './collection/readings.mjs';

const file = name => new URL('../public/' + name, import.meta.url);
const read = name => readFileSync(file('data/' + name));
const m = JSON.parse(read('meta.json')), n = m.n, authors = JSON.parse(read('authors.json'));
const buffer = read('stars.bin');
assert.equal(buffer.readUInt32LE(4), n);
const view = (type, k) => new type(buffer.buffer, buffer.byteOffset + 16 + k * n, n);
const years = view(Int16Array,6), au = view(Uint16Array,8), bright = view(Uint8Array,10);
const basis = view(Uint8Array,11), corpus = view(Uint8Array,12);
const titles = Array.from({length:m.titleChunks}, (_,i)=>read(`titles-${i}.txt`).toString().split('\n')).flat();
const body = [];
for (let j=0; j*m.shard<n; j++) {
  const rows = JSON.parse(gunzipSync(read('text/'+String(j).padStart(3,'0')+'.bin')));
  for (const [text] of rows) body.push(text);
}
assert.equal(titles.length,n); assert.equal(body.length,n);
const byAuthor = new Map();
for(let i=0;i<n;i++){
  const a=authors[au[i]][0];
  if(!byAuthor.has(a)) byAuthor.set(a,[]);
  byAuthor.get(a).push(i);
}
const cities = ['jinling','gusu','hangzhou','changan'];
const points = [...PLACES,...INNER,...OUTER];
const places = new Map(points.map(p=>[p.id,p]));
assert.equal(places.size,points.length);
const han = s => s.replace(/[^\p{Script=Han}]/gu,'').replaceAll('猨','猿').replaceAll('鴈','雁').replaceAll('浄','净').replaceAll('邨','村').replaceAll('劒','剑');
const prefix = i => han(body[i].slice(0,80));
const known = new Map(Object.entries(m.curated).map(([i,key])=>[key,+i]));
const isTang = i => corpus[i]===3;
const who = i=>authors[au[i]][0];
const authored = (a,l,t='')=>{
  const list = byAuthor.get(a)||[];
  const matches=list.filter(i=>prefix(i).startsWith(han(l)));
  return matches.find(i=>titles[i]===t) ?? matches.find(i=>titles[i].startsWith(t)&&!titles[i].includes('歌辞')) ?? matches[0];
};

const {selected:selections,reading,excerpts}=collectReadings({places,byAuthor,titles,body,han});

const revisions = EDITIONS.map(edit=>{
  const hits=(byAuthor.get(edit.author)||[]).filter(i=>prefix(i).startsWith(han(edit.starts)));
  assert.equal(hits.length,1,'请复核底本与首句 '+edit.author+edit.starts);
  const [i]=hits;
  assert(places.has(edit.at)&&i!=null,'未命中校订 '+edit.author+edit.starts);
  assert(!edit.quote||body[i].includes(edit.quote),'选句不见底本 '+edit.quote);
  return {...edit,i};
});
const excluded=new Map(revisions.filter(e=>e.excludeLinks).map(e=>[e.i,new Set(e.excludeLinks)]));
const seeded = new Map(points.map(p=>[p.id,[]]));
function add(place, i, info={}) {
  assert(places.has(place),place);
  assert(Number.isInteger(i), `未命中 ${place} ${JSON.stringify(info)}`);
  const rows = seeded.get(place);
  const existing=rows.find(q=>q.i===i);
  if(!existing)rows.push({i,info});
  else if(info.full||info.id&&!existing.info.id) existing.info={...existing.info,...info};
}
// 首句异文单列，优先保持已有精制诗页与底本。
const variations = {黄鹤楼:'昔人已乘白云去',芙蓉楼送辛渐:'寒雨连天夜入湖'};
const reassign = new Map([['钱塘湖春行','xihu'],['饮湖上初晴后雨','xihu'],['登金陵凤凰台','fenghuangtai']]);
for(const p of [...PLACES,{id:'jinling',poems:UNPLACED.poems}]) for(const q of p.poems){
  if(p.id==='heze')continue; // 组诗拆为五首
  const i=known.get(q.id) ?? authored(q.a,q.l,q.t) ?? (variations[q.t]&&authored(q.a,variations[q.t],q.t));
  const role = p.far?'遥写':p.id==='liangzhou'?'题中用典':q.id==='chunwang'||q.id==='denggao'||q.id==='hanshi'?'作于此地':'写此地';
  const note=q.t==='九日齐山登高'?'库题《九日齐安登高》，地望、题名有异说。':q.note;
  add(reassign.get(q.t)||p.id,i,{...q,note,role});
}
for (const i of byAuthor.get('刘禹锡')) {
  if (!titles[i].startsWith('金陵五题'))continue;
  add('heze',i,{role:'作于此地', note:'据《金陵五题》序，任和州时遥写金陵。'});
  const site = ['shitou','wuyixiang','taicheng'].find(k=>titles[i].includes(places.get(k).name));
  add(site||'jinling',i,{role:'遥写',note:'据《金陵五题》序，时在和州。'});
}
// 选篇锚点。题中没有地名的作品由首句定位，必须核对作者。顺序也用于印旁第一行。
const lead = [
  ['shangxin','辛弃疾','楚天千里清秋','水龙吟·登建康赏心亭'],
  ['gusutai','李白','旧苑荒台杨柳新'], ['gusu','白居易','江南忆其次忆吴宫','忆江南·其三'],
  ['gushan','林逋','众芳摇落独暄妍','山园小梅二首·其一'],
  ['hangzhou','林升','山外青山楼外楼'],['hangzhou','白居易','江南忆最忆是杭州','忆江南·其二'],
  ['changan','杜甫','今夜鄜州月'], ['changan','李白','长安一片月','子夜吴歌 秋歌'],
  ['changan','韩翃','春城无处不飞花'],['changan','王勃','城阙辅三秦','送杜少府之任蜀州'],

  ['fengqiao','陆游','七年不到枫桥寺'], ['fengqiao','孙觌','白首重来一梦中'], ['fengqiao','张镃','妙绝吾宗有旧题'],
  ['hanshansi','周弼','江枫吟咏工'], ['hengtang','贺铸','凌波不过横塘路','青玉案·横塘路'],
  ['gusu','张继','月落乌啼霜满天'], ['gusu','陆游','七年不到枫桥寺'],
  ['huqiu','白居易','自开山寺路'], ['jingci','杨万里','毕竟西湖六月中','晓出净慈寺送林子方·其二'],
  ['wanghu','苏轼','黑云翻墨未遮山','六月二十七日望湖楼醉书·其一'],
  ['leyou','李商隐','向晚意不适'], ['qujiang','杜甫','一片花飞减却春'], ['qujiang','杜甫','三月三日天气新','丽人行'],
  ['lishan','杜牧','长安回望绣成堆'], ['guanquelou','王之涣','白日依山尽'],
  ['tianmen','李白','天门中断楚江开'], ['duling','李白','南登杜陵上'],
  ['zhongnan','王维','太乙近天都'], ['zhongnan','祖咏','终南阴岭秀'],
  ['baqiao','李白','送君灞陵亭'], ['wangchuan','王维','空山不见人'],
  ['emei','李白','峨眉山月半轮秋'], ['changan','孟郊','昔日龌龊不足夸'],
  ['changan','韩愈','天街小雨润如酥'],
  ['hangzhou','苏轼','水光潋滟晴方好','饮湖上初晴后雨'], ['hangzhou','白居易','孤山寺北贾亭西','钱塘湖春行'],
  ['hangzhou','苏轼','黑云翻墨未遮山'], ['jinling','李白','凤凰台上凤凰游'],
  ['jinling','刘禹锡','朱雀桥边野草花','乌衣巷'], ['jinling','杜牧','烟笼寒水月笼沙'],
  ['wuyixiang','任希夷','羊车暇日劳挥麈'], ['huanghelou','李白','一为迁客去长沙'],
  ['yangzhou','李白','故人西辞黄鹤楼'], ['yangzhou','杜牧','落魄江南载酒行'],
  ['fuzhou-shan','杜甫','今夜鄜州月'], ['jiangling','李白','朝辞白帝彩云间'],
];
for(const [site,a,l,t] of lead){
  const i=authored(a,l,t);
  assert(i!=null,'未命中选篇 '+site+' '+a+' '+l);
  add(site,i,{t,role:(site==='fuzhou-shan'||site==='jinling'&&a==='刘禹锡')?'遥写':['jiangling','yangzhou'].includes(site)&&a==='李白'?'诗中有地':'写此地'});
}
const warPlace = {yueye:'changan',beichentao:'changan',chunwang:'changan',aijiangtou:'qujiang',ningbichi:'luoyang',
  yongwang2:'jiangzhou',xingjunjiuri:'fengxiang',beizheng:'fuzhou-shan',qiangcun1:'fuzhou-shan',shihaoli:'shihao',
  menglibai1:'qinzhou',yueyeyishedi:'qinzhou',tianmo:'qinzhou',zaofabaidi:'baidi',renri:'shuzhou',wenguanjun:'zizhou'};
for (const w of WAR_POEMS) {
  const i=authored(w.author,han(w.lines[0]).slice(0,5),w.title);
  assert(i!=null,'未命中专页 '+w.id);
  known.set(w.id,i);
  const entry = {id:w.id,t:w.title,role:['shihaoli','yongwang2','zaofabaidi'].includes(w.id)?'行经':'作于此地',note:w.when};
  add(warPlace[w.id],i,entry);
  if(w.id==='xingjunjiuri') add('changan',i,{...entry,role:'遥写'});
}
const pages = new Map(Array.from(known,([k,v])=>[v,k]));
const focal = {jinling:'fenghuangtai',gusu:'fengqiao',hangzhou:'xihu',changan:'changan'};
const words = p => [p.name,...(p.aliases||[]),...(ALIASES[p.id]||[])];
const whenAmbiguous = {
  chengxilou:/建康|金陵|白下/, fenghuangtai:/金陵|建康|白鹭洲|秦淮|钟山/, zhongshan:/金陵|建康|蒋山|王安石|钟山即事|白下|半山|江宁/,
  beihu:/玄武湖|北湖南埭|金陵|建康/, sanshan:/晚登三山|金陵|白鹭洲|建康|三山矶/,
  taicheng:/六朝|金陵|建康|台城柳|后主|台城路$|^台城$|玄武湖/, bailuzhou:/金陵|江宁|建康|秦淮|三山/,
  fengqiao:/姑苏|寒山|阊门|虎[丘邱]|长洲|张继|乌啼|半夜钟|夜半钟|夜泊|客船|枫桥寺|吴门|吴江|苏州|阖闾|吴王/,
  hanshansi:/姑苏|枫桥|吴门|长洲/, hengtang:/姑苏|吴门|贺铸|苏州|范成大|石湖/,
  tianping:/范仲淹|苏舜钦|吴门|杨备|姑苏|苏州|白云泉/, gaoqiao:/周文璞/,
  xihu:/杭州|钱[唐塘]|临安|苏堤|孤山|雷峰|西泠|南屏|武林|涌金|吴山|灵隐|断桥|三潭|白居易|西子/,
  duanqiao:/西湖|钱塘|孤山|西泠|苏堤|湖上|湖山|白堤|杭州|林逋|西子/,
  longjing:/杭州|钱塘|西湖|武林|天竺|孤山|苏轼|辩才|灵隐|六和塔|南山|释元净/,
  leifeng:/雷峰塔|西湖|钱塘|孤山|西泠|南屏|杭州/, gushan:/孤山寺|西湖|杭州|钱塘|林逋|和靖|西泠|西湖|湖上/,
  tianzhu:/杭州|钱塘|西湖|灵隐|武林|上天竺|下天竺|中天竺|天竺寺|天竺山/,
  wanghu:/杭州|钱塘|西湖|苏轼|孤山|武林/, jingci:/净慈寺|浄慈|西湖|南屏|杭州|钱塘|孤山/,
  lengquan:/杭州|钱塘|西湖|灵隐|天竺|武林|飞来峰|苏轼|释智圆/,
  xingyuan:/曲江|慈恩|长安|及第|宴杏园|杏园宴|进士|白居易/,
  qixia:/金陵|建康|摄山|江宁|栖霞山/, jinghu:/山阴|会稽|越州|绍兴|贺监|贺知章|陆游|鉴湖/,
  huangshan:/新安|歙|徽州|天都|莲花峰|黄山道|黟|黄山高/, junshan:/岳阳|洞庭|巴陵|湘/,
  kuaige:/泰和|黄庭坚|庐陵|登快阁/, tianmen:/芜湖|当涂|牛渚|李白|采石/,
  fengxian:/奉先县|蒲城/, yangguan:/敦煌|玉门|西出阳关|渭城/, chencang:/陈仓/,
};
// 这些别名只供寻地，不能单独用来落印。
const stop = new Set('甘州 陇头 酒泉子 南京 西安 京兆 武林 绍兴 洛城 平江 临安 宣州 吴中 昆山玉 雁塔 寻阳 江夏 武昌 蓝桥驿 黄山顶 夏州'.split(' '));
const ix = new Map();
for (const p of points)for(const word of words(p)) if(!stop.has(word)) ix.set(word,p);
const pattern = new RegExp(Array.from(ix.keys()).sort((a,b)=>b.length-a.length).join('|'),'g');
const targets = new Map(ix);
for(const [key,v] of Object.entries(MENTION_ONLY)) if(key!=='suGate') targets.set(v.name,{id:key,name:v.name,parent:v.city,lv:3});
targets.set('钱唐湖',places.get('xihu'));
const mention = new RegExp(Array.from(targets.keys()).sort((a,b)=>b.length-a.length).join('|'),'g');
const allow = (i,p) => {
  const t=titles[i], group=p.id;
  if(whenAmbiguous[group]&&!whenAmbiguous[group].test([who(i),t,reading(i).text].join(' '))&&!whenAmbiguous[group].test(t))return false;
  if(group==='jinling'&&/金陵渡|金陵津/.test(t))return false;
  if(group==='gusu'&&/苏州洋/.test(t))return false;
  if(group==='changan'&&/长安寺/.test(t))return false;
  if(group==='changan'&&!isTang(i))return false; // 宋人也以长安代称临安
  if(group==='guilin'&&/桂林峰|桂林一枝/.test(t))return false;
  if(group==='huashan'&&(/华山寺|华山道中|华山畿/.test(t)||who(i)==='范成大'))return false;
  if(group==='yanmen'&&/太守行/.test(t))return false; // 旧题只收编辑选篇
  if(group==='shennv'&&!/巫山|巫峡|高唐|神女|峡/.test(body[i]))return false;
  if(group==='wulao'&&/西岳|华山|河中|蒲州/.test(t+body[i]))return false;
  if(group==='pengze'&&/陶彭泽|彭泽令|彭泽宰|彭泽翁|彭泽先生/.test(t))return false;
  if(group==='shazhou'&&/遗书|残卷|考释|敦煌本|敦煌写/.test(t))return false;
  if(group==='bailuzhou'&&/庐陵|吉州/.test(body[i]))return false;
  if(group==='yandang'&&/南雁荡/.test(t))return false;
  if(group==='gushan'&&/[大小]孤山/.test(t))return false;
  if(group==='xihu'&&/新开西湖|颍州|颍川|许州|汉州|惠州|福州|江西湖|永州|冀州|颍昌|扬州|泉州|丰乐亭|豫章/.test(t))return false;
  if(group==='huashan'&&/(九|莲|翠|龙|少|金|天|玉|青|南|西|北|太白|韶|桐|天竺|三)华山/.test(t))return false;
  if(group==='yuezhou'&&/越州刺史|山阴道士|洛山阴/.test(t))return false;
  if(p.parent==='changan'&&p.lv===3&&(!isTang(i)||/杏园渡|张曲江|九龄|韶州|曲江公|东渭桥|西渭桥/.test(t)))return false;
  if(group==='shangzhou'&&/商山四皓/.test(t))return false;
  if(group==='yangzhou'&&/广陵散/.test(t))return false;
  if(group==='mianchi'&&/渑池会/.test(t))return false;
  if(group==='wushan'&&/巫山一段云/.test(t))return false;
  if(group==='xingshan'&&!isTang(i))return false;
  if(group==='lanting'&&/木兰亭|书法|帖|临兰亭|墨迹|字本|拓本/.test(t))return false;
  if(group==='huanghelou'&&!t.includes('黄鹤楼'))return false;
  if(group==='chao'&&t.includes('巢湖县'))return false;
  return !/拟寒山寺|新昌坊|临安府试|望海潮·|同安|华山畿|昆山玉|武功山|巫山一段云/.test(t);
};
const candidates = new Map(points.map(p=>[p.id,[]]));
for (let i=0;i<n;i++) {
  const t=titles[i];
  if(![3,5].includes(corpus[i])||t.length>38||body[i].length<18||/存目|残句|题拟|^句|补遗|其辞|原注|作者|［|（|〖|^[^ ]*歌辞/.test(t))continue;
  const matches=t.match(pattern);
  if(!matches) continue;
  for(const id of new Set(matches.map(w=>ix.get(w).id))){
    const p=places.get(id);
    if(EDITOR_ONLY.has(id)||!allow(i,p))continue;
    const direct=words(p).some(w=>t===w||t.startsWith(w)||t.startsWith('登'+w)||t.startsWith('过'+w)||t.startsWith('游'+w));
    // 优先诗题专指、地点有互证且可直接读完的作品，防同组诗包揽一印
    const score=bright[i]+(direct?66:0)+(matches.some(w=>body[i].includes(w))?35:0)
      +(body[i].length<=180?16:0)-t.length*1.5-(/送|寄|赴|赠|挽|题画|呈|和韵|次韵/.test(t)?50:0);
    candidates.get(id).push({i,score});
  }
}

const indexed = [], omit=[];
const local = p=>p.lv===3?p.parent:p.id;
function references(i,p,q) {
  const hl=[...(q.hl||[])];
  const text=q.full?q.full.join(''):body[i];
  const special={
    '题临安邸':{'西湖':'xihu','汴州':'bianjing'},
    '泊船瓜洲':{'京口':'runzhou','钟山':'zhongshan'},
    '闻官军收河南河北':{'巫峡':'wuxia','襄阳':'xiangyang','洛阳':'luoyang'},
    '月夜':{'鄜州':'fuzhou-shan','长安':'changan'},
    '钱塘湖春行':{'白沙堤':'baidiWest','孤山寺':'gushan'},
    '枫桥夜泊':{'寒山寺':'hanshansi','姑苏':'suGate'},
    '黄鹤楼送孟浩然之广陵':{'扬州':'yangzhou'},
  }[q.t]||{};
  const put = (w,to)=>{
    if(to!==p.id&&text.includes(w)&&!hl.some(h=>h.to===to||h.w===w))hl.push({w,to});
  };
  for(const [w,to] of Object.entries(special))put(w,to);
  for(const w of text.match(mention)||[]){
    const dst=targets.get(w);
    if(dst===p || dst.id===p.parent)continue;
    if(dst.lv===3&&dst.parent!==local(p))continue;
    if(dst.lv!==3&&!/^(长安|洛阳|成都|杭州|扬州|金陵|姑苏|庐山|巫峡|夔州|白帝城|黄鹤楼|岳阳楼|江陵|秦州|鄜州|洞庭湖|襄阳|太湖|渭南|潼关|九华山|终南山|钱塘|京口|瓜洲|苏州|会稽|吴门|当涂|牛渚|宣城|广陵|建康|荆州|江州|黄州|采石矶|敬亭山|骊山|华清宫|临安|寒山寺|西湖|石头城|辋川|嘉兴|吴江|湖州|越州|富阳|桐庐|巴陵|浔阳|岳州|衡阳|长沙|桂林|剑阁|眉山|峨眉山|巫山|彭城|淮阴|兰亭|虎丘|涪州|永州|华山|咸阳|蓝田|苏堤|涪陵|襄阳|西湖|京口|白帝|武夷山|天台山|渑池|曲江|马嵬|绵州|建德|洛阳|镇江)$/.test(w)) continue;
    if((w==='长安'&&!isTang(i))||w==='广陵'&&text.includes('广陵散')||w==='华山'&&/九华山|莲华山/.test(text))continue;
    put(w,dst.id);
  }
  return hl.filter(h=>!excluded.get(i)?.has(h.to)).slice(0,4);
}

for(const p of points){
  const limit = cities.includes(p.id)?76:p.lv===3?22:p.lv===1?20:p.extra?9:14;
  const rows=[],seen=new Set(),series=new Map(),people=new Map();
  function include(i,q={},pinned=false){
    const edition=q.excerpt?{text:q.excerpt,complete:true}:reading(i);
    if(!edition.complete&&!q.full&&!q.id){
      assert(!pinned,'选篇残缺 '+p.id+' '+titles[i]);
      return;
    }
    const key=han(edition.text).slice(0,32), name=who(i);
    const group = name+titles[i].split(/[· ]其| [其]?[一二三四五六七八九十]+$/)[0];
    if(seen.has(key)||(!pinned&&((series.get(group)||0)>=2||(people.get(name)||0)>=Math.max(3,limit/6))))return;
    seen.add(key);series.set(group,(series.get(group)||0)+1);people.set(name,(people.get(name)||0)+1);
    const role=q.role||'题中有地', site=cities.includes(p.id)?(INNER.concat(PLACES).find(s=>s.lv===3&&s.parent===p.id&&seeded.get(s.id).some(z=>z.i===i))?.id||p.id):p.id;
    const t=q.t||titles[i].replace(/”(?=·其|$)|[\[\]]/g,''), bi=basis[i]>>2;
    const hl=references(i,p,{...q,t}).filter(h=>(q.full?.join('')||edition.text).includes(h.w));
    const first = edition.text.split(/[，。、！？；：,.\n]/)[0].slice(0,14);
    const note = q.note || (t!==titles[i]&&pinned&&!pages.has(i)&&!q.id?`库题《${titles[i]}》`:undefined);
    const entry={site,work:i,id:q.id||pages.get(i),a:name,t,l:q.l||first,role,
      note:[note,edition.note].filter(Boolean).join('')||undefined,full:q.full,
      reading:edition.text!==body[i].trim()&&!q.full?edition.text:undefined,
      era:['先唐','唐五代','宋'][authors[au[i]][1]],year:bi<2?years[i]:undefined,approxYear:bi===1||undefined,
      src:m.corpus[corpus[i]],hl:hl.length?hl:undefined};
    const life=m.lives[name];
    if(entry.era==='唐五代'&&((bi<2&&years[i]>=618&&years[i]<908)||(life?.b>=618&&life.d<908)))entry.era='唐';
    rows.push(entry);
  }
  for(const {i,info} of seeded.get(p.id))include(i,info,true);
  for(const {i} of candidates.get(p.id).sort((a,b)=>b.score-a.score||a.i-b.i)){
    if(rows.length>=limit)break;
    include(i);
  }
  // 先保住既有取篇顺序，再校正同名误配、增补编辑选篇。校订不占自动选篇额度。
  for(const e of revisions){
    const pos=rows.findIndex(q=>q.work===e.i);
    if(e.removeFrom===p.id && pos>=0)rows.splice(pos,1);
    if(e.at!==p.id)continue;
    if(pos<0)include(e.i,{t:e.title,role:e.role,note:e.note},true);
    const q=rows.find(q=>q.work===e.i);
    assert(q,e.starts);
    if(e.note) q.note=e.note;
    if(e.role) q.role=e.role;
    if(e.key) {q.key=e.key;q.quote=e.quote;}
  }
  // 保留原卷和校订，额外选篇不挤占自动题咏。新加入的主诗可以独立置顶。
  const chosen=selections.get(p.id)||new Map();
  for(const [i,info] of chosen){
    const existing=rows.find(q=>q.work===i);
    if(existing){existing.role=info.role;if(info.note)existing.note=info.note;}
    else include(i,info,true);
    assert(rows.some(q=>q.work===i),'重复底本 '+p.id+' '+i);
  }
  for(const {i,...excerpt} of excerpts.get(p.id)||[])include(i,excerpt,true);
  const ordered=[...chosen.keys()];
  const rank=q=>q.key?revisions.findIndex(e=>e.key===q.key):chosen.has(q.work)?revisions.length+ordered.indexOf(q.work):Infinity;
  rows.sort((a,b)=>rank(a)-rank(b));
  if(!rows.length){omit.push(p.id);continue;}
  const {line1, ...point}=p;
  indexed.push({...point,aliases:[...new Set(words(p))].filter(w=>w!==p.name),poems:rows});
}
const lookup=new Map(indexed.map(p=>[p.id,p]));
// 按地标归集，同一作品在同一城只计一次；没有可考地标者留在城边。
for(const id of cities) {
  const p=lookup.get(id);
  const sites=indexed.filter(s=>s.lv===3&&s.parent===id);
  const attributed=new Map(sites.flatMap(s=>s.poems.map(q=>[q.work,s.id])));
  // 手选题咏先于同名检索，例如陆游《宿枫桥》仍归枫桥。
  for (const s of sites) for (const {i} of seeded.get(s.id)) attributed.set(i,s.id);
  for(const s of sites)for(const i of selections.get(s.id)?.keys()||[])attributed.set(i,s.id);
  for(const q of p.poems) q.site=attributed.get(q.work)||id;

  for(const s of sites) s.poems=s.poems.filter(q=>attributed.get(q.work)===s.id);
  const specific=new Map(sites.flatMap(s=>s.poems.map(q=>[q.work,q])));
  p.poems=p.poems.map(q=>specific.get(q.work)||q);
  const main=lookup.get(focal[id]);
  const first=main.poems[id==='hangzhou'?1:0];
  if(id!=='changan') {
    p.poems=p.poems.filter(q=>q.work!==first.work);
    p.poems.unshift(first);p.rep=0;
  }
  const ids=new Set([...p.poems.map(q=>q.work),...attributed.keys()]);
  assert(sites.length>=12&&ids.size>=150&&p.poems.some(q=>q.site===id));
  console.log(p.name,sites.length,'处',ids.size,'篇',p.poems.filter(q=>q.site===id).length,'篇未落一处');
}
// 用最终可读版本统计，不能把同一首诗的城市条目和地标条目算两次。
for(const e of revisions){
  assert(lookup.get(e.at).poems.some(q=>q.work===e.i&&q.key===e.key),e.starts);
  if(e.removeFrom)assert(!lookup.get(e.removeFrom).poems.some(q=>q.work===e.i),e.starts);
}
// 把跨文件的缺项留在构建期，避免在点入诗笺后才发现缺篇或漏图。
const keys=new Map(revisions.filter(e=>e.key).map(e=>[e.key,e]));
assert.equal(keys.size,revisions.filter(e=>e.key).length);
for(const [city,ids] of Object.entries(HIGHLIGHTS)) {
  for(const id of ids)assert.equal(lookup.get(id)?.parent,city,id);
}
for(const d of DISTRICTS){
  assert(!lookup.has(d.id)&&d.fade[0]<d.fade[1]&&d.paths.length,d.id);
  const [l,t,r,b]=d.bounds;
  for(const id of d.sites){
    const p=lookup.get(id);
    assert.equal(p?.parent,d.city,id);
    assert(l<=p.xy[0]&&p.xy[0]<=r&&t<=p.xy[1]&&p.xy[1]<=b,id);
    assert(READINGS[id]&&d.captions[id],id);
  }
}
for(const [id,g] of Object.entries(READINGS)){
  assert(lookup.has(id)&&g.pair.length>=2,id);
  assert(g.pair.every(key=>keys.get(key)?.quote),id+' 对读缺篇');
  if(g.page)assert(indexed.some(p=>p.poems.some(q=>q.id===g.page)),id);
}
const album=catalog({lookup,body,han});
const counts=new Set(),links=new Set();
for(const [site,group] of selections)for(const i of group.keys())
  assert(lookup.get(site)?.poems.some(q=>q.work===i),'画册选篇丢失 '+site+' '+titles[i]);
for(const [site,rows] of excerpts)for(const {i,excerpt} of rows)
  assert(lookup.get(site)?.poems.some(q=>q.work===i&&q.reading===excerpt),'节选失配 '+site+' '+titles[i]);
assert(lookup.get('fenghuangtai').poems[0].full?.length===8);
for (const p of indexed){
  assert(p.poems.length,p.name);
  if(p.parent) assert(lookup.has(p.parent));
  for(const q of p.poems){
    assert(q.work>=0 && q.work<n && q.a===who(q.work));
    assert(body[q.work].trim()&&lookup.get(q.site).poems.some(entry=>entry.work===q.work));
    counts.add(q.work);
    if(q.hl?.length)links.add(q.work);
    for(const h of q.hl||[]){
      assert(lookup.has(h.to)||MENTION_ONLY[h.to],h.to);
      assert(!excluded.get(q.work)?.has(h.to),q.t+' 误连 '+h.to);
      assert((q.full?.join('')||body[q.work]).includes(h.w),h.w);
    }
  }
}
if(omit.length)console.log('无可靠匹配，暂缓',omit.join(' '));
console.log('地点',indexed.length,'作品',counts.size,'句中关联',links.size);
assert(!omit.some(id=>!places.get(id).extra));
assert(indexed.length>=200&&counts.size>=1000&&links.size>=100);
// 比较相同星表下的前后两版，城市通卷展开到实际地点，重复出现的同一篇只算一次。
const old=existsSync(file('atlas.json'))&&JSON.parse(readFileSync(file('atlas.json'),'utf8'));
if(old&&old.n===n){
  const records=points=>{
    const entries=new Map();
    for(const p of points)for(const q of p.poems){
      const entry=entries.get(q.work)??{name:q.a+'《'+q.t+'》',sites:new Set()};
      entry.sites.add(q.site||p.id);entries.set(q.work,entry);
    }
    return entries;
  };
  const before=records(old.places),after=records(indexed);
  for(const [i,q] of before){
    if(!after.has(i)){console.log('移除',q.name);continue;}
    const sites=after.get(i).sites;
    if(q.sites.size!==sites.size||[...q.sites].some(id=>!sites.has(id)))
      console.log('改归',q.name,[...q.sites].join('、'),'→',[...sites].join('、'));
  }
  for(const [i,q] of after)if(!before.has(i))console.log('新增',q.name,[...q.sites].join('、'));
}
const variants=alternateWorks({counts,who,titles,body});
writeFileSync(file('atlas.json'), JSON.stringify({shard:m.shard,n,places:indexed,variants,...album}));

