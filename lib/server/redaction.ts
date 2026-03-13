const EXACT_SECRET_KEYS = new Set([
  "password",
  "authorization",
  "token",
  "basic_pass",
  "tafj_pass"
]);

function isSensitiveKey(key: string): boolean {
  if (EXACT_SECRET_KEYS.has(key)) {
    return true;
  }
  if (key.includes("password") || key.includes("passwd")) {
    return true;
  }
  if (key.endsWith("_pass") || key.endsWith("_password")) {
    return true;
  }
  return false;
}

function redactOfsRequest(value: string): string {
  const segments = value.split(",");
  if (segments.length < 3) {
    return value;
  }

  const credentials = segments[2]?.trim() ?? "";
  const match = credentials.match(/^([^/]+)\/([^/]+)\/?$/);
  if (match) {
    const user = match[1];
    segments[2] = `${user}/****/`;
    return segments.join(",");
  }

  segments[2] = "***REDACTED***";
  return segments.join(",");
}

export function redactSensitive(input: unknown): unknown {
  if (input === null || input === undefined) {
    return input;
  }

  if (Array.isArray(input)) {
    return input.map((item) => redactSensitive(item));
  }

  if (typeof input === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input)) {
      const normalized = key.toLowerCase();
      if (normalized === "ofsrequest" && typeof value === "string") {
        result[key] = redactOfsRequest(value);
        continue;
      }
      const shouldRedact = isSensitiveKey(normalized);
      result[key] = shouldRedact ? "***REDACTED***" : redactSensitive(value);
    }
    return result;
  }

  return input;
}
