import type { WarPoem } from '../data/story-anshi';
import type { SpreadItem, SpreadOpts } from './spread';

export interface Reading {
  item: SpreadItem;
  cue?: string;
  story?: WarPoem;
}
export interface Entry {
  kind: 'stage' | 'moment' | 'year' | 'estimate' | 'unknown' | 'echo';
  name: string;
  start?: number;
  end?: number;
  approx?: boolean;
  sub?: string;
  text?: string;
  readings: Reading[];
}

/** 依史料排轴，按作品的系年归段。星图为排开星点而分配的位置不能用来断定作年。 */
export function sequence(o: Pick<SpreadOpts, 'name' | 'segs' | 'moments'>, items: SpreadItem[], stories: WarPoem[]): Entry[] {
  const stages: Entry[] = o.segs.map(s => ({
    kind: 'stage', start: s.a, end: s.b, name: s.name, sub: s.sub, approx: s.approx, text: s.note, readings: [],
  }));
  const moments = (o.moments || []).map(([start, name, text, keys]) => ({
    row: { kind: 'moment', start, name, text, readings: [] } as Entry, keys: keys || [name],
  }));
  const rows = [...stages, ...moments.map(m => m.row)];
  // 年谱若在阶段与某次经历中重复提到同一篇，优先列在具体经历旁。
  const titles = [...moments.map(m => m.row), ...stages].flatMap(row =>
    Array.from((row.text || '').matchAll(/《([^》]+)》/g), m => ({ row, title: m[1] })));
  const cues = moments.flatMap(({ row, keys }) => keys
    .filter(w => w && !row.text?.includes('《' + w + '》')).map(word => ({ row, word })));
  const years = new Map<number, Entry>();
  const estimate: Entry = { kind: 'estimate', name: '据集序估置', readings: [] };
  const unknown: Entry = { kind: 'unknown', name: '作年待考', readings: [] };
  const echo: Entry = { kind: 'echo', name: '后世回响', readings: [] };

  for (const item of items) {
    if (item.tail) { echo.readings.push({ item }); continue; }
    const year = item.recordedYear;
    const placed = item.dated || item.basis === 5;
    const story = item.dated ? stories.find(p => p.y === year && p.author === (item.author || o.name) && p.title === item.title) : undefined;
    // 只用年谱明列的篇名与要事关键词。已系年的作品不因题中重现旧地名而移到另一年。
    const fits = (row: Entry) => !placed || (year >= Math.floor(row.start!) && year <= Math.floor(row.end ?? row.start!));
    // 年末的记事与作品系年可能跨公历年界，如陆游临终的《示儿》。
    const cited = titles.find(({ row, title }) =>
      (fits(row) || item.dated && row.kind === 'moment' && Math.abs(row.start! - year) < .15) &&
      (item.title === title || item.dated && item.title.startsWith(title + '·')));
    if (cited) { cited.row.readings.push({ item, story, cue: '文中提及' }); continue; }
    const link = cues.find(c => fits(c.row) && item.title.includes(c.word));
    if (link) {
      const cue = link.word.length > 4 ? '题名相关' : '题见「' + link.word + '」';
      link.row.readings.push({ item, story, cue });
      continue;
    }
    if (!placed) { unknown.readings.push({ item }); continue; }

    // 跨阶段的同一年，先看有无篇名线索，再取该年内最接近的阶段。
    const candidates = stages.filter(fits);
    // 优先采用站内有据可查的旧历月份，其余只按年中归段。不要把星点的随机偏移当月份。
    const date = year + (story?.m ? (story.m - .5) / 12 : .5);
    const distance = (s: Entry) => Math.max(s.start! - date, date - s.end!, 0);
    let row = candidates.find(s => s.name.length > 1 && item.title.includes(s.name))
      || candidates.sort((a, b) => distance(a) - distance(b))[0];
    if (!row && item.basis === 5) row = estimate;
    if (!row) {
      if (!years.has(year)) years.set(year, { kind: 'year', name: '作品', start: year, readings: [] });
      row = years.get(year)!;
    }
    row.readings.push({ item, story });
  }
  rows.push(...years.values());
  rows.sort((a, b) => a.start! - b.start!);
  for (const row of [estimate, unknown, echo]) if (row.readings.length) rows.push(row);
  for (const row of rows) {
    row.readings.sort(({ item: a }, { item: b }) => Number(b.dated) - Number(a.dated)
      || a.tier - b.tier || Number(b.basis === 5) - Number(a.basis === 5)
      || (a.dated || a.basis === 5 && b.basis === 5 ? a.recordedYear - b.recordedYear : 0)
      || b.b - a.b || a.id - b.id);
  }
  return rows;
}
