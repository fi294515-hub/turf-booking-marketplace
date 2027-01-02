import { NextResponse, type NextRequest } from "next/server";

import { readMultipartFormData, toErrorResponse } from "@/lib/errors";
import { enforceDistributedRateLimit } from "@/lib/security/rate-limit";
import { submitPaymentSchema } from "@/lib/validators/payment";
import { requireRole } from "@/services/auth-context.service";
import { submitDirectCustomerPayment } from "@/services/payment.service";

export async function POST(request: NextRequest) {
  try {
    const customer = await requireRole(["customer"]);
    // 5 payment evidence submissions / 10 minutes / user (+ CGNAT-safe IP ceiling)
    await Promise.all([
      enforceDistributedRateLimit(request, {
        namespace: "payments:submit:user",
        limit: 5,
        windowMs: 10 * 60_000,
        subjectKey: customer.id,
        scope: "subject",
      }),
      enforceDistributedRateLimit(request, {
        namespace: "payments:submit:ip",
        limit: 20,
        windowMs: 10 * 60_000,
        scope: "ip",
      }),
    ]);
    const contentType = request.headers.get("content-type") ?? "";
    let rawPayload: Record<string, unknown>;
    let evidenceFile: File | null = null;

    if (contentType.toLowerCase().includes("multipart/form-data")) {
      const fd = await readMultipartFormData(request);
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
