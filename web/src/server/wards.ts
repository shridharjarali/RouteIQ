import "server-only";

import wkx from "wkx";
import { supabase } from "./supabase";

type WardRow = {
  Ward_No: number | string | null;
  Ward_Name: string | null;
  Zone: string | null;
  Population: number | string | null;
  Area: number | string | null;
  Road_length: number | string | null;
  geom: string | GeoJSON.Geometry | null;
};

async function fetchAllPages<T>(table: string, select: string): Promise<T[]> {
  const PAGE_SIZE = 1000;
  const rows: T[] = [];
  let offset = 0;
  while (true) {
    const { data, error } = await supabase
      .from(table)
      .select(select)
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) throw new Error(`Failed to fetch ${table}: ${error.message}`);
    if (!data || data.length === 0) break;
    rows.push(...(data as T[]));
    if (data.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }
  return rows;
}

function toNumber(value: number | string | null): number | null {
  if (value === null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function parseGeometry(raw: WardRow["geom"]): GeoJSON.Geometry | null {
  if (!raw) return null;

  if (typeof raw === "object") {
    const maybe = raw as { type?: unknown; coordinates?: unknown };
    if (typeof maybe.type === "string" && Array.isArray(maybe.coordinates)) {
      return {
        type: maybe.type as GeoJSON.Geometry["type"],
        coordinates: maybe.coordinates as GeoJSON.Position[] | GeoJSON.Position[][] | GeoJSON.Position[][][],
      } as GeoJSON.Geometry;
    }
    return null;
  }

  const trimmed = raw.trim();

  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as { type?: unknown; coordinates?: unknown };
      if (parsed && typeof parsed.type === "string" && Array.isArray(parsed.coordinates)) {
        return {
          type: parsed.type as GeoJSON.Geometry["type"],
          coordinates: parsed.coordinates as GeoJSON.Position[] | GeoJSON.Position[][] | GeoJSON.Position[][][],
        } as GeoJSON.Geometry;
      }
    } catch {
      return null;
    }
  }

  // Hex-encoded WKB from PostGIS exports (starts with 01/00)
  if (/^(00|01)[0-9A-Fa-f]+$/.test(trimmed)) {
    try {
      const g = wkx.Geometry.parse(Buffer.from(trimmed, "hex")).toGeoJSON();
      return g as GeoJSON.Geometry;
    } catch {
      return null;
    }
  }

  return null;
}

export async function fetchWardsGeoJSON(): Promise<GeoJSON.FeatureCollection> {
  let rows: WardRow[] = [];
  try {
    rows = await fetchAllPages<WardRow>(
      "bbmp_ward",
      "Ward_No, Ward_Name, Zone, Population, Area, Road_length, geom",
    );
  } catch {
    rows = await fetchAllPages<WardRow>(
      "bbmp_wards",
      "Ward_No, Ward_Name, Zone, Population, Area, Road_length, geom",
    );
  }

  const features: GeoJSON.Feature[] = rows
    .map((r, idx) => {
      const geometry = parseGeometry(r.geom);
      if (!geometry) return null;

      const wardNo = toNumber(r.Ward_No);
      const wardCode = wardNo !== null ? String(wardNo) : `ward-${idx + 1}`;
      const wardName = r.Ward_Name ?? wardCode;

      return {
        type: "Feature",
        properties: {
          Ward_No: wardNo,
          Ward_Name: wardName,
          Zone: r.Zone,
          Population: toNumber(r.Population),
          Area: toNumber(r.Area),
          Road_length: toNumber(r.Road_length),
          // Compatibility keys expected by existing neighbourhood UI flow.
          AREA_SHORT_CODE: wardCode,
          AREA_NAME: wardName,
        },
        geometry,
      } as GeoJSON.Feature;
    })
    .filter((f): f is GeoJSON.Feature => f !== null);

  return { type: "FeatureCollection", features };
}
