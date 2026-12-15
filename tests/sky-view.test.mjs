import test from 'node:test';
import assert from 'node:assert/strict';
import { skyFrame, arcOffset, arcY, localPoint, proj, unproj } from '../src/stars/view.ts';

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + ' ≠ ' + b);

test('横屏、竖屏与安全区各自确定穹顶和刻度，来回切换不改变旧视图', () => {
  const wide = skyFrame(1483, 888, 2, false);
  const tall = skyFrame(390, 844, 3, true, 34);
  assert.equal(tall.dpr, 2);
  close(arcY(tall, 195), 844 - 34 - 56);
  close(arcOffset({ ...tall, z: 1 }, 0), 390 * .018);
  close(arcY(wide, 1483 / 2), 888 * .8);
  close(arcOffset({ ...wide, z: 1 }, 0), 888 * .085);
  close(wide.hy, .885);
  assert.deepEqual(wide, skyFrame(1483, 888, 2, false));
});

test('移动、缩放后，视口落点经画布换算和反投影仍回到同一星心', () => {
  for (const frame of [skyFrame(393, 852, 3, true, 20), skyFrame(1483, 888, 1.25, false)]) {
    const { W, H } = frame;
    const box = { left: 17, top: 29, width: W * .86, height: H * .86 };
    for (const z of [1, 2.9, 5, 26]) {
      const v = { ...frame, cx: 4.25, vy: .27, z };
      for (const [x, y] of [[1, 127], [W / 2, H / 2], [W - 2, frame.arcTop - 10]]) {
        const p = localPoint(v, box, { clientX: box.left + x * .86, clientY: box.top + y * .86 });
        const star = unproj(v, p.x, p.y);
        const back = proj(v, star.x, star.y, {});
        close(back.x, x); close(back.y, y);
      }
    }
  }
});
