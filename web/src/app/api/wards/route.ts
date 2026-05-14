import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
import { fetchWardsGeoJSON } from "~/server/wards";

export async function GET() {
  try {
    const data = await fetchWardsGeoJSON();
    return NextResponse.json(data);
  } catch (error) {
    console.error("Wards API error:", error);
    return NextResponse.json(
      { error: "Failed to fetch wards data" },
      { status: 500 },
    );
  }
}
