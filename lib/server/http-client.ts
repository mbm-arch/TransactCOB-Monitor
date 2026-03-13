import { getEnv } from "@/lib/server/env";

export type ExternalService = "irf" | "tafj";

export class HttpError extends Error {
  public readonly status: number;
  public readonly payload: unknown;

  constructor(message: string, status: number, payload: unknown) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.payload = payload;
  }
}

type RequestOptions = {
  service: ExternalService;
  path: string;
  method?: "GET" | "POST" | "PUT";
  body?: unknown;
  timeoutMs?: number;
  headers?: Record<string, string>;
};

function getBaseUrl(service: ExternalService): string {
  const env = getEnv();
  if (service === "irf") {
    if (!env.IRF_BASE_URL) {
      throw new Error("IRF_BASE_URL is missing");
    }
    return env.IRF_BASE_URL;
  }

  if (!env.TAFJ_BASE_URL) {
    throw new Error("TAFJ_BASE_URL is missing");
  }
  return env.TAFJ_BASE_URL;
}

function buildAuthHeaders(service: ExternalService): Record<string, string> {
  const env = getEnv();
  const headers: Record<string, string> = {};

  if (env.AUTH_MODE === "basic") {
    const user = env.BASIC_USER ?? "";
    const pass = env.BASIC_PASS ?? "";
    const token = Buffer.from(`${user}:${pass}`).toString("base64");
    headers.Authorization = `Basic ${token}`;
  }

  // OFS user is sent as part of payload, not as auth header.
  if (service === "tafj") {
    headers.Accept = "application/json";
  }

  return headers;
}

async function withTimeout(input: RequestInfo | URL, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal, cache: "no-store" });
  } finally {
    clearTimeout(timer);
  }
}

async function readPayload(response: Response): Promise<unknown> {
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    try {
      return await response.json();
    } catch {
      return { message: "Invalid JSON response" };
    }
  }
  const text = await response.text();
  return { text };
}

export async function externalRequest<T = unknown>({
  service,
  path,
  method = "GET",
  body,
  timeoutMs = 12000,
  headers = {}
}: RequestOptions): Promise<T> {
  const base = getBaseUrl(service).replace(/\/$/, "");
  const url = `${base}${path.startsWith("/") ? path : `/${path}`}`;
  const resolvedHeaders: Record<string, string> = {
    ...buildAuthHeaders(service),
    ...headers
  };

  if (body !== undefined) {
    resolvedHeaders["Content-Type"] = "application/json";
  }

  const response = await withTimeout(
    url,
    {
      method,
      headers: resolvedHeaders,
      body: body === undefined ? undefined : JSON.stringify(body)
    },
    timeoutMs
  );

  const payload = await readPayload(response);
  if (!response.ok) {
    throw new HttpError(`External request failed: ${response.status}`, response.status, payload);
  }

  return payload as T;
}
