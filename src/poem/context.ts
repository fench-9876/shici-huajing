/* 诗页的一层：写这首诗的时候（当时 · 同一时刻 · 从这首诗出去）
 * 只用于乱中诗与《登高》；内容全部取自 story-anshi.ts（经 story/data.ts 编排）。 */
import { poemCtx, sameTime, POEM_REL, EV_BY, TH_BY, WP_BY, dateCN, hasDispute, disputeTag, stepOfEvent } from '../story/data';
import { POEMS } from '../data/poems';
import { byName } from '../data/people';
import { el } from './carriers';

export type GoTarget = { type: 'poem' | 'person' | 'event' | 'thread'; id: string };
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const first = (s: string) => { const m = s.match(/^[^。；]*[。；]?/); return (m ? m[0] : s).replace(/；$/, '。'); };

export function hasContext(id: string) { return !!poemCtx(id); }

export function contextPanel(id: string, go: (t: GoTarget) => void) {
  const c = poemCtx(id)!;
  const box = el('aside', 'pm-ctx');
  const dis = hasDispute(c.when);
  const same = sameTime(c.t, c.author);
  const rel = POEM_REL[id] || {};
  const people = [...new Set([...(rel.people || [])])].filter(n => n !== c.author);
  const chip = (t: GoTarget, label: string, k: string, dim = false) => `<button class="pm-cx-go${dim ? ' dim' : ''}" data-t="${t.type}" data-id="${esc(t.id)}"><i>${k}</i>${label}</button>`;
  const evs = (rel.ev || []).map(e => EV_BY.get(e)).filter(Boolean).map(e => chip({ type: 'event', id: e!.id }, esc(e!.title), '事'));
  const ths = (rel.th || []).map(t => TH_BY.get(t)).filter(Boolean).map(t => chip({ type: 'thread', id: t!.id }, `${esc(t!.a)} · ${esc(t!.b)}　${esc(t!.title)}`, '线'));
  const pos = (rel.poems || []).filter(p => POEMS[p] && p !== id).map(p => chip({ type: 'poem', id: p }, `《${esc(WP_BY.get(p)?.title ?? POEMS[p].title)}》${POEMS[p].author !== c.author ? esc(POEMS[p].author) : ''}`, '诗'));
  const ppl = [c.author, ...people].map(n => chip({ type: 'person', id: n }, esc(n), '人', !byName(n)));
  box.innerHTML = `
    <div class="pm-cx-in">
      <header><h2>写这首诗的时候</h2><div class="pm-cx-d">${dateCN(c.y, c.m)}<span>${esc(c.place)}</span></div></header>
      <section><h3>当时</h3><p>${esc(c.context)}</p>
        ${c.when ? `<p class="pm-cx-s"><b>系年</b>${esc(c.when)}${dis ? `<em class="pm-cx-tag">${disputeTag(c.when)}</em>` : ''}</p>` : ''}
        <p class="pm-cx-s"><b>凭据</b>${esc(c.src)}${disputeTag(c.src) ? `<em class="pm-cx-tag">${disputeTag(c.src)}</em>` : ''}</p>
        ${c.textSrc ? `<p class="pm-cx-s"><b>文本</b>${esc(c.textSrc)}</p>` : ''}</section>
      ${same.length ? `<section><h3>同一时刻<small>据各人行迹推定，时间约略</small></h3><ul class="pm-cx-same">${same.map(s => `<li><button class="pm-cx-who" data-t="person" data-id="${esc(s.who)}"${byName(s.who) ? '' : ' disabled'}>${esc(s.who)}</button><div><span class="pl">${esc(s.place)}</span>${esc(first(s.text))}${disputeTag(s.text) ? `<em class="pm-cx-tag">${disputeTag(s.text)}</em>` : ''}<small>${esc(s.src)}</small></div></li>`).join('')}</ul></section>` : ''}
      <section><h3>从这首诗出去</h3><div class="pm-cx-chips">${[...evs, ...ths, ...pos, ...ppl].join('')}</div></section>
    </div>`;
  box.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-t]'); if (!b || (b as HTMLButtonElement).disabled || b.classList.contains('dim')) return;
    e.stopPropagation(); go({ type: b.dataset.t as GoTarget['type'], id: b.dataset.id! });
  });
  box.addEventListener('pointerdown', e => e.stopPropagation());
  box.addEventListener('wheel', e => e.stopPropagation(), { passive: true });
  return box;
}
export { stepOfEvent };
