import './styles.css';
import { installCommunity } from './ui/community';
// 先把打包字体载入，免得诗页先用后备字体闪一下
for (const f of ['PoemKai', 'PoemSong', 'PoemXing']) {
  void document.fonts.load(`20px ${f}`, '诗').catch(() => { /* 网络异常时使用系统字体 */ });
}
import { createWorkSky, type WorkSkyApi } from './stars/sky6';   // 作品星空（v0.6）：首页
import { openPoem } from './poem/poem';
import { loadAtlas } from './map/atlas';
import { createMap, type MapApi } from './map/map';   // 诗词地图（#/map）
import { createLens } from './ui/lens';
import { createStory } from './story/story';         // 故事线（#/story/…）
import { stepOfEvent } from './story/data';
import { portrait, watchKeyboard } from './ui/portrait';
import './portrait.css';

watchKeyboard();

/* 路由：#/ 作品星空 · #/w/<编号> 星空上展开一首作品 · #/poem/<id> 原有专页（盖在星空之上；关掉回到原处） · #/map 地图 · #/story/anshi[/n] 故事 · #/story/t/<牵连>[/n] */
const skyHost = document.getElementById('sky-layer')!, poemHost = document.getElementById('poem-layer')!;
let sky: WorkSkyApi | null = null, closePoem: (() => void) | null = null;

/* ── 诗词地图：#/map 或 #/map/<地点> ；诗页从哪里打开就回到哪里 ── */
const mapHost = document.getElementById('map-layer')!;
let map: MapApi | null = null, backHash = '#/', pendingPerson = '';
const storyHost = document.createElement('div'); storyHost.id = 'story-layer'; mapHost.after(storyHost);
const story = createStory(storyHost, {
  sky: () => null,   // 旧的诗人星空已由作品星空取代；故事线仍可从 #/story/… 进入
  openPoem: id => { backHash = location.hash; go('#/poem/' + id); },
  goPerson: name => { pendingPerson = name; go('#/'); },
  exit: () => go('#/'),
  go: h => go(h),
});
const lens = createLens(m => go(m === 'map' ? '#/map' : '#/'), m => story.openClue(m));
function routeMap(): boolean {
  const hash=location.hash;
  const mm=hash.match(/^#\/map(?:\/([\w-]+)(?:\/(\d+))?)?/);
  if(mm){
    backHash='#/map';story.hide();sky?.pause();lens.set('map');
    const show=()=>map!.show(mm[1],mm[2]==null?undefined:Number(mm[2]));
    if(map)show();
    else {
      mapHost.classList.add('on','mp');
      mapHost.innerHTML='<div class="mp-loading">展图中…</div>';
      void loadAtlas().then(atlas=>{
        if(location.hash!==hash)return;
        map??=createMap(mapHost,{
          openPoem:id=>go('#/poem/'+id),
          goPerson:n=>{pendingPerson=n;go('#/');},
          goStar:i=>go('#/w/'+i),
        },atlas);
        show();
      },()=>{
        if(location.hash!==hash)return;
        mapHost.innerHTML='<button class="mp-loading">地图未载入　点击重试</button>';
        mapHost.querySelector('button')!.onclick=routeMap;
      });
    }
    return true;
  }
  if(!map)mapHost.classList.remove('on');
  const sm = location.hash.match(/^#\/story\/(?:(anshi)|t\/([\w-]+))(?:\/(\d+))?/);
  if (sm) { backHash = location.hash; map?.hide(); lens.set('hidden'); story.closeClue(); story.show(sm[1] ? 'anshi' : 't', sm[2] || '', Math.max(0, (+(sm[3] || 1)) - 1)); return false; }
  if (!location.hash.startsWith('#/poem/')) { backHash = location.hash.startsWith('#/w/') ? location.hash : '#/'; map?.hide(); story.hide(); lens.set('sky'); if (pendingPerson) { const n = pendingPerson; pendingPerson = ''; setTimeout(() => (window as any).__sky?.focusPerson(n), 30); } }
  else { map?.suspend(); lens.set('hidden'); story.closeClue(); }
  return false;
}

function go(hash: string) { if (location.hash !== hash) location.hash = hash; else route(); }

// 竖版故事独占整屏，避免后台星空继续绘制或同时响应翻页键。
function syncStorySky() {
  if (story.on && portrait()) sky?.pause();
  else sky?.resume();
}
addEventListener('resize', () => { if (story.on && !closePoem) syncStorySky(); });

function route() {
  const m = location.hash.match(/^#\/poem\/([\w-]+)/);
  if (m) {
    routeMap();
    if (closePoem) closePoem();
    sky?.pause();
    poemHost.classList.add('on'); storyHost.classList.add('under');
    const from = backHash;
    closePoem = openPoem(m[1], poemHost, {
      onClose: () => go(from),
      returnTo: from.startsWith('#/map') ? 'map' : from.startsWith('#/story') ? 'story' : 'sky',
      onGo: t => {
        if (t.type === 'poem') go('#/poem/' + t.id);
        else if (t.type === 'event') go('#/story/anshi/' + (stepOfEvent(t.id) + 1));
        else if (t.type === 'thread') go('#/story/t/' + t.id);
        else { go('#/'); sky?.focusPerson(t.id); }
      },
    });
  } else {
    if (closePoem) { closePoem(); closePoem = null; }
    poemHost.classList.remove('on'); storyHost.classList.remove('under');
    if (!routeMap()) {
      syncStorySky();
      const w = location.hash.match(/^#\/w\/(\d+)/);
      if (w) sky?.openWork(+w[1]); else sky?.closeCard();
    }
  }
}

sky = createWorkSky(skyHost, {
  openPoem: id => go('#/poem/' + id),
  route: h => go(h),
});
(window as any).__sky = sky;
installCommunity(skyHost, lens.element);
window.addEventListener('hashchange', route);
route();
