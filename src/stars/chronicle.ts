import './chronicle.css';
import type { SpreadItem, SpreadOpts } from './spread';
import { cn, cnGroup } from './data';

type Tab = 'timeline' | 'works';
type Names = SpreadOpts['tierNames'];

function add<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, cls: string, text?: string) {
  const el = document.createElement(tag);
  el.className = cls;
  if (text !== undefined) el.textContent = text;
  parent.appendChild(el);
  return el;
}

function timeline(body: HTMLElement, o: SpreadOpts) {
  const intro = add(body, 'div', 'sc-intro');
  for (const p of o.intro || []) add(intro, 'p', '', p);

  // 史料中的阶段有起止时间，单独记载的事只标当年。估置的作品不据此分配到某一阶段。
  const rows = o.segs.map(s => ({
    year: s.a, date: (s.approx ? '约' : '') + cn(Math.floor(s.a)) +
      (Math.floor(s.a) === Math.floor(s.b) ? '' : ' — ' + cn(Math.floor(s.b))),
    name: s.name, sub: s.sub, text: s.note, moment: false,
  }));
  for (const [year, name, text] of o.moments || []) {
    rows.push({ year, date: cn(Math.floor(year)), name, sub: undefined, text, moment: true });
  }
  const list = add(body, 'ol', 'sc-years');
  for (const row of rows.sort((a, b) => a.year - b.year)) {
    const li = add(list, 'li', row.moment ? 'sc-moment' : '');
    const line = add(li, 'div', 'sc-year');
    add(line, 'span', '', row.date);
    add(line, 'h3', '', row.name);
    if (row.sub) add(li, 'div', 'sc-sub', row.sub);
    if (row.text) add(li, 'p', '', row.text);
  }
  if (o.kind === '人') add(body, 'p', 'sc-footnote', '生平据史传与通行年谱。');
}

/** 竖屏年表与诗文目录分别滚动。切换栏目、读诗返回时都保留原来的节点与阅读位置。 */
export function chronicle(host: HTMLElement, o: SpreadOpts) {
  const page = add(host, 'section', 'sc-book');
  page.setAttribute('aria-label', o.name + (o.kind === '人' ? '生平与作品' : '始末与作品'));
  const head = add(page, 'header', 'sc-head');
  const title = add(head, 'div', 'sc-title');
  add(title, 'h2', '', o.name);
  const dates = o.dates || o.period;
  if (dates) add(title, 'small', '', dates);
  const back = add(head, 'button', 'sc-back', '回星空 ↑');
  back.onclick = o.onClose;

  const hasTimeline = !!(o.segs.length || o.moments?.length || o.intro?.length);
  const nav = add(page, 'nav', 'sc-tabs');
  nav.setAttribute('aria-label', '阅读内容');
  const bio = add(nav, 'button', '', o.kind === '人' ? '生平年表' : '事件始末');
  const library = add(nav, 'button', '', o.kind === '人' ? '作品' : '相关诗文');
  const total = add(library, 'small', '');
  bio.dataset.tab = 'timeline'; library.dataset.tab = 'works';
  nav.hidden = !hasTimeline;
  const years = add(page, 'section', 'sc-body sc-timeline');
  const catalog = add(page, 'section', 'sc-body sc-library');
  years.setAttribute('aria-label', bio.textContent!);
  catalog.setAttribute('aria-label', '作品目录');
  let current: Tab = hasTimeline ? 'timeline' : 'works';
  const switchTo = (which: Tab) => {
    if (which === current) (which === 'timeline' ? years : catalog).scrollTop = 0;
    current = which;
    years.hidden = which !== 'timeline'; catalog.hidden = which !== 'works';
    bio.setAttribute('aria-pressed', String(!years.hidden));
    library.setAttribute('aria-pressed', String(!catalog.hidden));
  };
  bio.onclick = () => switchTo('timeline');
  library.onclick = () => switchTo('works');
  if (hasTimeline) {
    timeline(years, o);
    add(years, 'button', 'sc-to-works', '查看' + library.textContent + ' →').onclick = library.onclick;
  }

  let field: HTMLInputElement | undefined;
  let reset: HTMLButtonElement | undefined;
  const shortcuts: HTMLButtonElement[] = [];
  if (o.onSearch) {
    const form = add(catalog, 'form', 'sc-find');
    form.setAttribute('role', 'search');
    field = add(form, 'input', '');
    field.type = 'search'; field.enterKeyHint = 'search'; field.autocomplete = 'off'; field.spellcheck = false;
    field.placeholder = o.searchHint || '输入诗人姓名';
    field.setAttribute('aria-label', field.placeholder);
    add(form, 'button', '', '寻人').type = 'submit';
    const poets = add(catalog, 'div', 'sc-poets');
    const search = (name: string) => {
      field!.value = name; field!.blur();
      if (name) o.onSearch!(name); else o.onReset?.();
    };
    form.onsubmit = e => { e.preventDefault(); search(field!.value.trim()); };
    field.oninput = e => {
      if (!field!.value && !(e as InputEvent).isComposing && reset?.getAttribute('aria-pressed') === 'false') o.onReset?.();
    };
    field.onkeydown = e => {
      e.stopPropagation();
      if (e.key === 'Enter' && e.isComposing) e.preventDefault();
    };
    reset = add(poets, 'button', 'sc-reset', '不限');
    reset.onclick = () => search('');
    for (const name of o.poets || []) {
      const button = add(poets, 'button', '', name);
      button.dataset.p = name;
      button.onclick = () => search(name);
      shortcuts.push(button);
    }
  }
  const status = add(catalog, 'p', 'sc-status');
  status.setAttribute('role', 'status');
  const filters = add(catalog, 'nav', 'sc-filters');
  filters.setAttribute('aria-label', '作品分类');
  const note = add(catalog, 'details', 'sc-note');
  add(note, 'summary', '', '系年与选篇说明');
  const explanation = add(note, 'p', '');
  const works = add(catalog, 'div', 'sp-works');
  const next = add(catalog, 'button', 'sc-next');
  let items: SpreadItem[] = [], shown: SpreadItem[] = [], count = 0;
  const pageSize = 40;
  function append() {
    for (const it of shown.slice(count, count + pageSize)) {
      const button = add(works, 'button', '');
      button.dataset.work = String(it.id);
      add(button, 'b', '', it.title);
      const by = [it.author, o.yearText(it.id)].filter(Boolean).join(' · ');
      if (by) add(button, 'small', '', by);
      if (it.why) add(button, 'small', 'sc-why', it.why);
      else if (it.tail) add(button, 'small', 'sc-why', '后世回响');
      button.onclick = () => o.onOpen(it.id, innerWidth / 2);
      count++;
    }
    next.hidden = count >= shown.length;
    next.textContent = '再读 ' + Math.min(pageSize, shown.length - count) + ' 首';
  }
  next.onclick = append;
  function choose(tier: number) {
    for (const b of filters.querySelectorAll('button')) b.setAttribute('aria-pressed', String(Number(b.dataset.tier) === tier));
    shown = tier ? items.filter(t => t.tier === tier) : items;
    count = 0; works.replaceChildren(); append();
  }
  const shortNames: Record<string, string> = {
    '与生平要事相关': '生平相关', '与此事相关': '事件相关', '要作与名篇': '名篇要作',
  };
  function update(list: SpreadItem[], names: Names, tag: string, empty: string) {
    const loading = !list.length && !!tag && !empty;
    items = list.slice().sort((a, b) => Number(!!a.tail) - Number(!!b.tail) || a.year - b.year || b.b - a.b);
    total.textContent = items.length ? cnGroup(items.length) : '';
    if (field && document.activeElement !== field) field.value = tag;
    reset?.setAttribute('aria-pressed', String(!tag));
    for (const button of shortcuts) button.setAttribute('aria-pressed', String(button.dataset.p === tag));
    const dated = items.filter(t => t.dated).length;
    const summary = (hasTimeline ? '' : '暂缺生平年表。') + (tag ? tag + '　' : '') +
      '共 ' + cnGroup(items.length) + ' 首，有系年 ' + cnGroup(dated) + ' 首。';
    status.textContent = loading ? '正在查找' + tag + '的作品…' : empty ||
      (o.kind === '事' && !tag ? '选录其间名篇及后世回响。' : summary);
    status.classList.toggle('sc-empty', !!empty);
    note.hidden = !items.length;
    explanation.textContent = o.kind === '人' ?
      '按星图中的先后顺序排列。作年不详的作品只取大致位置，不能据此断定写作年份。' :
      '事件期间的作品按年份选取，作年不详时参考估置年份。后世回响另列。' +
      (tag ? '与事件相关的作品按诗题和正文中的字样判断，可能有误收或遗漏。' : '');
    filters.replaceChildren();
    for (const [tier, name] of ['全部', ...names].entries()) {
      const n = tier ? items.filter(it => it.tier === tier).length : items.length;
      if (!name || !n) continue;
      const b = add(filters, 'button', '', shortNames[name] || name);
      b.dataset.tier = String(tier);
      add(b, 'small', '', cnGroup(n));
      b.onclick = () => choose(tier);
    }
    filters.hidden = filters.childElementCount < 3;
    choose(0);
    catalog.scrollTop = 0;
  }
  switchTo(current);
  return { page, update };
}
