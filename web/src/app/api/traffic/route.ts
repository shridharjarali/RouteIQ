import { NextResponse } from "next/server";

export const revalidate = 3600;
import { fetchTrafficData } from "~/server/traffic";

export async function GET() {
  try {
    const data = await fetchTrafficData();
    return NextResponse.json(data);
  } catch (error) {
    console.warn("Traffic API unavailable, returning empty dataset:", error);
    return NextResponse.json({ type: "FeatureCollection", features: [] });
  }
}
