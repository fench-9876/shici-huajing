/* 地平线：远山与树影（静止的前景，不随天空转动）。只在尺寸变化时重画。 */
const rng = (s: number) => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

function ridge(W: number, seed: number, oct: [number, number][]) {
  const r = rng(seed), ph = oct.map(() => r() * 6.283);
  return (x: number) => { let v = 0; oct.forEach(([f, a], k) => { v += a * Math.sin(x / W * f * 6.283 + ph[k]) + a * .5 * Math.sin(x / W * f * 13.1 + ph[k] * 2.3); }); return v; };
}

/** 地面顶边（CSS px）：两侧高、中间低，像站在一处缓谷里 */
export function groundTop(W: number, H: number) {
  const n = ridge(W, 7, [[1.3, .010], [3.1, .006], [7.7, .003], [19, .0012]]);
  return (x: number) => { const u = (x - W / 2) / (W / 2); return H * (.935 - .105 * Math.pow(Math.abs(u), 1.7) * (u < 0 ? 1.02 : 1.08) + n(x)); };
}

export function drawHorizon(cv: HTMLCanvasElement, W: number, H: number, dpr: number, safeBottom?: number) {
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const c = cv.getContext('2d')!; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
  // 窄屏的山影以屏宽为尺度，底边单独铺到安全区，不让高屏把山谷拉成深凹。
  const phone = safeBottom != null;
  const height = phone ? Math.min(242, W * .56) : H;
  const offset = phone ? H - height - safeBottom - 5 : 0;
  const near = groundTop(W, height);
  const far = ridge(W, 31, [[2.2, .012], [5.3, .006], [12, .0025]]);
  const farTop = (x: number) => { const u = (x - W / 2) / (W / 2); return offset + height * (.905 - .07 * Math.pow(Math.abs(u), 2) + far(x)); };
  // 地平线上的一层气辉
  const glow = c.createLinearGradient(0, offset + height * .78, 0, offset + height * .93);
  glow.addColorStop(0, 'rgba(70,90,110,0)'); glow.addColorStop(.75, 'rgba(70,92,112,.10)'); glow.addColorStop(1, 'rgba(90,110,125,.16)');
  c.fillStyle = glow; c.fillRect(0, offset + height * .78, W, height * .17);
  // 远山：淡、带一点雾
  c.beginPath(); c.moveTo(0, H);
  for (let x = 0; x <= W; x += 3) c.lineTo(x, farTop(x));
  c.lineTo(W, H); c.closePath();
  const gf = c.createLinearGradient(0, offset + height * .8, 0, H); gf.addColorStop(0, '#111925'); gf.addColorStop(1, '#0a0f16');
  c.fillStyle = gf; c.fill();
  // 近处的山脊与树线
  const r = rng(101);
  const pts: [number, number][] = [];
  for (let x = -4; x <= W + 4; x += 2) {
    let y = offset + near(x);
    // 树线：一段段起伏的小凸
    const u = x / W; const wood = (u < .2 || (u > .33 && u < .42) || u > .78) ? 1 : 0;
    if (wood) y -= Math.max(0, Math.sin(x * .9) * 1.6 + Math.sin(x * .37 + 1) * 1.8 + r() * 2.2);
    pts.push([x, y]);
  }
  c.beginPath(); c.moveTo(-4, H); pts.forEach(([x, y]) => c.lineTo(x, y)); c.lineTo(W + 4, H); c.closePath();
  const gn = c.createLinearGradient(0, H * .82, 0, H); gn.addColorStop(0, '#070a0f'); gn.addColorStop(1, '#040609');
  c.fillStyle = gn; c.fill();
  // 几株孤松
  const tree = (x: number, h: number) => {
    const y = offset + near(x) + 1; c.fillStyle = '#05070b'; c.beginPath();
    const tiers = 5; for (let k = 0; k < tiers; k++) { const t0 = y - h * (k / tiers) * .9, w = h * .28 * (1 - k / tiers) + 1.5; c.moveTo(x - w, t0); c.lineTo(x, t0 - h * .32); c.lineTo(x + w, t0); }
    c.fill(); c.fillRect(x - .6, y - h * .2, 1.2, h * .2);
  };
  [[.118, 22], [.124, 15], [.76, 19], [.772, 26], [.786, 14], [.95, 21]].forEach(([u, h]) => tree(W * u, h * (phone ? .48 : H / 900)));
}
