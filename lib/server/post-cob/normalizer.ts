import { createHash } from "node:crypto";

import { normalizeDate } from "@/lib/date-utils";

export type PostCobSourceType =
  | "irf-live"
  | "job-time-csv"
  | "report-csv"
  | "jt-file"
  | "tafj-log"
  | "generic-json"
  | "directory"
  | "webhook";

export type PostCobSourceMode = "live" | "post-cob" | "manual" | "scheduled";

export type CanonicalCobRecord = {
  runId: string;
  businessDate: string | null;
  batchDate: string | null;
  companyId: string | null;
  serviceName: string | null;
  jobName: string | null;
  stage: string | null;
  status: string | null;
  startTime: string | null;
  endTime: string | null;
  elapsedSeconds: number | null;
  throughput: number | null;
  recordsProcessed: number | null;
  totalCommits: number | null;
  lockCollisions: number | null;
  runtimeMs: number | null;
  infraTimeMs: number | null;
  idleTimeMs: number | null;
  memoryMb: number | null;
  appCpuPercent: number | null;
  dbCpuPercent: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  sourceType: PostCobSourceType;
  sourceFile: string | null;
  rawRef: string | null;
  raw: Record<string, unknown>;
};

export type CanonicalLogEntry = {
  runId: string | null;
  businessDate: string | null;
  batchDate: string | null;
  companyId: string | null;
  serviceName: string | null;
  jobName: string | null;
  stage: string | null;
  level: string | null;
  message: string;
  errorCode: string | null;
  loggedAt: string | null;
  sourceType: PostCobSourceType;
  sourceFile: string | null;
  rawRef: string | null;
  raw: Record<string, unknown> | null;
};

export type CanonicalReportRow = {
  runId: string;
  businessDate: string | null;
  batchDate: string | null;
  companyId: string | null;
  batch: string | null;
  reportType: string | null;
  reportName: string | null;
  enqUser: string | null;
  reportPrinter: string | null;
  startTime: string | null;
  endTime: string | null;
  elapsedSeconds: number | null;
  utcDate: string | null;
  correlationId: string | null;
  sourceType: PostCobSourceType;
  sourceFile: string | null;
  rawRef: string | null;
  raw: Record<string, unknown>;
};

export type ParseContext = {
  sourceType: PostCobSourceType;
  sourceFile?: string | null;
  defaultRunId?: string | null;
};

export type ParsedPostCobPayload = {
  records: CanonicalCobRecord[];
  reports: CanonicalReportRow[];
  logs: CanonicalLogEntry[];
  metadata: Record<string, unknown>;
};

type UnknownRecord = Record<string, unknown>;

const FIELD_ALIASES = {
  runId: ["runId", "run_id", "cobRunId", "cob_run_id", "cycleId", "cycle_id", "executionId", "execution_id"],
  businessDate: [
    "businessDate",
    "business_date",
    "BUSINESS.DATE",
    "businessClosureDate",
    "business_closure_date",
    "closeOfBusinessDate",
    "cobDate",
    "date"
  ],
  batchDate: ["batchDate", "batch_date", "BATCH.DATE", "batch"],
  companyId: ["companyId", "company_id", "COMPANY.ID", "company", "companyCode"],
  serviceName: ["serviceName", "service_name", "service", "SERVICE", "serviceId", "agent", "agentName"],
  jobName: ["jobName", "job_name", "job", "JOB", "jobId", "process", "routine"],
  stage: ["stage", "STAGE", "closeOfBusinessStage", "cobStage", "phase"],
  status: ["status", "STATUS", "currentStatus", "state", "result"],
  startTime: ["startTime", "start_time", "startedAt", "started_at", "start", "beginTime"],
  endTime: ["endTime", "end_time", "endedAt", "ended_at", "finishTime", "finishedAt", "finish"],
  elapsedSeconds: ["elapsedSeconds", "elapsed_seconds", "elapsedSec", "durationSeconds", "duration_s"],
  throughput: ["throughput", "tps", "recordsPerSecond", "records_per_second"],
  recordsProcessed: ["recordsProcessed", "records_processed", "records", "recordCount", "processedRecords"],
  totalCommits: ["totalCommits", "total_commits", "commits", "commitCount"],
  lockCollisions: ["lockCollisions", "lock_collisions", "locks", "lockContentions"],
  runtimeMs: ["runtimeMs", "runtime_ms", "elapsedMs", "elapsed_ms", "durationMs", "duration_ms"],
  infraTimeMs: ["infraTimeMs", "infra_time_ms", "infrastructureMs", "infrastructure_ms"],
  idleTimeMs: ["idleTimeMs", "idle_time_ms", "waitMs", "wait_ms"],
  memoryMb: ["memoryMb", "memory_mb", "memoryMB", "rssMb", "heapMb"],
  appCpuPercent: ["appCpuPercent", "app_cpu_percent", "cpuPercent", "cpu", "appCpu"],
  dbCpuPercent: ["dbCpuPercent", "db_cpu_percent", "databaseCpuPercent", "dbCpu"],
  errorCode: ["errorCode", "error_code", "code", "exceptionCode"],
  errorMessage: ["errorMessage", "error_message", "message", "error", "exceptionMessage"]
} as const;

export function asRecord(input: unknown): UnknownRecord {
  return input && typeof input === "object" && !Array.isArray(input) ? (input as UnknownRecord) : {};
}

export function shortHash(input: unknown): string {
  const value = typeof input === "string" ? input : JSON.stringify(input);
  return createHash("sha256").update(value ?? "").digest("hex").slice(0, 16);
}

export function contentHash(input: string | Buffer): string {
  return createHash("sha256").update(input).digest("hex");
}

function normalizeKey(key: string): string {
  return key.replace(/[^a-z0-9]/gi, "").toLowerCase();
}

function getValue(record: UnknownRecord, keys: readonly string[]): unknown {
  const normalizedEntries = new Map<string, unknown>();
  for (const [key, value] of Object.entries(record)) {
    normalizedEntries.set(normalizeKey(key), value);
  }

  for (const key of keys) {
    const direct = record[key];
    if (direct !== undefined && direct !== null && direct !== "") {
      return direct;
    }
    const normalized = normalizedEntries.get(normalizeKey(key));
    if (normalized !== undefined && normalized !== null && normalized !== "") {
      return normalized;
    }
  }
  return undefined;
}

export function toStringOrNull(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return null;
}

export function toNumberOrNull(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string") {
    const normalized = value.trim().replace(/,/g, "");
    if (!normalized) {
      return null;
    }
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function toIntegerOrNull(value: unknown): number | null {
  const parsed = toNumberOrNull(value);
  return parsed === null ? null : Math.trunc(parsed);
}

export function normalizeDateLike(value: unknown): string | null {
  const strict = normalizeDate(value);
  if (strict) {
    return strict;
  }
  const text = toStringOrNull(value);
  if (!text) {
    return null;
  }
  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed.toISOString().slice(0, 10);
}

function normalizeDateTime(value: unknown): string | null {
  const text = toStringOrNull(value);
  if (!text) {
    return null;
  }
  const parsed = new Date(text);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString();
  }
  return text;
}

function deriveRunId(record: UnknownRecord, context: ParseContext, rawRef: string | null): string {
  const explicit = toStringOrNull(getValue(record, FIELD_ALIASES.runId));
  if (explicit) {
    return explicit;
  }
  if (context.defaultRunId) {
    return context.defaultRunId;
  }
  const businessDate = normalizeDateLike(getValue(record, FIELD_ALIASES.businessDate)) ?? "unknown-date";
  const sourceFile = context.sourceFile ?? "manual";
  return `RUN-${shortHash(`${context.sourceType}|${sourceFile}|${businessDate}|${rawRef ?? ""}`)}`;
}

export function normalizeCanonicalRecord(
  input: unknown,
  context: ParseContext,
  index = 0
): CanonicalCobRecord {
  const record = asRecord(input);
  const rawRef = toStringOrNull(record.rawRef) ?? `${context.sourceType}:${index}`;
  const runId = deriveRunId(record, context, rawRef);
  const runtimeMs = toNumberOrNull(getValue(record, FIELD_ALIASES.runtimeMs));
  const elapsedSeconds =
    toNumberOrNull(getValue(record, FIELD_ALIASES.elapsedSeconds)) ??
    (runtimeMs === null ? null : Math.round(runtimeMs / 1000));

  return {
    runId,
    businessDate: normalizeDateLike(getValue(record, FIELD_ALIASES.businessDate)),
    batchDate: normalizeDateLike(getValue(record, FIELD_ALIASES.batchDate)),
    companyId: toStringOrNull(getValue(record, FIELD_ALIASES.companyId)),
    serviceName: toStringOrNull(getValue(record, FIELD_ALIASES.serviceName)),
    jobName: toStringOrNull(getValue(record, FIELD_ALIASES.jobName)),
    stage: toStringOrNull(getValue(record, FIELD_ALIASES.stage)),
    status: toStringOrNull(getValue(record, FIELD_ALIASES.status)),
    startTime: normalizeDateTime(getValue(record, FIELD_ALIASES.startTime)),
    endTime: normalizeDateTime(getValue(record, FIELD_ALIASES.endTime)),
    elapsedSeconds,
    throughput: toNumberOrNull(getValue(record, FIELD_ALIASES.throughput)),
    recordsProcessed: toIntegerOrNull(getValue(record, FIELD_ALIASES.recordsProcessed)),
    totalCommits: toIntegerOrNull(getValue(record, FIELD_ALIASES.totalCommits)),
    lockCollisions: toIntegerOrNull(getValue(record, FIELD_ALIASES.lockCollisions)),
    runtimeMs,
    infraTimeMs: toNumberOrNull(getValue(record, FIELD_ALIASES.infraTimeMs)),
    idleTimeMs: toNumberOrNull(getValue(record, FIELD_ALIASES.idleTimeMs)),
    memoryMb: toNumberOrNull(getValue(record, FIELD_ALIASES.memoryMb)),
    appCpuPercent: toNumberOrNull(getValue(record, FIELD_ALIASES.appCpuPercent)),
    dbCpuPercent: toNumberOrNull(getValue(record, FIELD_ALIASES.dbCpuPercent)),
    errorCode: toStringOrNull(getValue(record, FIELD_ALIASES.errorCode)),
    errorMessage: toStringOrNull(getValue(record, FIELD_ALIASES.errorMessage)),
    sourceType: context.sourceType,
    sourceFile: context.sourceFile ?? null,
    rawRef,
    raw: record
  };
}

export function normalizeLogEntry(input: unknown, context: ParseContext, index = 0): CanonicalLogEntry {
  const record = asRecord(input);
  const rawRef = toStringOrNull(record.rawRef) ?? `${context.sourceType}:log:${index}`;
  return {
    runId: toStringOrNull(getValue(record, FIELD_ALIASES.runId)) ?? context.defaultRunId ?? null,
    businessDate: normalizeDateLike(getValue(record, FIELD_ALIASES.businessDate)),
    batchDate: normalizeDateLike(getValue(record, FIELD_ALIASES.batchDate)),
    companyId: toStringOrNull(getValue(record, FIELD_ALIASES.companyId)),
    serviceName: toStringOrNull(getValue(record, FIELD_ALIASES.serviceName)),
    jobName: toStringOrNull(getValue(record, FIELD_ALIASES.jobName)),
    stage: toStringOrNull(getValue(record, FIELD_ALIASES.stage)),
    level: toStringOrNull(record.level ?? record.severity ?? record.status),
    message: toStringOrNull(record.message ?? record.errorMessage ?? input) ?? "",
    errorCode: toStringOrNull(getValue(record, FIELD_ALIASES.errorCode)),
    loggedAt: normalizeDateTime(record.loggedAt ?? record.timestamp ?? record.time ?? record.dateTime),
    sourceType: context.sourceType,
    sourceFile: context.sourceFile ?? null,
    rawRef,
    raw: Object.keys(record).length > 0 ? record : null
  };
}

export function hasCanonicalSignal(input: unknown): boolean {
  const record = asRecord(input);
  if (Object.keys(record).length === 0) {
    return false;
  }
  const signalKeys = [
    ...FIELD_ALIASES.runId,
    ...FIELD_ALIASES.businessDate,
    ...FIELD_ALIASES.jobName,
    ...FIELD_ALIASES.serviceName,
    ...FIELD_ALIASES.stage,
    ...FIELD_ALIASES.elapsedSeconds,
    ...FIELD_ALIASES.runtimeMs,
    ...FIELD_ALIASES.recordsProcessed
  ];
  return getValue(record, signalKeys) !== undefined;
}
