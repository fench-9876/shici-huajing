import type { SpreadItem, SpreadOpts } from './spread';
import { cn, cnGroup } from './data';

/** 手机没有悬停。按时间把年表和注记放进可展开的段落，作品按页加载到同一条竖卷。 */
export function chronicle(head: HTMLElement, o: SpreadOpts) {
  const section = document.createElement('section');
  section.className = 'sp-chronicle';
  section.innerHTML = '<details><summary></summary><ol></ol><p></p></details>' +
    '<nav aria-label="选择作品"></nav><div class="sp-works"></div><button class="sp-next">再读一页</button>';
  head.appendChild(section);
  section.querySelector('summary')!.textContent = !o.segs.length ? '系年说明' :
    o.kind === '人' ? '生平纪事与系年说明' : '始末与系年说明';
  const timeline = section.querySelector('ol')!;
  const stages = o.segs.map(s => ({
    year: s.a, date: (s.approx ? '约' : '') + cn(Math.floor(s.a)) +
      (Math.floor(s.a) === Math.floor(s.b) ? '' : ' — ' + cn(Math.floor(s.b))),
    name: s.name, text: [s.sub, s.note].filter(Boolean).join('　'),
  }));
  for (const [year, name, text] of o.moments || []) {
    stages.push({year, date: cn(Math.floor(year)), name, text});
  }
  for (const stage of stages.sort((a,b) => a.year - b.year)) {
    const row = document.createElement('li'), date = document.createElement('small');
    date.textContent = stage.date;
    row.append(date, stage.name);
    if (stage.text) {
      const p = document.createElement('p');
      p.textContent = stage.text; row.appendChild(p);
    }
    timeline.appendChild(row);
  }
  const nav = section.querySelector('nav')!, works = section.querySelector<HTMLElement>('.sp-works')!;
  const next = section.querySelector<HTMLButtonElement>('.sp-next')!;
  let items: SpreadItem[] = [], shown: SpreadItem[] = [], count = 0;
  const pageSize = 40;
  const append = () => {
    for (const it of shown.slice(count, count + pageSize)) {
      const button = document.createElement('button');
      const title = document.createElement('b'), by = document.createElement('small');
      title.textContent = it.title;
      by.textContent = [it.author, o.yearText(it.id), it.why].filter(Boolean).join(' · ');
      button.append(title, by);
      button.dataset.work = String(it.id);
      button.onclick = () => o.onOpen(it.id, innerWidth / 2);
      works.appendChild(button);
      count++;
    }
    next.hidden = count === shown.length;
  };
  next.onclick = append;
  const choose = (tier: number) => {
    for (const b of nav.querySelectorAll('button')) b.setAttribute('aria-pressed', String(Number(b.dataset.tier) === tier));
    shown = tier ? items.filter(t => t.tier === tier) : items;
    count = 0; works.replaceChildren(); append();
  };
  return (list: SpreadItem[], names: [string,string,string], note: string) => {
    items = list.slice().sort((a,b) => a.year - b.year || b.b - a.b);
    section.querySelector('details > p')!.textContent = note
      .replace(/指向阶段名或轴上金点，可见其事[。；]/g, '').replace('实点有系年，空圈为估置。', '');
    nav.replaceChildren();
    for (const [tier, name] of ['全部', ...names].entries()) {
      const n = tier ? items.filter(it => it.tier === tier).length : items.length;
      if (!name || !n) continue;
      const b = document.createElement('button'); b.dataset.tier = String(tier);
      b.textContent = name + ' ' + cnGroup(n);
      b.onclick = () => choose(tier); nav.appendChild(b);
    }
    choose(0);
    head.scrollTop = 0;
  };
}
