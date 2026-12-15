import type { SkyFrame } from './view';

/** 只在竖屏选星时创建。取当帧星图的一小块作放大镜，星心和邻星沿用实际画面。 */
export function createStarPreview(host: HTMLElement, sky: HTMLCanvasElement) {
  const el = document.createElement('div');
  el.className = 'ws-preview';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = '<i><canvas width="112" height="112"></canvas></i><div><b></b><small></small></div>';
  const lens = el.querySelector('canvas')!.getContext('2d')!;
  const name = el.querySelector('b')!, author = el.querySelector('small')!;
  host.append(el);
  let current = -1, width = 0, height = 0;
  let covered: HTMLElement[] = [];
  function restoreLabels() {
    for (const label of covered) label.style.removeProperty('visibility');
    covered = [];
  }

  return {
    hide() { current = -1; el.hidden = true; restoreLabels(); },
    draw(v: SkyFrame, c: CanvasRenderingContext2D, id: number, x: number, y: number, title: string, byline: string, top: number) {
      const changed = id !== current || name.textContent !== title || author.textContent !== byline;
      if (changed) {
        // 与 WebGL 同一帧取样，无需保留整张绘图缓冲，也不在每次闪烁时复制。
        const dx = sky.width / v.W, dy = sky.height / v.H;
        lens.fillStyle = '#060910';
        lens.fillRect(0, 0, 112, 112);
        lens.drawImage(sky, (x - 12) * dx, (y - 12) * dy, 24 * dx, 24 * dy, 0, 0, 112, 112);
        current = id; el.dataset.star = String(id);
        name.textContent = title; author.textContent = byline;
        el.hidden = false;
        width = el.offsetWidth; height = el.offsetHeight;
      }
      // 通常在指尖上面，靠近搜索栏时翻到下面。引线始终落到星心的圈上。
      const left = Math.max(10, Math.min(x - width / 2, v.W - width - 10));
      const above = y - height - 66 >= top;
      const y0 = above ? y - height - 66 : Math.min(v.arcTop - height - 8, Math.max(top, y + 66));
      el.style.transform = `translate(${left}px,${y0}px)`;
      if (changed) {
        // 只避让被预览切成半行的题签，不重新排列周围的星名。
        restoreLabels();
        const box = el.getBoundingClientRect();
        covered = Array.from(host.querySelectorAll<HTMLElement>('.ws-lb.on')).filter(label => {
          const r = label.getBoundingClientRect();
          return r.left < box.right && r.right > box.left && r.top < box.bottom && r.bottom > box.top;
        });
        for (const label of covered) label.style.visibility = 'hidden';
      }
      c.strokeStyle = 'rgba(242,219,178,.8)'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(x, y + (above ? -16 : 16));
      c.lineTo(Math.max(left + 14, Math.min(x, left + width - 14)), above ? y0 + height : y0);
      c.stroke();
    },
  };
}
