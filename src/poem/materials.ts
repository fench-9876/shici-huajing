/* 程序化材质（由 concepts/materials.js 移植）
 * 纸 / 绢 / 竹 / 灰壁 / 剥落 —— 全部在 canvas 中逐层生成，确定性随机，可复现。
 * texture() 带缓存：同样的尺寸、参数、分辨率只生成一次；paint() 把缓存画到元素底层的 canvas 上。
 */

export type Rng = () => number;
export interface MatOpt {
  seed?: number; color?: string; res?: number;
  cloud?: number; laid?: boolean; fibers?: number; longFibers?: number; specks?: number; age?: number; warp?: boolean; folds?: number[]; deckle?: number;
  pitch?: number; cracks?: number | boolean; notches?: number[]; damp?: number;
  at?: [number, number, number][];
}
export type MatKind = 'paper' | 'silk' | 'bamboo' | 'plaster' | 'flakes';

const DPR = () => Math.min(3, window.devicePixelRatio || 1);

export function rng(seed: number): Rng {
  let a = seed >>> 0 || 1;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function hex(h: string): [number, number, number] { h = h.replace('#', ''); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; }
export function cv(w: number, h: number) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
const ctx2 = (c: HTMLCanvasElement) => c.getContext('2d')!;

// 平滑值噪声：小尺寸随机格 → 高质量插值放大
export function noiseLayer(w: number, h: number, cell: number, r: Rng, contrast = 1) {
  const sw = Math.max(2, Math.ceil(w / cell) + 2), sh = Math.max(2, Math.ceil(h / cell) + 2);
  const s = cv(sw, sh), sx = ctx2(s), id = sx.createImageData(sw, sh);
  for (let i = 0; i < sw * sh; i++) { const v = 128 + (r() - .5) * 255 * contrast; id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 255; }
  sx.putImageData(id, 0, 0);
  const c = cv(w, h), x = ctx2(c); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  x.drawImage(s, 0, 0, sw, sh, -cell, -cell, sw * cell, sh * cell); return c;
}
function blend(ctx: CanvasRenderingContext2D, layer: CanvasImageSource, mode: GlobalCompositeOperation, alpha: number) { ctx.save(); ctx.globalCompositeOperation = mode; ctx.globalAlpha = alpha; ctx.drawImage(layer, 0, 0); ctx.restore(); }
function grain(ctx: CanvasRenderingContext2D, w: number, h: number, r: Rng, amt: number) {
  const id = ctx.getImageData(0, 0, w, h), d = id.data;
  for (let i = 0; i < d.length; i += 4) { const n = (r() - .5) * amt; d[i] += n; d[i + 1] += n; d[i + 2] += n * .9; }
  ctx.putImageData(id, 0, 0);
}
// 毛边：沿四边生成不规则轮廓
function roughRect(ctx: CanvasRenderingContext2D, w: number, h: number, r: Rng, depth: number, step: number) {
  const pts: [number, number][] = [], jit = (k: number) => depth * (.35 + .65 * r()) * k;
  const edge = (x0: number, y0: number, x1: number, y1: number, nx: number, ny: number) => {
    const L = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(L / step); let drift = 0;
    for (let i = 0; i < n; i++) { const t = i / n; drift = drift * .7 + (r() - .5) * .9; const d = Math.max(0, jit(1) * .6 + drift * depth * .5);
      pts.push([x0 + (x1 - x0) * t + nx * d, y0 + (y1 - y0) * t + ny * d]); }
  };
  edge(0, 0, w, 0, 0, 1); edge(w, 0, w, h, -1, 0); edge(w, h, 0, h, 0, -1); edge(0, h, 0, 0, 1, 0);
  ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath();
}

/* ── 纸 ── */
export function paper(w: number, h: number, o: MatOpt = {}) {
  const S = o.res ?? DPR(), W = Math.round(w * S), H = Math.round(h * S), r = rng(o.seed || 7);
  const c = cv(W, H), x = ctx2(c); const [R, G, B] = hex(o.color || '#ece2cc');
  x.fillStyle = `rgb(${R},${G},${B})`; x.fillRect(0, 0, W, H);
  blend(x, noiseLayer(W, H, 220 * S, r, .9), 'soft-light', .55 * (o.cloud ?? 1));
  blend(x, noiseLayer(W, H, 60 * S, r, .8), 'soft-light', .35 * (o.cloud ?? 1));
  blend(x, noiseLayer(W, H, 14 * S, r, .7), 'soft-light', .22);
  if (o.laid !== false) {
    x.save(); x.globalAlpha = .022; x.strokeStyle = '#6b5a3c'; x.lineWidth = .5 * S;
    for (let y = 0; y < H; y += 2.2 * S) { x.beginPath(); x.moveTo(0, y + r() * .6); x.lineTo(W, y + r() * .6); x.stroke(); }
    x.globalAlpha = .028; x.lineWidth = 1.4 * S; for (let X = r() * 60 * S; X < W; X += (68 + r() * 10) * S) { x.beginPath(); x.moveTo(X, 0); x.lineTo(X + (r() - .5) * 4, H); x.stroke(); }
    x.restore();
  }
  const nF = (o.fibers ?? 1) * W * H / (90 * S * S);
  for (let i = 0; i < nF; i++) {
    const px = r() * W, py = r() * H, L = (3 + r() ** 2 * 26) * S, a = r() * Math.PI * 2, bend = (r() - .5) * L * .6;
    const light = r() < .55; x.strokeStyle = light ? `rgba(255,252,240,${.10 + r() * .22})` : `rgba(110,88,55,${.05 + r() * .12})`;
    x.lineWidth = (.25 + r() * .55) * S; x.beginPath(); x.moveTo(px, py);
    x.quadraticCurveTo(px + Math.cos(a) * L / 2 - Math.sin(a) * bend, py + Math.sin(a) * L / 2 + Math.cos(a) * bend, px + Math.cos(a) * L, py + Math.sin(a) * L); x.stroke();
  }
  for (let i = 0; i < (o.longFibers ?? 1) * W * H / (9000 * S * S); i++) {
    const px = r() * W, py = r() * H, L = (40 + r() * 120) * S, a = r() * Math.PI * 2;
    x.strokeStyle = `rgba(120,100,70,${.05 + r() * .07})`; x.lineWidth = (.3 + r() * .4) * S; x.beginPath(); x.moveTo(px, py);
    let cx = px, cy = py, ang = a; for (let k = 0; k < 8; k++) { ang += (r() - .5) * .6; cx += Math.cos(ang) * L / 8; cy += Math.sin(ang) * L / 8; x.lineTo(cx, cy); } x.stroke();
  }
  for (let i = 0; i < W * H / (5000 * S * S) * (o.specks ?? 1); i++) {
    const px = r() * W, py = r() * H, s = (.3 + r() ** 3 * 1.6) * S; x.fillStyle = r() < .7 ? `rgba(60,45,25,${.15 + r() * .35})` : `rgba(255,250,235,.5)`;
    x.beginPath(); x.ellipse(px, py, s, s * (.4 + r() * .6), r() * 3, 0, 7); x.fill();
  }
  const age = o.age ?? .4;
  for (let i = 0; i < 10 * age * (W * H) / (800000 * S * S) + age * 4; i++) {
    const px = r() * W, py = r() * H, s = (6 + r() * 40) * S, g = x.createRadialGradient(px, py, 0, px, py, s);
    g.addColorStop(0, `rgba(150,105,50,${.05 * age + r() * .08 * age})`); g.addColorStop(1, 'rgba(150,105,50,0)'); x.fillStyle = g; x.fillRect(px - s, py - s, s * 2, s * 2);
  }
  const eg = (x0: number, y0: number, x1: number, y1: number) => { const g = x.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, `rgba(140,100,50,${.20 * age})`); g.addColorStop(1, 'rgba(140,100,50,0)'); return g; };
  const ew = Math.min(W, H) * .12; x.fillStyle = eg(0, 0, ew, 0); x.fillRect(0, 0, ew, H); x.fillStyle = eg(W, 0, W - ew, 0); x.fillRect(W - ew, 0, ew, H);
  x.fillStyle = eg(0, 0, 0, ew); x.fillRect(0, 0, W, ew); x.fillStyle = eg(0, H, 0, H - ew); x.fillRect(0, H - ew, W, ew);
  const lg = x.createLinearGradient(0, 0, W, H); lg.addColorStop(0, 'rgba(255,250,235,.16)'); lg.addColorStop(.6, 'rgba(255,250,235,0)'); lg.addColorStop(1, 'rgba(80,60,30,.10)');
  x.fillStyle = lg; x.fillRect(0, 0, W, H);
  if (o.warp !== false) blend(x, noiseLayer(W, H, 380 * S, r, 1), 'overlay', .14);
  if (o.folds) o.folds.forEach(f => { const X = f * W, g = x.createLinearGradient(X - 30 * S, 0, X + 30 * S, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(.48, 'rgba(70,50,20,.07)'); g.addColorStop(.5, 'rgba(255,255,245,.12)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(X - 30 * S, 0, 60 * S, H); });
  grain(x, W, H, r, 7);
  if (o.deckle) { const dk = o.deckle, m = cv(W, H), mx = ctx2(m); mx.fillStyle = '#000'; roughRect(mx, W, H, r, dk * S, 3 * S); mx.fill();
    mx.strokeStyle = '#000'; for (let i = 0; i < (W + H) / (4 * S); i++) { const t = r(), side = r() * 4 | 0; let px: number, py: number, ang: number;
      if (side === 0) { px = t * W; py = dk * S * .6; ang = -Math.PI / 2; } else if (side === 1) { px = W - dk * S * .6; py = t * H; ang = 0; } else if (side === 2) { px = t * W; py = H - dk * S * .6; ang = Math.PI / 2; } else { px = dk * S * .6; py = t * H; ang = Math.PI; }
      ang += (r() - .5) * 1.6; const L = (1 + r() * 4) * S; mx.globalAlpha = .3 + r() * .5; mx.lineWidth = .4 * S; mx.beginPath(); mx.moveTo(px, py); mx.lineTo(px + Math.cos(ang) * L, py + Math.sin(ang) * L); mx.stroke(); }
    x.globalCompositeOperation = 'destination-in'; x.drawImage(m, 0, 0); x.globalCompositeOperation = 'source-over'; }
  return c;
}

/* ── 绢 ── */
export function silk(w: number, h: number, o: MatOpt = {}) {
  const S = o.res ?? DPR(), W = Math.round(w * S), H = Math.round(h * S), r = rng(o.seed || 11);
  const c = cv(W, H), x = ctx2(c); const [R, G, B] = hex(o.color || '#d8cbab');
  const id = x.createImageData(W, H), d = id.data, p = (o.pitch || 1.5) * S;
  const nRow = Math.ceil(H / p) + 1, nCol = Math.ceil(W / p) + 1;
  const row = Array.from({ length: nRow }, () => (r() - .5) * 3.5 + (r() < .04 ? (r() - .5) * 9 : 0));
  const col = Array.from({ length: nCol }, () => (r() - .5) * 3);
  for (let y = 0; y < H; y++) { const ri = (y / p) | 0, fy = (y % p) / p;
    for (let X = 0; X < W; X++) { const ci = (X / p) | 0, fx = (X % p) / p;
      const over = (ri + ci) & 1;
      const t = over ? Math.sin(fy * Math.PI) : Math.sin(fx * Math.PI);
      const gap = (fx < .1 || fy < .1) ? -3.5 : 0;
      const v = (over ? row[ri] : col[ci]) + t * 4 - 2 + gap;
      const i = (y * W + X) * 4; d[i] = R + v; d[i + 1] = G + v * .95; d[i + 2] = B + v * .85; d[i + 3] = 255; } }
  x.putImageData(id, 0, 0);
  { const st = noiseLayer(Math.max(8, W / 40), H, 3 * S, r, 1); x.save(); x.globalCompositeOperation = 'soft-light'; x.globalAlpha = .06; x.drawImage(st, 0, 0, W, H); x.restore(); }
  blend(x, noiseLayer(W, H, 320 * S, r, 1), 'soft-light', .42);
  blend(x, noiseLayer(W, H, 90 * S, r, .9), 'soft-light', .22);
  const age = o.age ?? .6;
  for (let i = 0; i < 6 * age; i++) { const px = r() * W, py = r() * H, s = (60 + r() * 200) * S;
    const g = x.createRadialGradient(px, py, 0, px, py, s); g.addColorStop(0, `rgba(130,95,45,${.035 * age})`); g.addColorStop(1, 'rgba(130,95,45,0)'); x.fillStyle = g; x.fillRect(px - s, py - s, 2 * s, 2 * s); }
  if (o.cracks !== false) { x.strokeStyle = `rgba(90,65,35,${.07 * age})`; x.lineWidth = .7 * S;
    for (let i = 0; i < 26 * age * W * H / (2e6 * S * S); i++) { let px = r() * W, py = r() * H, ang = r() < .5 ? 0 : Math.PI / 2; x.beginPath(); x.moveTo(px, py);
      for (let k = 0; k < 14; k++) { ang += (r() - .5) * .5; px += Math.cos(ang) * 12 * S; py += Math.sin(ang) * 12 * S; x.lineTo(px, py); } x.stroke(); } }
  const v = x.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .3, W / 2, H / 2, Math.max(W, H) * .75);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, `rgba(70,45,15,${.28 * age})`); x.fillStyle = v; x.fillRect(0, 0, W, H);
  grain(x, W, H, r, 5);
  return c;
}

/* ── 竹简 ── */
export function bamboo(w: number, h: number, o: MatOpt = {}) {
  const S = o.res ?? DPR(), W = Math.round(w * S), H = Math.round(h * S), r = rng(o.seed || 3);
  const c = cv(W, H), x = ctx2(c); const [R, G, B] = hex(o.color || '#a98a58');
  const tone = (r() - .5) * 26; x.fillStyle = `rgb(${R + tone},${G + tone * .9},${B + tone * .7})`; x.fillRect(0, 0, W, H);
  for (let i = 0; i < W * 1.6; i++) { const px = r() * W; x.strokeStyle = r() < .5 ? `rgba(60,40,15,${.05 + r() * .12})` : `rgba(255,235,190,${.04 + r() * .08})`;
    x.lineWidth = (.3 + r() * .8) * S; x.beginPath(); const yy = r() * H * .3 - 20; x.moveTo(px, yy); x.lineTo(px + (r() - .5) * 2, yy + (H * (.4 + r() * .8))); x.stroke(); }
  blend(x, noiseLayer(W, H, 40 * S, r, 1), 'soft-light', .5);
  for (let i = 0; i < 5 + r() * 8; i++) { const px = r() * W, py = r() * H, s = (2 + r() * 10) * S, g = x.createRadialGradient(px, py, 0, px, py, s);
    g.addColorStop(0, `rgba(50,30,10,${.15 + r() * .25})`); g.addColorStop(1, 'rgba(50,30,10,0)'); x.fillStyle = g; x.fillRect(px - s, py - s, 2 * s, 2 * s); }
  const g = x.createLinearGradient(0, 0, W, 0); g.addColorStop(0, 'rgba(40,25,8,.55)'); g.addColorStop(.18, 'rgba(255,240,200,.05)'); g.addColorStop(.45, 'rgba(255,240,200,.14)'); g.addColorStop(.82, 'rgba(40,25,8,.08)'); g.addColorStop(1, 'rgba(40,25,8,.6)');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  const e = x.createLinearGradient(0, 0, 0, H); e.addColorStop(0, 'rgba(40,25,8,.45)'); e.addColorStop(.04, 'rgba(40,25,8,0)'); e.addColorStop(.96, 'rgba(40,25,8,0)'); e.addColorStop(1, 'rgba(40,25,8,.5)'); x.fillStyle = e; x.fillRect(0, 0, W, H);
  (o.notches || []).forEach(ny => { x.fillStyle = 'rgba(30,18,6,.55)'; x.beginPath(); x.moveTo(0, ny * S - 3 * S); x.lineTo(3 * S, ny * S); x.lineTo(0, ny * S + 3 * S); x.fill(); x.beginPath(); x.moveTo(W, ny * S - 3 * S); x.lineTo(W - 3 * S, ny * S); x.lineTo(W, ny * S + 3 * S); x.fill(); });
  grain(x, W, H, r, 10);
  const m = cv(W, H), mx = ctx2(m); mx.fillStyle = '#000'; roughRect(mx, W, H, r, 1.2 * S, 6 * S); mx.fill();
  x.globalCompositeOperation = 'destination-in'; x.drawImage(m, 0, 0); x.globalCompositeOperation = 'source-over';
  return c;
}

/* ── 灰壁：石灰抹面，大片明暗、返潮水渍、细裂 ── */
export function plaster(w: number, h: number, o: MatOpt = {}) {
  const S = o.res ?? DPR(), W = Math.round(w * S), H = Math.round(h * S), r = rng(o.seed || 9);
  const c = cv(W, H), x = ctx2(c); const [R, G, B] = hex(o.color || '#e6e1d5');
  x.fillStyle = `rgb(${R},${G},${B})`; x.fillRect(0, 0, W, H);
  x.globalCompositeOperation = 'soft-light';
  x.globalAlpha = .55; x.drawImage(noiseLayer(W, H, 160 * S, r, 1), 0, 0);
  x.globalAlpha = .35; x.drawImage(noiseLayer(W, H, 38 * S, r, 1), 0, 0);
  x.globalAlpha = .25; x.drawImage(noiseLayer(W, H, 6 * S, r, 1.2), 0, 0);
  x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
  const area = (W * H) / (640 * 808 * S * S);
  for (let i = 0; i < 90 * area; i++) { const cx = r() * W, cy = r() * H, rad = (60 + r() * 160) * S; x.strokeStyle = r() < .5 ? `rgba(120,110,95,${.02 + r() * .025})` : `rgba(255,252,245,${.035 + r() * .04})`;
    x.lineWidth = (6 + r() * 18) * S; x.beginPath(); x.arc(cx, cy, rad, r() * 6, r() * 6 + .5 + r()); x.stroke(); }
  // 返潮：自下而上的水渍（柔边，顶缘一道淡淡的水线）
  const damp = o.damp ?? .6; x.save(); x.filter = `blur(${(5 * S).toFixed(1)}px)`;
  for (let i = 0; i < 10 * Math.max(1, W / (640 * S)); i++) { const cx = r() * W, top = H * (1 - (.12 + r() * .25) * damp), hw = (100 + r() * 140) * S, ph = r() * 6, amp = (8 + r() * 14) * S;
    const g = x.createLinearGradient(0, top, 0, H); g.addColorStop(0, 'rgba(120,100,70,0)'); g.addColorStop(.25, `rgba(120,100,70,${.05 + r() * .05})`); g.addColorStop(1, `rgba(90,80,60,${.1 + r() * .08})`);
    x.fillStyle = g; x.beginPath(); x.moveTo(cx - hw, H);
    for (let k = 0; k <= 16; k++) { const t = k / 16, e = Math.sin(t * Math.PI); x.lineTo(cx + (t - .5) * 2 * hw, H - (H - top) * (.35 + .65 * e) + Math.sin(t * 9 + ph) * amp * e); }
    x.lineTo(cx + hw, H); x.closePath(); x.fill();
    x.filter = `blur(${(1.2 * S).toFixed(1)}px)`; x.strokeStyle = `rgba(110,90,60,${.05 + r() * .05})`; x.lineWidth = 1.2 * S; x.stroke(); x.filter = `blur(${(5 * S).toFixed(1)}px)`; }
  x.restore();
  x.strokeStyle = 'rgba(70,62,52,.28)'; for (let i = 0; i < ((o.cracks as number) ?? 16) * Math.sqrt(area); i++) { let px = r() * W, py = r() * H; x.lineWidth = (.4 + r() * .6) * S; x.beginPath(); x.moveTo(px, py);
    for (let k = 0; k < 10 + r() * 20; k++) { px += (r() - .5) * 14 * S; py += (r() - .2) * 12 * S; x.lineTo(px, py); } x.stroke(); }
  for (let i = 0; i < W * H / (900 * S * S); i++) { x.fillStyle = `rgba(70,60,45,${r() * .12})`; x.fillRect(r() * W, r() * H, (.5 + r() * 1.5) * S, (.5 + r() * 1.5) * S); }
  return c;
}
// 灰皮剥落：叠在字上面，露出底下的草筋灰泥。at: [x 比例, y 比例, 半径 px]
export function flakes(w: number, h: number, o: MatOpt = {}) {
  const S = o.res ?? DPR(), W = Math.round(w * S), H = Math.round(h * S), r = rng(o.seed || 21), c = cv(W, H), x = ctx2(c);
  (o.at || []).forEach(([fx, fy, fr]) => { const cx = fx * W, cy = fy * H, R0 = fr * S; x.beginPath();
    const ph = [r() * 6, r() * 6, r() * 6]; for (let k = 0; k <= 48; k++) { const a = k / 48 * Math.PI * 2, rr = R0 * (.8 + .22 * Math.sin(a * 2 + ph[0]) + .12 * Math.sin(a * 5 + ph[1]) + .05 * Math.sin(a * 11 + ph[2])); x.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * .75); } x.closePath();
    x.fillStyle = '#c4b597'; x.fill(); x.save(); x.clip(); x.globalCompositeOperation = 'soft-light'; x.globalAlpha = .5;
    const nb = R0 * 2.4 | 0, nl = noiseLayer(nb, nb, 4 * S, r, .8); x.drawImage(nl, cx - nb / 2, cy - nb / 2); x.globalCompositeOperation = 'source-over'; x.globalAlpha = .22;
    for (let i = 0; i < 40; i++) { x.strokeStyle = 'rgba(120,96,60,.6)'; x.lineWidth = .7 * S; const px = cx + (r() - .5) * R0 * 2, py = cy + (r() - .5) * R0 * 1.6; x.beginPath(); x.moveTo(px, py); x.lineTo(px + (r() - .5) * 16 * S, py + (r() - .5) * 6 * S); x.stroke(); }
    x.restore(); x.strokeStyle = 'rgba(80,70,55,.55)'; x.lineWidth = 1.1 * S; x.stroke(); x.strokeStyle = 'rgba(255,252,245,.6)'; x.lineWidth = .8 * S; x.save(); x.translate(-1.2 * S, -1.2 * S); x.stroke(); x.restore(); });
  return c;
}

/* ── 缓存与贴图 ── */
const CACHE = new Map<string, HTMLCanvasElement>();
const GEN: Record<MatKind, (w: number, h: number, o: MatOpt) => HTMLCanvasElement> = { paper, silk, bamboo, plaster, flakes };
export function texture(kind: MatKind, w: number, h: number, o: MatOpt = {}) {
  const key = kind + '|' + Math.round(w) + 'x' + Math.round(h) + '|' + JSON.stringify(o);
  let c = CACHE.get(key);
  if (!c) { c = GEN[kind](w, h, o); CACHE.set(key, c); if (CACHE.size > 80) CACHE.delete(CACHE.keys().next().value!); }
  return c;
}
/** 在元素底层铺一张材质（canvas 复制自缓存）。元素须已定位。 */
export function paint(el: HTMLElement, kind: MatKind, w: number, h: number, o: MatOpt = {}) {
  const src = texture(kind, w, h, o), c = cv(src.width, src.height);
  ctx2(c).drawImage(src, 0, 0);
  c.className = 'pm-mat'; Object.assign(c.style, { position: 'absolute', left: '0', top: '0', width: w + 'px', height: h + 'px', pointerEvents: 'none' });
  el.insertBefore(c, el.firstChild); return c;
}
/** 闲时预先生成，打开时直接取缓存 */
export function warm(jobs: [MatKind, number, number, MatOpt][]) {
  const ric: (cb: () => void) => void = (window as any).requestIdleCallback ? (cb) => (window as any).requestIdleCallback(cb, { timeout: 2000 }) : (cb) => setTimeout(cb, 60);
  const next = () => { const j = jobs.shift(); if (!j) return; texture(j[0], j[1], j[2], j[3]); ric(next); };
  ric(next);
}
/** 材质分辨率：随舞台缩放与屏幕像素比，取 0.25 的整数倍以便命中缓存 */
export function resFor(scale: number) { return Math.min(3, Math.max(1, Math.ceil(DPR() * scale * 4) / 4)); }

/* ── 墨：SVG 滤镜 ── */
const FILTERS = `
<svg width="0" height="0" style="position:absolute;width:0;height:0" aria-hidden="true" id="pm-filters"><defs>
  <filter id="pm-ink" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="2" seed="3" result="n"/>
    <feDisplacementMap in="SourceGraphic" in2="n" scale="1.5" xChannelSelector="R" yChannelSelector="G" result="d"/>
    <feMorphology in="d" operator="dilate" radius=".5" result="dil"/>
    <feGaussianBlur in="dil" stdDeviation="1.1" result="bl"/>
    <feComponentTransfer in="bl" result="bleed"><feFuncA type="linear" slope=".13"/></feComponentTransfer>
    <feTurbulence type="fractalNoise" baseFrequency=".07" numOctaves="3" seed="8" result="m"/>
    <feColorMatrix in="m" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -1.1 0 0 0 1.42" result="ma"/>
    <feComposite in="d" in2="ma" operator="in" result="mott"/>
    <feMerge><feMergeNode in="bleed"/><feMergeNode in="mott"/></feMerge>
  </filter>
  <filter id="pm-wallink" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="13" result="n"/>
    <feDisplacementMap in="SourceGraphic" in2="n" scale="2.4" xChannelSelector="R" yChannelSelector="G" result="d"/>
    <feGaussianBlur in="d" stdDeviation="1.4" result="bl"/>
    <feComponentTransfer in="bl" result="bleed"><feFuncA type="linear" slope=".2"/></feComponentTransfer>
    <feTurbulence type="fractalNoise" baseFrequency=".5" numOctaves="2" seed="4" result="m"/>
    <feColorMatrix in="m" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -1.6 0 0 0 1.62" result="ma"/>
    <feComposite in="d" in2="ma" operator="in" result="mott"/>
    <feMerge><feMergeNode in="bleed"/><feMergeNode in="mott"/></feMerge>
  </filter>
  <filter id="pm-paint" x="-5%" y="-5%" width="110%" height="110%">
    <feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="3" seed="4" result="n"/>
    <feDisplacementMap in="SourceGraphic" in2="n" scale="5" xChannelSelector="R" yChannelSelector="G" result="d"/>
    <feTurbulence type="fractalNoise" baseFrequency=".5" numOctaves="2" seed="12" result="m"/>
    <feColorMatrix in="m" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -1 0 0 0 1.35" result="ma"/>
    <feComposite in="d" in2="ma" operator="in" result="t"/>
    <feGaussianBlur in="t" stdDeviation=".6"/>
  </filter>
  <filter id="pm-seal" x="-10%" y="-10%" width="120%" height="120%">
    <feTurbulence type="fractalNoise" baseFrequency=".45" numOctaves="3" seed="6" result="n"/>
    <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -3.2 0 0 0 2.95" result="na"/>
    <feComposite in="SourceGraphic" in2="na" operator="in" result="t"/>
    <feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves="1" seed="9" result="e"/>
    <feDisplacementMap in="t" in2="e" scale=".9" xChannelSelector="R" yChannelSelector="G"/>
  </filter>
</defs></svg>`;
export function filters() { if (!document.getElementById('pm-filters')) document.body.insertAdjacentHTML('afterbegin', FILTERS); }

/* ── 逐字拆分：每列开头墨饱、渐枯；每字微小偏移 ──
 * 返回 span.ch 列表；mark 中的 <rep> 等标签由调用方处理 */
export interface InkState { i: number; r: Rng; dry: number }
export function inkState(seed: number, dry = .22): InkState { return { i: 0, r: rng(seed), dry }; }
const RARE = '〇偓晞朓沚涘烝眘祐鄘鬒';
export function inkChars(text: string, st: InkState, cls = ''): HTMLSpanElement[] {
  const out: HTMLSpanElement[] = [];
  for (const ch of text) {
    const s = document.createElement('span'); s.textContent = ch; s.className = 'ch' + (cls ? ' ' + cls : '');
    // 行书/隶书字库缺这几个字，会回退到楷体；回退字形在竖排里会偏位，单独横排居中
    if (RARE.includes(ch)) Object.assign(s.style, { display: 'inline-block', writingMode: 'horizontal-tb', width: '1em', lineHeight: '1.25', textAlign: 'center' });
    if (ch.trim()) {
      st.i++; const r = st.r, load = 1 - Math.min(st.dry, st.i * st.dry / 9) + (r() - .5) * .08;
      // Safari：竖排里带 opacity/transform 的行内字会被裁掉半边，必须是 inline-block
      s.style.display = 'inline-block';
      s.style.opacity = Math.max(.55, Math.min(1, load)).toFixed(3);
      const dx = (r() - .5) * .9, dy = (r() - .5) * .9, rot = (r() - .5) * 1.4;
      s.style.transform = `translate(${dx.toFixed(2)}px,${dy.toFixed(2)}px) rotate(${rot.toFixed(2)}deg)`;
      s.dataset.j = `${dx.toFixed(2)},${dy.toFixed(2)},${rot.toFixed(2)}`;
      s.dataset.o = s.style.opacity;
    }
    out.push(s);
  }
  return out;
}

/* ── 朱印（白文） ── */
export function seal(size: number, ch: string, o: { hollow?: boolean; color?: string } = {}) {
  const d = document.createElement('div'); d.className = 'pm-seal';
  Object.assign(d.style, { width: size + 'px', height: size + 'px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--kai)', fontSize: (size * .62) + 'px', lineHeight: '1',
    borderRadius: (size * .08) + 'px', mixBlendMode: 'multiply', filter: 'url(#pm-seal)', fontWeight: '600', flex: 'none' });
  if (o.hollow) Object.assign(d.style, { border: `${Math.max(1.2, size * .09)}px solid #a8402c`, color: '#a8402c', background: 'transparent' });
  else Object.assign(d.style, { background: o.color || '#a8402c', color: '#efe4cc' });
  d.textContent = ch; return d;
}

/* ── 烧墨：把一列逐字 span 画进一张 canvas（墨晕、斑驳、干笔都在这一步做完） ──
 * DOM 里的字改为透明，只留作悬停、注释与点击；墨的观感不再靠 SVG 滤镜逐帧重算。
 * 背景：url(#pm-ink) 里有 feTurbulence，Safari 在 CPU 上算，每次重绘（展开、淡入、透明度变化）都要再算一遍，
 * 一页几十列就是每帧几十毫秒。烧成位图后，动画只改 transform / opacity。 */
let MOTTLE: HTMLCanvasElement | null = null;
function mottle() {
  if (MOTTLE) return MOTTLE;
  const N = 512, r = rng(41), c = cv(N, N), x = ctx2(c);
  const lo = ctx2(noiseLayer(N, N, 22, r, 1)).getImageData(0, 0, N, N).data, mid = ctx2(noiseLayer(N, N, 5, r, 1)).getImageData(0, 0, N, N).data;
  const id = x.createImageData(N, N), d = id.data;
  for (let i = 0; i < N * N; i++) {
    const a = lo[i * 4] / 255, b = mid[i * 4] / 255, g = r();
    // 低频斑驳（墨色深浅不匀）+ 中频干笔 + 极少的飞白点
    const out = clamp01((a - .42) * 1.5) * .5 + clamp01((b - .62) * 2.6) * .32 + (g > .985 ? .5 : 0);
    d[i * 4 + 3] = Math.min(255, out * 255);
  }
  x.putImageData(id, 0, 0); MOTTLE = c; return c;
}
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
export interface Burnt { canvas: HTMLCanvasElement; n: number; setChar(i: number, a: number): void }
/** 把 col 里的 .ch 画进 canvas，插在 col 里（绝对定位）。col 须已在文档中、字体已就绪。
 *  hidden：先不画字，之后由 setChar(i, a) 逐字写上（题壁用）。 */
export function burnInk(col: HTMLElement, o: { res: number; seed?: number; bleed?: number; hidden?: boolean; thin?: number }): Burnt | null {
  col.querySelector(':scope > canvas.pm-ink')?.remove();
  const chs = [...col.querySelectorAll<HTMLElement>('.ch')].filter(s => s.textContent!.trim());
  const W = col.offsetWidth, H = col.offsetHeight;
  if (!chs.length || !W || !H) return null;
  const S = o.res, pad = 6, CW = Math.ceil((W + pad * 2) * S), CH = Math.ceil((H + pad * 2) * S);
  const glyph = cv(CW, CH), g = ctx2(glyph);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const rows: [number, number][] = [];
  const base = col.getBoundingClientRect();
  for (const s of chs) {
    const cs = getComputedStyle(s), fs = parseFloat(cs.fontSize);
    // 位置取 getBoundingClientRect（WebKit 里竖排 inline-block 的 offsetLeft 不可靠）；换回列内未缩放坐标，并扣掉字本身的微小抖动
    const r = s.getBoundingClientRect(), k = base.width / W || 1;
    const [jx, jy] = (s.dataset.j || '0,0').split(',').map(Number);
    const ox = (r.left - base.left) / k - jx, oy = (r.top - base.top) / k - jy, bw = r.width / k, bh = r.height / k;
    const horiz = s.style.writingMode === 'horizontal-tb';
    g.font = `${cs.fontStyle} ${cs.fontWeight} ${fs}px ${glyphFamily(s.textContent!, cs.fontFamily)}`;
    const ls = parseFloat(cs.letterSpacing) || 0;
    // 竖排直立：字在自己的竖向步进（高减去字距）里居中；FONT_DY 为各字体实测的微调（em）
    const cx = ox + bw / 2, cy = oy + (horiz ? bh / 2 : (bh - ls) / 2 + fontDy(g.font) * fs);
    const [dx, dy, rot] = (s.dataset.j || '0,0,0').split(',').map(Number);
    g.save(); g.setTransform(S, 0, 0, S, (cx + pad + dx) * S, (cy + pad + dy) * S); g.rotate(rot * Math.PI / 180);
    g.fillStyle = cs.color; g.globalAlpha = +(s.dataset.o || s.style.opacity || 1);
    g.fillText(s.textContent!, 0, 0);
    // 收一点笔画边：SVG 墨滤镜的位移与斑驳会让字显得细一些，这里用 destination-out 描边把边缘吃掉一线
    g.globalCompositeOperation = 'destination-out'; g.globalAlpha = .6; g.lineWidth = fs * (o.thin ?? .04); g.lineJoin = 'round'; g.strokeText(s.textContent!, 0, 0);
    g.restore();
    rows.push([(oy + pad) * S, (oy + pad + (horiz ? bh : bh - ls)) * S]);
  }
  // 斑驳与干笔：从字里抠掉一些（随机偏移，各列不同）
  const r = rng(o.seed || 1), m = mottle();
  g.save(); g.globalCompositeOperation = 'destination-out'; const pat = g.createPattern(m, 'repeat')!;
  g.translate(-r() * 512, -r() * 512); g.scale(S / 1.5, S / 1.5); g.fillStyle = pat; g.fillRect(0, 0, CW * 4, CH * 4); g.restore();
  // 墨晕：用阴影做（Safari 不支持 ctx.filter，但支持 shadowBlur）
  const full = cv(CW, CH), f = ctx2(full);
  f.shadowColor = `rgba(20,12,6,${o.bleed ?? .16})`; f.shadowBlur = 1.6 * S; f.drawImage(glyph, 0, 0);
  const c = cv(CW, CH); c.className = 'pm-ink';
  Object.assign(c.style, { position: 'absolute', left: -pad + 'px', top: -pad + 'px', width: (CW / S) + 'px', height: (CH / S) + 'px', pointerEvents: 'none', writingMode: 'horizontal-tb' });
  const x = ctx2(c);
  if (!o.hidden) x.drawImage(full, 0, 0);
  col.appendChild(c); col.classList.add('pm-burnt');
  // 逐字区域：竖向按相邻字的分界切开，横向取整列
  const cut = rows.map(([a, b], i) => [i ? (rows[i - 1][1] + a) / 2 : 0, i < rows.length - 1 ? (b + rows[i + 1][0]) / 2 : CH] as [number, number]);
  const cur = new Float32Array(rows.length).fill(o.hidden ? 0 : 1);
  return { canvas: c, n: rows.length, setChar(i, a) {
    if (i < 0 || i >= cut.length || Math.abs(cur[i] - a) < .004) return; cur[i] = a;
    const [y0, y1] = cut[i], h = Math.max(1, Math.round(y1) - Math.floor(y0)), y = Math.floor(y0);
    x.clearRect(0, y, CW, h); if (a <= 0) return;
    // 写字：自上而下渐显
    const wipe = Math.min(1, a * 1.5), hh = Math.max(1, Math.round(h * wipe));
    x.globalAlpha = Math.min(1, a * 1.2); x.drawImage(full, 0, y, CW, hh, 0, y, CW, hh); x.globalAlpha = 1;
  } };
}
/** canvas 不像 DOM 那样逐字回退：字库里有码位却是空字形时（如隶书缺“蒹葭”），换下一个字体 */
const FONT_DY: Record<string, number> = {};
(window as any).__fontDy = FONT_DY;
const fontDy = (font: string) => { const m = /Poem\w+/.exec(font); return m ? FONT_DY[m[0]] ?? 0 : 0; };
const FAM = new Map<string, string>();
let PROBE: CanvasRenderingContext2D | null = null;
const probe = () => PROBE ??= cv(40, 40).getContext('2d', { willReadFrequently: true })!;
function glyphFamily(ch: string, list: string) {
  const key = ch + '|' + list; let f = FAM.get(key); if (f) return f;
  const fams = list.split(',').map(x => x.trim()).filter(Boolean), x = probe();
  f = list;
  for (let i = 0; i < fams.length - 1; i++) {
    x.clearRect(0, 0, 40, 40); x.font = `32px ${fams[i]}`; x.textBaseline = 'middle'; x.fillText(ch, 4, 20);
    const d = x.getImageData(0, 0, 40, 40).data; let n = 0; for (let k = 3; k < d.length; k += 16) n += d[k] > 40 ? 1 : 0;
    if (n > 2) { f = fams.slice(i).join(', '); break; }
  }
  FAM.set(key, f); return f;
}
/** 字体就绪（打包字体按需加载；Safari 里不先 load，canvas 会用后备字体） */
export function fontsReady(fams = ['PoemKai', 'PoemSong', 'PoemXing']) {
  return Promise.all(fams.map(f => document.fonts.load(`20px ${f}`, '诗').catch(() => null))).then(() => document.fonts.ready);
}
