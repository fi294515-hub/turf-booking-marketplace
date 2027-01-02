import { connection, NextResponse, type NextRequest } from "next/server";

import { NotFoundError, toErrorResponse } from "@/lib/errors";
import { enforceDistributedRateLimit } from "@/lib/security/rate-limit";
import { getDhakaDateKey } from "@/lib/utils/datetime";
import { dhakaDateSchema } from "@/lib/validators/common";
import {
  getApprovedTurfBySlug,
  getTurfDateAvailabilityPreview,
} from "@/services/turf-discovery.service";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  await connection();

  try {
    await enforceDistributedRateLimit(request, {
      namespace: "turfs:availability:ip",
      limit: 120,
      windowMs: 60_000,
      scope: "ip",
    });

    const { slug } = await context.params;
    const rawDate = request.nextUrl.searchParams.get("date") ?? getDhakaDateKey();
    const date = dhakaDateSchema.parse(rawDate);

    const turf = await getApprovedTurfBySlug(slug);
    if (!turf) {
      throw new NotFoundError("Approved turf not found.");
    }

    const slots = await getTurfDateAvailabilityPreview(turf.id, date, turf);

    return NextResponse.json(
      {
        data: {
          turfId: turf.id,
          slug: turf.slug,
          date,
          slotDurationMinutes: turf.slotDurationMinutes,
          slots,
        },
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
