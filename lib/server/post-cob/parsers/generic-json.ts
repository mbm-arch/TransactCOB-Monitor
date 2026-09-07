import {
  asRecord,
  hasCanonicalSignal,
  normalizeCanonicalRecord,
  normalizeLogEntry,
  shortHash,
  type ParseContext,
  type ParsedPostCobPayload
} from "@/lib/server/post-cob/normalizer";

type Candidate = {
  value: Record<string, unknown>;
  path: string;
};

function looksLikeLog(value: Record<string, unknown>): boolean {
  const hasMessage = typeof value.message === "string" || typeof value.errorMessage === "string";
  const hasLevel =
    typeof value.level === "string" ||
    typeof value.severity === "string" ||
    typeof value.logger === "string" ||
    typeof value.timestamp === "string";
  return hasMessage && hasLevel;
}

function collectCandidates(input: unknown): {
  records: Candidate[];
  logs: Candidate[];
} {
  const records: Candidate[] = [];
  const logs: Candidate[] = [];
  const seenObjects = new WeakSet<object>();

  function visit(value: unknown, path: string): void {
    if (!value || typeof value !== "object") {
      return;
    }
    if (seenObjects.has(value)) {
      return;
    }
    seenObjects.add(value);

    if (Array.isArray(value)) {
      value.forEach((item, index) => visit(item, `${path}[${index}]`));
      return;
    }

    const record = asRecord(value);
    if (hasCanonicalSignal(record)) {
      records.push({ value: record, path });
    }
    if (looksLikeLog(record)) {
      logs.push({ value: record, path });
    }

    for (const [key, nested] of Object.entries(record)) {
      if (nested && typeof nested === "object") {
        visit(nested, path ? `${path}.${key}` : key);
      }
    }
  }

  visit(input, "$");
  return { records, logs };
}

export function parseGenericJsonPayload(payload: unknown, context: ParseContext): ParsedPostCobPayload {
  const candidates = collectCandidates(payload);
  const seenRecords = new Set<string>();
  const seenLogs = new Set<string>();

  const records = candidates.records
    .map((candidate, index) =>
      normalizeCanonicalRecord(
        {
          ...candidate.value,
          rawRef: candidate.value.rawRef ?? candidate.path
        },
        context,
        index
      )
    )
    .filter((record) => {
      const key = shortHash(record.raw);
      if (seenRecords.has(key)) {
        return false;
      }
      seenRecords.add(key);
      return true;
    });

  const logs = candidates.logs
    .map((candidate, index) =>
      normalizeLogEntry(
        {
          ...candidate.value,
          rawRef: candidate.value.rawRef ?? candidate.path
        },
        context,
        index
      )
    )
    .filter((log) => {
      const key = shortHash(log.raw ?? log.message);
      if (seenLogs.has(key)) {
        return false;
      }
      seenLogs.add(key);
      return log.message.trim().length > 0;
    });

  return {
    records,
    reports: [],
    logs,
    metadata: {
      parser: "generic-json",
      recordCandidates: candidates.records.length,
      logCandidates: candidates.logs.length
    }
  };
}
