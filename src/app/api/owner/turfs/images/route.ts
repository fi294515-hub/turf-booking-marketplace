import { NextResponse, type NextRequest } from "next/server";

import { ValidationError, toErrorResponse } from "@/lib/errors";
import { uuidSchema } from "@/lib/validators/common";
import { turfImageMutationSchema } from "@/lib/validators/owner";
import {
  mutateOwnerTurfImage,
  uploadOwnerTurfImage,
} from "@/services/owner-turfs.service";

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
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
