/** 与竖屏样式的媒体查询一致。旋转设备时按新的视口重新取景。 */
export const portrait = (w = innerWidth, h = innerHeight) => w <= 680 && h >= w;

// 手机软键盘通常只会缩小 visualViewport，不能只用 100vh 限制搜索结果的高度。
export function watchKeyboard() {
  const vv = window.visualViewport;
  if (!vv) return;
  const update = () => {
    const style = document.documentElement.style;
    if (portrait() && vv.scale === 1 && vv.height < innerHeight - 60) {
      style.setProperty('--phone-height', Math.floor(vv.height + vv.offsetTop) + 'px');
    } else style.removeProperty('--phone-height');
  };
  vv.addEventListener('resize', update);
  vv.addEventListener('scroll', update);
  update();
}

export type Point = { x: number; y: number };
/** 双指中心与间距都用 CSS 像素，放大后仍可移动中心。 */
export function fingers(points: Map<number, Point>) {
  const [a, b] = points.values();
  return {
    x: (a.x + b.x) / 2, y: (a.y + b.y) / 2,
    distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
  };
}
