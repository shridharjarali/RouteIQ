/**
 * Cycling and Pedestrian overlay layers backed by real OSM data.
 *
 * Data source: /path-infra.geojson
 *   - Pulled from Overpass Turbo on 2026-05-14 for Bengaluru administrative boundary
 *   - Contains: dedicated cycleways (highway=cycleway), cycle lanes on roads (cycleway=*),
 *     sidewalks (footway=sidewalk), and road-adjacent footways (sidewalk=*)
 *   - License: ODbL (OpenStreetMap)
 *
 * Architecture:
 *   - One shared GeoJSON source "path-infra" pointing to /path-infra.geojson
 *   - Two filtered line layers on top:
 *       "routeiq-cycling"    → highway=cycleway OR has cycleway tag
 *       "routeiq-pedestrian" → footway=sidewalk OR has sidewalk tag OR highway=footway
 *   - Source + layers are re-added after every style switch (mapLoaded resets to false then true)
 */

import type mapboxgl from "mapbox-gl";

export type MapStyleMode = "streets" | "dark" | "satellite" | "satellite-streets";

const SOURCE_ID = "path-infra";
const CYCLING_LAYER_ID = "routeiq-cycling";
const PEDESTRIAN_LAYER_ID = "routeiq-pedestrian";
const GEOJSON_URL = "/path-infra.geojson";

function ensureSource(map: mapboxgl.Map): void {
  if (!map.getSource(SOURCE_ID)) {
    map.addSource(SOURCE_ID, {
      type: "geojson",
      data: GEOJSON_URL,
    });
  }
}

function addCyclingLayer(map: mapboxgl.Map): void {
  if (map.getLayer(CYCLING_LAYER_ID)) return;
  ensureSource(map);
  map.addLayer({
    id: CYCLING_LAYER_ID,
    type: "line",
    source: SOURCE_ID,
    filter: [
      "any",
      ["==", ["get", "highway"], "cycleway"],
      ["has", "cycleway"],
    ],
    layout: {
      "line-cap": "round",
      "line-join": "round",
      visibility: "visible",
    },
    paint: {
      "line-color": "#16a34a",
      "line-width": ["interpolate", ["linear"], ["zoom"], 12, 2, 16, 5],
      "line-opacity": 0.9,
    },
  });
}

function addPedestrianLayer(map: mapboxgl.Map): void {
  if (map.getLayer(PEDESTRIAN_LAYER_ID)) return;
  ensureSource(map);
  map.addLayer({
    id: PEDESTRIAN_LAYER_ID,
    type: "line",
    source: SOURCE_ID,
    filter: [
      "any",
      ["==", ["get", "footway"], "sidewalk"],
      ["has", "sidewalk"],
      ["==", ["get", "highway"], "footway"],
    ],
    layout: {
      "line-cap": "round",
      "line-join": "round",
      visibility: "visible",
    },
    paint: {
      "line-color": "#d97706",
      "line-width": ["interpolate", ["linear"], ["zoom"], 12, 1.5, 16, 4],
      "line-opacity": 0.85,
    },
  });
}

/**
 * Apply cycling + pedestrian visibility.
 * Called after mapLoaded=true (which fires after every style switch too),
 * so layers are always re-created fresh on style change.
 */
export function applyPathLayerVisibility(
  map: mapboxgl.Map,
  _style: MapStyleMode,
  opts: { cycling: boolean; pedestrian: boolean }
): void {
  try {
    if (opts.cycling) {
      addCyclingLayer(map);
      if (map.getLayer(CYCLING_LAYER_ID)) {
        map.setLayoutProperty(CYCLING_LAYER_ID, "visibility", "visible");
      }
    } else {
      if (map.getLayer(CYCLING_LAYER_ID)) {
        map.setLayoutProperty(CYCLING_LAYER_ID, "visibility", "none");
      }
    }
  } catch {
    // style transition race — will retry on next mapLoaded
  }

  try {
    if (opts.pedestrian) {
      addPedestrianLayer(map);
      if (map.getLayer(PEDESTRIAN_LAYER_ID)) {
        map.setLayoutProperty(PEDESTRIAN_LAYER_ID, "visibility", "visible");
      }
    } else {
      if (map.getLayer(PEDESTRIAN_LAYER_ID)) {
        map.setLayoutProperty(PEDESTRIAN_LAYER_ID, "visibility", "none");
      }
    }
  } catch {
    // style transition race — will retry on next mapLoaded
  }
}
