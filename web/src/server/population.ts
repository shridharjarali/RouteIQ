import "server-only";
import fs from "fs";
import path from "path";
import { supabase } from "./supabase";

export type PopulationRow = {
  latitude: number;
  longitude: number;
  population: number;
  area: number;
};

// Compute a simple average of all coordinates to find the center
function getFallbackPopulationData(): PopulationRow[] {
  try {
    const filePath = path.join(process.cwd(), "public", "Neighbourhoods - 4326.geojson");
    if (!fs.existsSync(filePath)) {
      console.warn("Fallback GeoJSON not found at", filePath);
      return [];
    }
    const raw = fs.readFileSync(filePath, "utf-8");
    const geojson = JSON.parse(raw);
    const rows: PopulationRow[] = [];

    for (const feature of geojson.features) {
      if (!feature.geometry || !feature.properties) continue;

      let sumLat = 0;
      let sumLng = 0;
      let count = 0;
      
      const processCoords = (coords: any[]) => {
        if (typeof coords[0] === "number") {
          sumLng += coords[0];
          sumLat += coords[1];
          count++;
        } else {
          for (const c of coords) processCoords(c);
        }
      };
      
      processCoords(feature.geometry.coordinates);

      if (count > 0) {
        rows.push({
          latitude: sumLat / count,
          longitude: sumLng / count,
          population: feature.properties.Population || 0,
          area: feature.properties.Area || 0,
        });
      }
    }
    return rows;
  } catch (err) {
    console.error("Error reading fallback population data", err);
    return [];
  }
}

/**
 * Fetch population data from the Supabase `pop_data` table.
 * Returns coordinates (as [lng, lat]), population count, and area (km²)
 * for each census block.
 * Falls back to public/Neighbourhoods - 4326.geojson if Supabase fails or is empty.
 */
export async function fetchPopulationData(): Promise<PopulationRow[]> {
  const PAGE_SIZE = 1000;
  const rows: PopulationRow[] = [];
  let offset = 0;
  let done = false;

  try {
    while (!done) {
      const { data, error } = await supabase
        .from("pop_data")
        .select("latitude, longitude, population, area")
        .range(offset, offset + PAGE_SIZE - 1);

      if (error) {
        throw new Error(`Failed to fetch population data: ${error.message}`);
      }

      if (!data || data.length === 0) {
        done = true;
      } else {
        rows.push(...(data as PopulationRow[]));
        if (data.length < PAGE_SIZE) {
          done = true;
        } else {
          offset += PAGE_SIZE;
        }
      }
    }
    
    if (rows.length === 0) {
      console.warn("Supabase pop_data table is empty, using fallback");
      return getFallbackPopulationData();
    }

    return rows;
  } catch (err) {
    console.warn("Supabase fetch failed, using fallback:", err);
    return getFallbackPopulationData();
  }
}
