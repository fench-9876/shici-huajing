/* 镜头切换：星空 · 地图
 * 横屏在标题下，竖屏在标题右侧。诗页打开时隐去。
 * 在星空上用月白，在绢上用墨色。 */
export type LensMode = 'sky' | 'map' | 'hidden';

const CSS = `
.lens-sw { position: fixed; left: 50px; top: 74px; right: auto; bottom: auto; width: auto; height: auto; background: none; z-index: 40; display: flex; align-items: baseline; gap: .7em; font-family: var(--song); font-size: 12px; letter-spacing: .4em;
  transition: opacity .5s ease; user-select: none; }
.lens-sw.hidden { opacity: 0; pointer-events: none; }
.lens-sw button { position: relative; padding: 4px 0 6px; letter-spacing: .4em; transition: color .4s; }
.lens-sw button::after { content: ""; position: absolute; left: 0; right: .4em; bottom: 0; height: 1px; background: currentColor; opacity: 0; transform: scaleX(.3); transition: opacity .4s, transform .5s cubic-bezier(.2,.7,.2,1); }
.lens-sw button.on::after { opacity: .7; transform: none; }
.lens-sw > i { font-style: normal; opacity: .5; }
.lens-sw.ls-sky { color: rgba(225,215,190,.42); }
.lens-sw.ls-sky button:hover { color: rgba(250,240,214,.9); }
.lens-sw.ls-sky button.on { color: rgba(240,230,205,.85); }
.lens-sw.ls-map { color: rgba(77,66,52,.55); }
.lens-sw.ls-map button:hover { color: #7a2a1c; }
.lens-sw.ls-map button.on { color: #2b241e; }
.lens-sw .lens-clue { margin-left: 1.6em; display: inline-flex; align-items: center; gap: .55em; }
.lens-sw .lens-clue i { width: 5px; height: 5px; border-radius: 50%; background: rgb(196,84,58); box-shadow: 0 0 6px rgba(214,96,66,.7); opacity: 1; }
.lens-sw .lens-clue::after { display: none; }
`;

export function createLens(go: (mode: 'sky' | 'map') => void, clue?: (mode: 'sky' | 'map') => void) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const el = document.createElement('div'); el.className = 'lens-sw ls-sky';
  el.innerHTML = `<button data-m="sky" title="作品星空">星空</button><i>·</i><button data-m="map" title="诗词地图">地图</button>`;
  document.body.appendChild(el);
  let cur: 'sky' | 'map' = 'sky';
  el.addEventListener('click', e => { if ((e.target as HTMLElement).closest('[data-clue]')) { e.stopPropagation(); clue?.(cur); return; } const m = (e.target as HTMLElement).closest<HTMLElement>('[data-m]')?.dataset.m as 'sky' | 'map' | undefined; if (m) go(m); });
  return {
    element: el,
    set(mode: LensMode) {
      el.classList.toggle('hidden', mode === 'hidden');
      if (mode !== 'hidden') { cur = mode; el.classList.toggle('ls-sky', mode === 'sky'); el.classList.toggle('ls-map', mode === 'map'); el.querySelectorAll<HTMLButtonElement>('button[data-m]').forEach(b => b.classList.toggle('on', b.dataset.m === mode)); }
    },
  };
}
