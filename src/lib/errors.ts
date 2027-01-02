import { unstable_rethrow } from "next/navigation";
import { NextResponse } from "next/server";
import { ZodError } from "zod";

export type AppErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "CONFIGURATION_ERROR"
  | "INTERNAL_ERROR";

export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly statusCode: number;
  readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    code: AppErrorCode,
    statusCode: number,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export class ValidationError extends AppError {
  constructor(message = "Invalid input data", details?: Record<string, unknown>) {
    super(message, "VALIDATION_ERROR", 400, details);
    this.name = "ValidationError";
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Authentication required") {
    super(message, "UNAUTHORIZED", 401);
    this.name = "UnauthorizedError";
  }
}

export class ForbiddenError extends AppError {
  constructor(
    message = "You do not have permission to perform this action",
    details?: Record<string, unknown>,
  ) {
    super(message, "FORBIDDEN", 403, details);
    this.name = "ForbiddenError";
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Requested resource was not found") {
    super(message, "NOT_FOUND", 404);
    this.name = "NotFoundError";
  }
}

export class ConflictError extends AppError {
  constructor(message = "Resource conflict", details?: Record<string, unknown>) {
    super(message, "CONFLICT", 409, details);
    this.name = "ConflictError";
  }
}

export class ConfigurationError extends AppError {
  constructor(message = "Required server integration is not configured") {
    super(message, "CONFIGURATION_ERROR", 503);
    this.name = "ConfigurationError";
  }
}

export class RateLimitError extends AppError {
  readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number, message = "Too many requests. Please slow down and try again shortly.") {
    super(message, "RATE_LIMITED", 429, { retryAfterSeconds });
    this.name = "RateLimitError";
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

interface PostgresLikeError {
  code?: string;
  message?: string;
  constraint?: string;
}

/**
 * Translates PostgreSQL / PostgREST error codes into safe domain errors
 * without leaking schema internals to clients.
 */
export function mapPostgresError(error: PostgresLikeError): AppError {
  switch (error.code) {
    case "P0002":
      return new NotFoundError(
        error.message || "Requested resource was not found.",
      );
    case "23P01":
      return new ConflictError(
        "The selected time slot conflicts with an existing reservation or blocked period.",
      );
    case "23505":
      return new ConflictError("A matching record already exists.");
    case "23503":
      return new ValidationError("Referenced record does not exist.");
    case "22023":
      return new ValidationError(
        error.message || "Request violates a business constraint.",
      );
    case "23514":
      return new ValidationError("Request violates a data constraint.");
    case "22P02":
    case "22003":
    case "22007":
    case "22008":
      return new ValidationError("One or more input values have an invalid format or range.");
    case "P0001":
      return new ValidationError(
        error.message || "Unable to complete request due to a validation rule.",
      );
    case "42501":
      return new ForbiddenError(
        "You do not have permission to modify this record.",
      );
    default:
      return new AppError(
        "A database error occurred while processing your request.",
        "INTERNAL_ERROR",
        500,
      );
  }
}

/**
 * Safely parses a multipart/form-data request body, converting malformed
 * Content-Type or boundary TypeErrors into a clean HTTP 400 ValidationError.
 */
export async function readMultipartFormData(
  request: Request,
): Promise<FormData> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("multipart/form-data")) {
    throw new ValidationError(
      "Request must use multipart/form-data content type.",
    );
  }
  try {
    return await request.formData();
  } catch {
    throw new ValidationError("Malformed multipart/form-data request body.");
  }
}

/**
 * Converts any thrown error into a consistent, safe Next.js JSON error response.
 */
export function toErrorResponse(error: unknown): NextResponse {
  unstable_rethrow(error);

  if (error instanceof AppError) {
    const headers: Record<string, string> = { "Cache-Control": "no-store" };
    if (error instanceof RateLimitError) {
      headers["Retry-After"] = String(error.retryAfterSeconds);
    }
    return NextResponse.json(
      {
        error: {
          code: error.code,
          message: error.message,
          ...(error.details ? { details: error.details } : {}),
        },
      },
      { status: error.statusCode, headers },
    );
  }

  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR" satisfies AppErrorCode,
          message: "Input validation failed.",
          details: { fieldErrors: error.flatten().fieldErrors },
        },
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (error instanceof SyntaxError) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR" satisfies AppErrorCode,
          message: "Request body must be valid JSON.",
        },
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  console.error("[unhandled-error]", error);
  return NextResponse.json(
    {
      error: {
        code: "INTERNAL_ERROR" satisfies AppErrorCode,
        message: "An unexpected server error occurred.",
      },
    },
    { status: 500, headers: { "Cache-Control": "no-store" } },
  );
}
