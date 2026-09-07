import {
  normalizeLogEntry,
  type ParseContext,
  type ParsedPostCobPayload
} from "@/lib/server/post-cob/normalizer";

const LOG_LINE =
  /^(?:(?<timestamp>\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}:\d{2}(?:[.,]\d+)?(?:Z|[+-]\d{2}:?\d{2})?)\s+)?(?:(?<level>ERROR|WARN|WARNING|INFO|DEBUG|TRACE|FATAL)\s+)?(?<message>.*)$/i;

function inferLevel(message: string, explicit?: string): string {
  if (explicit) {
    return explicit.toUpperCase() === "WARNING" ? "WARN" : explicit.toUpperCase();
  }
  if (/\b(error|exception|failed|fatal)\b/i.test(message)) {
    return "ERROR";
  }
  if (/\b(warn|timeout|retry)\b/i.test(message)) {
    return "WARN";
  }
  return "INFO";
}

function inferErrorCode(message: string): string | null {
  const match = message.match(/\b([A-Z]{2,}[.-][A-Z0-9_.-]+|\d{3,})\b/);
  return match?.[1] ?? null;
}

export function parseLogPayload(text: string, context: Omit<ParseContext, "sourceType">): ParsedPostCobPayload {
  const parseContext: ParseContext = {
    ...context,
    sourceType: "tafj-log"
  };
  const logs = text
    .split(/\r?\n/)
    .map((line, index) => {
      const trimmed = line.trim();
      if (!trimmed) {
        return null;
      }
      const match = LOG_LINE.exec(trimmed);
      const groups = match?.groups ?? {};
      const message = (groups.message ?? trimmed).trim();
      return normalizeLogEntry(
        {
          loggedAt: groups.timestamp,
          level: inferLevel(message, groups.level),
          message,
          errorCode: inferErrorCode(message),
          rawRef: `line:${index + 1}`
        },
        parseContext,
        index
      );
    })
    .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));

  return {
    records: [],
    reports: [],
    logs,
    metadata: {
      parser: "log",
      lines: logs.length
    }
  };
}
