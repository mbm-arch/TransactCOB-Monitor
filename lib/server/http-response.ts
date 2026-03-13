import { NextResponse } from "next/server";

import { HttpError } from "@/lib/server/http-client";

type ErrorPayload = {
  error: string;
  details?: unknown;
  status?: number;
};

export function ok<T>(payload: T, status = 200): NextResponse<T> {
  return NextResponse.json(payload, { status });
}

export function fail(payload: ErrorPayload, status = 500): NextResponse<ErrorPayload> {
  return NextResponse.json(payload, { status });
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
