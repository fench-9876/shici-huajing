/* 诗词地图 · 世界坐标与底图数据
 * 世界坐标 = 概念图 09 的 nat 画框（88.5–130°E，20.2–41.8°N，宽 1600），缩放 1 即 09 的像素。
 * 数据见 tools/build_map_geo.py（Natural Earth：今日海岸与水系，示意）。
 */
import { CITIES } from './cities';
import GEO from './geo.json';

const PJ = GEO.proj;
export const proj = (lon: number, lat: number): [number, number] => [(lon - PJ.lon0) * PJ.k * PJ.sx, (PJ.lat1 - lat) * PJ.sx];
export const WORLD = { w: 1600, h: (41.8 - 20.2) * PJ.sx };

/* 各城绢图都以 1600 × 900 为画幅，城心随地名独立投影。 */
export const CITY_Z = 140;
export const CITY_FRAME = { w:1600, h:900 };
export const cityCenter = (id:string) => proj(...CITIES[id].center);
export const cityToWorld = (x:number, y:number, id='jinling'): [number,number] => {
  const [cx,cy]=cityCenter(id);
  return [cx+(x-CITY_FRAME.w/2)/CITY_Z,cy+(y-CITY_FRAME.h/2)/CITY_Z];
};

export interface GeoLayer { box: number[]; land: Path2D; lakes: Path2D; major: Path2D; minor: Path2D; landRings: Path2D }
function path(arrs: number[][], close: boolean) {
  const p = new Path2D();
  for (const a of arrs) { p.moveTo(a[0], a[1]); for (let i = 2; i < a.length; i += 2) p.lineTo(a[i], a[i + 1]); if (close) p.closePath(); }
  return p;
}
function layer(L: { box: number[]; land: number[][]; lakes: number[][]; major: number[][]; minor: number[][] }): GeoLayer {
  const land = path(L.land, true);
  return { box: L.box, land, landRings: land, lakes: path(L.lakes, true), major: path(L.major, false), minor: path(L.minor, false) };
}
let cache: { nat: GeoLayer; jn: GeoLayer; gz: GeoLayer } | null = null;
export function geo() { return cache || (cache = { nat: layer(GEO.nat), jn: layer(GEO.jn), gz: layer(GEO.gz) }); }

/* 区域细图的替换范围（10m 数据只在各自框内画） */
const [gx0, gy0, gx1, gy1] = GEO.gz.box;
export const GR = { x0: gx0 + 3, y0: gy0 + 3, x1: gx1 - 3, y1: gy1 - 3 };
const [jx0, jy0, jx1, jy1] = GEO.jn.box;
export const JR = { x0: jx0 + 3, y0: jy0 + 3, x1: jx1 - 3, y1: jy1 - 3 };

/* 山系（经纬度；取自 concepts/mapkit.js） */
export const RANGES: Record<'nat' | 'jn', [number, number][][]> = {
  nat: [
    [[104.5, 34.2], [106.5, 34.0], [108.5, 33.9], [110.5, 33.8], [111.8, 33.6]],
    [[106.5, 32.4], [108.5, 32.0], [110.0, 31.7]],
    [[112.8, 35.2], [113.5, 36.5], [114.0, 38.0], [114.8, 39.6]],
    [[111.0, 36.3], [111.5, 37.8]],
    [[116.3, 40.6], [118.5, 40.4]],
    [[97.0, 39.2], [99.5, 38.4], [101.5, 37.6], [103.0, 37.0]],
    [[92.5, 33.2], [95.5, 33.4], [98.5, 32.2], [100.8, 30.6], [102.2, 29.0]],
    [[110.0, 25.3], [112.0, 25.0], [114.0, 24.8], [115.6, 24.6]],
    [[116.4, 26.4], [117.5, 27.5], [118.3, 28.3]],
    [[114.0, 31.3], [115.5, 31.0], [116.4, 30.8]],
    [[117.9, 30.1], [118.6, 30.2], [119.4, 30.4]],
    [[109.6, 28.8], [110.5, 27.8], [110.8, 26.8]],
    [[117.1, 36.25]], [[116.0, 29.55]], [[112.7, 27.25]], [[103.33, 29.52]], [[110.08, 34.48]],
  ],
  jn: [
    [[117.5, 30.2], [117.8, 30.48], [118.17, 30.13], [118.6, 30.1], [119.0, 30.3], [119.43, 30.35]],
    [[119.25, 31.75], [119.35, 31.6]], [[119.5, 31.2], [119.8, 31.05]], [[120.55, 29.97], [120.8, 30.02]],
    [[118.85, 32.07]], [[118.28, 32.29], [118.2, 32.35]], [[118.73, 30.99]], [[120.1, 31.6]], [[119.47, 32.22]],
  ],
};
