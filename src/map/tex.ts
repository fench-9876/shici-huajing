/* 诗词地图 · 材质与小图（全部离屏生成、缓存）
 * 绢（可平铺）、水纹、颜料不匀、青绿小峰、朱印。
 * 不用 CSS/canvas filter（Safari 不支持 ctx.filter，大元素上的 CSS filter 会被丢弃）。
 */
import { rng, type Rng } from '../poem/materials';

export function cv(w: number, h: number) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
const c2 = (c: HTMLCanvasElement) => c.getContext('2d')!;
const hex = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

/** 可平铺值噪声：n×n 格，环绕；返回 size×size 的 [-.5,.5] */
function tileNoise(size: number, n: number, r: Rng) {
  const g = new Float32Array(n * n); for (let i = 0; i < g.length; i++) g[i] = r() - .5;
  const out = new Float32Array(size * size), k = n / size;
  for (let y = 0; y < size; y++) {
    const fy = y * k, iy = Math.floor(fy), ty = fy - iy, sy = ty * ty * (3 - 2 * ty), y0 = (iy % n) * n, y1 = ((iy + 1) % n) * n;
    for (let x = 0; x < size; x++) {
      const fx = x * k, ix = Math.floor(fx), tx = fx - ix, sx = tx * tx * (3 - 2 * tx), x0 = ix % n, x1 = (ix + 1) % n;
      const a = g[y0 + x0] + (g[y0 + x1] - g[y0 + x0]) * sx, b = g[y1 + x0] + (g[y1 + x1] - g[y1 + x0]) * sx;
      out[y * size + x] = a + (b - a) * sy;
    }
  }
  return out;
}

const CACHE = new Map<string, HTMLCanvasElement>();
function cached(key: string, make: () => HTMLCanvasElement) { let c = CACHE.get(key); if (!c) { c = make(); CACHE.set(key, c); } return c; }

/** 绢：平纹经纬 + 丝线粗细不匀 + 中尺度浓淡。res 为设备像素/CSS 像素。返回 { canvas, css }（css 为平铺周期） */
export function silkTile(res: number, color = '#d6c7a4') {
  const p = Math.max(2, Math.round(1.5 * res)), D = Math.ceil(420 * res / (2 * p)) * 2 * p;
  const c = cached('silk' + res + color, () => {
    const r = rng(21), cnv = cv(D, D), x = c2(cnv), [R, G, B] = hex(color);
    const id = x.createImageData(D, D), d = id.data, nR = D / p, row = Array.from({ length: nR }, () => (r() - .5) * 3.6 + (r() < .05 ? (r() - .5) * 9 : 0)), col = Array.from({ length: nR }, () => (r() - .5) * 3);
    const n1 = tileNoise(D, 3, r), n2 = tileNoise(D, 9, r), n3 = tileNoise(D, 28, r), sl = tileNoise(D, 140, r);
    for (let y = 0; y < D; y++) { const ri = (y / p) | 0, fy = (y % p) / p;
      for (let X = 0; X < D; X++) { const ci = (X / p) | 0, fx = (X % p) / p, i = y * D + X;
        const over = (ri + ci) & 1, t = over ? Math.sin(fy * Math.PI) : Math.sin(fx * Math.PI), gap = (fx < .12 || fy < .12) ? -3.2 : 0;
        const v = (over ? row[ri] : col[ci]) + t * 4 - 2 + gap + sl[i] * 5 + n1[i] * 16 + n2[i] * 10 + n3[i] * 5 + (r() - .5) * 4;
        const o = i * 4; d[o] = R + v; d[o + 1] = G + v * .95; d[o + 2] = B + v * .82; d[o + 3] = 255; } }
    x.putImageData(id, 0, 0);
    return cnv;
  });
  return { canvas: c, css: D / res };
}

/** 旧色：大片水渍与烟熏，低分辨率、可平铺；以 source-over 叠在绢上 */
export function stainTile() {
  const S = 360, c = cached('stain', () => {
    const r = rng(33), cnv = cv(S, S), x = c2(cnv), id = x.createImageData(S, S), d = id.data;
    const a = tileNoise(S, 4, r), b = tileNoise(S, 11, r), e = tileNoise(S, 30, r);
    for (let i = 0; i < S * S; i++) { const v = a[i] * 1.2 + b[i] * .6 + e[i] * .25, al = Math.max(0, v + .1) * .2, o = i * 4;
      d[o] = 120; d[o + 1] = 86; d[o + 2] = 42; d[o + 3] = Math.min(255, al * 255); }
    x.putImageData(id, 0, 0); return cnv;
  });
  return { canvas: c, css: S * 4 };   // 画时放大 4 倍：周期 1440 CSS 像素
}

/** 海的水纹（传统舆图画法），周期 184×72 CSS 像素，每格略有不同 */
export function waveTile(res: number) {
  const W = 184, H = 72;
  return { canvas: cached('wave' + res, () => {
    const cnv = cv(W * res, H * res), x = c2(cnv), r = rng(5); x.scale(res, res); x.lineCap = 'round';
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const ox = i * 46 + (j % 2) * 23 + (r() - .5) * 6, oy = j * 18 + (r() - .5) * 2, a = .8 + r() * .5;
      for (const [dx, dy] of [[0, 0], [-W, 0], [W, 0], [0, -H], [0, H]]) {
        const X = ox + dx, Y = oy + dy;
        x.strokeStyle = `rgba(62,98,116,${(.4 + r() * .12).toFixed(2)})`; x.lineWidth = .7 + r() * .15;
        x.beginPath(); x.moveTo(X, Y + 12); x.bezierCurveTo(X + 6, Y + 12 - 8 * a, X + 14, Y + 12 - 8 * a, X + 20, Y + 10);
        x.bezierCurveTo(X + 26, Y + 8 + 6 * a, X + 34, Y + 16, X + 46, Y + 8); x.stroke();
        x.strokeStyle = 'rgba(62,98,116,.26)'; x.lineWidth = .6;
        x.beginPath(); x.moveTo(X - 10, Y + 18); x.bezierCurveTo(X - 4, Y + 12, X + 4, Y + 12, X + 10, Y + 16); x.stroke();
      }
    }
    return cnv;
  }), css: [W, H] as [number, number] };
}

/** 颜料不匀：以 destination-out 叠在墨色层上，让线与色块有枯湿、有斑驳 */
export function mottleTile(res: number) {
  const S = Math.round(300 * res);
  return { canvas: cached('mottle' + res, () => {
    const r = rng(9), cnv = cv(S, S), x = c2(cnv), id = x.createImageData(S, S), d = id.data;
    const a = tileNoise(S, Math.round(10), r), b = tileNoise(S, Math.round(60), r), e = tileNoise(S, 150, r);
    for (let i = 0; i < S * S; i++) { const v = a[i] * .9 + b[i] * .8 + e[i] * .7 + (r() - .5) * .25, o = i * 4;
      d[o] = d[o + 1] = d[o + 2] = 0; d[o + 3] = Math.max(0, Math.min(255, (v + .12) * 340)); }
    x.putImageData(id, 0, 0); return cnv;
  }), css: S / res };
}

/* ── 青绿小峰（照 concepts/mapkit.js 的 peak()，画成小图） ──
 * 小图以山脚中点为锚：宽 2w，高 h。base 尺寸 w=14 CSS 像素，画时再乘比例。 */
export interface PeakSprite { c: HTMLCanvasElement; w: number; h: number; ax: number; ay: number; res: number }
export function peakSprites(): PeakSprite[] {
  const out: PeakSprite[] = [], r = rng(8), RES = 5;
  for (let k = 0; k < 16; k++) {
    const s = 1, w = 14 * s, h = (12 + r() * 8) * s, kk = (r() - .5) * 3 * s, g2 = r() < .5;
    const pad = 4, W = 2 * w + pad * 2, H = h + pad * 2, c = cv(W * RES, H * RES), x = c2(c);
    x.scale(RES, RES); x.translate(pad + w, pad + h); // 原点在山脚中点
    const X = 0, Y = 0;
    const body = new Path2D(`M${X - w},${Y} C${X - w * .6},${Y - h * .45} ${X - w * .3 + kk},${Y - h} ${X + kk},${Y - h} C${X + w * .3 + kk},${Y - h} ${X + w * .6},${Y - h * .45} ${X + w},${Y} Z`);
    const gr = x.createLinearGradient(0, -h, 0, 0);
    if (g2) { gr.addColorStop(0, '#3f6c78'); gr.addColorStop(.6, '#7d9888'); gr.addColorStop(1, 'rgba(179,154,106,.5)'); }
    else { gr.addColorStop(0, '#4d7a6c'); gr.addColorStop(.55, '#7f9a76'); gr.addColorStop(1, 'rgba(179,154,106,.6)'); }
    x.globalAlpha = .9; x.fillStyle = gr; x.fill(body);
    // 石绿罩染：顶部再压一层，边缘不齐
    x.save(); x.clip(body); x.globalAlpha = .25; x.fillStyle = g2 ? '#2f5b66' : '#3e6a58';
    x.beginPath(); x.ellipse(kk * .6, -h * .85, w * .45, h * .35, 0, 0, 7); x.fill(); x.restore();
    x.globalAlpha = .7; x.strokeStyle = '#3a3328'; x.lineWidth = .75; x.stroke(body);
    x.globalAlpha = .25; x.strokeStyle = '#2d4a44'; x.lineWidth = 1.6;
    x.beginPath(); x.moveTo(X + kk, Y - h); x.bezierCurveTo(X + w * .25 + kk, Y - h * .7, X + w * .2, Y - h * .3, X + w * .35, Y); x.stroke();
    x.globalAlpha = .45; x.strokeStyle = '#3a3328'; x.lineWidth = .5; x.beginPath();
    for (let i = 0; i < 3; i++) { const t = .3 + i * .2, sx = X - w * t, sy = Y - h * (1 - t) * .7; x.moveTo(sx, sy); x.quadraticCurveTo(sx + 3, sy - 2, sx + 5, sy + 2); }
    x.stroke();
    // 颜料斑驳
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(0,0,0,${(.06 + r() * .2).toFixed(2)})`; x.beginPath(); x.arc(r() * c.width, r() * c.height, (.4 + r() * 1.6) * RES, 0, 7); x.fill(); }
    out.push({ c, w: W, h: H, ax: pad + w, ay: pad + h, res: RES });
  }
  return out;
}

/* ── 朱印：白文（字为绢色）、空心（偶遇）、淡（叠印下层） ──
 * 字形用 --kai 字体在 canvas 上挖空；边缘与印面以噪点剥蚀。返回 CSS 尺寸 size 的设备像素画布。 */
let KAI = '';
export function kaiFamily() {
  if (!KAI) KAI = getComputedStyle(document.documentElement).getPropertyValue('--kai').trim() || 'serif';
  return KAI;
}
export function resetFonts() { KAI = ''; for (const k of [...CACHE.keys()]) if (k.startsWith('seal')) CACHE.delete(k); }
export function sealSprite(ch: string, size: number, kind: 'solid' | 'hollow' | 'pale', res: number) {
  const key = `seal|${ch}|${size}|${kind}|${res}`;
  return cached(key, () => {
    const m = 3, D = Math.round((size + m * 2) * res), c = cv(D, D), x = c2(c), r = rng([...(ch || 'x')].reduce((a, s) => a + s.charCodeAt(0), size * 7));
    x.scale(res, res); x.translate(m, m);
    const col = kind === 'pale' ? '#c0715c' : '#a8402c', rad = size * .08;
    const rr = (o: number) => { x.beginPath(); const a = o, b = size - o; x.moveTo(a + rad, a); x.lineTo(b - rad, a); x.quadraticCurveTo(b, a, b, a + rad); x.lineTo(b, b - rad); x.quadraticCurveTo(b, b, b - rad, b); x.lineTo(a + rad, b); x.quadraticCurveTo(a, b, a, b - rad); x.lineTo(a, a + rad); x.quadraticCurveTo(a, a, a + rad, a); x.closePath(); };
    if (kind === 'hollow') {
      const bw = Math.max(1.2, size * .09); x.strokeStyle = col; x.lineWidth = bw; rr(bw / 2); x.stroke();
      if (ch) { x.fillStyle = col; x.font = `600 ${size * .6}px ${kaiFamily()}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(ch, size / 2, size / 2 + size * .04); }
    } else {
      x.fillStyle = col; rr(0); x.fill();
      // 印泥浓淡
      x.globalCompositeOperation = 'source-atop';
      for (let i = 0; i < 26; i++) { x.fillStyle = r() < .5 ? 'rgba(120,30,20,.18)' : 'rgba(230,140,110,.14)'; x.beginPath(); x.arc(r() * size, r() * size, size * (.08 + r() * .25), 0, 7); x.fill(); }
      x.globalCompositeOperation = 'destination-out';
      if (ch) { x.fillStyle = '#000'; x.font = `600 ${size * .62}px ${kaiFamily()}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(ch, size / 2, size / 2 + size * .04); }
    }
    // 剥蚀：印面细点、边缘缺口
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'destination-out';
    const n = Math.round(size * size * .22);
    for (let i = 0; i < n; i++) { x.fillStyle = `rgba(0,0,0,${(.1 + r() * .5).toFixed(2)})`; x.beginPath(); x.arc(r() * D, r() * D, (.12 + r() * r() * .7) * res, 0, 7); x.fill(); }
    for (let i = 0; i < 10; i++) { const side = r() * 4 | 0, t = r() * size, e = m * res, S = size * res; let px = 0, py = 0;
      if (side === 0) { px = e + t * res; py = e; } else if (side === 1) { px = e + S; py = e + t * res; } else if (side === 2) { px = e + t * res; py = e + S; } else { px = e; py = e + t * res; }
      x.fillStyle = 'rgba(0,0,0,.85)'; x.beginPath(); x.arc(px, py, (.4 + r() * 1.1) * res, 0, 7); x.fill(); }
    x.globalCompositeOperation = 'source-over';
    return c;
  });
}
export const SEAL_MARGIN = 3;
