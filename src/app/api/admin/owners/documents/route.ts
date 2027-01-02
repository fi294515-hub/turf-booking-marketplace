import { connection, NextResponse, type NextRequest } from "next/server";

import {
  ValidationError,
  readMultipartFormData,
  toErrorResponse,
} from "@/lib/errors";
import { enforceDistributedRateLimit } from "@/lib/security/rate-limit";
import {
  OWNER_VERIFICATION_DOC_TYPES,
  type OwnerVerificationDocType,
} from "@/lib/validators/admin";
import { uuidSchema } from "@/lib/validators/common";
import {
  getOwnerVerificationDocumentSignedUrl,
  uploadOwnerVerificationDocument,
} from "@/services/admin-owners.service";
import { requireRole } from "@/services/auth-context.service";

export async function GET(request: NextRequest) {
  await connection();
  try {
    const actor = await requireRole(["admin", "owner"]);
    await Promise.all([
      enforceDistributedRateLimit(request, {
        namespace: "kyc:doc_read:user",
        limit: 20,
        windowMs: 300_000,
        subjectKey: actor.id,
        scope: "subject",
      }),
      enforceDistributedRateLimit(request, {
        namespace: "kyc:doc_read:ip",
        limit: 60,
        windowMs: 300_000,
        scope: "ip",
      }),
    ]);

    const documentId = request.nextUrl.searchParams.get("documentId") ?? "";
    const parsedId = uuidSchema.parse(documentId);
    const result = await getOwnerVerificationDocumentSignedUrl(parsedId);

    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const actor = await requireRole(["admin", "owner"]);
    await Promise.all([
      enforceDistributedRateLimit(request, {
        namespace: "kyc:doc_upload:user",
        limit: 10,
        windowMs: 600_000,
        subjectKey: actor.id,
        scope: "subject",
      }),
      enforceDistributedRateLimit(request, {
        namespace: "kyc:doc_upload:ip",
        limit: 30,
        windowMs: 600_000,
        scope: "ip",
      }),
    ]);

    const formData = await readMultipartFormData(request);
    const rawOwnerId = String(formData.get("ownerId") ?? "");
    const rawDocType = String(formData.get("documentType") ?? "");
    const file = formData.get("file");

    const ownerId =
      actor.role === "owner" ? actor.id : uuidSchema.parse(rawOwnerId);

    if (
      !OWNER_VERIFICATION_DOC_TYPES.includes(
        rawDocType as OwnerVerificationDocType,
      )
    ) {
      throw new ValidationError("Unsupported verification document type.");
    }

    if (!(file instanceof File) || file.size === 0) {
      throw new ValidationError(
        "Attach a JPEG, PNG, WebP, or PDF verification document (max 5 MB).",
      );
    }

    const result = await uploadOwnerVerificationDocument({
      ownerId,
      documentType: rawDocType as OwnerVerificationDocType,
      file,
    });

    return NextResponse.json(
      { data: result },
      { status: 201, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
