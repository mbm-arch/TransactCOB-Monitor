export class ApiError extends Error {
  public readonly status: number;
  public readonly details?: unknown;

  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
  }
}

async function parseResponse(response: Response): Promise<unknown> {
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    return response.json();
  }
  return response.text();
}

export async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {})
    }
  });

  const payload = await parseResponse(response);
  if (!response.ok) {
    if (typeof payload === "object" && payload !== null) {
      const record = payload as { error?: string; details?: unknown };
      throw new ApiError(record.error ?? `HTTP ${response.status}`, response.status, record.details);
    }
    throw new ApiError(`HTTP ${response.status}`, response.status, payload);
  }
  return payload as T;
}
