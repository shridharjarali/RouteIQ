import { NextResponse } from "next/server";

// BMTC does not currently provide a public GTFS-RT vehicle position feed.
// This endpoint is kept as a placeholder for when BMTC or BMRCL publishes
// a public real-time feed (planned under ITS/NaMa Metro Phase 3 program).

export interface VehiclePosition {
  id: string;
  lat: number;
  lng: number;
  bearing?: number;
  routeId?: string;
  tripId?: string;
  label?: string;
}

export async function GET() {
  // Return empty vehicle list with informational message.
  // When BMTC/BMRCL publish a public GTFS-RT endpoint, replace this with a real fetch.
  return NextResponse.json({
    vehicles: [] as VehiclePosition[],
    updatedAt: Date.now(),
    info: "BMTC real-time vehicle feed not yet publicly available. Placeholder endpoint.",
  });
}
