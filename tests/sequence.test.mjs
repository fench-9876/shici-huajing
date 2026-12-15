import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WAR_POEMS } from '../src/data/story-anshi.ts';
import { sequence as group } from '../src/stars/sequence.ts';

const sequence = (o, items) => group(o, items, WAR_POEMS);

const meta = JSON.parse(readFileSync(new URL('../public/data/meta.json', import.meta.url)));
function life(name) {
  const { st, notes, moments } = meta.lives[name];
  return { name, segs: st.map(([a, b, name], i) => ({ a, b, name, note: notes[i] })), moments };
}
function work(id, title, year, basis = 0) {
  return { id, title, year, recordedYear: Math.floor(year), dated: basis <= 1, basis, tier: 1, b: 200 };
}
const at = (rows, name) => rows.find(row => row.name === name).readings.map(r => r.item.title);

test('同年题名与要事相合才移至要事，估置星位不作系年', () => {
  const items = [
    work(1, '早发白帝城', 759.5), work(2, '静夜思', 726.5, 1),
    work(3, '清平调词三首·其一', 735, 2), work(4, '春思', 726, 2),
  ];
  const rows = sequence(life('李白'), items);
  assert.deepEqual(at(rows, '遇赦'), ['早发白帝城']);
  assert.deepEqual(at(rows, '出蜀'), ['静夜思']);
  assert.deepEqual(at(rows, '供奉翰林'), ['清平调词三首·其一']);
  assert.match(rows.find(r => r.name === '供奉翰林').readings[0].cue, /题见/);
  assert.deepEqual(at(rows, '作年待考'), ['春思']);
  assert.deepEqual(rows.flatMap(r => r.readings.map(w => w.item.id)).sort(), [1, 2, 3, 4]);
  assert.deepEqual(at(rows, '蜀中'), []);
});

test('篇名重见旧人不改系年，年谱题名优先于阶段', () => {
  const rows = sequence(life('杜甫'), [work(1, '梦李白二首·其一', 759.3), work(2, '石壕吏', 759.3)]);
  assert.deepEqual(at(rows, '遇李白'), []);
  assert.deepEqual(at(rows, '三吏三别'), ['石壕吏']);
  const lu = sequence(life('陆游'), [work(1, '示儿辈', 1209.5, 5), work(2, '示儿', 1210.5)]);
  assert.deepEqual(at(lu, '示儿'), ['示儿']);
  assert.equal(lu.flatMap(r => r.readings).length, 2);
});

test('同年事件按阶段区分，后世回响不混入当年', () => {
  const { phases, moments } = meta.events.find(e => e.name === '安史之乱');
  const segs = phases.map(([a, b, name]) => ({ a, b, name }));
  const rows = sequence({ name: '安史之乱', segs, moments }, [
    { ...work(1, '春望', 757.95), author: '杜甫' }, { ...work(2, '北征', 757.1), author: '杜甫' }, { ...work(3, '马嵬', 850.5), tail: true },
  ]);
  assert.deepEqual(at(rows, '长安陷落'), ['春望']);
  assert.deepEqual(at(rows, '收复两京'), ['北征']);
  assert.deepEqual(at(rows, '后世回响'), ['马嵬']);
});

test('缺年表仍能按年读作品，集序推估与待考作品分开标示', () => {
  const rows = sequence({ name: '某人', segs: [] }, [work(1, '甲', 720, 2), work(2, '乙', 719, 5), work(3, '丙', 720, 1)]);
  assert.deepEqual(rows.map(r => [r.kind, r.readings[0].item.title]), [['year', '丙'], ['estimate', '乙'], ['unknown', '甲']]);
});
