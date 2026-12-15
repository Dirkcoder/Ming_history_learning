#!/usr/bin/env python3
"""Generate 6 museum-grade thematic SVG maps on a real world-map base (Natural Earth 50m)
and update data/maps.json with exact projected percentage coordinates.
"""

from __future__ import annotations

import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MAPS_DIR = ROOT / "Historical_Materials" / "04_maps"
MAPS_JSON = ROOT / "data" / "maps.json"
LAND_GEO = Path("/tmp/ne_50m_land.geojson")
RIVERS_GEO = Path("/tmp/ne_50m_rivers.geojson")

W, H = 1000.0, 620.0

# Exact historical coordinates (lon, lat) for all places in the 6 thematic maps
COORDS: dict[str, tuple[float, float]] = {
    "应天": (118.79, 32.06),
    "南京": (118.79, 32.06),
    "大都": (116.41, 39.90),
    "北京": (116.41, 39.90),
    "京师": (116.41, 39.90),
    "开平": (116.18, 42.36),
    "西安": (108.94, 34.26),
    "陕西": (108.94, 34.26),
    "云南": (102.83, 24.88),
    "宣府": (115.06, 40.61),
    "塞北": (107.20, 47.40),
    "辽东": (123.17, 41.27),
    "蓟州": (117.41, 40.05),
    "大同": (113.30, 40.08),
    "太原": (112.55, 37.87),
    "山西": (112.55, 37.87),
    "榆林": (109.73, 38.29),
    "宁夏": (106.23, 38.49),
    "固原": (106.24, 36.01),
    "甘肃": (100.45, 38.93),
    "山东": (117.00, 36.65),
    "河南": (114.31, 34.80),
    "四川": (104.07, 30.67),
    "成都": (104.07, 30.67),
    "湖广": (114.30, 30.55),
    "江西": (115.86, 28.68),
    "浙江": (120.15, 30.27),
    "福建": (119.30, 26.08),
    "福州": (119.30, 26.08),
    "广东": (113.26, 23.13),
    "广州": (113.26, 23.13),
    "广西": (110.29, 25.27),
    "贵州": (106.63, 26.65),
    "苏松": (120.88, 31.18),
    "宁波": (121.55, 29.87),
    "台州": (121.42, 28.66),
    "沈阳": (123.43, 41.80),
    "宁远": (120.73, 40.62),
    "松山": (121.12, 41.06),
    "山海关": (119.75, 40.00),
    "陕北": (109.49, 36.59),
    "潼关": (110.25, 34.55),
}

# Viewport bounds (lon_min, lon_max, lat_min, lat_max) & thematic overlays
MAP_SPECS = {
    "map-hongwu-border": {
        "bounds": (88.0, 138.0, 18.0, 50.0),
        "title": "明初疆域与北元对峙",
        "legend": [
            ("line", "#9e2f28", "北伐与平滇进军方向"),
            ("dashed", "#5d5348", "北元塞外退守方向"),
        ],
        "routes": [
            ("应天", "大都", "#9e2f28", False, True),
            ("大都", "开平", "#5d5348", True, True),
            ("应天", "云南", "#9e2f28", False, True),
        ],
        "region_labels": [
            (105.0, 45.8, "北元（漠北草原）"),
            (127.0, 37.5, "朝鲜"),
            (134.5, 35.0, "日本"),
            (124.5, 28.0, "东海"),
            (116.0, 19.6, "南海"),
        ],
    },
    "map-yongle-capital": {
        "bounds": (92.0, 138.0, 21.0, 52.0),
        "title": "永乐迁都与北征",
        "legend": [
            ("line", "#a8874f", "迁都与运河联系"),
            ("line", "#9e2f28", "成祖北征出塞方向"),
        ],
        "routes": [
            ("南京", "北京", "#a8874f", False, True),
            ("北京", "宣府", "#9e2f28", False, True),
            ("宣府", "塞北", "#9e2f28", True, True),
        ],
        "region_labels": [
            (108.5, 49.0, "漠北"),
            (127.2, 37.5, "朝鲜"),
            (134.5, 35.2, "日本"),
            (124.5, 29.0, "东海"),
        ],
    },
    "map-jiubian": {
        "bounds": (95.0, 130.0, 31.0, 47.0),
        "title": "九边与蒙古",
        "legend": [
            ("line", "#9e2f28", "明代九边防线"),
            ("dashed", "#5d5348", "蒙古诸部活动方向"),
        ],
        "polylines": [
            (["甘肃", "宁夏", "榆林", "大同", "宣府", "蓟州", "辽东"], "#9e2f28", False),
            (["宁夏", "固原"], "#a8874f", True),
            (["大同", "太原"], "#a8874f", True),
        ],
        "region_labels": [
            (108.0, 43.8, "漠南蒙古"),
            (107.8, 40.4, "河套"),
            (120.5, 38.6, "渤海"),
            (127.0, 38.5, "朝鲜"),
        ],
    },
    "map-liangjing": {
        "bounds": (96.0, 132.0, 19.0, 44.0),
        "title": "两京十三布政使司",
        "legend": [
            ("line", "#a8874f", "京杭大运河与两京联系"),
        ],
        "routes": [
            ("南京", "京师", "#a8874f", True, False),
        ],
        "region_labels": [
            (127.0, 37.0, "朝鲜"),
            (124.5, 29.0, "东海"),
            (116.5, 20.5, "南海"),
        ],
    },
    "map-wokou": {
        "bounds": (106.0, 136.0, 19.0, 36.0),
        "title": "嘉靖倭寇与东南海防",
        "legend": [
            ("line", "#4f6a5a", "东南海防重镇连线"),
            ("dashed", "#9e2f28", "海上倭寇侵扰方向"),
        ],
        "polylines": [
            (["苏松", "宁波", "台州", "福州", "广州"], "#4f6a5a", False),
        ],
        "sea_arrows": [
            ((130.2, 32.8), (121.8, 31.1), "#9e2f28"),
            ((129.6, 31.8), (122.2, 29.7), "#9e2f28"),
            ((127.5, 27.6), (120.2, 26.2), "#9e2f28"),
        ],
        "region_labels": [
            (131.0, 32.8, "日本九州"),
            (127.8, 26.4, "琉球"),
            (125.0, 29.2, "东海"),
            (117.0, 20.6, "南海"),
        ],
    },
    "map-late-ming": {
        "bounds": (98.0, 131.0, 26.0, 46.0),
        "title": "万历末至崇祯的辽东与农民军",
        "legend": [
            ("dashed", "#9e2f28", "后金 / 清军南下辽东线"),
            ("line", "#211c17", "明末农民军进军方向"),
        ],
        "routes": [
            ("沈阳", "松山", "#9e2f28", True, True),
            ("松山", "宁远", "#9e2f28", True, True),
            ("宁远", "山海关", "#9e2f28", True, True),
            ("山海关", "北京", "#9e2f28", True, True),
            ("陕北", "潼关", "#211c17", False, True),
            ("潼关", "北京", "#211c17", False, True),
            ("陕北", "成都", "#211c17", False, True),
        ],
        "region_labels": [
            (126.5, 43.8, "女真 / 后金"),
            (127.2, 38.0, "朝鲜"),
            (120.5, 38.6, "渤海"),
        ],
    },
}


def simplify_dp(pts: list[tuple[float, float]], eps: float) -> list[tuple[float, float]]:
    if len(pts) <= 2:
        return pts
    # Iterative Douglas-Peucker
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        s, e = stack.pop()
        x1, y1 = pts[s]
        x2, y2 = pts[e]
        dx, dy = x2 - x1, y2 - y1
        denom = math.hypot(dx, dy)
        max_d = -1.0
        idx = s
        for i in range(s + 1, e):
            x0, y0 = pts[i]
            d = abs(dy * x0 - dx * y0 + x2 * y1 - y2 * x1) / denom if denom > 1e-9 else math.hypot(x0 - x1, y0 - y1)
            if d > max_d:
                max_d = d
                idx = i
        if max_d > eps and idx != s:
            keep[idx] = True
            stack.append((s, idx))
            stack.append((idx, e))
    return [pts[i] for i, k in enumerate(keep) if k]


def project(lon: float, lat: float, bounds: tuple[float, float, float, float]) -> tuple[float, float]:
    lon0, lon1, lat0, lat1 = bounds
    x = (lon - lon0) / (lon1 - lon0) * W
    y = (lat1 - lat) / (lat1 - lat0) * H
    return x, y


def geom_to_paths(geojson: dict, bounds: tuple[float, float, float, float], is_polygon: bool, eps: float) -> list[str]:
    lon0, lon1, lat0, lat1 = bounds
    pad = 4.0
    paths = []

    def in_bbox(coords: list) -> bool:
        xs = [c[0] for c in coords]
        ys = [c[1] for c in coords]
        return not (max(xs) < lon0 - pad or min(xs) > lon1 + pad or max(ys) < lat0 - pad or min(ys) > lat1 + pad)

    def ring_to_d(ring: list, close: bool) -> str:
        pts = [(c[0], c[1]) for c in ring]
        simp = simplify_dp(pts, eps)
        if len(simp) < 2:
            return ""
        proj = [project(lon, lat, bounds) for lon, lat in simp]
        segs = [f"M{proj[0][0]:.1f},{proj[0][1]:.1f}"] + [f"L{x:.1f},{y:.1f}" for x, y in proj[1:]]
        return "".join(segs) + ("Z" if close else "")

    for feat in geojson["features"]:
        g = feat.get("geometry") or {}
        gt = g.get("type")
        coords = g.get("coordinates") or []
        if is_polygon:
            polys = [coords] if gt == "Polygon" else (coords if gt == "MultiPolygon" else [])
            for poly in polys:
                if not poly or not in_bbox(poly[0]):
                    continue
                d_parts = [ring_to_d(ring, True) for ring in poly]
                d = " ".join(p for p in d_parts if p)
                if d:
                    paths.append(d)
        else:
            lines = [coords] if gt == "LineString" else (coords if gt == "MultiLineString" else [])
            for line in lines:
                if not line or not in_bbox(line):
                    continue
                d = ring_to_d(line, False)
                if d:
                    paths.append(d)
    return paths


def build_mini_world_inset(land_geo: dict, bounds: tuple[float, float, float, float]) -> str:
    # Tiny world map inset (bottom-left corner) showing the East Asia viewport on the globe
    iw, ih = 154.0, 78.0
    ox, oy = 16.0, H - ih - 16.0
    world_bounds = (-180.0, 180.0, -60.0, 82.0)

    def wproj(lon: float, lat: float) -> tuple[float, float]:
        x = ox + (lon + 180.0) / 360.0 * iw
        y = oy + (82.0 - lat) / 142.0 * ih
        return x, y

    mini_paths = []
    for feat in land_geo["features"]:
        g = feat.get("geometry") or {}
        gt = g.get("type")
        coords = g.get("coordinates") or []
        polys = [coords] if gt == "Polygon" else (coords if gt == "MultiPolygon" else [])
        for poly in polys:
            if not poly or len(poly[0]) < 8:
                continue
            simp = simplify_dp([(c[0], c[1]) for c in poly[0]], 3.2)
            if len(simp) < 3:
                continue
            pts = [wproj(lon, lat) for lon, lat in simp]
            d = f"M{pts[0][0]:.1f},{pts[0][1]:.1f}" + "".join(f"L{x:.1f},{y:.1f}" for x, y in pts[1:]) + "Z"
            mini_paths.append(d)

    lon0, lon1, lat0, lat1 = bounds
    bx0, by0 = wproj(lon0, lat1)
    bx1, by1 = wproj(lon1, lat0)

    return f"""
  <g aria-hidden="true">
    <rect x="{ox - 4}" y="{oy - 14}" width="{iw + 8}" height="{ih + 18}" rx="2" fill="#f3ebd9" fill-opacity="0.92" stroke="#8b7d6b" stroke-width="0.9"/>
    <text x="{ox}" y="{oy - 4}" font-family="'Noto Sans SC',sans-serif" font-size="8.5" fill="#5d5348" letter-spacing="1">世界方位示意</text>
    <rect x="{ox}" y="{oy}" width="{iw}" height="{ih}" fill="#d8e0db" stroke="#a89f8f" stroke-width="0.6"/>
    <path d="{' '.join(mini_paths)}" fill="#e6d7ba" stroke="#9b8d79" stroke-width="0.4"/>
    <rect x="{bx0:.1f}" y="{by0:.1f}" width="{(bx1 - bx0):.1f}" height="{(by1 - by0):.1f}" fill="rgba(158,47,40,0.22)" stroke="#9e2f28" stroke-width="1.2"/>
  </g>"""


def build_svg(map_id: str, spec: dict, land_geo: dict, rivers_geo: dict) -> str:
    bounds = spec["bounds"]
    lon0, lon1, lat0, lat1 = bounds
    land_paths = geom_to_paths(land_geo, bounds, is_polygon=True, eps=0.09)
    river_paths = geom_to_paths(rivers_geo, bounds, is_polygon=False, eps=0.08)

    # Graticule lines
    grat_lines = []
    grat_labels = []
    step = 10 if (lon1 - lon0) >= 36 else 5
    lon_start = math.ceil(lon0 / step) * step
    lon = lon_start
    while lon <= lon1:
        x, _ = project(lon, lat0, bounds)
        grat_lines.append(f'<line x1="{x:.1f}" y1="0" x2="{x:.1f}" y2="{H:.0f}"/>')
        grat_labels.append(f'<text x="{x + 3:.1f}" y="13">{int(lon)}°E</text>')
        lon += step
    lat_start = math.ceil(lat0 / step) * step
    lat = lat_start
    while lat <= lat1:
        _, y = project(lon0, lat, bounds)
        grat_lines.append(f'<line x1="0" y1="{y:.1f}" x2="{W:.0f}" y2="{y:.1f}"/>')
        grat_labels.append(f'<text x="6" y="{y - 3:.1f}">{int(lat)}°N</text>')
        lat += step

    # Thematic overlays
    overlays = []
    for p1_name, p2_name, color, dashed, arrow in spec.get("routes", []):
        x1, y1 = project(*COORDS[p1_name], bounds)
        x2, y2 = project(*COORDS[p2_name], bounds)
        mx, my = (x1 + x2) / 2, (y1 + y2) / 2
        dx, dy = x2 - x1, y2 - y1
        cpx, cpy = mx - dy * 0.12, my + dx * 0.12
        dash_attr = ' stroke-dasharray="7 5"' if dashed else ""
        marker_attr = f' marker-end="url(#arr-{color.lstrip("#")})"' if arrow else ""
        overlays.append(
            f'<path d="M{x1:.1f},{y1:.1f} Q{cpx:.1f},{cpy:.1f} {x2:.1f},{y2:.1f}" '
            f'fill="none" stroke="{color}" stroke-width="2.4" stroke-opacity="0.82"{dash_attr}{marker_attr}/>'
        )

    for names, color, dashed in spec.get("polylines", []):
        pts = [project(*COORDS[n], bounds) for n in names]
        d = f"M{pts[0][0]:.1f},{pts[0][1]:.1f}" + "".join(f" L{x:.1f},{y:.1f}" for x, y in pts[1:])
        dash_attr = ' stroke-dasharray="6 4"' if dashed else ""
        overlays.append(
            f'<path d="{d}" fill="none" stroke="{color}" stroke-width="2.6" stroke-opacity="0.82" stroke-linejoin="round"{dash_attr}/>'
        )

    for (lon_a, lat_a), (lon_b, lat_b), color in spec.get("sea_arrows", []):
        x1, y1 = project(lon_a, lat_a, bounds)
        x2, y2 = project(lon_b, lat_b, bounds)
        mx, my = (x1 + x2) / 2, (y1 + y2) / 2 - 18
        overlays.append(
            f'<path d="M{x1:.1f},{y1:.1f} Q{mx:.1f},{my:.1f} {x2:.1f},{y2:.1f}" '
            f'fill="none" stroke="{color}" stroke-width="2" stroke-dasharray="6 4" stroke-opacity="0.85" '
            f'marker-end="url(#arr-{color.lstrip("#")})"/>'
        )

    # Subtle geographic region labels
    reg_labels = []
    for rlon, rlat, text in spec.get("region_labels", []):
        rx, ry = project(rlon, rlat, bounds)
        reg_labels.append(
            f'<text x="{rx:.1f}" y="{ry:.1f}" text-anchor="middle" font-family="\'Noto Serif SC\',serif" '
            f'font-size="13" fill="#6f6557" fill-opacity="0.78" letter-spacing="3">{text}</text>'
        )

    # Legend box (bottom-right)
    legend_items = spec.get("legend", [])
    legend_svg = ""
    if legend_items:
        lw = 205
        lh = 22 + len(legend_items) * 20
        lx = W - lw - 16
        ly = H - lh - 16
        rows = []
        for idx, (kind, color, label) in enumerate(legend_items):
            ry = ly + 26 + idx * 20
            dash = ' stroke-dasharray="5 3"' if kind == "dashed" else ""
            rows.append(
                f'<line x1="{lx + 12}" y1="{ry}" x2="{lx + 38}" y2="{ry}" stroke="{color}" stroke-width="2.2"{dash}/>'
                f'<text x="{lx + 46}" y="{ry + 4}" font-family="\'Noto Sans SC\',sans-serif" font-size="11" fill="#463d33">{label}</text>'
            )
        legend_svg = f"""
  <g aria-hidden="true">
    <rect x="{lx}" y="{ly}" width="{lw}" height="{lh}" rx="2" fill="#f3ebd9" fill-opacity="0.93" stroke="#8b7d6b" stroke-width="0.9"/>
    {''.join(rows)}
  </g>"""

    inset_svg = build_mini_world_inset(land_geo, bounds)

    # Arrowhead markers
    colors_used = {"9e2f28", "5d5348", "a8874f", "211c17", "4f6a5a"}
    markers = "".join(
        f'<marker id="arr-{c}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">'
        f'<path d="M0,1 L9,5 L0,9 z" fill="#{c}"/></marker>'
        for c in sorted(colors_used)
    )

    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {int(W)} {int(H)}" width="{int(W)}" height="{int(H)}">
  <defs>
    <clipPath id="map-clip"><rect x="0" y="0" width="{int(W)}" height="{int(H)}"/></clipPath>
    {markers}
  </defs>
  <rect width="{int(W)}" height="{int(H)}" fill="#d8e1dc"/>
  <g clip-path="url(#map-clip)">
    <g stroke="#b8c4bd" stroke-width="0.6" stroke-dasharray="3 3">{''.join(grat_lines)}</g>
    <g fill="#ece0c7" stroke="#8f816d" stroke-width="0.95" stroke-linejoin="round">
      <path d="{' '.join(land_paths)}"/>
    </g>
    <g fill="none" stroke="#99b3b0" stroke-width="1.15" stroke-opacity="0.85" stroke-linecap="round">
      <path d="{' '.join(river_paths)}"/>
    </g>
    <g>{''.join(overlays)}</g>
    <g>{''.join(reg_labels)}</g>
  </g>
  <g font-family="'Noto Sans SC',sans-serif" font-size="9.5" fill="#6b6357" fill-opacity="0.8">{''.join(grat_labels)}</g>
  <g aria-hidden="true">
    <rect x="{int(W) - 52}" y="14" width="36" height="36" rx="2" fill="#f3ebd9" fill-opacity="0.9" stroke="#8b7d6b" stroke-width="0.8"/>
    <path d="M{int(W) - 34},21 L{int(W) - 30},35 L{int(W) - 34},32 L{int(W) - 38},35 Z" fill="#9e2f28"/>
    <text x="{int(W) - 34}" y="45" text-anchor="middle" font-family="'Noto Serif SC',serif" font-size="9" fill="#211c17">北</text>
  </g>
  {inset_svg}
  {legend_svg}
  <rect x="0.5" y="0.5" width="{int(W) - 1}" height="{int(H) - 1}" fill="none" stroke="#8b7d6b" stroke-width="1"/>
</svg>
"""


def main() -> None:
    land_geo = json.loads(LAND_GEO.read_text(encoding="utf-8"))
    rivers_geo = json.loads(RIVERS_GEO.read_text(encoding="utf-8"))
    maps_data = json.loads(MAPS_JSON.read_text(encoding="utf-8"))

    for m in maps_data:
        mid = m["id"]
        if mid not in MAP_SPECS:
            continue
        spec = MAP_SPECS[mid]
        svg_text = build_svg(mid, spec, land_geo, rivers_geo)
        out_path = ROOT / m["image"]
        out_path.write_text(svg_text, encoding="utf-8")
        print(f"Wrote {out_path.name} ({out_path.stat().st_size / 1024:.1f} KB)")

        # Update exact percentage coordinates for each place
        bounds = spec["bounds"]
        for pl in m.get("places", []):
            name = pl["name"]
            if name not in COORDS:
                raise SystemExit(f"Missing geographic coord for {name} in {mid}")
            px, py = project(*COORDS[name], bounds)
            pl["x"] = round(px / W * 100.0, 2)
            pl["y"] = round(py / H * 100.0, 2)

    MAPS_JSON.write_text(json.dumps(maps_data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("Updated data/maps.json with exact projected coordinates.")


if __name__ == "__main__":
    main()
