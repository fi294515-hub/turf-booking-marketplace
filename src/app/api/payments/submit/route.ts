import { NextResponse, type NextRequest } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { enforceDistributedRateLimit } from "@/lib/security/rate-limit";
import { submitPaymentSchema } from "@/lib/validators/payment";
import { requireRole } from "@/services/auth-context.service";
import { submitDirectCustomerPayment } from "@/services/payment.service";

export async function POST(request: NextRequest) {
  try {
    await enforceDistributedRateLimit(request, {
      namespace: "payments:submit",
      limit: 15,
      windowMs: 60_000,
    });
    await requireRole(["customer"]);
    const contentType = request.headers.get("content-type") ?? "";
    let rawPayload: Record<string, unknown>;
    let evidenceFile: File | null = null;

    if (contentType.includes("multipart/form-data")) {
      const fd = await request.formData();
      rawPayload = {
        bookingId: fd.get("bookingId"),
        paymentMethod: fd.get("paymentMethod"),
        amountBdt: fd.get("amountBdt"),
        transactionReference: fd.get("transactionReference") || undefined,
        paidAt: fd.get("paidAt") || undefined,
      };
      const maybeFile = fd.get("evidence");
      if (maybeFile instanceof File && maybeFile.size > 0) {
        evidenceFile = maybeFile;
      }
    } else {
      rawPayload = await request.json();
    }

    const parsed = submitPaymentSchema.parse(rawPayload);
    const result = await submitDirectCustomerPayment({
      input: parsed,
      evidenceFile,
    });

    return NextResponse.json(
      { data: result },
      { status: 201, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
