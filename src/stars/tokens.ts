/* 字与色的唯一来源：stars.css 顶部的 CSS 变量（--ws-*）。画布上的字也从这里取，免得两处各写一套。
 * 字号阶梯（px）：题 30 · 段名 16 · 正文说明 14 · 次要 12.5（最小）。可读的字对深底的对比都不低于约 4.5:1。 */
const css = (name: string, fallback: string) => {
  const v = typeof document !== 'undefined' ? getComputedStyle(document.documentElement).getPropertyValue(name).trim() : '';
  return v || fallback;
};
let cache: ReturnType<typeof read> | null = null;
function read() {
  return {
    ink1: css('--ws-ink-1', '#f6eedb'),     // 最要紧的字：名篇、标题
    ink2: css('--ws-ink-2', '#ddd3bd'),     // 正文说明、相关的作品
    ink3: css('--ws-ink-3', '#a39c8f'),     // 次要但要读的字（年份、注）
    ink4: css('--ws-ink-4', '#6d685f'),     // 只作装饰的线与刻度，不承载要读的字
    accent: css('--ws-accent', '#de7d5e'),  // 朱：只给「此刻」与当前选中
    link: css('--ws-link', '#e3c486'),      // 淡金：第二层「相关」的记号
    moment: css('--ws-moment', '#c9a27c'),  // 暖灰金：关键时刻、年岁
    silver: css('--ws-silver', '#c6d6f8'),  // 银：「题中提到」的相关作品
    gold: css('--ws-gold', '#f6e8c8'),      // 星官连线
    kai: css('--kai', 'serif'),
    read: css('--ws-read', 'sans-serif'),   // 说明文字用的易读字体
    fsTitle: 30, fsHead: 16, fsBody: 14, fsMeta: 12.5,
  };
}
export const T = () => (cache ??= read());
/** 带透明度的颜色：hex → rgba */
export const alpha = (hex: string, a: number) => {
  const h = hex.replace('#', ''), n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};
