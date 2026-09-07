import { createHash, randomUUID } from "node:crypto";

import { getPostCobDb, getPostCobDbInfo } from "@/lib/server/post-cob/db";
import type {
  CanonicalCobRecord,
  CanonicalLogEntry,
  CanonicalReportRow,
  ParsedPostCobPayload,
  PostCobSourceMode,
  PostCobSourceType
} from "@/lib/server/post-cob/normalizer";
import { getDefaultPostCobSources, safeConfigSummary, type CobSource } from "@/lib/server/post-cob/sources";

type DbRow = Record<string, unknown>;

export type PostCobFilters = {
  businessDate?: string;
  companyId?: string;
  serviceName?: string;
  jobName?: string;
  reportName?: string;
  sourceType?: string;
  runId?: string;
  limit?: number;
};

export type CreateSourceInput = {
  id?: string;
  label: string;
  type: PostCobSourceType;
  mode: PostCobSourceMode;
  status?: string;
  configSummary?: Record<string, unknown>;
};

export type IngestRunUpdate = {
  status: "completed" | "failed" | "skipped";
  filesProcessed: number;
  recordsProcessed: number;
  errorsCount: number;
  message?: string;
  metadata?: Record<string, unknown>;
};

export type PostCobCatalogs = {
  businessDates: string[];
  companyIds: string[];
  batches: string[];
  jobNames: string[];
  reportNames: string[];
  hasJobData: boolean;
  hasReportData: boolean;
};

export type ChatMessageRole = "user" | "assistant";

export type ChatConversation = {
  id: string;
  title: string;
  scopeHash: string;
  filters: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  lastMessageAt: string | null;
  messageCount?: number;
};

export type ChatMessage = {
  id: string;
  sessionId: string;
  role: ChatMessageRole;
  content: string;
  createdAt: string;
  result?: Record<string, unknown>;
};

function nowIso(): string {
  return new Date().toISOString();
}

function parseJsonObject(value: unknown): Record<string, unknown> {
  if (typeof value !== "string" || !value) {
    return {};
  }
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function normalizeJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(normalizeJsonValue);
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, child]) => child !== undefined && child !== "")
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, child]) => [key, normalizeJsonValue(child)])
    );
  }
  return value;
}

function stableJson(value: unknown): string {
  return JSON.stringify(normalizeJsonValue(value));
}

function chatScopeHash(filters: Record<string, unknown>): string {
  return createHash("sha256").update(stableJson(filters)).digest("hex");
}

function stringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
  }
  if (typeof value === "string" && value.trim().length > 0) {
    return value.split(",").map((item) => item.trim()).filter(Boolean);
  }
  return [];
}

function chatTitle(filters: Record<string, unknown>): string {
  const dates = stringArray(filters.compareDates);
  const businessDate = typeof filters.businessDate === "string" ? filters.businessDate : "";
  const companyId = typeof filters.companyId === "string" ? filters.companyId : "";
  const serviceName = typeof filters.serviceName === "string" ? filters.serviceName : "";
  const jobName = typeof filters.jobName === "string" ? filters.jobName : "";
  const reportName = typeof filters.reportName === "string" ? filters.reportName : "";
  const dateText = dates.length >= 2 ? `Comparacion ${dates.join(" vs ")}` : businessDate || "Post COB";
  return [dateText, companyId, serviceName || jobName || reportName].filter(Boolean).join(" | ");
}

function sourceFromRow(row: DbRow): CobSource {
  return {
    id: String(row.id),
    label: String(row.label),
    type: row.type as PostCobSourceType,
    mode: row.mode as PostCobSourceMode,
    status: String(row.status) as CobSource["status"],
    lastIngestedAt: typeof row.last_ingested_at === "string" ? row.last_ingested_at : null,
    configSummary: parseJsonObject(row.config_summary)
  };
}

function chatConversationFromRow(row: DbRow): ChatConversation {
  return {
    id: String(row.id),
    title: String(row.title),
    scopeHash: String(row.scope_hash),
    filters: parseJsonObject(row.filters_json),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    lastMessageAt: typeof row.last_message_at === "string" ? row.last_message_at : null,
    messageCount: typeof row.message_count === "number" ? row.message_count : undefined
  };
}

function chatMessageFromRow(row: DbRow): ChatMessage {
  const metadata = parseJsonObject(row.metadata_json);
  const result = metadata.result && typeof metadata.result === "object" && !Array.isArray(metadata.result)
    ? metadata.result as Record<string, unknown>
    : undefined;
  return {
    id: String(row.id),
    sessionId: String(row.session_id),
    role: row.role === "assistant" ? "assistant" : "user",
    content: String(row.content),
    createdAt: String(row.created_at),
    result
  };
}

function intLimit(value: number | undefined, fallback: number, max = 500): number {
  if (!value || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(Math.max(Math.trunc(value), 1), max);
}

function titleFromQuestion(question: string): string {
  const normalized = question
    .replace(/\s+/g, " ")
    .replace(/[Â¿?]/g, "")
    .trim();
  if (!normalized) {
    return "Consulta Post COB";
  }
  return normalized.length > 56 ? `${normalized.slice(0, 53).trim()}...` : normalized;
}

function uniqueConversationTitle(baseTitle: string, conversationId: string): string {
  const db = getPostCobDb();
  for (let index = 1; index <= 99; index += 1) {
    const candidate = index === 1 ? baseTitle : `${baseTitle} (${index})`;
    const row = db
      .prepare("SELECT id FROM cob_chat_conversations WHERE title = ? AND id <> ? LIMIT 1")
      .get(candidate, conversationId) as DbRow | undefined;
    if (!row) {
      return candidate;
    }
  }
  return `${baseTitle} (${randomUUID().slice(0, 4)})`;
}

const LEGACY_SOURCE_IDS = [
  "irf-live-monitor",
  "jt-file-manual",
  "tafj-log-manual",
  "generic-json-manual",
  "post-cob-webhook"
];

export function ensureDefaultSources(): void {
  const db = getPostCobDb();
  const insert = db.prepare(
    `INSERT OR IGNORE INTO cob_sources
      (id, label, type, mode, status, last_ingested_at, config_summary, created_at, updated_at)
     VALUES
      (@id, @label, @type, @mode, @status, @lastIngestedAt, @configSummary, @createdAt, @updatedAt)`
  );
  const update = db.prepare(
    `UPDATE cob_sources
     SET label = @label,
         type = @type,
         mode = @mode,
         status = CASE WHEN status = 'error' THEN status ELSE @status END,
         config_summary = @configSummary,
         updated_at = @updatedAt
     WHERE id = @id`
  );
  const seed = db.transaction(() => {
    const deleteLegacy = db.prepare("DELETE FROM cob_sources WHERE id = ?");
    for (const sourceId of LEGACY_SOURCE_IDS) {
      deleteLegacy.run(sourceId);
    }
    for (const source of getDefaultPostCobSources()) {
      const params = {
        ...source,
        configSummary: JSON.stringify(source.configSummary),
        createdAt: nowIso(),
        updatedAt: nowIso()
      };
      insert.run(params);
      update.run(params);
    }
  });
  seed();
}

export function listSources(): CobSource[] {
  ensureDefaultSources();
  const rows = getPostCobDb()
    .prepare("SELECT * FROM cob_sources ORDER BY mode, label")
    .all() as DbRow[];
  return rows.map(sourceFromRow);
}

export function createSource(input: CreateSourceInput): CobSource {
  ensureDefaultSources();
  const id = input.id?.trim() || `source-${randomUUID()}`;
  const timestamp = nowIso();
  const db = getPostCobDb();
  db.prepare(
    `INSERT INTO cob_sources
      (id, label, type, mode, status, last_ingested_at, config_summary, created_at, updated_at)
     VALUES
      (@id, @label, @type, @mode, @status, NULL, @configSummary, @createdAt, @updatedAt)`
  ).run({
    id,
    label: input.label,
    type: input.type,
    mode: input.mode,
    status: input.status ?? "enabled",
    configSummary: JSON.stringify(safeConfigSummary(input.configSummary ?? {})),
    createdAt: timestamp,
    updatedAt: timestamp
  });
  const row = db.prepare("SELECT * FROM cob_sources WHERE id = ?").get(id) as DbRow;
  return sourceFromRow(row);
}

export function createChatConversation(filters: Record<string, unknown> = {}): ChatConversation {
  const timestamp = nowIso();
  const normalizedFilters = normalizeJsonValue(filters) as Record<string, unknown>;
  const id = randomUUID();
  getPostCobDb()
    .prepare(
      `INSERT INTO cob_chat_conversations
        (id, title, scope_hash, filters_json, created_at, updated_at, last_message_at)
       VALUES
        (@id, @title, @scopeHash, @filtersJson, @createdAt, @updatedAt, NULL)`
    )
    .run({
      id,
      title: chatTitle(normalizedFilters),
      scopeHash: chatScopeHash(normalizedFilters),
      filtersJson: JSON.stringify(normalizedFilters),
      createdAt: timestamp,
      updatedAt: timestamp
    });
  const row = getPostCobDb().prepare("SELECT * FROM cob_chat_conversations WHERE id = ?").get(id) as DbRow;
  return chatConversationFromRow(row);
}

export function getChatConversation(id: string): ChatConversation | null {
  const row = getPostCobDb().prepare("SELECT * FROM cob_chat_conversations WHERE id = ?").get(id) as
    | DbRow
    | undefined;
  return row ? chatConversationFromRow(row) : null;
}

export function listChatConversations(limit = 30): ChatConversation[] {
  const rows = getPostCobDb()
    .prepare(
      `SELECT c.*, COUNT(m.id) AS message_count
       FROM cob_chat_conversations c
       LEFT JOIN cob_chat_messages m ON m.session_id = c.id
       GROUP BY c.id
       ORDER BY COALESCE(c.last_message_at, c.updated_at) DESC
       LIMIT ?`
    )
    .all(intLimit(limit, 30, 100)) as DbRow[];
  return rows.map(chatConversationFromRow);
}

export function resolveChatConversation(params: {
  conversationId?: string | null;
  filters?: Record<string, unknown>;
}): ChatConversation {
  const normalizedFilters = normalizeJsonValue(params.filters ?? {}) as Record<string, unknown>;
  const scopeHash = chatScopeHash(normalizedFilters);
  if (params.conversationId) {
    const existing = getChatConversation(params.conversationId);
    if (existing && existing.scopeHash === scopeHash) {
      return existing;
    }
  }
  return createChatConversation(normalizedFilters);
}

export function listChatMessages(sessionId: string, limit = 50): ChatMessage[] {
  const rows = getPostCobDb()
    .prepare(
      `SELECT * FROM cob_chat_messages
       WHERE session_id = ?
       ORDER BY created_at DESC
       LIMIT ?`
    )
    .all(sessionId, intLimit(limit, 50, 200)) as DbRow[];
  return rows.reverse().map(chatMessageFromRow);
}

export function insertChatMessage(params: {
  sessionId: string;
  role: ChatMessageRole;
  content: string;
  result?: Record<string, unknown>;
}): ChatMessage {
  const timestamp = nowIso();
  const id = randomUUID();
  const db = getPostCobDb();
  const tx = db.transaction(() => {
    const existingMessages = db
      .prepare("SELECT COUNT(*) AS count FROM cob_chat_messages WHERE session_id = ?")
      .get(params.sessionId) as { count?: number };
    if (params.role === "user" && Number(existingMessages.count ?? 0) === 0) {
      const title = uniqueConversationTitle(titleFromQuestion(params.content), params.sessionId);
      db.prepare("UPDATE cob_chat_conversations SET title = ?, updated_at = ? WHERE id = ?").run(
        title,
        timestamp,
        params.sessionId
      );
    }
    db.prepare(
      `INSERT INTO cob_chat_messages
        (id, session_id, role, content, metadata_json, created_at)
       VALUES
        (@id, @sessionId, @role, @content, @metadataJson, @createdAt)`
    ).run({
      id,
      sessionId: params.sessionId,
      role: params.role,
      content: params.content,
      metadataJson: JSON.stringify(params.result ? { result: params.result } : {}),
      createdAt: timestamp
    });
    db.prepare(
      `UPDATE cob_chat_conversations
       SET updated_at = ?,
           last_message_at = ?
       WHERE id = ?`
    ).run(timestamp, timestamp, params.sessionId);
  });
  tx();
  const row = db.prepare("SELECT * FROM cob_chat_messages WHERE id = ?").get(id) as DbRow;
  return chatMessageFromRow(row);
}

export function deleteChatConversation(id: string): boolean {
  const db = getPostCobDb();
  const existing = getChatConversation(id);
  if (!existing) {
    return false;
  }
  const tx = db.transaction(() => {
    db.prepare("DELETE FROM cob_chat_messages WHERE session_id = ?").run(id);
    db.prepare("DELETE FROM cob_chat_query_audit WHERE conversation_id = ?").run(id);
    db.prepare("DELETE FROM cob_chat_conversations WHERE id = ?").run(id);
  });
  tx();
  return true;
}

export function startIngestRun(sourceId: string | null, sourceType: PostCobSourceType): string {
  ensureDefaultSources();
  const id = randomUUID();
  getPostCobDb()
    .prepare(
      `INSERT INTO cob_ingest_runs
        (id, source_id, source_type, status, started_at, metadata_json)
       VALUES (?, ?, ?, 'running', ?, '{}')`
    )
    .run(id, sourceId, sourceType, nowIso());
  return id;
}

export function finishIngestRun(id: string, update: IngestRunUpdate): void {
  const finishedAt = nowIso();
  const db = getPostCobDb();
  const run = db.prepare("SELECT source_id FROM cob_ingest_runs WHERE id = ?").get(id) as
    | { source_id?: string | null }
    | undefined;
  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE cob_ingest_runs
       SET status = @status,
           finished_at = @finishedAt,
           files_processed = @filesProcessed,
           records_processed = @recordsProcessed,
           errors_count = @errorsCount,
           message = @message,
           metadata_json = @metadataJson
       WHERE id = @id`
    ).run({
      id,
      status: update.status,
      finishedAt,
      filesProcessed: update.filesProcessed,
      recordsProcessed: update.recordsProcessed,
      errorsCount: update.errorsCount,
      message: update.message ?? null,
      metadataJson: JSON.stringify(update.metadata ?? {})
    });
    if (run?.source_id && update.status === "completed") {
      db.prepare("UPDATE cob_sources SET last_ingested_at = ?, updated_at = ? WHERE id = ?").run(
        finishedAt,
        finishedAt,
        run.source_id
      );
    }
  });
  tx();
}

export function hasRawPayloadHash(hash: string): boolean {
  const row = getPostCobDb()
    .prepare("SELECT 1 AS exists_flag FROM cob_raw_payloads WHERE content_hash = ? LIMIT 1")
    .get(hash) as { exists_flag?: number } | undefined;
  return Boolean(row);
}

export function insertRawPayload(params: {
  ingestRunId: string;
  sourceId: string | null;
  sourceType: PostCobSourceType;
  sourceFile: string | null;
  contentHash: string;
  payloadJson?: unknown;
  payloadText?: string;
}): string {
  const id = randomUUID();
  getPostCobDb()
    .prepare(
      `INSERT INTO cob_raw_payloads
        (id, ingest_run_id, source_id, source_type, source_file, content_hash, payload_json, payload_text, received_at)
       VALUES
        (@id, @ingestRunId, @sourceId, @sourceType, @sourceFile, @contentHash, @payloadJson, @payloadText, @receivedAt)`
    )
    .run({
      id,
      ingestRunId: params.ingestRunId,
      sourceId: params.sourceId,
      sourceType: params.sourceType,
      sourceFile: params.sourceFile,
      contentHash: params.contentHash,
      payloadJson: params.payloadJson === undefined ? null : JSON.stringify(params.payloadJson),
      payloadText: params.payloadText ?? null,
      receivedAt: nowIso()
    });
  return id;
}

function runSummaryFromRecord(record: CanonicalCobRecord): Record<string, unknown> {
  return {
    runId: record.runId,
    businessDate: record.businessDate,
    batchDate: record.batchDate,
    companyId: record.companyId,
    serviceName: record.serviceName,
    status: record.status,
    startedAt: record.startTime,
    endedAt: record.endTime,
    sourceType: record.sourceType,
    sourceFile: record.sourceFile,
    rawRef: record.rawRef,
    updatedAt: nowIso()
  };
}

function persistRun(record: CanonicalCobRecord): void {
  getPostCobDb()
    .prepare(
      `INSERT INTO cob_runs
        (run_id, business_date, batch_date, company_id, service_name, status, started_at, ended_at, source_type, source_file, raw_ref, updated_at)
       VALUES
        (@runId, @businessDate, @batchDate, @companyId, @serviceName, @status, @startedAt, @endedAt, @sourceType, @sourceFile, @rawRef, @updatedAt)
       ON CONFLICT(run_id) DO UPDATE SET
        business_date = COALESCE(excluded.business_date, cob_runs.business_date),
        batch_date = COALESCE(excluded.batch_date, cob_runs.batch_date),
        company_id = COALESCE(excluded.company_id, cob_runs.company_id),
        service_name = COALESCE(excluded.service_name, cob_runs.service_name),
        status = COALESCE(excluded.status, cob_runs.status),
        started_at = COALESCE(excluded.started_at, cob_runs.started_at),
        ended_at = COALESCE(excluded.ended_at, cob_runs.ended_at),
        source_type = COALESCE(excluded.source_type, cob_runs.source_type),
        source_file = COALESCE(excluded.source_file, cob_runs.source_file),
        raw_ref = COALESCE(excluded.raw_ref, cob_runs.raw_ref),
        updated_at = excluded.updated_at`
    )
    .run(runSummaryFromRecord(record));
}

function insertJobRun(record: CanonicalCobRecord): void {
  getPostCobDb()
    .prepare(
      `INSERT INTO cob_job_runs
        (id, run_id, business_date, batch_date, company_id, service_name, job_name, stage, status,
         start_time, end_time, elapsed_seconds, throughput, records_processed, total_commits, lock_collisions,
         runtime_ms, infra_time_ms, idle_time_ms, memory_mb, app_cpu_percent, db_cpu_percent,
         error_code, error_message, source_type, source_file, raw_ref, created_at)
       VALUES
        (@id, @runId, @businessDate, @batchDate, @companyId, @serviceName, @jobName, @stage, @status,
         @startTime, @endTime, @elapsedSeconds, @throughput, @recordsProcessed, @totalCommits, @lockCollisions,
         @runtimeMs, @infraTimeMs, @idleTimeMs, @memoryMb, @appCpuPercent, @dbCpuPercent,
         @errorCode, @errorMessage, @sourceType, @sourceFile, @rawRef, @createdAt)`
    )
    .run({
      ...record,
      id: randomUUID(),
      createdAt: nowIso()
    });
}

function persistReportRun(report: CanonicalReportRow): void {
  getPostCobDb()
    .prepare(
      `INSERT INTO cob_runs
        (run_id, business_date, batch_date, company_id, service_name, status, started_at, ended_at, source_type, source_file, raw_ref, updated_at)
       VALUES
        (@runId, @businessDate, @batchDate, @companyId, @serviceName, 'COMPLETED', @startedAt, @endedAt, @sourceType, @sourceFile, @rawRef, @updatedAt)
       ON CONFLICT(run_id) DO UPDATE SET
        business_date = COALESCE(excluded.business_date, cob_runs.business_date),
        batch_date = COALESCE(excluded.batch_date, cob_runs.batch_date),
        company_id = COALESCE(excluded.company_id, cob_runs.company_id),
        status = COALESCE(excluded.status, cob_runs.status),
        started_at = COALESCE(excluded.started_at, cob_runs.started_at),
        ended_at = COALESCE(excluded.ended_at, cob_runs.ended_at),
        source_type = COALESCE(excluded.source_type, cob_runs.source_type),
        source_file = COALESCE(excluded.source_file, cob_runs.source_file),
        raw_ref = COALESCE(excluded.raw_ref, cob_runs.raw_ref),
        updated_at = excluded.updated_at`
    )
    .run({
      runId: report.runId,
      businessDate: report.businessDate,
      batchDate: report.batchDate,
      companyId: report.companyId,
      serviceName: report.batch,
      startedAt: report.startTime,
      endedAt: report.endTime,
      sourceType: report.sourceType,
      sourceFile: report.sourceFile,
      rawRef: report.rawRef,
      updatedAt: nowIso()
    });
}

function insertReportRow(report: CanonicalReportRow): void {
  getPostCobDb()
    .prepare(
      `INSERT INTO cob_report_rows
        (id, run_id, business_date, batch_date, company_id, batch, report_type, report_name,
         enq_user, report_printer, start_time, end_time, elapsed_seconds, utc_date, correlation_id,
         source_type, source_file, raw_ref, raw_json, created_at)
       VALUES
        (@id, @runId, @businessDate, @batchDate, @companyId, @batch, @reportType, @reportName,
         @enqUser, @reportPrinter, @startTime, @endTime, @elapsedSeconds, @utcDate, @correlationId,
         @sourceType, @sourceFile, @rawRef, @rawJson, @createdAt)`
    )
    .run({
      id: randomUUID(),
      ...report,
      rawJson: JSON.stringify(report.raw),
      createdAt: nowIso()
    });
}

function insertStageSnapshot(record: CanonicalCobRecord): void {
  if (!record.stage) {
    return;
  }
  getPostCobDb()
    .prepare(
      `INSERT INTO cob_stage_snapshots
        (id, run_id, business_date, batch_date, company_id, service_name, stage, status,
         elapsed_seconds, throughput, records_processed, runtime_ms, source_type, source_file, raw_ref, created_at)
       VALUES
        (@id, @runId, @businessDate, @batchDate, @companyId, @serviceName, @stage, @status,
         @elapsedSeconds, @throughput, @recordsProcessed, @runtimeMs, @sourceType, @sourceFile, @rawRef, @createdAt)`
    )
    .run({
      id: randomUUID(),
      ...record,
      createdAt: nowIso()
    });
}

function insertServiceSnapshot(record: CanonicalCobRecord): void {
  if (!record.serviceName) {
    return;
  }
  getPostCobDb()
    .prepare(
      `INSERT INTO cob_service_snapshots
        (id, run_id, business_date, batch_date, company_id, service_name, status,
         throughput, records_processed, runtime_ms, memory_mb, app_cpu_percent, db_cpu_percent,
         source_type, source_file, raw_ref, created_at)
       VALUES
        (@id, @runId, @businessDate, @batchDate, @companyId, @serviceName, @status,
         @throughput, @recordsProcessed, @runtimeMs, @memoryMb, @appCpuPercent, @dbCpuPercent,
         @sourceType, @sourceFile, @rawRef, @createdAt)`
    )
    .run({
      id: randomUUID(),
      ...record,
      createdAt: nowIso()
    });
}

function insertLogEntry(log: CanonicalLogEntry): void {
  getPostCobDb()
    .prepare(
      `INSERT INTO cob_log_entries
        (id, run_id, business_date, batch_date, company_id, service_name, job_name, stage, level,
         message, error_code, logged_at, source_type, source_file, raw_ref, created_at)
       VALUES
        (@id, @runId, @businessDate, @batchDate, @companyId, @serviceName, @jobName, @stage, @level,
         @message, @errorCode, @loggedAt, @sourceType, @sourceFile, @rawRef, @createdAt)`
    )
    .run({
      id: randomUUID(),
      ...log,
      createdAt: nowIso()
    });
}

export function persistParsedPayload(parsed: ParsedPostCobPayload): number {
  const db = getPostCobDb();
  const tx = db.transaction(() => {
    for (const record of parsed.records) {
      persistRun(record);
      insertJobRun(record);
      insertStageSnapshot(record);
      insertServiceSnapshot(record);
    }
    for (const report of parsed.reports) {
      persistReportRun(report);
      insertReportRow(report);
    }
    for (const log of parsed.logs) {
      insertLogEntry(log);
    }
  });
  tx();
  return parsed.records.length + parsed.reports.length + parsed.logs.length;
}

function addFilterClauses(
  filters: PostCobFilters,
  alias = ""
): {
  where: string;
  params: unknown[];
} {
  const prefix = alias ? `${alias}.` : "";
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (filters.businessDate) {
    clauses.push(`${prefix}business_date = ?`);
    params.push(filters.businessDate);
  }
  if (filters.companyId) {
    clauses.push(`${prefix}company_id = ?`);
    params.push(filters.companyId);
  }
  if (filters.serviceName) {
    clauses.push(`${prefix}service_name LIKE ?`);
    params.push(`%${filters.serviceName}%`);
  }
  if (filters.jobName) {
    clauses.push(`${prefix}job_name LIKE ?`);
    params.push(`%${filters.jobName}%`);
  }
  if (filters.sourceType) {
    clauses.push(`${prefix}source_type = ?`);
    params.push(filters.sourceType);
  }
  if (filters.runId) {
    clauses.push(`${prefix}run_id = ?`);
    params.push(filters.runId);
  }
  return {
    where: clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "",
    params
  };
}

function addRunFilterClauses(filters: PostCobFilters): {
  where: string;
  params: unknown[];
} {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (filters.businessDate) {
    clauses.push("r.business_date = ?");
    params.push(filters.businessDate);
  }
  if (filters.companyId) {
    clauses.push("r.company_id = ?");
    params.push(filters.companyId);
  }
  if (filters.serviceName) {
    clauses.push("(r.service_name LIKE ? OR j.service_name LIKE ?)");
    params.push(`%${filters.serviceName}%`, `%${filters.serviceName}%`);
  }
  if (filters.jobName) {
    clauses.push("j.job_name LIKE ?");
    params.push(`%${filters.jobName}%`);
  }
  if (filters.sourceType) {
    clauses.push("(r.source_type = ? OR j.source_type = ?)");
    params.push(filters.sourceType, filters.sourceType);
  }
  if (filters.runId) {
    clauses.push("r.run_id = ?");
    params.push(filters.runId);
  }
  return {
    where: clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "",
    params
  };
}

function camelRun(row: DbRow): Record<string, unknown> {
  return {
    runId: row.run_id,
    businessDate: row.business_date,
    batchDate: row.batch_date,
    companyId: row.company_id,
    serviceName: row.service_name,
    status: row.status,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    sourceType: row.source_type,
    sourceFile: row.source_file,
    rawRef: row.raw_ref,
    updatedAt: row.updated_at,
    jobCount: row.job_count,
    errorCount: row.error_count,
    totalRuntimeMs: row.total_runtime_ms
  };
}

function camelJob(row: DbRow): Record<string, unknown> {
  return {
    id: row.id,
    runId: row.run_id,
    businessDate: row.business_date,
    batchDate: row.batch_date,
    companyId: row.company_id,
    serviceName: row.service_name,
    jobName: row.job_name,
    stage: row.stage,
    status: row.status,
    startTime: row.start_time,
    endTime: row.end_time,
    elapsedSeconds: row.elapsed_seconds,
    throughput: row.throughput,
    recordsProcessed: row.records_processed,
    totalCommits: row.total_commits,
    lockCollisions: row.lock_collisions,
    runtimeMs: row.runtime_ms,
    infraTimeMs: row.infra_time_ms,
    idleTimeMs: row.idle_time_ms,
    memoryMb: row.memory_mb,
    appCpuPercent: row.app_cpu_percent,
    dbCpuPercent: row.db_cpu_percent,
    errorCode: row.error_code,
    errorMessage: row.error_message,
    sourceType: row.source_type,
    sourceFile: row.source_file,
    rawRef: row.raw_ref,
    createdAt: row.created_at
  };
}

function camelLog(row: DbRow): Record<string, unknown> {
  return {
    id: row.id,
    runId: row.run_id,
    businessDate: row.business_date,
    batchDate: row.batch_date,
    companyId: row.company_id,
    serviceName: row.service_name,
    jobName: row.job_name,
    stage: row.stage,
    level: row.level,
    message: row.message,
    errorCode: row.error_code,
    loggedAt: row.logged_at,
    sourceType: row.source_type,
    sourceFile: row.source_file,
    rawRef: row.raw_ref,
    createdAt: row.created_at
  };
}

function camelReport(row: DbRow): Record<string, unknown> {
  return {
    id: row.id,
    runId: row.run_id,
    businessDate: row.business_date,
    batchDate: row.batch_date,
    companyId: row.company_id,
    batch: row.batch,
    reportType: row.report_type,
    reportName: row.report_name,
    enqUser: row.enq_user,
    reportPrinter: row.report_printer,
    startTime: row.start_time,
    endTime: row.end_time,
    elapsedSeconds: row.elapsed_seconds,
    utcDate: row.utc_date,
    correlationId: row.correlation_id,
    sourceType: row.source_type,
    sourceFile: row.source_file,
    rawRef: row.raw_ref,
    createdAt: row.created_at
  };
}

function distinctStrings(sql: string, params: unknown[] = []): string[] {
  const rows = getPostCobDb().prepare(sql).all(...params) as Array<{ value?: unknown }>;
  return rows
    .map((row) => (typeof row.value === "string" ? row.value.trim() : ""))
    .filter((value) => value.length > 0);
}

function catalogWhere(
  filters: PostCobFilters,
  fields: Array<keyof PostCobFilters>,
  fieldMap: Partial<Record<keyof PostCobFilters, string>>
): {
  where: string;
  params: unknown[];
} {
  const clauses: string[] = [];
  const params: unknown[] = [];
  for (const field of fields) {
    const value = filters[field];
    const column = fieldMap[field];
    if (typeof value === "string" && value.trim().length > 0 && column) {
      clauses.push(`${column} = ?`);
      params.push(value.trim());
    }
  }
  return {
    where: clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "",
    params
  };
}

function unionCatalogWhere(filters: PostCobFilters): {
  jobWhere: string;
  jobParams: unknown[];
  reportWhere: string;
  reportParams: unknown[];
} {
  const includeJobs = filters.sourceType !== "report-csv" && !filters.reportName;
  const includeReports = filters.sourceType !== "job-time-csv" && !filters.jobName && !filters.serviceName;
  const commonFields: Array<keyof PostCobFilters> = ["businessDate", "companyId"];
  const job = includeJobs
    ? catalogWhere(filters, [...commonFields, "serviceName", "jobName"], {
        businessDate: "business_date",
        companyId: "company_id",
        serviceName: "service_name",
        jobName: "job_name"
      })
    : { where: "WHERE 1 = 0", params: [] };
  const report = includeReports
    ? catalogWhere(filters, [...commonFields, "reportName"], {
        businessDate: "business_date",
        companyId: "company_id",
        reportName: "report_name"
      })
    : { where: "WHERE 1 = 0", params: [] };
  return {
    jobWhere: job.where,
    jobParams: job.params,
    reportWhere: report.where,
    reportParams: report.params
  };
}

export function getPostCobCatalogs(filters: PostCobFilters = {}): PostCobCatalogs {
  const db = getPostCobDb();
  const commonFields: Array<keyof PostCobFilters> = ["businessDate", "companyId"];
  const jobBase = catalogWhere(filters, commonFields, {
    businessDate: "business_date",
    companyId: "company_id"
  });
  const reportBase = catalogWhere(filters, commonFields, {
    businessDate: "business_date",
    companyId: "company_id"
  });
  const batchesFilter = filters.reportName || filters.sourceType === "report-csv"
    ? { where: "WHERE 1 = 0", params: [] as unknown[] }
    : catalogWhere(filters, [...commonFields, "jobName"], {
        businessDate: "business_date",
        companyId: "company_id",
        jobName: "job_name"
      });
  const jobsFilter = filters.reportName || filters.sourceType === "report-csv"
    ? { where: "WHERE 1 = 0", params: [] as unknown[] }
    : catalogWhere(filters, [...commonFields, "serviceName"], {
        businessDate: "business_date",
        companyId: "company_id",
        serviceName: "service_name"
      });
  const reportsFilter = filters.serviceName || filters.jobName || filters.sourceType === "job-time-csv"
    ? { where: "WHERE 1 = 0", params: [] as unknown[] }
    : catalogWhere(filters, commonFields, {
        businessDate: "business_date",
        companyId: "company_id"
      });
  const union = unionCatalogWhere(filters);

  const jobCount = db
    .prepare(`SELECT COUNT(*) AS count FROM cob_job_runs ${jobBase.where}`)
    .get(...jobBase.params) as { count?: number };
  const reportCount = db
    .prepare(`SELECT COUNT(*) AS count FROM cob_report_rows ${reportBase.where}`)
    .get(...reportBase.params) as { count?: number };

  return {
    businessDates: distinctStrings(
      `SELECT DISTINCT value FROM (
         SELECT business_date AS value FROM cob_job_runs ${union.jobWhere}
         UNION
         SELECT business_date AS value FROM cob_report_rows ${union.reportWhere}
       ) WHERE value IS NOT NULL ORDER BY value DESC`,
      [...union.jobParams, ...union.reportParams]
    ),
    companyIds: distinctStrings(
      `SELECT DISTINCT value FROM (
         SELECT company_id AS value FROM cob_job_runs ${union.jobWhere}
         UNION
         SELECT company_id AS value FROM cob_report_rows ${union.reportWhere}
       ) WHERE value IS NOT NULL ORDER BY value`,
      [...union.jobParams, ...union.reportParams]
    ),
    batches: distinctStrings(
      `SELECT DISTINCT value FROM (
         SELECT service_name AS value FROM cob_job_runs ${batchesFilter.where}
       ) WHERE value IS NOT NULL ORDER BY value`,
      batchesFilter.params
    ),
    jobNames: distinctStrings(
      `SELECT DISTINCT value FROM (
         SELECT job_name AS value FROM cob_job_runs ${jobsFilter.where}
       ) WHERE value IS NOT NULL ORDER BY value`,
      jobsFilter.params
    ),
    reportNames: distinctStrings(
      `SELECT DISTINCT value FROM (
         SELECT report_name AS value FROM cob_report_rows ${reportsFilter.where}
       ) WHERE value IS NOT NULL ORDER BY value`,
      reportsFilter.params
    ),
    hasJobData: Number(jobCount.count ?? 0) > 0,
    hasReportData: Number(reportCount.count ?? 0) > 0
  };
}

export function listRuns(filters: PostCobFilters): Record<string, unknown>[] {
  const { where, params } = addRunFilterClauses(filters);
  const limit = intLimit(filters.limit, 50);
  const rows = getPostCobDb()
    .prepare(
      `SELECT r.*,
              COUNT(j.id) AS job_count,
              SUM(CASE WHEN j.error_code IS NOT NULL OR j.error_message IS NOT NULL THEN 1 ELSE 0 END) AS error_count,
              SUM(j.runtime_ms) AS total_runtime_ms
       FROM cob_runs r
       LEFT JOIN cob_job_runs j ON j.run_id = r.run_id
       ${where}
       GROUP BY r.run_id
       ORDER BY COALESCE(r.business_date, r.updated_at) DESC, r.updated_at DESC
       LIMIT ?`
    )
    .all(...params, limit) as DbRow[];
  return rows.map(camelRun);
}

export function getRunDetails(runId: string): Record<string, unknown> | null {
  const run = getPostCobDb().prepare("SELECT * FROM cob_runs WHERE run_id = ?").get(runId) as
    | DbRow
    | undefined;
  if (!run) {
    return null;
  }
  const jobs = getPostCobDb()
    .prepare("SELECT * FROM cob_job_runs WHERE run_id = ? ORDER BY COALESCE(runtime_ms, 0) DESC")
    .all(runId) as DbRow[];
  const logs = getPostCobDb()
    .prepare("SELECT * FROM cob_log_entries WHERE run_id = ? ORDER BY COALESCE(logged_at, created_at) DESC LIMIT 100")
    .all(runId) as DbRow[];
  const reports = getPostCobDb()
    .prepare("SELECT * FROM cob_report_rows WHERE run_id = ? ORDER BY COALESCE(elapsed_seconds, 0) DESC LIMIT 200")
    .all(runId) as DbRow[];
  return {
    ...camelRun(run),
    jobs: jobs.map(camelJob),
    reports: reports.map(camelReport),
    logs: logs.map(camelLog)
  };
}

export function listJobs(filters: PostCobFilters): Record<string, unknown>[] {
  const { where, params } = addFilterClauses(filters);
  const limit = intLimit(filters.limit, 50);
  const rows = getPostCobDb()
    .prepare(`SELECT * FROM cob_job_runs ${where} ORDER BY COALESCE(runtime_ms, elapsed_seconds * 1000, 0) DESC LIMIT ?`)
    .all(...params, limit) as DbRow[];
  return rows.map(camelJob);
}

export function listJobStages(filters: PostCobFilters): string[] {
  const { where, params } = addFilterClauses(filters);
  return distinctStrings(
    `SELECT DISTINCT stage AS value
     FROM cob_job_runs
     ${where}
     ORDER BY stage`,
    params
  );
}

export function listJobsByStage(filters: PostCobFilters, stage: string, limit = 50): Record<string, unknown>[] {
  const base = addFilterClauses(filters);
  const clauses = base.where ? [base.where.replace(/^WHERE\s+/, "")] : [];
  const params = [...base.params, stage];
  clauses.push("stage = ?");
  const where = `WHERE ${clauses.join(" AND ")}`;
  const rows = getPostCobDb()
    .prepare(`SELECT * FROM cob_job_runs ${where} ORDER BY COALESCE(runtime_ms, elapsed_seconds * 1000, 0) DESC LIMIT ?`)
    .all(...params, intLimit(limit, 50)) as DbRow[];
  return rows.map(camelJob);
}

export function listJobsByStagePrefix(
  filters: PostCobFilters,
  stagePrefix: string,
  limit = 500
): Record<string, unknown>[] {
  const base = addFilterClauses(filters);
  const clauses = base.where ? [base.where.replace(/^WHERE\s+/, "")] : [];
  const params = [...base.params, `${stagePrefix}%`];
  clauses.push("stage LIKE ?");
  const where = `WHERE ${clauses.join(" AND ")}`;
  const rows = getPostCobDb()
    .prepare(
      `SELECT * FROM cob_job_runs
       ${where}
       ORDER BY COALESCE(elapsed_seconds, runtime_ms / 1000, 0) ASC,
                COALESCE(service_name, ''),
                COALESCE(job_name, '')`
    )
    .all(...params) as DbRow[];
  return rows.slice(0, intLimit(limit, 500)).map(camelJob);
}

export function listReports(filters: PostCobFilters): Record<string, unknown>[] {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (filters.businessDate) {
    clauses.push("business_date = ?");
    params.push(filters.businessDate);
  }
  if (filters.companyId) {
    clauses.push("company_id = ?");
    params.push(filters.companyId);
  }
  if (filters.serviceName) {
    clauses.push("batch LIKE ?");
    params.push(`%${filters.serviceName}%`);
  }
  if (filters.reportName) {
    clauses.push("report_name LIKE ?");
    params.push(`%${filters.reportName}%`);
  }
  if (filters.sourceType) {
    clauses.push("source_type = ?");
    params.push(filters.sourceType);
  }
  if (filters.runId) {
    clauses.push("run_id = ?");
    params.push(filters.runId);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const limit = intLimit(filters.limit, 50);
  const rows = getPostCobDb()
    .prepare(`SELECT * FROM cob_report_rows ${where} ORDER BY COALESCE(elapsed_seconds, 0) DESC, report_name LIMIT ?`)
    .all(...params, limit) as DbRow[];
  return rows.map(camelReport);
}

export function listLogs(filters: PostCobFilters & { level?: string }): Record<string, unknown>[] {
  const base = addFilterClauses(filters);
  const clauses = base.where ? [base.where.replace(/^WHERE\s+/, "")] : [];
  const params = [...base.params];
  if (filters.level) {
    clauses.push("level = ?");
    params.push(filters.level);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const limit = intLimit(filters.limit, 100);
  const rows = getPostCobDb()
    .prepare(`SELECT * FROM cob_log_entries ${where} ORDER BY COALESCE(logged_at, created_at) DESC LIMIT ?`)
    .all(...params, limit) as DbRow[];
  return rows.map(camelLog);
}

export function getPostCobSummary(filters: PostCobFilters): Record<string, unknown> {
  const db = getPostCobDb();
  const jobsFilter = addFilterClauses(filters);
  const runsFilter = addRunFilterClauses(filters);
  const reportClauses: string[] = [];
  const reportParams: unknown[] = [];
  if (filters.businessDate) {
    reportClauses.push("business_date = ?");
    reportParams.push(filters.businessDate);
  }
  if (filters.companyId) {
    reportClauses.push("company_id = ?");
    reportParams.push(filters.companyId);
  }
  if (filters.serviceName) {
    reportClauses.push("batch LIKE ?");
    reportParams.push(`%${filters.serviceName}%`);
  }
  if (filters.reportName) {
    reportClauses.push("report_name LIKE ?");
    reportParams.push(`%${filters.reportName}%`);
  }
  if (filters.sourceType) {
    reportClauses.push("source_type = ?");
    reportParams.push(filters.sourceType);
  }
  const reportsWhere = reportClauses.length > 0 ? `WHERE ${reportClauses.join(" AND ")}` : "";
  const businessRows = db
    .prepare(
      `WITH job_summary AS (
         SELECT business_date,
                COUNT(DISTINCT run_id) AS run_count,
                COUNT(*) AS job_count,
                SUM(COALESCE(runtime_ms, elapsed_seconds * 1000, 0)) AS total_runtime_ms,
                SUM(CASE WHEN error_code IS NOT NULL OR error_message IS NOT NULL OR UPPER(COALESCE(status, '')) LIKE '%ERR%' THEN 1 ELSE 0 END) AS error_count,
                0 AS report_count
         FROM cob_job_runs
         ${jobsFilter.where}
         GROUP BY business_date
       ),
       report_summary AS (
         SELECT business_date,
                COUNT(DISTINCT run_id) AS run_count,
                0 AS job_count,
                0 AS total_runtime_ms,
                0 AS error_count,
                COUNT(*) AS report_count
         FROM cob_report_rows
         ${reportsWhere}
         GROUP BY business_date
       )
       SELECT business_date AS businessDate,
              SUM(run_count) AS runCount,
              SUM(job_count) AS jobCount,
              SUM(report_count) AS reportCount,
              SUM(total_runtime_ms) AS totalRuntimeMs,
              SUM(error_count) AS errorCount
       FROM (
         SELECT * FROM job_summary
         UNION ALL
         SELECT * FROM report_summary
       )
       GROUP BY business_date
       ORDER BY business_date DESC
       LIMIT 30`
    )
    .all(...jobsFilter.params, ...reportParams) as DbRow[];
  const topJobs = listJobs({ ...filters, limit: 10 });
  const recentLogs = listLogs({ ...filters, limit: 10 });
  const topReports = listReports({ ...filters, limit: 10 });
  const runCounts = db
    .prepare(
      `SELECT COUNT(DISTINCT r.run_id) AS runCount,
              COUNT(j.id) AS jobCount,
              SUM(CASE WHEN j.error_code IS NOT NULL OR j.error_message IS NOT NULL THEN 1 ELSE 0 END) AS errorCount
      FROM cob_runs r
      LEFT JOIN cob_job_runs j ON j.run_id = r.run_id
      ${runsFilter.where}`
    )
    .get(...runsFilter.params) as DbRow;
  const reportCounts = db
    .prepare(
      `SELECT COUNT(*) AS reportCount,
              COUNT(DISTINCT report_name) AS distinctReportCount,
              SUM(COALESCE(elapsed_seconds, 0)) AS reportElapsedSeconds
       FROM cob_report_rows
       ${reportsWhere}`
    )
    .get(...reportParams) as DbRow;
  const lastIngest = db
    .prepare("SELECT * FROM cob_ingest_runs ORDER BY started_at DESC LIMIT 1")
    .get() as DbRow | undefined;

  return {
    sqlite: getPostCobDbInfo(),
    totals: {
      runs: runCounts.runCount ?? 0,
      jobs: runCounts.jobCount ?? 0,
      reports: reportCounts.reportCount ?? 0,
      distinctReports: reportCounts.distinctReportCount ?? 0,
      reportElapsedSeconds: reportCounts.reportElapsedSeconds ?? 0,
      errors: runCounts.errorCount ?? 0
    },
    byBusinessDate: businessRows,
    catalogs: getPostCobCatalogs(filters),
    topJobs,
    topReports,
    recentLogs,
    lastIngest: lastIngest
      ? {
          id: lastIngest.id,
          sourceId: lastIngest.source_id,
          sourceType: lastIngest.source_type,
          status: lastIngest.status,
          startedAt: lastIngest.started_at,
          finishedAt: lastIngest.finished_at,
          filesProcessed: lastIngest.files_processed,
          recordsProcessed: lastIngest.records_processed,
          errorsCount: lastIngest.errors_count,
          message: lastIngest.message
        }
      : null
  };
}

export function insertChatAudit(params: {
  conversationId?: string | null;
  question: string;
  sql?: string | null;
  notes?: string | null;
  status: "ok" | "error";
  rowCount?: number;
  errorMessage?: string | null;
  filters?: Record<string, unknown>;
}): void {
  getPostCobDb()
    .prepare(
      `INSERT INTO cob_chat_query_audit
        (id, conversation_id, question, sql, notes, status, row_count, error_message, filters_json, created_at)
       VALUES
        (@id, @conversationId, @question, @sql, @notes, @status, @rowCount, @errorMessage, @filtersJson, @createdAt)`
    )
    .run({
      id: randomUUID(),
      conversationId: params.conversationId ?? null,
      question: params.question,
      sql: params.sql ?? null,
      notes: params.notes ?? null,
      status: params.status,
      rowCount: params.rowCount ?? 0,
      errorMessage: params.errorMessage ?? null,
      filtersJson: JSON.stringify(params.filters ?? {}),
      createdAt: nowIso()
    });
}

export function querySql(sql: string): {
  columns: string[];
  rows: Record<string, unknown>[];
} {
  const statement = getPostCobDb().prepare(sql);
  const rows = statement.all() as Record<string, unknown>[];
  const columns = rows.length > 0 ? Object.keys(rows[0]) : statement.columns().map((column) => column.name);
  return { columns, rows };
}
