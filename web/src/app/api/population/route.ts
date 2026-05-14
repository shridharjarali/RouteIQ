import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
import { fetchPopulationData } from "~/server/population";

export async function GET() {
  try {
    const data = await fetchPopulationData();
    return NextResponse.json(data);
  } catch (error) {
    console.warn("Population API unavailable, returning empty dataset:", error);
    return NextResponse.json([]);
  }
}
