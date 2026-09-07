const EXACT_SECRET_KEYS = new Set([
  "access_token",
  "api_key",
  "apikey",
  "authorization",
  "basic_pass",
  "bearer",
  "cookie",
  "dbtools_pass",
  "password",
  "refresh_token",
  "secret",
  "session",
  "set-cookie",
  "tafj_pass",
  "token"
]);

function isSensitiveKey(key: string): boolean {
  if (EXACT_SECRET_KEYS.has(key)) {
    return true;
  }
  if (key.includes("authorization") || key.includes("credential") || key.includes("secret")) {
    return true;
  }
  if (key.includes("password") || key.includes("passwd")) {
    return true;
  }
  if (key.endsWith("_pass") || key.endsWith("_password") || key.endsWith("_token")) {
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

function redactSensitiveText(value: string): string {
  return value
    .replace(/(Authorization:\s*Basic\s+)[A-Za-z0-9+/=._-]+/gi, "$1***REDACTED***")
    .replace(/(Authorization:\s*Bearer\s+)[A-Za-z0-9+/=._-]+/gi, "$1***REDACTED***")
    .replace(/([?&](?:password|passwd|token|secret|api_key|apikey)=)[^&\s]+/gi, "$1***REDACTED***")
    .replace(/(-p\s+)([^\s]+)/gi, "$1******");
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

  if (typeof input === "string") {
    return redactSensitiveText(input);
  }

  return input;
}