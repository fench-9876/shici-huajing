/* 作品星空的绘制（three.js，自写着色器）
 * - 每篇作品一个顶点，全部在一个 Points 里；投影（面北仰望的穹顶）在顶点着色器中完成。
 * - 银河的光雾不是贴图：是同一批顶点以低分辨率、加法累积画进一张半浮点的画布，再模糊、色调映射叠回去。
 *   拉远时暗星只以光雾与细小的光点出现，推近时逐一分辨出来。
 * - 「事」的星云：只取筛中的作品，以大而淡的光斑画进同一张光雾画布。
 */
import * as THREE from 'three';
import type { Stars } from './data';
import { portrait } from '../ui/portrait';

export interface View { cx: number; vy: number; z: number; W: number; H: number; dpr: number; hy: number; bend: number }
export const HY = 0.885;           // 地平线在屏幕高度上的位置（比例）
const bendOf = (v: View, z = v.z) => v.bend / Math.pow(z, 0.85);
export const kOf = (v: View) => v.H * v.hy * v.z;
/** 竖屏用 2d²/(1+d²) 过渡，同样的弧高在屏边只有抛物线一半的斜率。
 * 题名、连线、点选和缩放共用这里的高度，与下方顶点着色器一致。 */
export function arcOffset(v: View, sx: number, z = v.z) {
  const d = (sx - v.W / 2) / (v.W / 2);
  const rise = bendOf(v, z) * d * d * v.H;
  return portrait(v.W, v.H) ? rise * 2 / (1 + d * d) : rise;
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

const COMMON = /* glsl */`
uniform vec2 uRes; uniform float uRingB, uRelB, uDpr, uCx, uVy, uK, uBend, uZ, uThr, uTime, uFilter, uDim, uHy;
uniform bool uPortrait;
vec2 proj(vec2 p) {
  float sx = uRes.x * .5 + (p.x - uCx) * uK; float d = (sx - uRes.x * .5) / (uRes.x * .5);
  float rise = uBend * d * d * uRes.y;
  if (uPortrait) rise = rise * 2. / (1. + d * d);
  return vec2(sx, uRes.y * uHy - (p.y - uVy) * uK + rise);
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 tint(float genre, float h) {
  vec3 c = genre < .5 ? vec3(1., .962, .905) : genre < 1.5 ? vec3(1., .835, .66) : vec3(.78, .86, 1.);
  // 真实星色的细小差异：少数偏蓝、少数偏黄
  c *= mix(vec3(.86, .92, 1.08), vec3(1.07, .98, .86), h);
  return c;
}
`;

const STAR_VS = /* glsl */`
precision highp float;
in vec2 position; in float aB; in float aM; in float aFl;
${COMMON}
out vec3 vCol; out float vA; out float vKind; out float vCore; out float vTw;
void main() {
  vec2 s = proj(position);
  float h = hash(position * 917.);
  float b = aB, genre = mod(aM, 4.), fl = aFl;
  float zs = 1. + .26 * log2(uZ);
  // 能否单独看见：亮度高于阈值者清楚，低者只作细小的光点
  float lum = smoothstep(uThr - .07, uThr + .06, b);
  float core = mix(1.05, 1.2 + 4.6 * pow(b, 2.4), lum) * zs;
  float a = mix(.16 + .6 * b, 1., lum);
  // 闪烁：只亮星有，很轻
  float tw = 1. + .13 * lum * sin(uTime * (1.3 + 2.1 * h) + h * 40.) * sin(uTime * (.7 + h) + h * 13.);
  float kind = 0.;
  if (uFilter > .5) {
    // 本身：明显更亮（不只是一个圈）；最亮的一百多颗再加细圈
    if ((fl > .5 && fl < 1.5 && b >= uRingB) || (fl > 2.5 && fl < 3.5)) { kind = 1.; a = 1.; core = max(core, 2.5 * zs) * 1.15; }
    // 其余本身：按经典程度分级——比被压暗的天空亮，但远不如名篇，像一片柔和的星野
    else if (fl > .5 && fl < 1.5) { float g = max(smoothstep(.16, .62, b), lum); kind = 5.; a = .26 + .74 * g; core = max(core, (1. + .95 * g) * zs) * 1.12; }
    // 相关：银色四芒，明显地一明一暗
    else if (fl > 1.5 && fl < 2.5) { kind = 2.; a = 1.; core = max(core, (b >= uRelB ? 2.7 : 2.1) * zs); tw = .1 + .9 * (.5 + .5 * sin(uTime * 1.5 + h * 30.)); }
    else if (fl > 3.5) { kind = 4.; a = .5; }
    else { a *= .36; }
  }
  a *= uDim;
  float spr = kind == 1. ? max(core * 3.2, 15.) : kind == 2. ? max(core * 4.4, 34.) : kind == 4. ? 15. : kind == 5. ? max(core * 3.2, 7.) : core * 3.2;
  if (a < .004 || s.x < -40. || s.x > uRes.x + 40. || s.y < -40. || s.y > uRes.y + 40.) { gl_Position = vec4(3., 3., 3., 1.); gl_PointSize = 0.; return; }
  gl_Position = vec4(s.x / uRes.x * 2. - 1., 1. - s.y / uRes.y * 2., 0., 1.);
  gl_PointSize = spr * uDpr;
  vCol = tint(genre, h); vA = a * tw; vKind = kind; vCore = core / spr; vTw = tw;
}`;
const STAR_FS = /* glsl */`
precision highp float;
in vec3 vCol; in float vA; in float vKind; in float vCore; in float vTw;
out vec4 frag;
void main() {
  vec2 uv = gl_PointCoord - .5; float d = length(uv) * 2.;   // 0 中心 → 1 边
  float r = d / vCore;                                       // 以核半径为 1
  float core = exp(-r * r * 2.2);
  float halo = .2 * exp(-r * 1.6) * (1. - d);
  float v = core + halo;
  vec3 col = vCol;
  if (vKind == 1.) {          // 本身：稳定发亮，一圈细光
    float ring = smoothstep(.09, 0., abs(d - .72)) * .62;
    v = core * 1.15 + halo + ring; col = mix(vCol, vec3(1., .9, .7), .35);
  } else if (vKind == 2.) {   // 相关：缓慢闪烁，四芒
    float cr = exp(-abs(uv.x) * 70.) * exp(-abs(uv.y) * 5.) + exp(-abs(uv.y) * 70.) * exp(-abs(uv.x) * 5.);
    v = core * 1.4 + halo * 1.3 + cr * 1.7 * (1. - d); col = mix(vCol, vec3(.78, .86, 1.), .7);
  } else if (vKind == 5.) {   // 筛中但不在最亮的几百颗里：只是暖一点、亮一点
    v = core * 1.35 + halo * 1.1; col = mix(vCol, vec3(1., .88, .66), .4);
  } else if (vKind == 4.) {   // 拿出来之后，天上留一个空圈
    v = smoothstep(.07, 0., abs(d - .7)) * .55 * step(.5, fract(atan(uv.y, uv.x) * 2.546));
  }
  frag = vec4(col * v * vA, 1.);
}`;

const HAZE_VS = /* glsl */`
precision highp float;
in vec2 position; in float aB; in float aM; in float aFl;
${COMMON}
uniform float uScale; uniform float uNebula; uniform float uPad;
out vec3 vCol; out float vE;
void main() {
  vec2 s = proj(position) * uScale;  vec2 R = uRes * uScale;
  s.x += uPad; R.x += 2. * uPad;
  float h = hash(position * 917.), genre = mod(aM, 4.);
  float size, e;
  if (uNebula > .5) {
    if (aFl < .5 || aFl > 1.5) { gl_Position = vec4(3., 3., 3., 1.); gl_PointSize = 0.; return; }
    size = 90. * uScale * (.8 + .5 * h) * clamp(pow(uZ, .6), 1., 4.); e = .5;
    // 星云：粉紫与淡蓝相间
    vCol = mix(vec3(.85, .48, .82), vec3(.45, .52, .95), h * h);
  } else {
    size = 2.6; e = .17 * (.45 + .9 * aB) * (.0625 / (uScale * uScale)) * pow(uZ, 1.25);
    vCol = tint(genre, h) * mix(vec3(.8, .9, 1.12), vec3(1.14, .95, .8), clamp(.5 + .38 * sin(position.x * 2.3 + 1.1) + .3 * sin(position.y * 7. + position.x * 4.1), 0., 1.));
  }
  if (s.x < -size || s.x > R.x + size || s.y < -size || s.y > R.y + size) { gl_Position = vec4(3., 3., 3., 1.); gl_PointSize = 0.; return; }
  gl_Position = vec4(s.x / R.x * 2. - 1., 1. - s.y / R.y * 2., 0., 1.);
  gl_PointSize = size; vE = e;
}`;
const HAZE_FS = /* glsl */`
precision highp float;
in vec3 vCol; in float vE; out vec4 frag;
void main() { float d = length(gl_PointCoord - .5) * 2.; float g = exp(-d * d * 3.); frag = vec4(vCol * g * vE, 1.); }`;

const QUAD_VS = /* glsl */`
precision highp float; in vec2 position; out vec2 vUv;
void main() { vUv = position * .5 + .5; gl_Position = vec4(position, 0., 1.); }`;
const BLUR_FS = /* glsl */`
precision highp float; in vec2 vUv; uniform sampler2D uTex; uniform vec2 uDir; out vec4 frag;
void main() {
  vec3 c = texture(uTex, vUv).rgb * .227;
  c += (texture(uTex, vUv + uDir * 1.384).rgb + texture(uTex, vUv - uDir * 1.384).rgb) * .316;
  c += (texture(uTex, vUv + uDir * 3.230).rgb + texture(uTex, vUv - uDir * 3.230).rgb) * .070;
  frag = vec4(c, 1.);
}`;
const SKY_FS = /* glsl */`
precision highp float; in vec2 vUv; out vec4 frag;
uniform sampler2D uHaze, uFine; uniform float uGain, uDim, uTime; uniform vec2 uRes, uCrop;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  float y = 1. - vUv.y;               // 0 顶 → 1 底
  // 夜空底色：顶部近黑的深蓝，近地平线稍亮，带一点气辉
  vec3 top = vec3(.010, .014, .026), mid = vec3(.020, .029, .046), low = vec3(.045, .058, .074);
  vec3 c = mix(top, mid, smoothstep(.0, .62, y));
  c = mix(c, low, smoothstep(.55, .9, y));
  c += vec3(.010, .016, .013) * smoothstep(.7, .9, y) * (1. - smoothstep(.9, 1., y));
  // 光雾：两种尺度叠加，色调映射以免密处发白
  vec2 inset = (1. - 2. * vUv.x) * uCrop;
  vec3 h = texture(uHaze, vUv + vec2(inset.x, 0.)).rgb * .75 + texture(uFine, vUv + vec2(inset.y, 0.)).rgb * .55;
  vec3 m = 1. - exp(-h * uGain);
  c += m * vec3(.62, .66, .74) * uDim;
  // 极细的颗粒，免得渐变出现色阶
  c += (hash(vUv * uRes + fract(uTime)) - .5) / 255.;
  frag = vec4(c, 1.);
}`;

export class SkyRenderer {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene(); cam = new THREE.Camera();
  geo: THREE.BufferGeometry; starMat: THREE.RawShaderMaterial; hazeMat: THREE.RawShaderMaterial; nebMat: THREE.RawShaderMaterial;
  points: THREE.Points; hazePts: THREE.Points; nebPts: THREE.Points; hazeScene = new THREE.Scene(); nebScene = new THREE.Scene();
  rtA!: THREE.WebGLRenderTarget; rtB!: THREE.WebGLRenderTarget; rtF!: THREE.WebGLRenderTarget; rtF2!: THREE.WebGLRenderTarget;
  blurMat: THREE.RawShaderMaterial; blurScene = new THREE.Scene(); skyMat: THREE.RawShaderMaterial;
  flags: Uint8Array; flAttr: THREE.BufferAttribute;
  U: Record<string, THREE.IUniform>;
  hazeDirty = true; nebula = false; scale = 1 / 4;
  private hazePad = { value: 0 };
  private finePad = 0;
  private crop = new THREE.Vector2();
  constructor(public canvas: HTMLCanvasElement, st: Stars) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.renderer.autoClear = false;
    const n = st.n, pos = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { pos[i * 2] = st.x[i]; pos[i * 2 + 1] = st.y[i]; }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(pos, 2));
    this.geo.setAttribute('aB', new THREE.BufferAttribute(st.b, 1, true));
    this.geo.setAttribute('aM', new THREE.BufferAttribute(st.meta, 1, false));
    this.flags = new Uint8Array(n); this.flAttr = new THREE.BufferAttribute(this.flags, 1, false); this.flAttr.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('aFl', this.flAttr);
    this.U = { uRingB: { value: 0 }, uRelB: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uDpr: { value: 1 }, uCx: { value: 0 }, uVy: { value: 0 }, uK: { value: 1 }, uBend: { value: 0 }, uPortrait: { value: false }, uZ: { value: 1 }, uThr: { value: .5 }, uTime: { value: 0 }, uFilter: { value: 0 }, uDim: { value: 1 }, uHy: { value: HY } };
    const add = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, depthTest: false, depthWrite: false, transparent: true, glslVersion: THREE.GLSL3 } as const;
    this.starMat = new THREE.RawShaderMaterial({ vertexShader: STAR_VS, fragmentShader: STAR_FS, uniforms: this.U, ...add });
    this.hazeMat = new THREE.RawShaderMaterial({ vertexShader: HAZE_VS, fragmentShader: HAZE_FS, uniforms: { ...this.U, uScale: { value: this.scale }, uNebula: { value: 0 }, uPad: { value: 0 } }, ...add });
    this.nebMat = new THREE.RawShaderMaterial({ vertexShader: HAZE_VS, fragmentShader: HAZE_FS, uniforms: { ...this.U, uScale: { value: this.scale }, uNebula: { value: 1 }, uPad: this.hazePad }, ...add });
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
    this.points = new THREE.Points(this.geo, this.starMat); this.points.frustumCulled = false;
    this.hazePts = new THREE.Points(this.geo, this.hazeMat); this.hazePts.frustumCulled = false; this.hazeScene.add(this.hazePts);
    this.nebPts = new THREE.Points(this.geo, this.nebMat); this.nebPts.frustumCulled = false; this.nebScene.add(this.nebPts);
    const quad = new THREE.BufferGeometry(); quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 3, -1, -1, 3]), 2)); quad.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
    this.blurMat = new THREE.RawShaderMaterial({ vertexShader: QUAD_VS, fragmentShader: BLUR_FS, uniforms: { uTex: { value: null }, uDir: { value: new THREE.Vector2() } }, depthTest: false, depthWrite: false, glslVersion: THREE.GLSL3 });
    const bq = new THREE.Mesh(quad, this.blurMat); bq.frustumCulled = false; this.blurScene.add(bq);
    this.skyMat = new THREE.RawShaderMaterial({ vertexShader: QUAD_VS, fragmentShader: SKY_FS, uniforms: { uHaze: { value: null }, uFine: { value: null }, uGain: { value: 1.6 }, uDim: { value: 1 }, uTime: { value: 0 }, uRes: this.U.uRes, uCrop: { value: this.crop } }, depthTest: false, depthWrite: false, glslVersion: THREE.GLSL3 });
    const sq = new THREE.Mesh(quad, this.skyMat); sq.frustumCulled = false; sq.renderOrder = 0; this.scene.add(sq);
    this.points.renderOrder = 1; this.scene.add(this.points);
  }
  private makeRT(w: number, h: number) {
    return new THREE.WebGLRenderTarget(Math.max(2, w), Math.max(2, h), { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
  }
  resize(W: number, H: number, dpr: number) {
    const phone = portrait(W, H);
    this.U.uPortrait.value = phone;
    this.renderer.setPixelRatio(dpr); this.renderer.setSize(W, H, false);
    [this.rtA, this.rtB, this.rtF, this.rtF2].forEach(r => r?.dispose());
    // 先在屏外多画出横向卷积所需的光雾，模糊后只取中间。否则屏边像素会被拉成色带。
    // 粗、细两层的采样半径分别为 3.23 × (1.6 + 3.2 + 5) 和 3.23 × 1.2。
    this.hazePad.value = phone ? 32 : 0;
    this.finePad = phone ? 4 : 0;
    const w = Math.round(W * this.scale) + this.hazePad.value * 2, h = Math.round(H * this.scale);
    const fw = Math.round(W / 2) + this.finePad * 2;
    this.crop.set(this.hazePad.value / w, this.finePad / fw);
    this.rtA = this.makeRT(w, h); this.rtB = this.makeRT(w, h);
    this.rtF = this.makeRT(fw, Math.round(H / 2)); this.rtF2 = this.makeRT(fw, Math.round(H / 2));
    this.hazeDirty = true;
  }
  setView(v: View, thr: number) {
    const U = this.U;
    (U.uRes.value as THREE.Vector2).set(v.W, v.H); U.uDpr.value = v.dpr; U.uCx.value = v.cx; U.uVy.value = v.vy; U.uK.value = kOf(v); U.uHy.value = v.hy; U.uBend.value = bendOf(v); U.uZ.value = v.z; U.uThr.value = thr;
  }
  flagsChanged() { this.flAttr.needsUpdate = true; this.hazeDirty = true; }
  private blur(src: THREE.WebGLRenderTarget, tmp: THREE.WebGLRenderTarget, px: number) {
    const r = this.renderer, m = this.blurMat;
    m.uniforms.uTex.value = src.texture; (m.uniforms.uDir.value as THREE.Vector2).set(px / src.width, 0); r.setRenderTarget(tmp); r.render(this.blurScene, this.cam);
    m.uniforms.uTex.value = tmp.texture; (m.uniforms.uDir.value as THREE.Vector2).set(0, px / src.height); r.setRenderTarget(src); r.render(this.blurScene, this.cam);
  }
  render(time: number) {
    const r = this.renderer;
    this.U.uTime.value = time; this.skyMat.uniforms.uTime.value = time; this.skyMat.uniforms.uDim.value = this.U.uDim.value;
    if (this.hazeDirty) {
      this.hazeDirty = false;
      // 粗：1/4 分辨率，大范围的光雾（与星云）
      this.hazeMat.uniforms.uScale.value = this.scale; this.nebMat.uniforms.uScale.value = this.scale;
      this.hazeMat.uniforms.uPad.value = this.hazePad.value;
      r.setRenderTarget(this.rtA); r.setClearColor(0x000000, 1); r.clear();
      r.render(this.hazeScene, this.cam);
      if (this.nebula) r.render(this.nebScene, this.cam);
      this.blur(this.rtA, this.rtB, 1.6); this.blur(this.rtA, this.rtB, 3.2); this.blur(this.rtA, this.rtB, 5);
      // 细：1/2 分辨率，近处的颗粒感
      this.hazeMat.uniforms.uScale.value = .5;
      this.hazeMat.uniforms.uPad.value = this.finePad;
      r.setRenderTarget(this.rtF); r.clear(); r.render(this.hazeScene, this.cam);
      this.blur(this.rtF, this.rtF2, 1.2);
      this.hazeMat.uniforms.uScale.value = this.scale;
    }
    this.skyMat.uniforms.uHaze.value = this.rtA.texture; this.skyMat.uniforms.uFine.value = this.rtF.texture;
    r.setRenderTarget(null); r.setClearColor(0x05070a, 1); r.clear();
    r.render(this.scene, this.cam);
  }
}
