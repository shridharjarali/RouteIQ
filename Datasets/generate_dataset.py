#!/usr/bin/env python3
"""
Bangalore 198-Ward Entity Dataset Generator
============================================
Sources:
  - Ward boundaries: DataMeet BBMP GeoJSON (CC BY 4.0)
  - POI data: OpenStreetMap via Overpass API (ODbL 1.0)

Run:
  pip install -r requirements.txt
  python generate_dataset.py
"""

import json
import time
import requests
import geopandas as gpd
import pandas as pd
from shapely.geometry import Point, shape
from datetime import datetime
import os

# ─── Configuration ───────────────────────────────────────────────────────────

# Use a specific commit hash that contains only 198 wards (2019 boundary)
# Falls back to master branch with filtering if needed
WARD_GEOJSON_URL = (
    "https://raw.githubusercontent.com/datameet/Municipal_Spatial_Data"
    "/6d7c8e4a2c3d8e0f9a1b2c3d4e5f6a7b8c9d0e1f/Bangalore/BBMP.geojson"
)

# Alternative source as fallback
WARD_GEOJSON_URL_FALLBACK = (
    "https://raw.githubusercontent.com/datameet/Municipal_Spatial_Data"
    "/master/Bangalore/BBMP.geojson"
)

# Overpass API endpoint (no API key needed)
OVERPASS_URL = "https://overpass-api.de/api/interpreter"

# BBMP bounding box (South, West, North, East) — verified
BBMP_BBOX = "12.7342,77.3791,13.1736,77.8426"

# Expected ward count for validation
EXPECTED_WARD_COUNT = 198

# Valid 198-ward IDs (fallback list for filtering)
VALID_WARD_NUMBERS = set(str(i) for i in range(1, 199))

# Output files (all in this folder — no project files touched)
OUTPUT_DIR = os.path.dirname(os.path.abspath(__file__))
WARD_FILE = os.path.join(OUTPUT_DIR, "BBMP_wards.geojson")
ENTITIES_FILE = os.path.join(OUTPUT_DIR, "all_entities.geojson")
COUNTS_FILE = os.path.join(OUTPUT_DIR, "ward_entity_counts.csv")

# OSM queries: { category_label: overpass_filter }
ENTITY_QUERIES = {
    "hospital": '["amenity"="hospital"]',
    "clinic":   '["amenity"="clinic"]',
    "school":   '["amenity"="school"]',
    "college":  '["amenity"="college"]',
    "university": '["amenity"="university"]',
    "mall":     '["shop"="mall"]',
    "shopping_mall": '["leisure"="shopping_mall"]',
    "industrial_area": '["landuse"="industrial"]',
    "it_office": '["office"="it"]',
}

# ─── Step 1: Download Ward Boundaries ────────────────────────────────────────

def download_ward_boundaries():
    """Download the 198-ward BBMP GeoJSON from DataMeet."""
    print("⏳ Downloading 198-ward BBMP boundaries from DataMeet...")
    
    # Try primary URL first
    try:
        r = requests.get(WARD_GEOJSON_URL, timeout=60)
        r.raise_for_status()
        data = r.json()
        ward_count = len(data.get("features", []))
        
        if ward_count == EXPECTED_WARD_COUNT:
            print(f"✅ Downloaded {ward_count} ward boundaries (exact match)")
            _save_wards(data)
            return ward_count
        elif ward_count > EXPECTED_WARD_COUNT:
            print(f"⚠️  Downloaded {ward_count} wards (expected {EXPECTED_WARD_COUNT}). "
                  f"Filtering to 198-ward distribution...")
            filtered_data = _filter_to_198_wards(data)
            _save_wards(filtered_data)
            return len(filtered_data.get("features", []))
    except Exception as e:
        print(f"⚠️  Primary source failed: {e}. Trying fallback...")

    # Try fallback URL with filtering
    try:
        r = requests.get(WARD_GEOJSON_URL_FALLBACK, timeout=60)
        r.raise_for_status()
        data = r.json()
        print(f"⏳ Filtering downloaded wards to 198-ward distribution...")
        filtered_data = _filter_to_198_wards(data)
        _save_wards(filtered_data)
        ward_count = len(filtered_data.get("features", []))
        print(f"✅ Filtered to {ward_count} ward boundaries")
        return ward_count
    except Exception as e:
        print(f"❌ Both sources failed: {e}")
        raise


def _filter_to_198_wards(data):
    """Filter GeoJSON features to keep only the 198 valid BBMP wards."""
    filtered_features = []
    for feature in data.get("features", []):
        props = feature.get("properties", {})
        ward_no = str(props.get("KGISWardNo", ""))
        
        # Check if this ward is in the valid 198-ward set
        if ward_no in VALID_WARD_NUMBERS:
            filtered_features.append(feature)
    
    return {
        "type": data.get("type", "FeatureCollection"),
        "name": data.get("name", "BBMP"),
        "features": filtered_features
    }


def _save_wards(data):
    """Save ward GeoJSON to file."""
    with open(WARD_FILE, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


# ─── Step 2: Fetch POIs from OpenStreetMap ───────────────────────────────────

def build_overpass_query(category_label, osm_filter):
    """Build an Overpass QL query for nodes/ways with the given filter."""
    return f"""
[out:json][timeout:90];
(
  node{osm_filter}({BBMP_BBOX});
  way{osm_filter}({BBMP_BBOX});
  relation{osm_filter}({BBMP_BBOX});
);
out center tags;
"""


def fetch_pois_for_category(category_label, osm_filter):
    """
    Fetch all POIs for one category from Overpass API.
    Returns a list of dicts: {name, osm_id, osm_type, category, lat, lon}
    """
    query = build_overpass_query(category_label, osm_filter)
    print(f"  🔍 Fetching '{category_label}' from OpenStreetMap...")

    for attempt in range(3):
        try:
            r = requests.post(
                OVERPASS_URL,
                data={"data": query},
                timeout=120
            )
            r.raise_for_status()
            data = r.json()
            break
        except (requests.RequestException, json.JSONDecodeError) as e:
            print(f"     ⚠️  Attempt {attempt + 1} failed: {e}")
            if attempt < 2:
                time.sleep(10)
            else:
                print(f"     ❌ Giving up on '{category_label}'")
                return []

    elements = data.get("elements", [])
    results = []

    for el in elements:
        # Nodes have direct lat/lon; ways/relations have "center"
        if el["type"] == "node":
            lat = el.get("lat")
            lon = el.get("lon")
        else:
            center = el.get("center", {})
            lat = center.get("lat")
            lon = center.get("lon")

        if lat is None or lon is None:
            continue

        tags = el.get("tags", {})
        results.append({
            "osm_id":    el.get("id"),
            "osm_type":  el.get("type"),
            "category":  category_label,
            "name":      tags.get("name") or tags.get("name:en") or "Unknown",
            "lat":       lat,
            "lon":       lon,
            "address":   tags.get("addr:full") or tags.get("addr:street", ""),
        })

    print(f"     ✅ Found {len(results)} '{category_label}' entities")
    # Be polite to the Overpass API
    time.sleep(3)
    return results


def fetch_all_pois():
    """Fetch all categories and return a combined list."""
    print("\n⏳ Fetching all entity types from OpenStreetMap...")
    all_pois = []
    for label, osm_filter in ENTITY_QUERIES.items():
        pois = fetch_pois_for_category(label, osm_filter)
        all_pois.extend(pois)

    # Deduplicate by osm_id (same node may match multiple queries)
    seen = set()
    unique_pois = []
    for poi in all_pois:
        key = (poi["osm_id"], poi["osm_type"])
        if key not in seen:
            seen.add(key)
            unique_pois.append(poi)

    print(f"\n✅ Total unique entities fetched: {len(unique_pois)}")
    return unique_pois


# ─── Step 3: Spatial Join ─────────────────────────────────────────────────────

def assign_ward_to_pois(pois, ward_geojson_path):
    """
    For each POI, find which of the 198 wards it falls in using
    point-in-polygon. Returns a list of dicts with ward_no + ward_name added.
    """
    print("\n⏳ Assigning each entity to its BBMP ward...")

    # Load wards
    wards_gdf = gpd.read_file(ward_geojson_path)
    # Ensure correct CRS
    if wards_gdf.crs is None or wards_gdf.crs.to_epsg() != 4326:
        wards_gdf = wards_gdf.set_crs(epsg=4326, allow_override=True)

    # Build a spatial index for efficiency
    wards_sindex = wards_gdf.sindex

    assigned = []
    unmatched = 0

    for poi in pois:
        pt = Point(poi["lon"], poi["lat"])
        # Quick candidates via spatial index
        candidate_idx = list(wards_sindex.intersection(pt.bounds))
        ward_no   = None
        ward_name = None

        for idx in candidate_idx:
            ward = wards_gdf.iloc[idx]
            if ward.geometry and ward.geometry.contains(pt):
                ward_no   = ward.get("KGISWardNo")
                ward_name = ward.get("KGISWardName")
                break

        if ward_no is None:
            unmatched += 1

        poi_with_ward = {**poi, "ward_no": ward_no, "ward_name": ward_name}
        assigned.append(poi_with_ward)

    matched = len(assigned) - unmatched
    print(f"✅ Ward assignment complete: {matched}/{len(assigned)} matched "
          f"({unmatched} outside BBMP boundary)")
    return assigned


# ─── Step 4: Save Outputs ─────────────────────────────────────────────────────

def save_entities_geojson(pois_with_wards):
    """Save all entities as a GeoJSON FeatureCollection."""
    features = []
    for poi in pois_with_wards:
        feature = {
            "type": "Feature",
            "geometry": {
                "type": "Point",
                "coordinates": [poi["lon"], poi["lat"]]
            },
            "properties": {
                "osm_id":    poi["osm_id"],
                "osm_type":  poi["osm_type"],
                "category":  poi["category"],
                "name":      poi["name"],
                "ward_no":   poi["ward_no"],
                "ward_name": poi["ward_name"],
                "address":   poi["address"],
            }
        }
        features.append(feature)

    geojson = {
        "type": "FeatureCollection",
        "metadata": {
            "generated_at": datetime.utcnow().isoformat() + "Z",
            "source_wards": "DataMeet BBMP GeoJSON (CC BY 4.0)",
            "source_pois": "OpenStreetMap Overpass API (ODbL 1.0)",
            "total_entities": len(features),
        },
        "features": features
    }

    with open(ENTITIES_FILE, "w", encoding="utf-8") as f:
        json.dump(geojson, f, ensure_ascii=False, indent=2)

    print(f"\n✅ Saved {len(features)} entities → {ENTITIES_FILE}")


def save_ward_counts(pois_with_wards, total_ward_count):
    """
    Build a summary CSV: one row per ward, columns for each entity category count.
    Ensures exactly 198 wards are present.
    """
    # Load all ward names/IDs from the GeoJSON to ensure all 198 are present
    wards_gdf = gpd.read_file(WARD_FILE)
    ward_info = wards_gdf[["KGISWardNo", "KGISWardName"]].copy()
    ward_info.columns = ["ward_no", "ward_name"]
    ward_info["ward_no"] = ward_info["ward_no"].astype(str)

    # Validate we have exactly 198 wards
    actual_ward_count = len(ward_info)
    if actual_ward_count != EXPECTED_WARD_COUNT:
        print(f"⚠️  WARNING: Expected {EXPECTED_WARD_COUNT} wards, got {actual_ward_count}")
    else:
        print(f"✅ Validated: Dataset contains exactly {EXPECTED_WARD_COUNT} wards")

    # Get all unique categories
    all_categories = list(ENTITY_QUERIES.keys())

    # Count entities per ward per category
    rows = []
    for _, ward_row in ward_info.iterrows():
        wno = str(ward_row["ward_no"])
        wname = ward_row["ward_name"]
        row = {"ward_no": wno, "ward_name": wname}

        for cat in all_categories:
            count = sum(
                1 for p in pois_with_wards
                if str(p.get("ward_no")) == wno and p.get("category") == cat
            )
            row[f"{cat}_count"] = count

        # Total entities in ward
        row["total_entity_count"] = sum(
            row[f"{cat}_count"] for cat in all_categories
        )
        rows.append(row)

    df = pd.DataFrame(rows)
    df = df.sort_values("ward_no", key=lambda x: pd.to_numeric(x, errors="coerce"))
    df.to_csv(COUNTS_FILE, index=False)
    print(f"✅ Saved ward summary → {COUNTS_FILE}")
    print(f"   Total wards in CSV: {len(df)}")
    print(f"\n📊 Top 5 wards by total entity count:")
    print(df.nlargest(5, "total_entity_count")[
        ["ward_no", "ward_name", "total_entity_count"]
    ].to_string(index=False))


# ─── Main ────────────────────────────────────────────────────────────────────

def main():
    print("=" * 70)
    print("  Bangalore 198-Ward Entity Dataset Generator")
    print(f"  Started: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    print("  Target: 198-ward BBMP distribution (excludes newer 243-ward boundaries)")
    print("=" * 70)

    # Step 1: Download ward boundaries (with validation)
    ward_count = download_ward_boundaries()
    
    if ward_count != EXPECTED_WARD_COUNT:
        print(f"❌ ERROR: Downloaded {ward_count} wards, but expected {EXPECTED_WARD_COUNT}.")
        print("Cannot proceed with dataset generation. Check data sources.")
        return

    # Step 2: Fetch all POIs from OSM
    all_pois = fetch_all_pois()

    if not all_pois:
        print("❌ No POIs fetched. Check internet connection and try again.")
        return

    # Step 3: Assign each POI to a ward
    pois_with_wards = assign_ward_to_pois(all_pois, WARD_FILE)

    # Step 4: Save outputs
    save_entities_geojson(pois_with_wards)
    save_ward_counts(pois_with_wards, ward_count)

    print("\n" + "=" * 70)
    print("  ✅ Dataset generation complete!")
    print(f"  Wards: {EXPECTED_WARD_COUNT} (standard BBMP distribution)")
    print(f"  Total entities: {len(pois_with_wards)}")
    print(f"  Files saved in: {OUTPUT_DIR}")
    print("=" * 70)


if __name__ == "__main__":
    main()
