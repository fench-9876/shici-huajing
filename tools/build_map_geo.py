"""诗词地图底图数据：把 Natural Earth 投影到地图的世界坐标（与概念图 09 的 nat 画框同一投影，缩放 1 即 09 的像素）。
nat：50m，全国；jn / gz：10m，江南与关中（放大后在对应范围内替换 nat）。
用法：python3 -I tools/build_map_geo.py /path/to/geo src/map/geo.json"""
import json, math, sys
geo, out = sys.argv[1], sys.argv[2]

LON0, LAT1 = 88.5, 41.8
K = math.cos(math.radians((20.2 + 41.8) / 2))
SX = 1600 / ((130.0 - 88.5) * K)
def P(lon, lat): return ((lon - LON0) * K * SX, (LAT1 - lat) * SX)

def load(n): return json.load(open(f"{geo}/{n}.geojson"))["features"]
def rings(g):
    t, c = g["type"], g["coordinates"]
    if t == "LineString": return [c]
    if t == "MultiLineString": return c
    if t == "Polygon": return c
    if t == "MultiPolygon": return [r for p in c for r in p]
    return []

def clip_poly(pts, box):
    x0, x1, y0, y1 = box
    def clip(pts, inside, inter):
        out = []
        for i in range(len(pts)):
            a, b = pts[i - 1], pts[i]
            ia, ib = inside(a), inside(b)
            if ib:
                if not ia: out.append(inter(a, b))
                out.append(b)
            elif ia: out.append(inter(a, b))
        return out
    def ix(xc):
        return lambda a, b: (xc, a[1] + (b[1] - a[1]) * (xc - a[0]) / (b[0] - a[0]))
    def iy(yc):
        return lambda a, b: (a[0] + (b[0] - a[0]) * (yc - a[1]) / (b[1] - a[1]), yc)
    pts = clip(pts, lambda p: p[0] >= x0, ix(x0))
    if pts: pts = clip(pts, lambda p: p[0] <= x1, ix(x1))
    if pts: pts = clip(pts, lambda p: p[1] >= y0, iy(y0))
    if pts: pts = clip(pts, lambda p: p[1] <= y1, iy(y1))
    return pts

def clip_line(pts, box):
    x0, x1, y0, y1 = box
    ins = lambda p: x0 <= p[0] <= x1 and y0 <= p[1] <= y1
    outl, cur, prev = [], [], None
    for p in pts:
        if ins(p):
            if not cur and prev is not None: cur.append(prev)
            cur.append(p)
        elif cur:
            cur.append(p); outl.append(cur); cur = []
        prev = p
    if cur: outl.append(cur)
    return [l for l in outl if len(l) >= 2]

def simplify(pts, tol, closed):
    out, last = [], None
    for p in pts:
        if last and abs(p[0] - last[0]) + abs(p[1] - last[1]) < tol: continue
        out.append(p); last = p
    return out

def enc(pts, dp): return [round(v, dp) for p in pts for v in p]

def layer(box_ll, land_src, lake_src, riv_src, tol, dp, major_rank, river_names, minor_rank):
    lo0, lo1, la0, la1 = box_ll
    (x0, y1), (x1, y0) = P(lo0, la0), P(lo1, la1)
    box = (x0, x1, y0, y1)
    res = {"box": [round(x0, 2), round(y0, 2), round(x1, 2), round(y1, 2)], "land": [], "lakes": [], "major": [], "minor": []}
    for f in load(land_src):
        for r in rings(f["geometry"]):
            pts = clip_poly([P(*q) for q in r], box)
            pts = simplify(pts, tol, True)
            if len(pts) >= 3: res["land"].append(enc(pts, dp))
    for f in load(lake_src):
        for r in rings(f["geometry"]):
            pts = clip_poly([P(*q) for q in r], box)
            pts = simplify(pts, tol, True)
            if len(pts) >= 3: res["lakes"].append(enc(pts, dp))
    for f in load(riv_src):
        pr = f["properties"]; nm = pr.get("name"); sr = pr.get("scalerank") or 9
        kind = "major" if sr <= major_rank else ("minor" if (nm in river_names or sr <= minor_rank) else None)
        if not kind: continue
        for r in rings(f["geometry"]):
            for l in clip_line([P(*q) for q in r], box):
                l = simplify(l, tol, False)
                if len(l) >= 2: res[kind].append(enc(l, dp))
    return res

RIVERS = {"Chang Jiang","Yangtze","Jinsha","Huang","Han","Gan","Xiang","Huai","Jialing","Wei","Yuan","Qu","Wu","Fen","Min","Xi","Fuchun","Luo","Ba","Qian","Zhang","Jing","Ying"}
data = {
  "proj": {"lon0": LON0, "lat1": LAT1, "k": K, "sx": SX},
  "nat": layer((84.0, 135.0, 15.0, 47.0), "ne_50m_land", "ne_50m_lakes", "ne_50m_rivers_lake_centerlines", .25, 2, 3, RIVERS, 7),
  "gz": layer((105.2, 114.0, 32.1, 36.6), "ne_10m_land", "ne_10m_lakes", "ne_10m_rivers_lake_centerlines", .03, 3, 3, RIVERS, 9),
  "jn": layer((116.2, 123.0, 29.4, 33.2), "ne_10m_land", "ne_10m_lakes", "ne_10m_rivers_lake_centerlines", .03, 3, 3, RIVERS, 9),
}
json.dump(data, open(out, "w"), separators=(",", ":"))
print({k: {kk: (len(vv), sum(len(x) for x in vv)) for kk, vv in v.items() if isinstance(vv, list) and kk != "box"} for k, v in data.items() if k != "proj"})
