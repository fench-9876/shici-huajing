import './community.css';
import { portrait } from './portrait';
import { project, cnbDestination, correction, isSupportSite, readSupport, type Reading } from './publication';

// 只有部署者配置了公开主页且当前网址匹配时才呈现。预览、离线与普通分支默认关闭。
const env = import.meta.env;
const site = env.VITE_SUPPORT_SITE || '';
const page = new URL(location.href);
const cnb = cnbDestination(env.VITE_SUPPORT_CNB || '', site, page);
const digest = env.VITE_SUPPORT_DIGEST || '';
const direct = isSupportSite(site, page) && /^[a-f0-9]{64}$/.test(digest);
const desktop = matchMedia('(hover: hover) and (pointer: fine)');
const mobileSupport = env.VITE_SUPPORT_MOBILE;
const supportAvailable = () => Boolean((direct || cnb) &&
  (desktop.matches || mobileSupport === '1' || (!mobileSupport && portrait())));
const source = /^[a-f\d]{40}$/.test(env.VITE_SOURCE_COMMIT || '')
  ? project + '/tree/' + env.VITE_SOURCE_COMMIT : project;

let panel: HTMLDialogElement;
let opener: HTMLElement | null = null;
let pending: AbortController | undefined;
type Pane = 'about' | 'review' | 'support';

function link(label: string, url: string) {
  const a = document.createElement('a');
  a.textContent = label;
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}

async function openCode(content: HTMLElement, foot: HTMLElement) {
  const controller = new AbortController();
  pending = controller;
  const status = document.createElement('p');
  status.role = 'status';
  status.textContent = '正在核对赞赏码…';
  const frame = document.createElement('div');
  frame.className = 'hj-code';
  frame.append(status);
  content.append(frame);
  const profileLink = (url: string) => {
    if (!foot.querySelector('a')) foot.append(link('CNB 主页 ↗', url));
  };
  if (cnb) profileLink(cnb);
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const onMakers = page.origin === 'https://www.shici-huajing.cn';
    const path = onMakers ? './api/support' : './support.json';
    const res = await fetch(path, {credentials:'omit', redirect:'error', referrerPolicy:'no-referrer', signal: controller.signal});
    if (!res.ok || !res.headers.get('content-type')?.includes('application/json')) throw Error();
    const card = await readSupport(await res.arrayBuffer(), digest, site, page);
    if (cnb && card.profile !== cnb) throw Error();
    const img = new Image();
    img.alt = '诗词画境维护者的微信赞赏码';
    img.src = card.src;
    await img.decode();
    if (controller.signal.aborted || pending !== controller || !panel.open) return;
    profileLink(card.profile);
    frame.replaceChildren(img);
    status.textContent = '微信扫一扫，核对收款人后自愿赞赏。';
    content.append(status);
  } catch {
    if (pending !== controller || !panel.open) return;
    frame.classList.add('unavailable');
    status.textContent = cnb ? '赞赏码暂不可用。也可前往 CNB 主页，点击「赞赏」。' : '赞赏码暂不可用，请稍后再试。';
  } finally {
    clearTimeout(timeout);
    if (pending === controller) pending = undefined;
  }
}

function cancelCode() {
  pending?.abort();
  pending = undefined;
}

function show(pane: Pane, reading?: Reading, trigger?: HTMLElement) {
  if (pane === 'support' && !supportAvailable()) return;
  // Safari 不一定会在鼠标点击按钮时移动焦点，记录真正的入口。
  if (!panel.open) opener = trigger ?? document.activeElement as HTMLElement;
  const title = panel.querySelector('h2')!;
  const content = panel.querySelector<HTMLElement>('.hj-copy')!;
  const foot = panel.querySelector('footer')!;
  cancelCode();
  panel.classList.toggle('hj-support', pane === 'support' && direct);
  content.replaceChildren();
  foot.replaceChildren();
  function paragraph(value: string) {
    const el = document.createElement('p');
    el.textContent = value;
    content.append(el);
  }
  function button(text: string, fn: () => void) {
    const el = document.createElement('button');
    el.type = 'button'; el.textContent = text; el.onclick = fn;
    foot.append(el);
  }
  if (pane === 'about') {
    title.textContent = '诗词画境';
    paragraph('一颗星，一篇诗文。向西看更早的作品，向东看后来的篇章。星位多为估算，确切年代请看诗笺上的系年依据。');
    paragraph('地图中的山水画由 AI 生成，实景照片另附作者与出处。');
    const refs = document.createElement('p');
    refs.append(link('项目源码', source), '　', link('资料与许可', './credits.html'));
    content.append(refs);
    button('参与校勘', () => show('review'));
    if (supportAvailable()) button('赞赏', () => show('support'));
    button('回到星空', () => panel.close());
  } else if (pane === 'review') {
    title.textContent = '参与校勘';
    if (reading) paragraph(reading.author + '《' + reading.title + '》');
    paragraph('发现错字、异文或年代疑问，请注明原文、建议和所据版本。打开 GitHub 后可编辑草稿，提交后内容会公开。');
    const draft = correction(reading);
    paragraph('也可以复制校勘提纲，待查证后再提交。');
    const copy = document.createElement('button');
    copy.type = 'button'; copy.textContent = '复制校勘提纲';
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(draft.body);
        copy.textContent = '已复制';
      } catch {
        const box = document.createElement('textarea');
        box.readOnly = true; box.value = draft.body; box.rows = 6;
        box.setAttribute('aria-label', '校勘提纲');
        copy.replaceWith(box); box.select();
      }
    };
    content.append(copy);
    button('继续阅读', () => panel.close());
    foot.append(link('在 GitHub 校勘 ↗', draft.href));
  } else {
    title.textContent = '赞赏诗词画境';
    button(location.hash.startsWith('#/map') ? '继续看地图' : '继续看星图', () => panel.close());
    if (direct) {
      paragraph('感谢你支持诗词整理与校勘。阅读始终免费。');
      void openCode(content, foot);
    } else {
      paragraph('打开 CNB 主页，点击「赞赏」，用微信扫码并核对收款人。阅读始终免费。');
      foot.append(link('前往 CNB 赞赏 ↗', cnb!));
    }
  }
  if (!panel.open) panel.showModal();
  title.focus({preventScroll:true});
}

export function reviewButton(reading: Reading) {
  const el = document.createElement('button');
  el.type = 'button'; el.className = 'hj-review'; el.textContent = '参与校勘';
  el.onclick = () => show('review', reading, el);
  return el;
}

export function installCommunity(sky: HTMLElement, lens: HTMLElement) {
  const header = document.createElement('header');
  header.className = 'hj-community';
  header.innerHTML = `<button type="button" class="hj-brand" aria-label="关于诗词画境" aria-haspopup="dialog">诗词画境</button>
  <nav aria-label="参与项目"><button type="button" class="hj-edit" aria-haspopup="dialog">参与校勘</button>
  <span class="hj-dot" aria-hidden="true">·</span><button type="button" class="hj-tip" aria-haspopup="dialog" aria-label="赞赏诗词画境"><i aria-hidden="true">赏</i></button></nav>`;
  // 按钮不参与画布的命中与缩放。首屏之外先隐藏，再插入文档。
  const brand = header.querySelector<HTMLButtonElement>('.hj-brand')!;
  const edit = header.querySelector<HTMLButtonElement>('.hj-edit')!;
  const tip = header.querySelector<HTMLButtonElement>('.hj-tip')!;
  brand.onclick = () => show('about', undefined, brand);
  edit.onclick = () => show('review', undefined, edit);
  tip.onclick = () => show('support', undefined, tip);
  for (const type of ['pointerdown','pointermove','wheel']) header.addEventListener(type, e => e.stopPropagation());
  panel = document.createElement('dialog');
  panel.className = 'hj-panel';
  panel.setAttribute('aria-labelledby','hj-title');
  panel.innerHTML = `<button type="button" class="hj-close" aria-label="关闭">×</button>
    <h2 id="hj-title" tabindex="-1"></h2><div class="hj-copy"></div><footer></footer>`;
  panel.querySelector('button')!.onclick = () => panel.close();
  panel.addEventListener('click', e => {
    if (e.target !== panel) return;
    const rect = panel.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) panel.close();
  });
  panel.addEventListener('keydown', e => e.stopPropagation());
  panel.addEventListener('close', () => {
    if (panel.open) return;
    cancelCode();
    panel.querySelector('.hj-code')?.remove();
    if (opener?.isConnected) opener.focus({preventScroll:true});
    opener = null;
  });
  // 竖屏把同一枚印放进切换栏，随星空、地图一起显隐。底部校勘独立保留。
  const nav = header.querySelector('nav')!;
  const placeTip = () => {
    const hidden = !supportAvailable();
    const host = !hidden && portrait() ? lens : nav;
    if (tip.parentElement !== host) host.append(tip);
    header.classList.toggle('with-tip', !hidden && host === nav);
    if (tip.hidden !== hidden) {
      tip.hidden = hidden;
      if (panel.open && (opener === tip || opener === brand)) panel.close();
    }
  };
  const refresh = () => {
    if (panel.open) panel.close();
    header.hidden = !['', '#/', '#'].includes(location.hash);
    if (header.hidden) sky.classList.add('exploring');
  };
  desktop.addEventListener('change', placeTip);
  window.addEventListener('resize', placeTip);
  window.addEventListener('hashchange', refresh);
  placeTip();
  refresh();
  document.body.append(panel);
  sky.append(header);
}
