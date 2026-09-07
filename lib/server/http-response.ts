import { NextResponse } from "next/server";

import { HttpError } from "@/lib/server/http-client";
import { redactSensitive } from "@/lib/server/redaction";

type ErrorPayload = {
  error: string;
  details?: unknown;
  status?: number;
};

function shouldExposeTechnicalDetails(): boolean {
  return process.env.NEXT_PUBLIC_SHOW_TRACE === "true";
}

function stripTechnicalTraceFields(input: unknown): unknown {
  if (Array.isArray(input)) {
    return input.map((item) => stripTechnicalTraceFields(item));
  }
  if (!input || typeof input !== "object") {
    return input;
  }

  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (key === "_trace" || key === "trace") {
      continue;
    }
    result[key] = stripTechnicalTraceFields(value);
  }
  return result;
}

export function sanitizeForClient<T>(payload: T): T {
  const redacted = redactSensitive(payload) as T;
  if (shouldExposeTechnicalDetails()) {
    return redacted;
  }
  return stripTechnicalTraceFields(redacted) as T;
}

function sanitizeErrorPayload(payload: ErrorPayload): ErrorPayload {
  const sanitized = sanitizeForClient(payload) as ErrorPayload;
  if (shouldExposeTechnicalDetails()) {
    return sanitized;
  }

  const { details: _details, ...publicPayload } = sanitized;
  return publicPayload;
}

export function ok<T>(payload: T, status = 200): NextResponse<T> {
  return NextResponse.json(sanitizeForClient(payload), { status }) as NextResponse<T>;
}

export function fail(payload: ErrorPayload, status = 500): NextResponse<ErrorPayload> {
  return NextResponse.json(sanitizeErrorPayload(payload), { status });
}

export function fromCaught(error: unknown): NextResponse<ErrorPayload> {
  if (error instanceof HttpError) {
    return fail(
      {
        error: error.message,
        details: error.payload,
        status: error.status
      },
      error.status
    );
  }

  const message = error instanceof Error ? error.message : "Unexpected error";
  return fail({ error: message }, 500);
}