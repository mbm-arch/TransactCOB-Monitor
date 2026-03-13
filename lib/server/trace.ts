import type { ExternalService } from "@/lib/server/http-client";
import { getEnv } from "@/lib/server/env";
import { redactSensitive } from "@/lib/server/redaction";

export type TraceStep = {
  label: string;
  service: ExternalService;
  method: "GET" | "POST" | "PUT";
  path: string;
  url: string;
  requestBody?: unknown;
  responseBody?: unknown;
};

function normalizePath(path: string): string {
  return path.startsWith("/") ? path : `/${path}`;
}

export function buildUpstreamUrl(service: ExternalService, path: string): string {
  const env = getEnv();
  const base = service === "irf" ? env.IRF_BASE_URL : env.TAFJ_BASE_URL;
  const normalizedPath = normalizePath(path);
  if (!base) {
    return `(missing-base-url)${normalizedPath}`;
  }
  return `${base.replace(/\/$/, "")}${normalizedPath}`;
}

export function traceStep(input: Omit<TraceStep, "url">): TraceStep {
  return {
    ...input,
    url: buildUpstreamUrl(input.service, input.path),
    requestBody: redactSensitive(input.requestBody),
    responseBody: redactSensitive(input.responseBody)
  };
}
