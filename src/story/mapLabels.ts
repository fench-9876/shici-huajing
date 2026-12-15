export interface LabelBox { left: number; right: number; top: number; bottom: number }

/** 小图先给人名留位，再写年份、地名。左右换边优先于移动朱印。 */
export function mapLabels(width: number, height: number) {
  const used: LabelBox[] = [];
  const top = 40, bottom = height - 28;
  function reserve(left: number, right: number, y: number, half: number, fixed = false) {
    const box = { left, right, top: y - half, bottom: y + half };
    if (!fixed && (left < 4 || right > width - 4 || box.top < top || box.bottom > bottom)) return;
    if (!fixed && used.some(b => left < b.right && right > b.left && box.top < b.bottom && box.bottom > b.top)) return;
    used.push(box);
    return box;
  }

  function seal(px: number, py: number, length: number) {
    const cx = Math.max(19, Math.min(width - 19, px));
    const cy = Math.max(top + 15, Math.min(bottom - 15, py));
    const dx = 16 + length + 4;
    // 同城或相邻的诗人可分列。极密集时再向周围找空位。
    for (let ring = 0; ring < 8; ring++) {
      for (let i = 0; i <= ring; i++) {
        for (const h of i ? [-i, i] : [0]) {
          const x = cx + h * 34;
          const j = ring - i;
          for (const v of j ? [-j, j] : [0]) {
            const y = cy + v * 30;
            for (const left of [false, true]) {
              const box = reserve(x - (left ? dx : 15), x + (left ? 15 : dx), y, 15);
              if (box) return { x, y, left, box };
            }
          }
        }
      }
    }
  }
  return { reserve, seal };
}
