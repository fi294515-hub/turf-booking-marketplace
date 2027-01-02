import { NextResponse, type NextRequest } from "next/server";

import {
  ValidationError,
  readMultipartFormData,
  toErrorResponse,
} from "@/lib/errors";
import { enforceDistributedRateLimit } from "@/lib/security/rate-limit";
import { uuidSchema } from "@/lib/validators/common";
import { turfImageMutationSchema } from "@/lib/validators/owner";
import { requireRole } from "@/services/auth-context.service";
import {
  mutateOwnerTurfImage,
  uploadOwnerTurfImage,
} from "@/services/owner-turfs.service";

export async function POST(request: NextRequest) {
  try {
    const owner = await requireRole(["owner"]);
    await Promise.all([
      enforceDistributedRateLimit(request, {
        namespace: "owner:turf_images:user",
        limit: 15,
        windowMs: 10 * 60_000,
        subjectKey: owner.id,
        scope: "subject",
      }),
      enforceDistributedRateLimit(request, {
        namespace: "owner:turf_images:ip",
        limit: 40,
        windowMs: 10 * 60_000,
        scope: "ip",
      }),
    ]);

    const formData = await readMultipartFormData(request);
    const rawTurfId = formData.get("turfId");
    const rawAltText = formData.get("altText");
    const file = formData.get("file");

    const turfId = uuidSchema.parse(
      typeof rawTurfId === "string" ? rawTurfId : "",
    );
    if (!(file instanceof File)) {
      throw new ValidationError("Select an image file to upload.");
    }

    const result = await uploadOwnerTurfImage({
      turfId,
      file,
      altText: typeof rawAltText === "string" ? rawAltText : undefined,
    });

    return NextResponse.json(
      { data: result },
      { status: 201, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    await requireRole(["owner"]);
    const body = await request.json();
    const parsed = turfImageMutationSchema.parse(body);
    const result = await mutateOwnerTurfImage(parsed);

    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
