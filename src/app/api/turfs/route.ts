import { connection, NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { turfSearchQuerySchema } from "@/lib/validators/turf-discovery";
import { searchApprovedTurfs } from "@/services/turf-discovery.service";

export async function GET(request: NextRequest) {
  await connection();

  try {
    const sp = request.nextUrl.searchParams;
    const rawFacilities = sp
      .getAll("facilities")
      .flatMap((v) => v.split(","))
      .map((v) => v.trim())
      .filter(Boolean);

    const parsed = turfSearchQuerySchema.parse({
      q: sp.get("q") || undefined,
      city: sp.get("city") || undefined,
      area: sp.get("area") || undefined,
      minPrice: sp.get("minPrice") || undefined,
      maxPrice: sp.get("maxPrice") || undefined,
      date: sp.get("date") || undefined,
      time: sp.get("time") || undefined,
      facilities: rawFacilities,
      sort: sp.get("sort") || undefined,
      page: sp.get("page") || undefined,
      pageSize: sp.get("pageSize") || undefined,
    });

    const result = await searchApprovedTurfs(parsed);

    return NextResponse.json(
      { data: result },
      {
        status: 200,
        headers: {
          "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60",
        },
      },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
