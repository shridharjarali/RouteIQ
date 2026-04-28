"use client";

import { useMemo } from "react";
import { geomBBox, pointInGeometry } from "./geo";
import type { PopRow } from "~/app/map/geo-utils";

export function NeighbourhoodPanel({
  name,
  geometry,
  wardProperties,
  popRawData,
  onClose,
}: {
  name: string;
  geometry: GeoJSON.Geometry | null;
  wardProperties?: Record<string, unknown> | null;
  popRawData: PopRow[];
  onClose: () => void;
}) {
  const asNumber = (value: unknown): number | null => {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string") {
      const n = Number(value.replace(/,/g, "").trim());
      return Number.isFinite(n) ? n : null;
    }
    return null;
  };

  // ── Compute population from real data
  const totalPop = useMemo(() => {
    if (!geometry) return null;
    const bbox = geomBBox(geometry);

    let totalPop = 0;
    for (const row of popRawData) {
      const { longitude: lng, latitude: lat, population } = row;
      if (lng < bbox[0] || lng > bbox[2] || lat < bbox[1] || lat > bbox[3]) continue;
      if (pointInGeometry([lng, lat], geometry)) totalPop += population;
    }

    return totalPop > 0 ? totalPop : null;
  }, [geometry, popRawData]);

  const wardPopulation = asNumber(wardProperties?.Population ?? wardProperties?.population);
  const wardArea = asNumber(wardProperties?.Area ?? wardProperties?.area);
  const wardRoadLength = asNumber(wardProperties?.Road_length ?? wardProperties?.road_length);
  const wardZone = typeof (wardProperties?.Zone ?? wardProperties?.zone) === "string"
    ? String(wardProperties?.Zone ?? wardProperties?.zone)
    : null;

  const displayPopulation = totalPop ?? wardPopulation;

  return (
    <div className="pointer-events-auto w-64 overflow-hidden rounded-2xl bg-white shadow-sm" style={{ border: "0.93px solid #BEB7B4" }}>
      <div className="relative bg-stone-50 px-4 py-3">
        <h2 className="pr-8 text-lg font-semibold text-stone-800">{name}</h2>
        <button
          onClick={onClose}
          className="absolute top-3 right-3 flex h-7 w-7 items-center justify-center rounded-full bg-white text-stone-500 hover:text-stone-800"
        >
          ✕
        </button>
      </div>

      <div className="px-5 pt-4 pb-5 space-y-4">
        <div className="space-y-2.5">
          {displayPopulation !== null && (
            <div className="flex justify-between text-sm">
              <span className="text-stone-500">Total population</span>
              <span className="font-semibold text-stone-800">{displayPopulation.toLocaleString()}</span>
            </div>
          )}
          {wardArea !== null && (
            <div className="flex justify-between text-sm">
              <span className="text-stone-500">Ward area</span>
              <span className="font-semibold text-stone-800">{wardArea.toLocaleString()} km²</span>
            </div>
          )}
          {wardRoadLength !== null && (
            <div className="flex justify-between text-sm">
              <span className="text-stone-500">Road length</span>
              <span className="font-semibold text-stone-800">{wardRoadLength.toLocaleString()} km</span>
            </div>
          )}
          {wardZone && (
            <div className="flex justify-between text-sm">
              <span className="text-stone-500">Zone</span>
              <span className="font-semibold text-stone-800">{wardZone}</span>
            </div>
          )}
          {displayPopulation === null && wardArea === null && wardRoadLength === null && !wardZone && (
            <p className="text-sm text-stone-400">No data available</p>
          )}
        </div>
      </div>
    </div>
  );
}
