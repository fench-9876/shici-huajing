/** 星图、题签、地景与手势共用同一套 CSS 像素坐标。仅分配画布时才换算设备像素。 */
export function skyFrame(W: number, H: number, ratio: number, phone: boolean, safe = 0) {
  const dpr = Math.min(2, ratio || 1);
  // 竖屏穹顶按屏宽取浅弧，刻度、年份和山影在底部单独留位。
  const shape = phone ? {
    hy: (H - safe - 34) / H, bend: Math.min(9, W * .018) / H,
    arcTop: H - safe - 56, arcRise: Math.min(16, W * .03),
  } : {
    hy: .885, bend: .085, arcTop: H * .8, arcRise: H * .13,
  };
  return { W, H, dpr, phone, safe, ...shape };
}
export type SkyFrame = ReturnType<typeof skyFrame>;
export type View = SkyFrame & { cx: number; vy: number; z: number };

/** 与 WebGL 的 setDrawingBufferSize 使用相同的取整。分数倍率下按实际像素反算比例。 */
export function sizeCanvas(c: CanvasRenderingContext2D, { W, H, dpr }: SkyFrame) {
  const cv = c.canvas;
  cv.width = Math.floor(W * dpr); cv.height = Math.floor(H * dpr);
  c.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
}

export function arcY(v: SkyFrame, sx: number) {
  const u = (sx - v.W / 2) / (v.W * .46);
  return v.arcTop + v.arcRise * u * u;
}

/** 画布在浏览器视口中的位置可能受工具栏、页面缩放或容器布局影响。 */
export function localPoint(v: SkyFrame, box: DOMRect, e: { clientX: number; clientY: number }) {
  return { x: (e.clientX - box.left) * v.W / box.width, y: (e.clientY - box.top) * v.H / box.height };
}

export const bendOf = (v: View, z = v.z) => v.bend / Math.pow(z, 0.85);
export const kOf = (v: View) => v.H * v.hy * v.z;
/** 竖屏用 2d²/(1+d²) 过渡，同样的弧高在屏边只有抛物线一半的斜率。
 * 题名、连线、点选和缩放共用这里的高度，与下方顶点着色器一致。 */
export function arcOffset(v: View, sx: number, z = v.z) {
  const d = (sx - v.W / 2) / (v.W / 2);
  const rise = bendOf(v, z) * d * d * v.H;
  return v.phone ? rise * 2 / (1 + d * d) : rise;
}
/** 屏幕坐标（CSS px） */
export function proj(v: View, x: number, y: number, out: { x: number; y: number }) {
  const K = kOf(v), sx = v.W / 2 + (x - v.cx) * K;
  out.x = sx; out.y = v.H * v.hy - (y - v.vy) * K + arcOffset(v, sx); return out;
}
export function unproj(v: View, sx: number, sy: number) {
  const K = kOf(v);
  return { x: v.cx + (sx - v.W / 2) / K, y: v.vy + (v.H * v.hy + arcOffset(v, sx) - sy) / K };
}
/** 某一缩放下，亮度多少的星能单独看见 */
export const thrOf = (z: number) => 0.54 - 0.51 * Math.min(1, Math.max(0, Math.log(z) / Math.log(16)));
