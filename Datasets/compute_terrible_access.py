#!/usr/bin/env python3
"""Generate station buffer polygons with terrible-access scores.

Inputs:
  - Datasets/blrCycleSidewalks.geojson (OSM roads/paths + tags)
  - Datasets/final_datasets/spatial/existing_metro_stations.geojson
  - Datasets/final_datasets/spatial/population_density_grid.geojson

Output:
  - web/public/terrible_access_buffers.geojson
"""

from __future__ import annotations

import json
import math
import re
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Tuple

from shapely.geometry import shape, Point
from shapely.ops import transform
from shapely.strtree import STRtree
from pyproj import Transformer

REPO_ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = REPO_ROOT / "Datasets"

STATIONS_PATH = DATA_DIR / "final_datasets" / "spatial" / "existing_metro_stations.geojson"
ROADS_PATH = DATA_DIR / "blrCycleSidewalks.geojson"
POP_PATH = DATA_DIR / "final_datasets" / "spatial" / "population_density_grid.geojson"
WEB_PUBLIC_DIR = REPO_ROOT / "web" / "public"
PUBLIC_DIR = REPO_ROOT / "public"
OUTPUT_DIR = WEB_PUBLIC_DIR if WEB_PUBLIC_DIR.exists() else PUBLIC_DIR
OUTPUT_PATH = OUTPUT_DIR / "terrible_access_buffers.geojson"

RADIUS_M = 800
POP_BOOST = 0.2

ROAD_BASE = {
    "motorway": 30,
    "trunk": 30,
    "primary": 24,
    "secondary": 18,
    "tertiary": 12,
    "residential": 6,
    "unclassified": 6,
    "service": 6,
}

WALK_LOW_RISK = {"footway", "path", "pedestrian", "cycleway", "living_street", "steps"}

NEG_SURFACES = {"dirt", "gravel", "ground", "unpaved", "earth", "mud", "sand"}
POS_SURFACES = {"asphalt", "concrete", "paving_stones", "sett", "cobblestone"}

_SPEED_RE = re.compile(r"(\d+(?:\.\d+)?)")


def _as_lower(value: object) -> str:
    if value is None:
        return ""
    return str(value).strip().lower()


def _parse_int(value: object) -> Optional[int]:
    text = _as_lower(value)
    if not text:
        return None
    match = _SPEED_RE.search(text)
    if not match:
        return None
    try:
        return int(float(match.group(1)))
    except ValueError:
        return None


def _cycleway_status(props: Dict[str, object]) -> str:
    values = []
    for key in ("cycleway", "cycleway:both", "cycleway:left", "cycleway:right"):
        val = _as_lower(props.get(key))
        if val:
            values.append(val)

    if not values:
        return "unknown"

    if any(v in {"track", "separate", "protected"} for v in values):
        return "good"
    if any(v in {"lane", "shared_lane", "share_busway", "opposite_lane", "opposite_track"} for v in values):
        return "partial"
    if any(v in {"no", "none"} for v in values):
        return "none"
    return "partial"


def _sidewalk_status(props: Dict[str, object]) -> str:
    val = _as_lower(props.get("sidewalk"))
    if not val:
        return "unknown"
    if val in {"both", "separate", "yes"}:
        return "good"
    if val in {"left", "right"}:
        return "partial"
    if val in {"no", "none"}:
        return "none"
    return "unknown"


def score_road(props: Dict[str, object]) -> Optional[float]:
    highway = _as_lower(props.get("highway"))
    if not highway:
        return None

    base = ROAD_BASE.get(highway, 6)
    if highway in WALK_LOW_RISK:
        base = 0

    score = float(base)

    is_road = highway not in WALK_LOW_RISK

    if is_road:
        sidewalk = _sidewalk_status(props)
        if sidewalk == "none":
            score += 25
        elif sidewalk == "partial":
            score += 10
        elif sidewalk == "unknown":
            score += 12

        cycle = _cycleway_status(props)
        if cycle == "none":
            score += 15
        elif cycle == "partial":
            score += 8
        elif cycle == "unknown":
            score += 8

        maxspeed = _parse_int(props.get("maxspeed"))
        if maxspeed is None:
            score += 4
        elif maxspeed >= 50:
            score += 12
        elif maxspeed >= 31:
            score += 8

        lanes = _parse_int(props.get("lanes"))
        if lanes is None:
            score += 2
        elif lanes >= 4:
            score += 8
        elif lanes >= 2:
            score += 4

    lit = _as_lower(props.get("lit"))
    if lit == "no":
        score += 6
    elif not lit:
        score += 2

    surface = _as_lower(props.get("surface"))
    if surface:
        if surface in NEG_SURFACES:
            score += 4
    else:
        score += 2

    return max(0.0, min(100.0, score))


def load_geojson(path: Path) -> dict:
    with path.open("r", encoding="utf-8") as f:
        return json.load(f)


def build_road_index(
    roads_fc: dict,
    to_m: Transformer,
) -> Tuple[List[object], List[float], STRtree, Dict[int, int]]:
    geoms: List[object] = []
    scores: List[float] = []

    for feature in roads_fc.get("features", []):
        props = feature.get("properties") or {}
        geom = feature.get("geometry")
        if not geom:
            continue

        s = score_road(props)
        if s is None:
            continue

        shp = shape(geom)
        if shp.is_empty:
            continue

        if shp.geom_type not in {"LineString", "MultiLineString"}:
            continue

        projected = transform(to_m.transform, shp)
        if projected.is_empty:
            continue

        geoms.append(projected)
        scores.append(float(s))

    tree = STRtree(geoms)
    idx_map = {id(g): i for i, g in enumerate(geoms)}
    return geoms, scores, tree, idx_map


def build_population_index(
    pop_fc: dict,
    to_m: Transformer,
) -> Tuple[List[object], List[float], STRtree, Dict[int, int]]:
    geoms: List[object] = []
    values: List[float] = []

    for feature in pop_fc.get("features", []):
        props = feature.get("properties") or {}
        geom = feature.get("geometry")
        if not geom:
            continue

        pop = props.get("population")
        if pop is None:
            continue

        shp = shape(geom)
        if shp.is_empty:
            continue

        projected = transform(to_m.transform, shp)
        if projected.is_empty:
            continue

        geoms.append(projected)
        values.append(float(pop))

    tree = STRtree(geoms)
    idx_map = {id(g): i for i, g in enumerate(geoms)}
    return geoms, values, tree, idx_map


def _tree_indices(results: Iterable[object], idx_map: Dict[int, int]) -> List[int]:
    items = list(results)
    if not items:
        return []
    first = items[0]
    if hasattr(first, "geom_type"):
        return [idx_map[id(g)] for g in items if id(g) in idx_map]
    return [int(i) for i in items]


def population_inside_buffer(
    buffer_geom,
    pop_tree: STRtree,
    pop_geoms: List[object],
    pop_values: List[float],
    pop_idx_map: Dict[int, int],
) -> float:
    total = 0.0
    for idx in _tree_indices(pop_tree.query(buffer_geom), pop_idx_map):
        poly = pop_geoms[idx]
        inter = buffer_geom.intersection(poly)
        if inter.is_empty:
            continue
        poly_area = poly.area
        if poly_area <= 0:
            continue
        ratio = min(1.0, inter.area / poly_area)
        total += pop_values[idx] * ratio
    return total


def road_score_inside_buffer(
    buffer_geom,
    road_tree: STRtree,
    road_geoms: List[object],
    road_scores: List[float],
    road_idx_map: Dict[int, int],
) -> Tuple[float, float, int]:
    weighted = 0.0
    total_len = 0.0
    count = 0

    for idx in _tree_indices(road_tree.query(buffer_geom), road_idx_map):
        line = road_geoms[idx]
        inter = buffer_geom.intersection(line)
        if inter.is_empty:
            continue
        length = inter.length
        if length <= 0:
            continue
        score = road_scores[idx]
        weighted += score * length
        total_len += length
        count += 1

    if total_len == 0:
        return 0.0, 0.0, 0

    return weighted / total_len, total_len, count


def main() -> None:
    stations_fc = load_geojson(STATIONS_PATH)
    roads_fc = load_geojson(ROADS_PATH)
    pop_fc = load_geojson(POP_PATH)

    to_m = Transformer.from_crs("EPSG:4326", "EPSG:32643", always_xy=True)
    to_ll = Transformer.from_crs("EPSG:32643", "EPSG:4326", always_xy=True)

    road_geoms, road_scores, road_tree, road_idx_map = build_road_index(roads_fc, to_m)
    pop_geoms, pop_values, pop_tree, pop_idx_map = build_population_index(pop_fc, to_m)

    print(f"Loaded {len(road_geoms)} road segments and {len(pop_geoms)} population polygons")

    stations_out = []
    pop_totals: List[float] = []

    for feature in stations_fc.get("features", []):
        props = feature.get("properties") or {}
        geom = feature.get("geometry")
        if not geom:
            continue

        station_id = str(props.get("station_id") or "")
        station_name = str(props.get("station_name") or props.get("name") or "")

        point = shape(geom)
        if point.is_empty:
            continue

        point_m = transform(to_m.transform, point)
        buffer_geom = point_m.buffer(RADIUS_M)

        base_score, total_len_m, seg_count = road_score_inside_buffer(
            buffer_geom, road_tree, road_geoms, road_scores, road_idx_map
        )
        pop_total = population_inside_buffer(
            buffer_geom, pop_tree, pop_geoms, pop_values, pop_idx_map
        )

        pop_totals.append(pop_total)

        buffer_ll = transform(to_ll.transform, buffer_geom)
        stations_out.append(
            {
                "type": "Feature",
                "properties": {
                    "station_id": station_id,
                    "station_name": station_name,
                    "base_score": round(base_score, 2),
                    "population": round(pop_total, 2),
                    "segment_count": int(seg_count),
                    "total_length_km": round(total_len_m / 1000.0, 3),
                },
                "geometry": buffer_ll.__geo_interface__,
            }
        )

    if pop_totals:
        min_pop = min(pop_totals)
        max_pop = max(pop_totals)
    else:
        min_pop = 0.0
        max_pop = 0.0

    for feature in stations_out:
        pop_val = feature["properties"]["population"]
        if max_pop > min_pop:
            norm = (pop_val - min_pop) / (max_pop - min_pop)
        else:
            norm = 0.0
        base = feature["properties"]["base_score"]
        boosted = min(100.0, base * (1.0 + POP_BOOST * norm))
        feature["properties"]["population_norm"] = round(norm, 3)
        feature["properties"]["boosted_score"] = round(boosted, 2)

    out_fc = {
        "type": "FeatureCollection",
        "name": "terrible_access_buffers",
        "features": stations_out,
    }

    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with OUTPUT_PATH.open("w", encoding="utf-8") as f:
        json.dump(out_fc, f, ensure_ascii=True, indent=2)

    print(f"Wrote {len(stations_out)} buffers to {OUTPUT_PATH}")


if __name__ == "__main__":
    main()
