/* 先唐作品补充：从维基文库（zh.wikisource.org）取《昭明文选》《玉台新咏》《古诗源》中先秦至隋的作品
 *   node tools/fetch_wikisource.mjs [缓存目录=/tmp/ws-src]
 * - 只用 MediaWiki API 取页面的 wikitext（action=raw / action=query&prop=revisions），每次请求间隔约 1.2 秒，通用 User-Agent，不带任何个人信息。
 * - 原始页面缓存在 缓存目录/pages/，重复运行不再请求。所取的一切只作 JSON / 纯文本解析，不执行。
 * - 古籍原文属公有领域；维基文库的录入整理以 CC BY-SA 4.0 发布，界面与说明中注明出处。
 * 输出：缓存目录/pretang.json  [{ src, vol, sec, title, author, times, year, type, paras }]（繁体原样，简繁转换在 build_works 中统一做） */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import * as OpenCC from 'opencc-js';
import { WX_STYLE, NAME_ALIAS, WS_TITLE_ALIAS } from './pretang_sources.mjs';

const DIR = process.argv[2] || '/tmp/ws-src', PAGES = path.join(DIR, 'pages');
fs.mkdirSync(PAGES, { recursive: true });
const UA = 'poetry-proto/0.1 (research prototype; non-commercial)';
const API = 'https://zh.wikisource.org/w/api.php';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let lastReq = 0;
async function get(url, form) {
  const wait = lastReq + 1200 - Date.now(); if (wait > 0) await sleep(wait); lastReq = Date.now();
  let last = '';
  for (let k = 0; k < 5; k++) {
    try {
      const r = await fetch(url, form ? { method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: form.toString() } : { headers: { 'User-Agent': UA } });
      if (r.ok) return await r.text();
      last = 'HTTP ' + r.status; if (r.status === 429 || r.status >= 500) { await sleep(6000 * (k + 1)); continue; } throw new Error(last);
    } catch (e) { last = String(e); if (k === 4) break; await sleep(4000); }
  }
  throw new Error('request failed: ' + last);
}
async function raw(title) {
  const f = path.join(DIR, 'idx_' + title.replace(/[\/]/g, '_') + '.txt');
  if (fs.existsSync(f)) return fs.readFileSync(f, 'utf8');
  const t = await get(`https://zh.wikisource.org/w/index.php?title=${encodeURIComponent(title)}&action=raw`); fs.writeFileSync(f, t); return t;
}
/** 批量取页面（每批 50 题，跟随重定向） → Map<请求的题, {title, text}> */
async function pages(titles) {
  const out = new Map(), uniq = [...new Set(titles)];
  for (let i = 0; i < uniq.length; i += 50) {
    const batch = uniq.slice(i, i + 50), h = crypto.createHash('md5').update(batch.join('|')).digest('hex');
    const f = path.join(PAGES, h + '.json');
    let j;
    if (fs.existsSync(f)) j = JSON.parse(fs.readFileSync(f, 'utf8'));
    else {
      const q = new URLSearchParams({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', format: 'json', formatversion: '2', redirects: '1', titles: batch.join('|') });
      j = JSON.parse(await get(API, q)); fs.writeFileSync(f, JSON.stringify(j));
      process.stdout.write(`\rpages ${Math.min(i + 50, uniq.length)}/${uniq.length}`);
    }
    const red = new Map(); for (const r of j.query?.redirects || []) red.set(r.from, r.to);
    const norm = new Map(); for (const r of j.query?.normalized || []) norm.set(r.from, r.to);
    const byT = new Map(); for (const p of j.query?.pages || []) if (p.revisions) byT.set(p.title, p.revisions[0].slots.main.content);
    for (const t of batch) { let k = norm.get(t) || t; k = red.get(k) || k; if (byT.has(k)) out.set(t, { title: k, text: byT.get(k) }); }
  }
  process.stdout.write('\n');
  return out;
}

/* ── 目录页：取出每一篇的链接与所在卷 / 部类 / 作者 ── */
const LINK = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/g;
const skipLink = t => /^(\/|作者:|Author:|w:|Category:|category:|Image:|File:|Portal:)/i.test(t) || /^(古詩十九首)$/.test(t);
function wenxuanIndex(txt) {
  const out = []; let sec = '', vol = '', author = '';
  for (const line of txt.split('\n')) {
    let m;
    if ((m = line.match(/^==([^=].*?)==\s*$/))) { sec = m[1].trim(); continue; }
    if (/^===/.test(line)) continue;
    if ((m = line.match(/\[\[\/卷(\d+)\|/))) { vol = m[1]; author = ''; }
    if (!line.startsWith('*') || sec === '序') continue;
    // 目录行：「***謝玄暉[[篇名]]、[[篇名]]」——链接前的文字是作者（《文选》多称字）；「***#[[篇名]]」续上一行的作者
    const lead = line.replace(/^\*+/, ''), cont = lead.startsWith('#');
    const pre = (lead.replace(/^#/, '').replace(/'''[^']*'''/g, '').match(/^([^\[]*)\[\[/) || [])[1];
    if (!cont && pre != null) { const a = pre.trim().replace(/^[上中下一二三]\s+/, ''); author = /[、，]/.test(a) ? '' : a; }
    for (const l of line.matchAll(LINK)) if (!skipLink(l[1])) out.push({ src: '文选', vol: '卷' + vol, sec, link: l[1].trim(), label: (l[2] || l[1]).trim(), idxAuthor: (l[1].match(/\(([^)]+)\)\s*$/) || [])[1] || author });
  }
  return out;
}
function yutaiIndex(txt) {
  const out = []; let vol = '', author = '';
  for (const line of txt.split('\n')) {
    let m;
    if ((m = line.match(/^==\[\[\/(\d+)卷/))) { vol = '卷' + +m[1]; continue; }
    if (!vol) continue;
    if ((m = line.match(/'''\[\[作者:([^|\]]+)/))) author = m[1];
    else if (/^\*[^:#*]/.test(line) && !/'''/.test(line)) author = '';
    for (const l of line.matchAll(LINK)) if (!skipLink(l[1])) out.push({ src: '玉台新咏', vol, sec: '', link: l[1].trim(), label: (l[2] || l[1]).trim(), idxAuthor: author });
  }
  return out;
}
function gushiyuanIndex(txt) {
  const out = []; let vol = '', dyn = '', author = '';
  for (const line of txt.split('\n')) {
    let m;
    if ((m = line.match(/^== (卷.+?)\s*==/))) { const v = m[1].replace(/\s+/g, ' '); vol = v.split(' ')[0].replace(/古逸$/, ''); dyn = (v.match(/(古逸|漢|魏|晉|宋|齊|梁|陳|北魏|北齊|北周|隋)/) || [])[1] || ''; author = ''; continue; }
    if (!vol) continue;
    if ((m = line.match(/^===(.+?)===/))) { author = m[1].trim(); continue; }
    if (!line.startsWith('[[')) continue;
    for (const l of line.matchAll(LINK)) if (!skipLink(l[1])) out.push({ src: '古诗源', vol, sec: dyn, link: l[1].trim(), label: (l[2] || l[1]).trim(), idxAuthor: author });
  }
  return out;
}

/* ── 页面：取作者、时代、年，正文 ── */
const LATER = /唐朝作品|宋朝作品|元朝作品|明朝作品|清朝作品|五代作品|民國作品|中華民國|現代作品|Category:唐|Category:宋詞|全唐詩|全宋詩/;
const field = (h, k) => { const m = h.match(new RegExp(`\\|\\s*${k}\\s*=([^\\n|]*)`)); return m ? m[1].trim() : ''; };
function clean(s) {
  let t = s;
  for (let k = 0; k < 4; k++) t = t.replace(/\{\{(?:另|异|異|讹|訛|俗|通|同)\|([^|{}]*)(?:\|[^{}]*)?\}\}/g, '$1');
  t = t.replace(/-\{(?:[A-Za-z]\|)?([^{}]*?)\}-/g, (m, a) => a.split(';')[0].replace(/^zh-\w+:/, ''))
    .replace(/<ref[^>]*\/>|<ref[^>]*>[\s\S]*?<\/ref>/g, '')
    .replace(/\{\{\*\|[^{}]*\}\}/g, '')
    .replace(/\{\{(?:ruby|Ruby)\|([^|{}]*)\|[^{}]*\}\}/g, '$1')
    .replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/'''?/g, '').replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ');
  return t;
}
const HAN = /[㐀-鿿豈-﫿\u{20000}-\u{2ffff}]/u;
function body(text) {
  let t = text; const oi = t.match(/<onlyinclude>([\s\S]*?)<\/onlyinclude>/); if (oi) t = oi[1];
  t = t.replace(/\{\{[Hh]eader[\s\S]*?\n\}\}/, '');
  // 分首：===其N=== / ===小题=== 后跟 <poem>
  const parts = []; const re = /(?:^|\n)=+\s*([^=\n]+?)\s*=+\s*\n|<poem[^>]*>([\s\S]*?)<\/poem>/gi; let sub = '', m, any = false;
  while ((m = re.exec(t))) { if (m[1] != null) sub = m[1]; else { any = true; parts.push({ sub, lines: clean(m[2]).split('\n').map(s => s.trim()).filter(s => HAN.test(s)) }); sub = ''; } }
  if (any) return parts.filter(p => p.lines.length);
  // 竖排模板
  const v = [...t.matchAll(/\{\{vtext\|([^}]*)\}\}/g)].map(x => clean(x[1]).trim()).filter(s => HAN.test(s));
  if (v.length) return [{ sub: '', lines: v }];
  // 纯段落
  // 以「:」缩进的诗行（两句之间以全角空格隔开）也收；标题、列表行不收
  const lines = clean(t.replace(/^:+/gm, '').replace(/^[=;*#].*$/gm, '').replace(/\[\[Category:[^\]]*\]\]/gi, '')).split('\n').map(s => s.trim()).filter(s => HAN.test(s) && s.length > 3)
    .map(s => /[，。！？；：、]/.test(s) ? s : s.split(/[\s　]+/).filter(Boolean).join('，') + '。');
  return lines.length ? [{ sub: '', lines }] : [];
}

const idx = [
  ...wenxuanIndex(await raw('昭明文選')),
  ...yutaiIndex(await raw('玉臺新詠')),
  ...gushiyuanIndex(await raw('古詩源')),
];
// 目录题与页名不一致的，按 WS_TITLE_ALIAS 改名（一题数篇的拆开）
for (let k = idx.length - 1; k >= 0; k--) { const al = WS_TITLE_ALIAS[idx[k].link]; if (al) idx.splice(k, 1, ...[].concat(al).map(l => ({ ...idx[k], link: l, label: l.replace(/\s*\(.*\)$/, '') }))); }
console.log('index links', idx.length, Object.entries(idx.reduce((a, x) => (a[x.src] = (a[x.src] || 0) + 1, a), {})));
const got = await pages(idx.map(x => x.link));
// 消歧义页或无此页：按目录里的作者再找「题 (作者)」
const isDis = t => /\{\{\s*(消歧義|消歧义|disambig)/i.test(t);
// 作者名的几种写法：目录原文；归一后的本名（《文选》称字者、陶潛→陶淵明等，表在 pretang_sources.mjs），转回繁体
const t2s = OpenCC.Converter({ from: 't', to: 'cn' }), s2t = OpenCC.Converter({ from: 'cn', to: 't' });
const names = a => { const s = t2s(a), n = NAME_ALIAS[s] || WX_STYLE[s]; return [...new Set([a, n && !/·/.test(n) && n !== '无名氏' ? s2t(n) : null].filter(Boolean))]; };
const base = x => x.link.replace(/\s*\(.*\)$/, '');
const alts = x => names(x.idxAuthor).map(a => `${base(x)} (${a})`);
const retry = idx.filter(x => x.idxAuthor && (!got.has(x.link) || isDis(got.get(x.link).text)));
const got2 = await pages(retry.flatMap(alts));
for (const x of retry) for (const t of alts(x)) { const p = got2.get(t); if (p && !isDis(p.text)) { x.link = t; got.set(x.link, p); break; } }
// 正文由子页面拼成（{{:子页}}）的：再取子页
const TR = /(?:^|\n)=+\s*([^=\n]+?)\s*=+\s*\n|\{\{:([^|}]+)(?:\|[^}]*)?\}\}|#(?:redirect|REDIRECT|重定向)\s*\[\[([^\]|]+)/g;
const transOf = txt => { const r = []; let sub = '', m; TR.lastIndex = 0; while ((m = TR.exec(txt))) { if (m[1] != null) sub = m[1]; else { r.push({ sub, target: (m[2] || m[3]).trim() }); sub = ''; } } return r; };
const needT = []; for (const x of idx) { const p = got.get(x.link); if (p && !body(p.text).length) for (const q of transOf(p.text)) needT.push(q.target); }
const gotT = await pages(needT);
const bodyOrTrans = txt => { const b = body(txt); if (b.length) return b; const r = []; for (const q of transOf(txt)) { const t = gotT.get(q.target); if (!t || LATER.test(t.text)) continue; const bb = body(t.text); bb.forEach(z => r.push({ sub: bb.length === 1 ? q.sub : z.sub || q.sub, lines: z.lines })); } return r; };
const out = [], why = {};
const no = k => { why[k] = (why[k] || 0) + 1; };
for (const x of idx) {
  const p = got.get(x.link); if (!p) { no('missing'); (globalThis.MS ??= []).push(x.src + ':' + x.link + ':' + (x.idxAuthor || '')); continue; }
  const txt = p.text;
  if (isDis(txt) || /\{\{\s*(Versions|版本)/i.test(txt)) { no('disambig'); continue; }
  if (LATER.test(txt)) { no('later'); continue; }
  const head = (txt.match(/\{\{[Hh]eader[\s\S]*?\n\}\}/) || [''])[0];
  const author = clean(field(head, 'author')).trim(), times = clean(field(head, 'times')).trim();
  const year = +(field(head, '年') || field(head, 'y') || field(head, 'year')) || null;
  const title = clean(field(head, 'title')).trim() || x.label;
  const parts = bodyOrTrans(txt); if (!parts.length) { no('notext'); (globalThis.NT ??= []).push(p.title); continue; }
  const tooLong = parts.reduce((n, q) => n + q.lines.join('').length, 0) > 30000; if (tooLong) { no('toolong'); continue; }
  const multi = parts.length > 1;
  parts.forEach((q, k) => out.push({ src: x.src, vol: x.vol, sec: x.sec, title: multi ? `${title}·${q.sub && q.sub.length <= 12 ? q.sub : '其' + (k + 1)}` : title, author: author || x.idxAuthor || '', idxAuthor: x.idxAuthor || '', times, year, type: field(head, 'type'), page: p.title, paras: q.lines }));
}
fs.writeFileSync(path.join(DIR, 'pretang.json'), JSON.stringify(out)); fs.writeFileSync(path.join(DIR, 'notext.json'), JSON.stringify(globalThis.NT || [])); fs.writeFileSync(path.join(DIR, 'missing.json'), JSON.stringify(globalThis.MS || []));
console.log('works', out.length, 'skipped', why, Object.entries(out.reduce((a, x) => (a[x.src] = (a[x.src] || 0) + 1, a), {})));
