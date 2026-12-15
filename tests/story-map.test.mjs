import test from 'node:test';
import assert from 'node:assert/strict';
import { mapLabels } from '../src/story/mapLabels.ts';

test('窄图上同处的九位人物可分别点按，避开题头、图注和事件朱圈', () => {
  for (const [w, h] of [[320, 260], [390, 304], [680, 440]]) {
    for (const [x, y] of [[w / 2, h / 2], [0, 0], [w, h], [25, h / 2]]) {
      const labels = mapLabels(w, h);
      const used = [labels.reserve(x - 18, x + 18, y, 18, true)];
      for (const length of [26, 26, 26, 26, 65, 39, 39, 26, 26]) {
        const mark = labels.seal(x, y, length);
        assert(mark);
        const { left, right, top, bottom } = mark.box;
        assert(left >= 4 && right <= w - 4 && top >= 40 && bottom <= h - 28);
        assert(mark.x - left >= 15 && right - mark.x >= 15 && bottom - top >= 30);
        for (const b of used) assert(right <= b.left || left >= b.right || top >= b.bottom || bottom <= b.top);
        used.push(mark.box);
      }
    }
  }
});

test('临近图边先换姓名的方向，地名或年份不得压住人名', () => {
  const labels = mapLabels(320, 260);
  const a = labels.seal(285, 100, 39);
  assert(a.left && a.x === 285 && a.y === 100);
  assert.equal(labels.reserve(236, 259, 100, 10), undefined);
  assert(labels.reserve(130, 165, 100, 10));
  assert.equal(labels.reserve(150, 185, 100, 10), undefined);
});
