import './chronicle.css';
import type { SpreadItem, SpreadOpts } from './spread';
import { WAR_POEMS } from '../data/story-anshi';
import { CNM } from '../story/data';
import { cn, cnGroup } from './data';
import { sequence, type Entry, type Reading } from './sequence';

function add<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, cls: string, text?: string) {
  const el = document.createElement(tag);
  el.className = cls;
  if (text !== undefined) el.textContent = text;
  parent.appendChild(el);
  return el;
}

function dateOf(row: Entry) {
  if (row.start === undefined) return '';
  const a = Math.floor(row.start), b = Math.floor(row.end ?? a);
  return (row.approx ? '约' : '') + cn(a) + (a === b ? '' : ' — ' + cn(b));
}

function caption({ item, cue, story }: Reading, o: SpreadOpts) {
  const date = item.basis === 5 ? o.yearText(item.id) + '（据集序）' : o.yearText(item.id);
  if (story) {
    const when = date + (story.m ? '年旧历' + CNM[story.m] + '月' : '');
    return [item.author, when, story.place.split('（')[0]].filter(Boolean).join(' · ');
  }
  return [item.author, date, cue || (o.kind === '事' ? item.why : '')].filter(Boolean).join(' · ');
}

/** 每段只保留当前作品和附近几首。占位宽度不变，数千首也可直接拖到末尾。 */
function shelf(li: HTMLElement, row: Entry, o: SpreadOpts, quotes: IntersectionObserver) {
  const list = row.readings, last = list.length - 1;
  const rail = add(li, 'div', 'sc-rail');
  rail.setAttribute('role', 'group');
  rail.setAttribute('aria-label', dateOf(row) + row.name + '的作品');
  rail.style.setProperty('--last', String(last));
  const cards = new Map<number, HTMLButtonElement>();
  let index = 0;
  function render() {
    for (const [i, el] of cards) if (Math.abs(i - index) > 3) {
      quotes.unobserve(el); el.remove(); cards.delete(i);
    }
    for (let i = Math.max(index - 3, 0); i <= Math.min(index + 3, last); i++) {
      if (cards.has(i)) continue;
      const reading = list[i], it = reading.item;
      const card = document.createElement('button');
      card.dataset.work = String(it.id);
      card.style.setProperty('--i', String(i));
      const by = caption(reading, o);
      card.setAttribute('aria-label', [it.title, by, (i + 1) + '/' + list.length].join('，'));
      add(card, 'small', '', by);
      add(card, 'b', '', it.title);
      add(card, 'span', 'sc-quote');
      card.onclick = () => o.onOpen(it.id, innerWidth / 2);
      rail.insertBefore(card, cards.get(i + 1) || null);
      cards.set(i, card);
      quotes.observe(card);
    }
  }
  if (!last) { render(); return; }
  const bar = add(li, 'div', 'sc-turn');
  const hint = add(bar, 'span', 'sc-hint', '左右滑动翻阅');
  const prev = add(bar, 'button', '', '‹');
  prev.setAttribute('aria-label', '上一首');
  const number = add(bar, 'span', 'sc-num');
  const next = add(bar, 'button', '', '›');
  next.setAttribute('aria-label', '下一首');
  let slider: HTMLInputElement | undefined;
  if (last >= 10) {
    slider = document.createElement('input');
    slider.type = 'range'; slider.min = '1'; slider.max = String(list.length);
    slider.setAttribute('aria-label', row.name + '，跳至第几首');
    slider.oninput = () => go(slider!.valueAsNumber - 1);
    hint.replaceWith(slider);
  }
  function select(i: number) {
    index = i;
    rail.classList.toggle('sc-more', i < last);
    number.textContent = cnGroup(i + 1) + ' / ' + cnGroup(list.length);
    prev.disabled = !i; next.disabled = i === last;
    if (slider) slider.valueAsNumber = i + 1;
    render();
  }
  const step = () => (rail.scrollWidth - rail.clientWidth) / last;
  function go(i: number) {
    select(i);
    rail.scrollLeft = i * step();
  }
  prev.onclick = () => go(index - 1);
  next.onclick = () => go(index + 1);
  rail.onscroll = () => {
    const width = step();
    if (!width) return;
    const i = Math.max(0, Math.min(last, Math.round(rail.scrollLeft / width)));
    if (i !== index) select(i);
  };
  rail.onkeydown = e => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    go(Math.max(0, Math.min(last, index + (e.key === 'ArrowRight' ? 1 : -1))));
    cards.get(index)?.focus({ preventScroll: true });
  };
  select(0);
  return () => { rail.scrollLeft = index * step(); };
}

/** 同一条年表承载事迹和诗作，横向翻阅只改变本段的作品。 */
export function chronicle(host: HTMLElement, o: SpreadOpts) {
  const page = add(host, 'section', 'sc-book');
  page.setAttribute('aria-label', o.name + (o.kind === '人' ? '生平与作品' : '始末与作品'));
  const head = add(page, 'header', 'sc-head');
  const title = add(head, 'div', 'sc-title');
  add(title, 'h2', '', o.name);
  const dates = o.dates || o.period;
  if (dates) add(title, 'small', '', dates);
  add(head, 'button', 'sc-back', '回星空 ↑').onclick = o.onClose;
  const body = add(page, 'section', 'sc-body');
  const hasTimeline = !!(o.segs.length || o.moments?.length);
  const note = add(body, 'details', 'sc-note');
  const intro = o.kind === '人' ? '生平小传' : '事件概览';
  add(note, 'summary', '', (o.intro?.length ? intro + '与' : '') + '系年说明');
  for (const p of o.intro || []) add(note, 'p', 'sc-intro', p);
  const explanation = add(note, 'p', '');
  let field: HTMLInputElement | undefined;
  let reset: HTMLButtonElement | undefined;
  const shortcuts: HTMLButtonElement[] = [];
  if (o.onSearch) {
    const form = add(body, 'form', 'sc-find');
    form.setAttribute('role', 'search');
    field = add(form, 'input', '');
    field.type = 'search'; field.enterKeyHint = 'search'; field.autocomplete = 'off'; field.spellcheck = false;
    field.placeholder = o.searchHint || '输入诗人姓名';
    field.setAttribute('aria-label', field.placeholder);
    add(form, 'button', '', '寻人').type = 'submit';
    const poets = add(body, 'div', 'sc-poets');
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
  const status = add(body, 'p', 'sc-status');
  status.setAttribute('role', 'status');
  const tools = add(body, 'div', 'sc-tools');
  const filter = add(tools, 'select', 'sc-filter');
  filter.setAttribute('aria-label', '筛选作品');
  const jump = add(tools, 'select', 'sc-jump');
  jump.setAttribute('aria-label', '跳到年表中的一段');
  const years = add(body, 'ol', 'sc-years');
  const quotes = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      quotes.unobserve(target);
      const card = target as HTMLButtonElement;
      o.quote(Number(card.dataset.work)).then(text => {
        if (card.isConnected) card.querySelector('.sc-quote')!.textContent = text;
      });
    }
  }, { root: body, rootMargin: '160px 0px' });
  // 横屏画布接管时浏览器会清空滚动位置，并可能重新吸附到邻近的诗笺。
  // 按段落与篇序复位，避免不同屏宽下换行数改变阅读位置。
  const align: (() => void)[] = [];
  let anchor: HTMLElement | undefined, offset = 0;
  body.onscroll = () => {
    if (!body.clientWidth) return;
    anchor = undefined;
    for (const row of years.children) {
      if ((row as HTMLElement).offsetTop > body.scrollTop + 16) break;
      anchor = row as HTMLElement;
    }
    offset = body.scrollTop - (anchor?.offsetTop || 0);
  };
  function reflow() {
    body.scrollTop = (anchor?.offsetTop || 0) + offset;
    for (const restore of align) restore();
  }
  function destroy() { quotes.disconnect(); align.length = 0; }
  jump.onchange = () => {
    const li = years.children[Number(jump.value)] as HTMLElement;
    if (li) body.scrollTop += li.getBoundingClientRect().top - body.getBoundingClientRect().top - 16;
    jump.selectedIndex = 0;
  };
  function show(items: SpreadItem[]) {
    destroy();
    anchor = undefined; offset = body.scrollTop;
    years.replaceChildren();
    jump.replaceChildren(new Option('跳至段落', ''));
    jump.options[0].disabled = true;
    for (const row of sequence(o, items, WAR_POEMS)) {
      const li = add(years, 'li', 'sc-' + row.kind);
      const line = add(li, 'div', 'sc-heading');
      const date = dateOf(row);
      if (date) add(line, 'span', '', date);
      add(line, 'h3', '', row.name);
      if (row.sub) add(li, 'div', 'sc-sub', row.sub);
      if (row.text) add(li, 'p', '', row.text);
      const n = row.readings.length;
      jump.add(new Option([date, row.name, n ? cnGroup(n) + ' 首' : ''].filter(Boolean).join('　'), String(years.childElementCount - 1)));
      if (n) {
        const restore = shelf(li, row, o, quotes);
        if (restore) align.push(restore);
      }
    }
    jump.selectedIndex = 0;
    jump.hidden = years.childElementCount < 2;
  }
  function update(items: SpreadItem[], names: SpreadOpts['tierNames'], tag: string, empty: string) {
    const loading = !items.length && !!tag && !empty;
    if (field && document.activeElement !== field) field.value = tag;
    reset?.setAttribute('aria-pressed', String(!tag));
    for (const button of shortcuts) button.setAttribute('aria-pressed', String(button.dataset.p === tag));
    status.textContent = loading ? '正在查找' + tag + '的作品…' : empty || (hasTimeline ? '' : '暂缺生平年表，依作年列出诗文。');
    status.hidden = !status.textContent;
    explanation.textContent = (o.kind === '人' ? (hasTimeline ? '生平据史传与通行年谱。' : '') :
      '按事件期间的年份选篇，含估置年份。后世回响列在末尾。') +
      (items.length ? '共 ' + cnGroup(items.length) + ' 首，有系年 ' + cnGroup(items.filter(t => t.dated).length) + ' 首。' : '') +
      '有系年的作品按年对读。据集序推估的作年仅供参考。只凭篇名或诗句关联的作品，不能据此确定写作时间。';
    tools.hidden = !items.length;
    filter.replaceChildren();
    for (const [tier, name] of ['全部', ...names].entries()) {
      const n = tier ? items.filter(it => it.tier === tier).length : items.length;
      if (name && n) filter.add(new Option(name + ' ' + cnGroup(n) + ' 首', String(tier)));
    }
    filter.onchange = () => show(filter.value === '0' ? items : items.filter(it => it.tier === Number(filter.value)));
    show(items);
    body.scrollTop = offset = 0;
  }
  return { page, update, reflow, destroy };
}
