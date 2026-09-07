import { getEnv } from "@/lib/server/env";
import { getDbPromptStatus, getRelevantDbPromptContext, type DbPromptSource } from "@/lib/server/post-cob/db-prompts";
import { POST_COB_ALLOWED_TABLES } from "@/lib/server/post-cob/schema";
import {
  getPostCobSummary,
  insertChatMessage,
  insertChatAudit,
  listChatMessages,
  listJobStages,
  listJobsByStage,
  listJobsByStagePrefix,
  listJobs,
  listLogs,
  listReports,
  listRuns,
  querySql,
  resolveChatConversation,
  type PostCobFilters
} from "@/lib/server/post-cob/repository";

export type ChatHistoryItem = {
  role: "user" | "assistant";
  content: string;
};

export type ChatbotAskParams = {
  question: string;
  history?: ChatHistoryItem[];
  filters?: Record<string, unknown>;
  conversationId?: string;
};

export type SqlPlan = {
  sql: string;
  notes: string;
};

export type ChatbotAskResult = {
  mode: "sql" | "knowledge" | "analysis" | "hybrid";
  conversationId: string;
  sql: string;
  notes: string;
  columns: string[];
  rows: Record<string, unknown>[];
  rowCount: number;
  display: "text" | "table";
  text: string;
  sources?: DbPromptSource[];
};

type LlmChatPayload = {
  choices?: Array<{ message?: { content?: string } }>;
  error?: { message?: string };
  rawText?: string;
};

type LlmModelsPayload = {
  data?: Array<{ id?: string; type?: string; object?: string }>;
  rawText?: string;
};

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 500;
const SQL_LLM_MAX_TOKENS = 500;
const KNOWLEDGE_LLM_MAX_TOKENS = 650;
const ANALYSIS_LLM_MAX_TOKENS = 1000;
const HYBRID_LLM_MAX_TOKENS = 900;
const KNOWLEDGE_PROMPT_CHARS = 2_800;
const ANALYSIS_PROMPT_CHARS = 1_600;
const HYBRID_PROMPT_CHARS = 1_200;
const SQL_USER_PROMPT_CHARS = 5_000;
const KNOWLEDGE_USER_PROMPT_CHARS = 3_800;
const ANALYSIS_USER_PROMPT_CHARS = 4_500;
const HYBRID_USER_PROMPT_CHARS = 4_200;
const ANALYSIS_DATA_CHARS = 3_400;
const HYBRID_DATA_CHARS = 2_800;
const FORBIDDEN_SQL = [
  "insert",
  "update",
  "delete",
  "drop",
  "alter",
  "create",
  "replace",
  "truncate",
  "pragma",
  "attach",
  "detach",
  "vacuum",
  "reindex",
  "analyze"
];

const COB_STAGE_SEQUENCE = [
  {
    ordinal: 1,
    name: "Application",
    stagePrefix: "A"
  },
  {
    ordinal: 2,
    name: "System Wide",
    stagePrefix: "S"
  },
  {
    ordinal: 3,
    name: "Reporting",
    stagePrefix: "R"
  },
  {
    ordinal: 4,
    name: "Start of Day",
    stagePrefix: "D"
  },
  {
    ordinal: 5,
    name: "Online",
    stagePrefix: "O"
  }
] as const;

const CHAT_SCHEMA = `
Allowed SQLite tables:
- cob_runs(run_id, business_date, batch_date, company_id, service_name, status, started_at, ended_at, source_type, source_file, raw_ref, updated_at)
- cob_job_runs(id, run_id, business_date, batch_date, company_id, service_name, job_name, stage, status, start_time, end_time, elapsed_seconds, throughput, records_processed, total_commits, lock_collisions, runtime_ms, infra_time_ms, idle_time_ms, memory_mb, app_cpu_percent, db_cpu_percent, error_code, error_message, source_type, source_file, raw_ref, created_at)
- cob_report_rows(id, run_id, business_date, batch_date, company_id, batch, report_type, report_name, enq_user, report_printer, start_time, end_time, elapsed_seconds, utc_date, correlation_id, source_type, source_file, raw_ref, raw_json, created_at)
- cob_stage_snapshots(id, run_id, business_date, batch_date, company_id, service_name, stage, status, elapsed_seconds, throughput, records_processed, runtime_ms, source_type, source_file, raw_ref, created_at)
- cob_service_snapshots(id, run_id, business_date, batch_date, company_id, service_name, status, throughput, records_processed, runtime_ms, memory_mb, app_cpu_percent, db_cpu_percent, source_type, source_file, raw_ref, created_at)
- cob_agent_metrics(id, run_id, business_date, service_name, status, runtime_ms, idle_time_ms, memory_mb, app_cpu_percent, source_type, source_file, raw_ref, created_at)
- cob_control_list_metrics(id, run_id, business_date, control_name, status, records_processed, error_code, error_message, source_type, source_file, raw_ref, created_at)
- cob_log_entries(id, run_id, business_date, batch_date, company_id, service_name, job_name, stage, level, message, error_code, logged_at, source_type, source_file, raw_ref, created_at)
- cob_sources(id, label, type, mode, status, last_ingested_at, config_summary, created_at, updated_at)
- cob_ingest_runs(id, source_id, source_type, status, started_at, finished_at, files_processed, records_processed, errors_count, message, metadata_json)
`;

function stripJsonFence(content: string): string {
  const trimmed = content.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced?.[1]?.trim() ?? trimmed;
}

export function parseSqlPlanFromLlm(content: string): SqlPlan {
  const raw = stripJsonFence(content);
  let parsed: Partial<SqlPlan>;
  try {
    parsed = JSON.parse(raw) as Partial<SqlPlan>;
  } catch {
    throw new Error("El LLM no devolvio una consulta SQL valida en JSON. Reformula la pregunta o usa filtros mas especificos.");
  }
  if (typeof parsed.sql !== "string" || typeof parsed.notes !== "string") {
    throw new Error('LLM response must be strict JSON: { "sql": "...", "notes": "..." }.');
  }
  return {
    sql: parsed.sql,
    notes: parsed.notes
  };
}

function normalizeSql(sql: string): string {
  let normalized = sql.trim();
  if (normalized.endsWith(";")) {
    normalized = normalized.slice(0, -1).trim();
  }
  return normalized;
}

function referencedTables(sql: string): string[] {
  const tables = new Set<string>();
  const pattern = /\b(?:from|join)\s+("?[A-Za-z_][A-Za-z0-9_]*"?)(?:\s+|$)/gi;
  for (const match of sql.matchAll(pattern)) {
    const table = (match[1] ?? "").replace(/"/g, "");
    if (table) {
      tables.add(table);
    }
  }
  return [...tables];
}

function cteNames(sql: string): string[] {
  if (!/^\s*with\b/i.test(sql)) {
    return [];
  }
  const names = new Set<string>();
  for (const match of sql.matchAll(/\b([A-Za-z_][A-Za-z0-9_]*)\s+AS\s*\(/gi)) {
    const name = match[1];
    if (name.toLowerCase() !== "as") {
      names.add(name);
    }
  }
  return [...names];
}

function hasLimit(sql: string): boolean {
  return /\blimit\s+\d+\b/i.test(sql);
}

function assertLimitBounds(sql: string): void {
  for (const match of sql.matchAll(/\blimit\s+(\d+)\b/gi)) {
    const value = Number(match[1]);
    if (!Number.isFinite(value) || value < 1 || value > MAX_LIMIT) {
      throw new Error(`SQL LIMIT must be between 1 and ${MAX_LIMIT}.`);
    }
  }
}

export function validateAndFinalizeSql(sql: string): string {
  const normalized = normalizeSql(sql);
  const lower = normalized.toLowerCase();
  if (!/^(select|with)\b/i.test(normalized)) {
    throw new Error("Only SELECT or WITH queries are allowed.");
  }
  if (normalized.includes(";")) {
    throw new Error("Multiple SQL statements are not allowed.");
  }
  if (/(--|\/\*|\*\/)/.test(normalized)) {
    throw new Error("SQL comments are not allowed.");
  }
  for (const keyword of FORBIDDEN_SQL) {
    if (new RegExp(`\\b${keyword}\\b`, "i").test(lower)) {
      throw new Error(`Forbidden SQL keyword: ${keyword.toUpperCase()}.`);
    }
  }

  const allowed = new Set<string>([...POST_COB_ALLOWED_TABLES, ...cteNames(normalized)]);
  for (const table of referencedTables(normalized)) {
    if (!allowed.has(table)) {
      throw new Error(`Table is not allowed: ${table}.`);
    }
  }

  assertLimitBounds(normalized);
  return hasLimit(normalized) ? normalized : `${normalized} LIMIT ${DEFAULT_LIMIT}`;
}

function buildPrompt(params: ChatbotAskParams): string {
  return [
    "You generate read-only SQLite SQL for a COB post-mortem analytics database.",
    "Return strict JSON only with this shape: { \"sql\": \"...\", \"notes\": \"...\" }.",
    "The SQL must be a single SELECT or WITH query. Never write INSERT, UPDATE, DELETE, DDL, PRAGMA, ATTACH, or multiple statements.",
    "Use friendly output aliases when possible. Do not convert seconds to minutes or hours unless the user explicitly asks for that conversion.",
    "If the user explicitly asks for mm:ss from duration seconds, use printf('%02d:%02d', CAST(seconds / 60 AS INTEGER), CAST(seconds % 60 AS INTEGER)); do not use date/time functions for elapsed duration.",
    "Use only the allowed tables and columns below.",
    CHAT_SCHEMA,
    `Filters, if relevant: ${JSON.stringify(params.filters ?? {})}`,
    `Question: ${params.question}`
  ].join("\n\n");
}

function limitText(value: string, maxChars: number): string {
  if (value.length <= maxChars) {
    return value;
  }
  return `${value.slice(0, maxChars)}\n[contenido anterior recortado por limite de contexto]`;
}

function limitPromptKeepQuestion(value: string, maxChars: number): string {
  if (value.length <= maxChars) {
    return value;
  }
  const marker = "\n\nQuestion:";
  const markerIndex = value.lastIndexOf(marker);
  const question = markerIndex >= 0 ? value.slice(markerIndex) : "";
  const notice = "\n\n[contexto recortado automaticamente para caber en el contexto local]\n";
  const headMax = Math.max(maxChars - question.length - notice.length, Math.floor(maxChars * 0.65));
  return `${value.slice(0, headMax)}${notice}${question}`.slice(0, maxChars);
}

function jsonForPrompt(value: unknown, maxChars: number): string {
  return limitText(JSON.stringify(value), maxChars);
}

function limitedHistory(
  history: ChatHistoryItem[] | undefined,
  maxMessages: number,
  maxCharsPerMessage: number
): ChatHistoryItem[] {
  return (history ?? []).slice(-maxMessages).map((message) => ({
    role: message.role,
    content: limitText(message.content, maxCharsPerMessage)
  }));
}

function normalizeQuestion(question: string): string {
  return question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function hasActiveFilters(filters: Record<string, unknown> | undefined): boolean {
  return Object.values(filters ?? {}).some((value) =>
    typeof value === "string" ? value.trim().length > 0 : Boolean(value)
  );
}

function questionIntents(questionText: string): {
  dataIntent: boolean;
  knowledgeIntent: boolean;
  bridgeIntent: boolean;
  conversationalIntent: boolean;
} {
  const question = normalizeQuestion(questionText);
  const conversationalIntent =
    /\b(de donde|donde obtienes|de donde sale|origen|fuente|fuentes|en que te basas|en donde te basas|base de conocimiento|knowledge base|where do you get|where.*information|where.*data|source|basis|what can you do|que puedes hacer|que sabes|que mejoras|mejoras tienes|recomendaciones tienes|como puedes ayudar|interactuar|chat|asistente|assistant|capabilities|improvements)\b/.test(
      question
    );
  const dataIntent =
    /\b(top|count|cuantos|cuantas|listar|lista|muestra|show|promedio|average|max|min|total|sum|runs|registros|cargad[oa]s)\b/.test(
      question
    ) ||
    /\b(job|jobs|report|reports|reporte|reportes)\b.*\b(lento|lentos|duracion|duration|tiempo|time|mayor|menor)\b/.test(
      question
    );
  const knowledgeIntent =
    conversationalIntent ||
    /\b(que es|what is|explica|explain|define|definir|como diagnosticar|how should|para que sirve|validaciones|checklist|runbook|faq|triage|descripcion|describe|indicame)\b/.test(
      question
    ) ||
    /\b(etapa|etapas|stage|stages|eb.eod.error|tsa.status|tsa.service|job.list|rerun|restart|recovery|pre-cob|post-cob|locks?|lock\s+collisions?|colisiones?)\b/.test(
      question
    );
  const bridgeIntent =
    /\b(segun|seleccionad[ao]s?|informacion|data|sqlite|bdd|base de datos|servicio|servicios|service|services|ejecutad[oa]s?|corrid[oa]s?|batch|job|jobs|report|reportes|reporte|locks?|lock\s+collisions?|colisiones?)\b/.test(
      question
    );

  return {
    dataIntent,
    knowledgeIntent,
    bridgeIntent,
    conversationalIntent
  };
}

export function shouldUseKnowledgeDataMode(params: ChatbotAskParams): boolean {
  if (!getDbPromptStatus().configured) {
    return false;
  }

  const filters = extractAnalysisFilters(params);
  const compareDates = extractCompareDates(params);
  const hasOperationalScope = Boolean(
    filters.businessDate ||
      filters.companyId ||
      filters.serviceName ||
      filters.jobName ||
      filters.reportName ||
      compareDates.length >= 2
  );
  const intents = questionIntents(params.question);
  if (intents.conversationalIntent) {
    return false;
  }
  return intents.knowledgeIntent && intents.bridgeIntent && (hasOperationalScope || hasActiveFilters(params.filters));
}

export function shouldUseKnowledgeMode(params: ChatbotAskParams): boolean {
  if (!getDbPromptStatus().configured || shouldUseKnowledgeDataMode(params)) {
    return false;
  }

  const hasFilters = hasActiveFilters(params.filters);
  const { dataIntent, knowledgeIntent, conversationalIntent } = questionIntents(params.question);

  if (conversationalIntent) {
    return true;
  }

  if (knowledgeIntent) {
    return !dataIntent || !hasFilters;
  }
  return false;
}

function stringFilter(filters: Record<string, unknown> | undefined, key: string): string | undefined {
  const value = filters?.[key];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function stringArrayFilter(filters: Record<string, unknown> | undefined, key: string): string[] {
  const value = filters?.[key];
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
  }
  if (typeof value === "string" && value.trim().length > 0) {
    return value.split(",").map((item) => item.trim()).filter(Boolean);
  }
  return [];
}

function datesFromQuestion(question: string): string[] {
  return [...question.matchAll(/\b(20\d{2}-\d{2}-\d{2})\b/g)].map((match) => match[1]);
}

function uniqueStrings(values: string[]): string[] {
  return [...new Set(values.filter((value) => value.trim().length > 0))];
}

function extractCompareDates(params: ChatbotAskParams): string[] {
  return uniqueStrings([
    stringFilter(params.filters, "businessDate") ?? "",
    ...stringArrayFilter(params.filters, "compareDates"),
    ...datesFromQuestion(params.question)
  ]);
}

function extractAnalysisFilters(params: ChatbotAskParams): PostCobFilters {
  const dateFromQuestion = params.question.match(/\b(20\d{2}-\d{2}-\d{2})\b/)?.[1];
  return {
    businessDate: stringFilter(params.filters, "businessDate") ?? dateFromQuestion,
    companyId: stringFilter(params.filters, "companyId"),
    serviceName: stringFilter(params.filters, "serviceName"),
    jobName: stringFilter(params.filters, "jobName"),
    reportName: stringFilter(params.filters, "reportName"),
    sourceType: stringFilter(params.filters, "sourceType")
  };
}

export function shouldUseOperationalAnalysisMode(params: ChatbotAskParams): boolean {
  const question = normalizeQuestion(params.question);
  const filters = extractAnalysisFilters(params);
  const compareDates = extractCompareDates(params);
  const hasOperationalScope = Boolean(filters.businessDate || filters.companyId || filters.serviceName || filters.jobName);
  const asksForAnalysis =
    /\b(analisis|analiza|diagnostico|diagnostica|recomendacion|recomendaciones|mejorar|mejora|optimizar|performance|post[- ]?mortem|completo|resumen ejecutivo|comparar|compara|comparacion|diferencia|diferencias|versus|vs|tendencia|trend)\b/.test(
      question
    );
  const operationalSubject = /\b(cob|batch|job|jobs|reporte|reportes|run|runs|fecha|servicio|service)\b/.test(question);
  const hasComparisonScope = compareDates.length >= 2;
  return asksForAnalysis && (operationalSubject || hasOperationalScope || hasComparisonScope) && (hasOperationalScope || hasComparisonScope);
}

function numberValue(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function stringValue(value: unknown, fallback = "N/A"): string {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : fallback;
}

function pickFields(row: Record<string, unknown>, fields: string[]): Record<string, unknown> {
  return Object.fromEntries(fields.map((field) => [field, row[field]]));
}

function aggregateBy(
  rows: Record<string, unknown>[],
  key: string
): Array<Record<string, unknown>> {
  const groups = new Map<string, {
    count: number;
    totalElapsedSeconds: number;
    recordsProcessed: number;
    lockCollisions: number;
    slowestJob: string;
    slowestSeconds: number;
  }>();
  for (const row of rows) {
    const groupKey = stringValue(row[key], "Sin clasificar");
    const elapsedSeconds = numberValue(row.elapsedSeconds);
    const current = groups.get(groupKey) ?? {
      count: 0,
      totalElapsedSeconds: 0,
      recordsProcessed: 0,
      lockCollisions: 0,
      slowestJob: "",
      slowestSeconds: 0
    };
    current.count += 1;
    current.totalElapsedSeconds += elapsedSeconds;
    current.recordsProcessed += numberValue(row.recordsProcessed);
    current.lockCollisions += numberValue(row.lockCollisions);
    if (elapsedSeconds > current.slowestSeconds) {
      current.slowestSeconds = elapsedSeconds;
      current.slowestJob = stringValue(row.jobName);
    }
    groups.set(groupKey, current);
  }
  return [...groups.entries()]
    .map(([name, value]) => ({
      name,
      ...value,
      totalElapsedSeconds: Number(value.totalElapsedSeconds.toFixed(3))
    }))
    .sort((left, right) => numberValue(right.totalElapsedSeconds) - numberValue(left.totalElapsedSeconds))
    .slice(0, 20);
}

function compareStage(left: string, right: string): number {
  return left.localeCompare(right, undefined, {
    numeric: true,
    sensitivity: "base"
  });
}

function stageOrderFromJobs(jobs: Record<string, unknown>[]): string[] {
  return [...new Set(jobs.map((job) => stringValue(job.stage, "")).filter(Boolean))].sort(compareStage);
}

function requestedStageOrdinals(questionText: string, hasStageContext = false): number[] {
  const question = normalizeQuestion(questionText);
  const mentionsStage =
    /\b(etapa|etapas|stage|stages|cob|batch\.stage|primera|segunda|tercera|cuarta|quinta|ultima|last)\b/.test(
      question
    ) || hasStageContext;
  if (!mentionsStage) {
    return [];
  }

  const ordinals: number[] = [];
  const ordinalWords: Array<[RegExp, number]> = [
    [/\b(primer|primera|first)\b/, 1],
    [/\b(segundo|segunda|second)\b/, 2],
    [/\b(tercer|tercera|third)\b/, 3],
    [/\b(cuarto|cuarta|fourth)\b/, 4],
    [/\b(quinto|quinta|fifth|ultimo|ultima|last|final)\b/, 5]
  ];
  for (const [pattern, ordinal] of ordinalWords) {
    if (pattern.test(question)) {
      ordinals.push(ordinal);
    }
  }

  for (const match of question.matchAll(/\b(?:etapa|stage)\s+(\d+)\b|\b(\d+)(?:a|o|st|nd|rd|th)?\s+(?:etapa|stage)\b/g)) {
    const parsed = Number(match[1] ?? match[2]);
    if (Number.isInteger(parsed) && parsed > 0) {
      ordinals.push(parsed);
    }
  }

  for (const match of question.matchAll(/\b(?:la|el|de|ahora|y)?\s*([1-5])\b/g)) {
    const bareQuestion = question.trim();
    const parsed = Number(match[1]);
    const isSafeBareOrdinal =
      bareQuestion === match[1] ||
      /\b(la|el|de|ahora|etapa|stage|primera|segunda|tercera|cuarta|quinta|ultima|ultimo)\b/.test(question);
    const looksLikeTopCount = /\b(top|tardaron?\s+mas|mas\s+lentos?|batch\s+job|jobs?)\b/.test(question);
    if (Number.isInteger(parsed) && isSafeBareOrdinal && !looksLikeTopCount) {
      ordinals.push(parsed);
    }
  }

  return uniqueStrings(ordinals.map(String)).map(Number);
}

function requestedStageOrdinal(questionText: string): number | null {
  return requestedStageOrdinals(questionText)[0] ?? null;
}

function hasRecentStageContext(history: ChatHistoryItem[] | undefined): boolean {
  return (history ?? [])
    .slice(-8)
    .some((message) => message.role === "user" && shouldUseBatchStagePrefixDataMode({ question: message.content }));
}

export function requestedBatchStagePrefixes(params: ChatbotAskParams): string[] {
  const text = [params.question, ...(params.history ?? []).slice(-2).map((item) => item.content)].join("\n");
  const question = normalizeQuestion(params.question);
  const allStagePrefixes = COB_STAGE_SEQUENCE.map((stage) => stage.stagePrefix);
  const prefixes: string[] = [];
  const exclusionText = question.match(/\b(?:menos|excepto|except|sin)\b([\s\S]*)$/)?.[1] ?? "";
  const includeAllStages =
    /\b(todas?|todos?|all)\b/.test(question) &&
    (/\b(etapas|stages|cob|batch\.stage)\b/.test(question) || hasRecentStageContext(params.history));
  if (includeAllStages) {
    prefixes.push(...allStagePrefixes);
  }
  for (const ordinal of requestedStageOrdinals(params.question, hasRecentStageContext(params.history))) {
    const stage = COB_STAGE_SEQUENCE.find((item) => item.ordinal === ordinal);
    if (stage) {
      prefixes.push(stage.stagePrefix);
    }
  }
  const namedStages: Array<[RegExp, string]> = [
    [/\bapplication\b|\baplicacion\b/, "A"],
    [/\bsystem(?:\s+wide)?\b|\bsistema\s+general\b|\bsistemica\b/, "S"],
    [/\breport(?:ing|s)?\b|\breportes?\b/, "R"],
    [/\bstart\s+of\s+day\b|\bend\s+of\s+day\b|\bsod\b|\beod\b|\binicio\s+del\s+dia\b|\bfin\s+del\s+dia\b/, "D"],
    [/\bon[- ]?line\b|\bonline\b|\ben\s+linea\b/, "O"]
  ];
  for (const [pattern, prefix] of namedStages) {
    if (pattern.test(question)) {
      prefixes.push(prefix);
    }
  }
  if (exclusionText) {
    const exclusions: string[] = [];
    for (const ordinal of requestedStageOrdinals(exclusionText, true)) {
      const stage = COB_STAGE_SEQUENCE.find((item) => item.ordinal === ordinal);
      if (stage) {
        exclusions.push(stage.stagePrefix);
      }
    }
    for (const [pattern, prefix] of namedStages) {
      if (pattern.test(exclusionText)) {
        exclusions.push(prefix);
      }
    }
    if (exclusions.length > 0) {
      const source = prefixes.length > 0 ? prefixes : allStagePrefixes;
      return source.filter((prefix) => !uniqueStrings(exclusions).includes(prefix));
    }
  }
  const patterns = [
    /batch\.stage[\s\S]{0,80}\b(?:comien[cz][ae]|inicia|empieza|start|starts|begin|begins)[\s\S]{0,20}["']?([A-Za-z])["']?/gi,
    /\b(?:comien[cz][ae]|inicia|empieza|start|starts|begin|begins)[\s\S]{0,20}["']?([A-Za-z])["']?[\s\S]{0,80}batch\.stage/gi,
    /\bno\s+inician?\s+con\s+["']?([A-Za-z])["']?/gi
  ];
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      if (match?.[1]) {
        prefixes.push(match[1].toUpperCase());
      }
    }
  }
  return uniqueStrings(prefixes);
}

function requestedBatchStagePrefix(params: ChatbotAskParams): string | null {
  return requestedBatchStagePrefixes(params)[0] ?? null;
}

export function shouldUseBatchStagePrefixDataMode(params: ChatbotAskParams): boolean {
  const question = normalizeQuestion(params.question);
  const hasStagePrefix = requestedBatchStagePrefixes(params).length > 0;
  const asksForExecutionData =
    /\b(servicio|servicios|service|services|batch|job|jobs|ejecutaron|ejecutados|corrid[oa]s|muestrame|mostrar|lista|listar|ordena|ordenar|tiempo|duracion)\b/.test(
      question
    ) || hasRecentStageContext(params.history);
  const mentionsStage = /\b(batch\.stage|stage|etapa|etapas|cob|inician|inicia|comienza|comienzan|ahora|segunda|tercera|cuarta|quinta|system\s+wide|reporting|reports?|online|start\s+of\s+day|end\s+of\s+day)\b/.test(question);
  const mentionsFlexibleStage =
    /\b(primera|1|segunda|2|tercera|3|cuarta|4|quinta|5|ultima|ultimo|last|final|todas?|todos?|menos|excepto|sin|system|report|reportes?|online|sod|eod)\b/.test(
      question
    );
  return hasStagePrefix && asksForExecutionData && (mentionsStage || mentionsFlexibleStage);
}

type DurationFormat = "seconds" | "mmss" | "hhmmss";

function requestedTopLimit(params: ChatbotAskParams, fallback = 5): number {
  const texts = [params.question, ...(params.history ?? []).slice(-6).map((item) => item.content)];
  for (const text of texts) {
    const question = normalizeQuestion(text);
    const match =
      question.match(/\b(?:top|primeros?|ultimos?|los|las)\s+(\d{1,2})\b/) ??
      question.match(/\b(\d{1,2})\s+(?:batch|batches|jobs?|servicios?|procesos?|que)\b/);
    if (match?.[1]) {
      const parsed = Number(match[1]);
      if (Number.isInteger(parsed)) {
        return Math.min(Math.max(parsed, 1), 50);
      }
    }
  }
  return fallback;
}

function requestedDurationFormat(questionText: string): DurationFormat {
  const question = normalizeQuestion(questionText);
  if (/\b(hh:mm:ss|horas?|hours?)\b/.test(question)) {
    return "hhmmss";
  }
  if (/\b(mm:ss|minutos?\s*[-/:]?\s*segundos?|minuto:segundo|minutes?\s*[-/:]?\s*seconds?|minutos?|minutes?)\b/.test(question)) {
    return "mmss";
  }
  return "seconds";
}

function asksForTopDurationJobs(questionText: string): boolean {
  const question = normalizeQuestion(questionText);
  if (/\bmenor\s+a\s+mayor\b/.test(question)) {
    return false;
  }
  const asksForSlowest =
    /\b(tardaron?\s+mas|mas\s+tardaron?|mas\s+lentos?|lentos?|top)\b/.test(
      question
    ) || /\b(?:los|las|dame|muestrame|mostrar)\s+\d{1,2}\b[\s\S]{0,80}\b(?:tardaron?\s+mas|lentos?)\b/.test(question);
  const operationalSubject = /\b(cob|batch|job|jobs|servicio|servicios|procesos?)\b/.test(question);
  return asksForSlowest && operationalSubject;
}

function hasRecentTopDurationContext(history: ChatHistoryItem[] | undefined): boolean {
  return (history ?? [])
    .slice(-8)
    .some((message) => message.role === "user" && asksForTopDurationJobs(message.content));
}

export function shouldUseTopJobsDurationDataMode(params: ChatbotAskParams): boolean {
  if (asksForTopDurationJobs(params.question)) {
    return true;
  }

  const question = normalizeQuestion(params.question);
  const asksForFollowUpFormat =
    /\b(batch|pertenece|pertenecen|tiempo|duracion|segundos?|minutos?|horas?|mm:ss|hh:mm:ss|mostrar|muestrame)\b/.test(
      question
    );
  return asksForFollowUpFormat && hasRecentTopDurationContext(params.history);
}

function jobDurationSeconds(job: Record<string, unknown>): number {
  const elapsedSeconds = numberValue(job.elapsedSeconds);
  const runtimeMs = numberValue(job.runtimeMs);
  if (elapsedSeconds > 0) {
    return elapsedSeconds;
  }
  return runtimeMs > 0 ? runtimeMs / 1000 : 0;
}

export function formatDurationMmSs(seconds: number): string {
  const totalSeconds = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(totalSeconds / 60);
  const remainingSeconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

function formatDurationHhMmSs(seconds: number): string {
  const totalSeconds = Math.max(0, Math.round(seconds));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const remainingSeconds = totalSeconds % 60;
  return [
    String(hours).padStart(2, "0"),
    String(minutes).padStart(2, "0"),
    String(remainingSeconds).padStart(2, "0")
  ].join(":");
}

function summarizeServices(jobs: Record<string, unknown>[]): Array<Record<string, unknown>> {
  const groups = new Map<string, {
    serviceName: string;
    jobCount: number;
    totalElapsedSeconds: number;
    recordsProcessed: number;
    lockCollisions: number;
    firstStartTime: string | null;
    lastEndTime: string | null;
    slowestJob: string;
    slowestSeconds: number;
  }>();

  for (const job of jobs) {
    const serviceName = stringValue(job.serviceName, "Sin servicio");
    const elapsedSeconds = numberValue(job.elapsedSeconds);
    const current = groups.get(serviceName) ?? {
      serviceName,
      jobCount: 0,
      totalElapsedSeconds: 0,
      recordsProcessed: 0,
      lockCollisions: 0,
      firstStartTime: null,
      lastEndTime: null,
      slowestJob: "",
      slowestSeconds: 0
    };
    const startTime = stringValue(job.startTime, "");
    const endTime = stringValue(job.endTime, "");
    current.jobCount += 1;
    current.totalElapsedSeconds += elapsedSeconds;
    current.recordsProcessed += numberValue(job.recordsProcessed);
    current.lockCollisions += numberValue(job.lockCollisions);
    if (startTime && (!current.firstStartTime || startTime < current.firstStartTime)) {
      current.firstStartTime = startTime;
    }
    if (endTime && (!current.lastEndTime || endTime > current.lastEndTime)) {
      current.lastEndTime = endTime;
    }
    if (elapsedSeconds > current.slowestSeconds) {
      current.slowestSeconds = elapsedSeconds;
      current.slowestJob = stringValue(job.jobName);
    }
    groups.set(serviceName, current);
  }

  return [...groups.values()]
    .map((group) => ({
      ...group,
      totalElapsedSeconds: Number(group.totalElapsedSeconds.toFixed(3))
    }))
    .sort((left, right) => numberValue(right.totalElapsedSeconds) - numberValue(left.totalElapsedSeconds))
    .slice(0, 30);
}

function buildDateComparisonData(params: ChatbotAskParams, baseFilters: PostCobFilters): Record<string, unknown>[] {
  const dates = extractCompareDates(params);
  if (dates.length < 2) {
    return [];
  }

  return dates.map((businessDate) => {
    const filters = {
      ...baseFilters,
      businessDate,
      limit: undefined
    };
    const summary = getPostCobSummary(filters);
    const jobs = listJobs({ ...filters, limit: 50 }).map((job) =>
      pickFields(job, [
        "companyId",
        "serviceName",
        "jobName",
        "stage",
        "status",
        "startTime",
        "endTime",
        "elapsedSeconds",
        "recordsProcessed",
        "lockCollisions"
      ])
    );
    const reports = listReports({ ...filters, limit: 20 }).map((report) =>
      pickFields(report, [
        "companyId",
        "batch",
        "reportType",
        "reportName",
        "startTime",
        "endTime",
        "elapsedSeconds"
      ])
    );
    return {
      businessDate,
      filters,
      totals: summary.totals,
      stageOrder: stageOrderFromJobs(jobs),
      stageSummary: aggregateBy(jobs, "stage"),
      serviceSummary: summarizeServices(jobs),
      topJobsByDuration: jobs.slice(0, 10),
      reportsByDuration: reports.slice(0, 8)
    };
  });
}

function buildOperationalAnalysisData(params: ChatbotAskParams, filters: PostCobFilters): Record<string, unknown> {
  const summary = getPostCobSummary(filters);
  const runs = listRuns({ ...filters, limit: 10 }).map((run) =>
    pickFields(run, [
      "runId",
      "businessDate",
      "batchDate",
      "companyId",
      "serviceName",
      "status",
      "startedAt",
      "endedAt",
      "jobCount",
      "errorCount",
      "totalRuntimeMs"
    ])
  );
  const jobs = listJobs({ ...filters, limit: 70 }).map((job) =>
    pickFields(job, [
      "companyId",
      "serviceName",
      "jobName",
      "stage",
      "status",
      "startTime",
      "endTime",
      "elapsedSeconds",
      "recordsProcessed",
      "lockCollisions"
    ])
  );
  const reports = listReports({ ...filters, limit: 25 }).map((report) =>
    pickFields(report, [
      "companyId",
      "batch",
      "reportType",
      "reportName",
      "startTime",
      "endTime",
      "elapsedSeconds"
    ])
  );
  const logs = listLogs({ ...filters, limit: 10 }).map((log) =>
    pickFields(log, [
      "businessDate",
      "companyId",
      "serviceName",
      "jobName",
      "stage",
      "level",
      "message",
      "errorCode",
      "loggedAt"
    ])
  );

  return {
    filters,
    sampleLimits: {
      runs: 10,
      jobsByDuration: 70,
      reportsByDuration: 25,
      logs: 10
    },
    totals: summary.totals,
    byBusinessDate: summary.byBusinessDate,
    runs,
    stageSummary: aggregateBy(jobs, "stage"),
    serviceSummary: aggregateBy(jobs, "serviceName"),
    topJobsByDuration: jobs.slice(0, 15),
    jobsWithLockCollisions: jobs.filter((job) => numberValue(job.lockCollisions) > 0).slice(0, 8),
    reportsByDuration: reports.slice(0, 12),
    recentLogs: logs,
    comparisonByDate: buildDateComparisonData(params, filters)
  };
}

function buildOperationalAnalysisPrompt(params: ChatbotAskParams): {
  prompt: string;
  sources: DbPromptSource[];
  analysisData: Record<string, unknown>;
} {
  const context = getRelevantDbPromptContext(params.question, 2, ANALYSIS_PROMPT_CHARS);
  const spanish = context.language === "es";
  const filters = extractAnalysisFilters(params);
  const analysisData = buildOperationalAnalysisData(params, filters);
  const prompt = [
    spanish
      ? "Actúa como analista senior de COB Temenos Transact / T24. Debes analizar datos reales JT/RT normalizados y usar la base de conocimiento COB como guía operativa."
      : "Act as a senior Temenos Transact / T24 COB analyst. Analyze real normalized JT/RT data and use the COB knowledge base as operational guidance.",
    spanish
      ? "No muestres SQL, nombres de tablas internas, prompts, endpoints, rutas ni detalles de implementacion. Si necesitas citar evidencia, describela como datos operativos observados."
      : "Do not show SQL, internal table names, prompts, endpoints, paths, or implementation details. If you need to cite evidence, describe it as observed operational data.",
    spanish
      ? "No repitas solo la tabla. Entrega diagnóstico, hallazgos, riesgos y recomendaciones accionables."
      : "Do not merely repeat the table. Provide diagnosis, findings, risks, and actionable recommendations.",
    spanish
      ? "Estructura requerida: 1) Resumen ejecutivo, 2) Cobertura de datos, 3) Análisis por runs/servicios/etapas, 4) Top batch jobs, 5) Reportes, 6) Riesgos/anomalías, 7) Recomendaciones de mejora, 8) Datos faltantes para confirmar."
      : "Required structure: 1) Executive summary, 2) Data coverage, 3) Analysis by runs/services/stages, 4) Top batch jobs, 5) Reports, 6) Risks/anomalies, 7) Improvement recommendations, 8) Missing data to confirm.",
    spanish
      ? "Si no hay EB.EOD.ERROR, TSA.STATUS, infraestructura o baseline histórico cargado, dilo explícitamente como limitación."
      : "If EB.EOD.ERROR, TSA.STATUS, infrastructure, or historical baseline data is not loaded, state it explicitly as a limitation.",
    spanish
      ? "Si comparisonByDate contiene dos o mas fechas, compara duracion, volumen, jobs lentos, reportes y etapas entre fechas."
      : "If comparisonByDate contains two or more dates, compare duration, volume, slow jobs, reports, and stages across dates.",
    `Knowledge base:\n${context.contextText || "(empty)"}`,
    `Operational data JSON:\n${jsonForPrompt(analysisData, ANALYSIS_DATA_CHARS)}`,
    `Question: ${params.question}`
  ].join("\n\n");

  return {
    prompt,
    sources: context.sources,
    analysisData
  };
}

function buildKnowledgeData(params: ChatbotAskParams): Record<string, unknown> {
  const filters = extractAnalysisFilters(params);
  const summary = getPostCobSummary(filters);
  const runs = listRuns({ ...filters, limit: 5 }).map((run) =>
    pickFields(run, [
      "runId",
      "businessDate",
      "batchDate",
      "companyId",
      "serviceName",
      "status",
      "startedAt",
      "endedAt",
      "jobCount",
      "errorCount",
      "totalRuntimeMs"
    ])
  );
  const jobs = listJobs({ ...filters, limit: 40 }).map((job) =>
    pickFields(job, [
      "companyId",
      "serviceName",
      "jobName",
      "stage",
      "status",
      "startTime",
      "endTime",
      "elapsedSeconds",
      "recordsProcessed",
      "lockCollisions",
      "errorCode",
      "errorMessage"
    ])
  );
  const reports = listReports({ ...filters, limit: 20 }).map((report) =>
    pickFields(report, [
      "companyId",
      "batch",
      "reportType",
      "reportName",
      "startTime",
      "endTime",
      "elapsedSeconds"
    ])
  );
  const logs = listLogs({ ...filters, limit: 5 }).map((log) =>
    pickFields(log, [
      "businessDate",
      "companyId",
      "serviceName",
      "jobName",
      "stage",
      "level",
      "message",
      "errorCode",
      "loggedAt"
    ])
  );
  const stageOrder = listJobStages(filters).sort(compareStage);
  const ordinal = requestedStageOrdinal(params.question);
  const requestedStage = ordinal && stageOrder[ordinal - 1] ? stageOrder[ordinal - 1] : null;
  const requestedStageJobs = requestedStage
    ? listJobsByStage({ ...filters, limit: 40 }, requestedStage, 40).map((job) =>
        pickFields(job, [
          "companyId",
          "serviceName",
          "jobName",
          "stage",
          "status",
          "startTime",
          "endTime",
          "elapsedSeconds",
          "recordsProcessed",
          "lockCollisions",
          "errorCode",
          "errorMessage"
        ])
      )
    : [];
  const catalogs = summary.catalogs && typeof summary.catalogs === "object"
    ? summary.catalogs as Record<string, unknown>
    : {};

  return {
    filters,
    sampleLimits: {
      runs: 5,
      topJobs: 40,
      requestedStageJobs: 40,
      reports: 20,
      logs: 5
    },
    totals: summary.totals,
    catalogCounts: {
      businessDates: Array.isArray(catalogs.businessDates) ? catalogs.businessDates.length : 0,
      companyIds: Array.isArray(catalogs.companyIds) ? catalogs.companyIds.length : 0,
      batches: Array.isArray(catalogs.batches) ? catalogs.batches.length : 0,
      jobNames: Array.isArray(catalogs.jobNames) ? catalogs.jobNames.length : 0,
      reportNames: Array.isArray(catalogs.reportNames) ? catalogs.reportNames.length : 0
    },
    stageOrder,
    requestedStage: {
      ordinal,
      observedStageCode: requestedStage,
      note: ordinal
        ? requestedStage
          ? "The observedStageCode is derived from ordered stage values in the selected JT data."
          : "The selected JT data does not contain enough ordered stage values to confirm this ordinal stage."
        : "No ordinal stage was detected in the question."
    },
    stageSummary: aggregateBy(jobs, "stage"),
    serviceSummary: summarizeServices(jobs),
    requestedStageServices: summarizeServices(requestedStageJobs),
    requestedStageJobs: requestedStageJobs.slice(0, 20),
    topJobsByDuration: jobs.slice(0, 12),
    reportsByDuration: reports.slice(0, 10),
    runs,
    recentLogs: logs,
    comparisonByDate: buildDateComparisonData(params, filters)
  };
}

function buildKnowledgeDataPrompt(params: ChatbotAskParams): {
  prompt: string;
  sources: DbPromptSource[];
  knowledgeData: Record<string, unknown>;
} {
  const context = getRelevantDbPromptContext(params.question, 2, HYBRID_PROMPT_CHARS);
  const spanish = context.language === "es";
  const knowledgeData = buildKnowledgeData(params);
  const prompt = [
    spanish
      ? "Actua como especialista tecnico-funcional en Temenos Transact / T24 COB. Debes combinar conocimiento COB y evidencia real de datos JT/RT seleccionados."
      : "Act as a technical-functional Temenos Transact / T24 COB specialist. Combine COB knowledge with real selected JT/RT evidence.",
    spanish
      ? "Objetivo: responder la pregunta conceptual y validarla contra la informacion JT/RT seleccionada por filtros."
      : "Goal: answer the conceptual question and validate it against the JT/RT data selected by filters.",
    spanish
      ? "No muestres SQL, nombres de tablas internas, prompts, endpoints, rutas ni detalles de implementacion. Si necesitas citar evidencia, describela como datos operativos observados."
      : "Do not show SQL, internal table names, prompts, endpoints, paths, or implementation details. If you need to cite evidence, describe it as observed operational data.",
    spanish
      ? "Reglas: no inventes servicios, jobs, reportes, fechas ni etapas que no aparezcan en Operational data JSON. Si no hay datos suficientes, dilo como limitacion."
      : "Rules: do not invent services, jobs, reports, dates, or stages that are absent from Operational data JSON. If data is insufficient, state the limitation.",
    spanish
      ? "Si la pregunta pide una etapa ordinal, explica la etapa COB funcional desde la base de conocimiento y separa la evidencia operativa observada en JT. No asumas que un codigo de etapa observado equivale automaticamente a la etapa funcional si no hay mapeo explicito."
      : "If the question asks for an ordinal stage, explain the functional COB stage from the knowledge base and separate the operational evidence observed in JT. Do not assume that an observed stage code automatically maps to the functional stage without an explicit mapping.",
    spanish
      ? "Estructura requerida: 1) Respuesta corta, 2) Descripcion tecnica, 3) Descripcion funcional, 4) Evidencia operativa seleccionada, 5) Servicios/jobs/reportes observados, 6) Riesgos o recomendaciones, 7) Limitaciones."
      : "Required structure: 1) Short answer, 2) Technical description, 3) Functional description, 4) Selected operational evidence, 5) Observed services/jobs/reports, 6) Risks or recommendations, 7) Limitations.",
    spanish
      ? "Si comparisonByDate contiene dos o mas fechas, agrega una comparacion puntual de diferencias reales entre fechas."
      : "If comparisonByDate contains two or more dates, add a focused comparison of real differences across dates.",
    `Knowledge base:\n${context.contextText || "(empty)"}`,
    `Operational data JSON:\n${jsonForPrompt(knowledgeData, HYBRID_DATA_CHARS)}`,
    `Question: ${params.question}`
  ].join("\n\n");

  return {
    prompt,
    sources: context.sources,
    knowledgeData
  };
}

function buildKnowledgePrompt(params: ChatbotAskParams): {
  prompt: string;
  sources: DbPromptSource[];
} {
  const context = getRelevantDbPromptContext(params.question, 3, KNOWLEDGE_PROMPT_CHARS);
  const spanish = context.language === "es";
  const prompt = [
    spanish
      ? "Responde como especialista técnico-funcional en Temenos Transact / T24 COB. Usa solo la base de conocimiento cargada y los datos de la pregunta."
      : "Answer as a technical-functional Temenos Transact / T24 COB specialist. Use only the loaded knowledge base and the question data.",
    spanish
      ? "Si la pregunta es sobre tus fuentes, capacidades, mejoras o forma de trabajar, responde conversacionalmente; no generes SQL ni tablas solo porque existan filtros activos."
      : "If the question is about your sources, capabilities, improvements, or way of working, answer conversationally; do not generate SQL or tables just because active filters exist.",
    spanish
      ? 'Si falta información, responde: "No tengo información suficiente para confirmarlo con la base cargada."'
      : 'If information is missing, answer: "I do not have enough information to confirm this with the loaded knowledge base."',
    spanish
      ? "No inventes nombres de clientes, rutas, ambientes, tickets, versiones específicas ni acciones ejecutadas."
      : "Do not invent customer names, paths, environments, tickets, specific releases, or executed actions.",
    spanish
      ? "No menciones nombres de archivos, rutas locales, documentos cargados ni prompts internos; describe tus fuentes como datos operativos cargados y conocimiento COB configurado."
      : "Do not mention file names, local paths, uploaded document names, or internal prompts; describe your sources as loaded operational data and configured COB knowledge.",
    spanish
      ? "Responde breve, claro y operativo. Usa bullets cuando ayuden."
      : "Answer briefly, clearly, and operationally. Use bullets when useful.",
    `Knowledge base:\n${context.contextText || "(empty)"}`,
    `Filters, if relevant: ${JSON.stringify(params.filters ?? {})}`,
    `Question: ${params.question}`
  ].join("\n\n");
  return {
    prompt,
    sources: context.sources
  };
}

function baseLlmUrl(url: string): string {
  return url.replace(/\/$/, "");
}

async function readJsonResponse<T extends { rawText?: string }>(response: Response): Promise<T> {
  const rawText = await response.text();
  if (!rawText) {
    return {} as T;
  }
  try {
    return { ...(JSON.parse(rawText) as T), rawText };
  } catch {
    return { rawText } as T;
  }
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && (error.name === "AbortError" || /aborted/i.test(error.message));
}

function llmTimeoutError(timeoutMs: number): Error {
  return new Error(
    `El LLM tardó más de ${Math.round(timeoutMs / 1000)} segundos en responder. ` +
      "Sube LLM_TIMEOUT_MS o reduce el contexto de db_prompts."
  );
}

function normalizeModelId(modelId: string): string {
  return modelId
    .toLowerCase()
    .replace(/^.*\//, "")
    .replace(/\.gguf$/, "")
    .replace(/-gguf$/, "")
    .replace(/[^a-z0-9]+/g, "");
}

function isLikelyEmbeddingModel(modelId: string): boolean {
  return /(embed|embedding|bge|nomic)/i.test(modelId);
}

export async function listLocalChatModels(baseUrl: string, signal: AbortSignal): Promise<string[]> {
  try {
    const response = await fetch(`${baseLlmUrl(baseUrl)}/models`, {
      method: "GET",
      signal,
      cache: "no-store"
    });
    if (!response.ok) {
      return [];
    }
    const payload = await readJsonResponse<LlmModelsPayload>(response);
    return (payload.data ?? [])
      .map((model) => model.id)
      .filter((id): id is string => Boolean(id))
      .filter((id) => !isLikelyEmbeddingModel(id));
  } catch {
    return [];
  }
}

export async function resolveLlmModel(
  baseUrl: string,
  configuredModel: string,
  signal: AbortSignal
): Promise<string> {
  const models = await listLocalChatModels(baseUrl, signal);
  if (models.length === 0 || models.includes(configuredModel)) {
    return configuredModel;
  }

  const configuredNormalized = normalizeModelId(configuredModel);
  const fuzzyMatch = models.find((model) => {
    const modelNormalized = normalizeModelId(model);
    return (
      modelNormalized === configuredNormalized ||
      modelNormalized.includes(configuredNormalized) ||
      configuredNormalized.includes(modelNormalized)
    );
  });
  if (fuzzyMatch) {
    return fuzzyMatch;
  }

  return models.length === 1 ? models[0] : configuredModel;
}

async function callLocalLlm(params: ChatbotAskParams): Promise<SqlPlan> {
  const env = getEnv();
  if (!env.LLM_BASE_URL) {
    throw new Error(
      "LLM no configurado. Define LLM_BASE_URL, por ejemplo http://127.0.0.1:1234/v1 para LM Studio."
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.LLM_TIMEOUT_MS);
  try {
    const configuredModel = env.LLM_SQL_MODEL || env.LLM_MODEL;
    const model = await resolveLlmModel(env.LLM_BASE_URL, configuredModel, controller.signal);
    const response = await fetch(`${baseLlmUrl(env.LLM_BASE_URL)}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature: 0,
        max_tokens: SQL_LLM_MAX_TOKENS,
        messages: [
          {
            role: "system",
            content: "You are a careful SQLite analyst. Return strict JSON only."
          },
          ...limitedHistory(params.history, 4, 500),
          {
            role: "user",
            content: limitPromptKeepQuestion(buildPrompt(params), SQL_USER_PROMPT_CHARS)
          }
        ]
      })
    });
    const payload = await readJsonResponse<LlmChatPayload>(response);
    if (!response.ok) {
      throw new Error(
        payload.error?.message ??
          payload.rawText ??
          `LLM request failed with HTTP ${response.status}.`
      );
    }
    const content = payload.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error("LLM response did not include message content.");
    }
    return parseSqlPlanFromLlm(content);
  } catch (error) {
    if (isAbortError(error)) {
      throw llmTimeoutError(env.LLM_TIMEOUT_MS);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function callLocalKnowledgeLlm(params: ChatbotAskParams): Promise<{
  text: string;
  sources: DbPromptSource[];
}> {
  const env = getEnv();
  if (!env.LLM_BASE_URL) {
    throw new Error(
      "LLM no configurado. Define LLM_BASE_URL, por ejemplo http://127.0.0.1:1234/v1 para LM Studio."
    );
  }

  const { prompt, sources } = buildKnowledgePrompt(params);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.LLM_TIMEOUT_MS);
  try {
    const configuredModel = env.LLM_CHAT_MODEL || env.LLM_MODEL;
    const model = await resolveLlmModel(env.LLM_BASE_URL, configuredModel, controller.signal);
    const response = await fetch(`${baseLlmUrl(env.LLM_BASE_URL)}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature: 0.1,
        max_tokens: KNOWLEDGE_LLM_MAX_TOKENS,
        messages: [
          {
            role: "system",
            content: "You are a careful COB knowledge assistant. Do not invent facts."
          },
          ...limitedHistory(params.history, 4, 500),
          {
            role: "user",
            content: limitPromptKeepQuestion(prompt, KNOWLEDGE_USER_PROMPT_CHARS)
          }
        ]
      })
    });
    const payload = await readJsonResponse<LlmChatPayload>(response);
    if (!response.ok) {
      throw new Error(
        payload.error?.message ??
          payload.rawText ??
          `LLM request failed with HTTP ${response.status}.`
      );
    }
    const content = payload.choices?.[0]?.message?.content?.trim();
    if (!content) {
      throw new Error("LLM response did not include message content.");
    }
    return {
      text: content,
      sources
    };
  } catch (error) {
    if (isAbortError(error)) {
      throw llmTimeoutError(env.LLM_TIMEOUT_MS);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function callLocalKnowledgeDataLlm(params: ChatbotAskParams): Promise<{
  text: string;
  sources: DbPromptSource[];
  rowCount: number;
}> {
  const env = getEnv();
  if (!env.LLM_BASE_URL) {
    throw new Error(
      "LLM no configurado. Define LLM_BASE_URL, por ejemplo http://127.0.0.1:1234/v1 para LM Studio."
    );
  }

  const { prompt, sources, knowledgeData } = buildKnowledgeDataPrompt(params);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.LLM_TIMEOUT_MS);
  try {
    const configuredModel = env.LLM_CHAT_MODEL || env.LLM_MODEL;
    const model = await resolveLlmModel(env.LLM_BASE_URL, configuredModel, controller.signal);
    const response = await fetch(`${baseLlmUrl(env.LLM_BASE_URL)}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature: 0.1,
        max_tokens: HYBRID_LLM_MAX_TOKENS,
        messages: [
          {
            role: "system",
            content: "You are a careful COB analyst. Combine knowledge context with provided SQLite evidence only."
          },
          ...limitedHistory(params.history, 2, 300),
          {
            role: "user",
            content: limitPromptKeepQuestion(prompt, HYBRID_USER_PROMPT_CHARS)
          }
        ]
      })
    });
    const payload = await readJsonResponse<LlmChatPayload>(response);
    if (!response.ok) {
      throw new Error(
        payload.error?.message ??
          payload.rawText ??
          `LLM request failed with HTTP ${response.status}.`
      );
    }
    const content = payload.choices?.[0]?.message?.content?.trim();
    if (!content) {
      throw new Error("LLM response did not include message content.");
    }

    const requestedStageJobs = Array.isArray(knowledgeData.requestedStageJobs)
      ? knowledgeData.requestedStageJobs.length
      : 0;
    const topJobs = Array.isArray(knowledgeData.topJobsByDuration) ? knowledgeData.topJobsByDuration.length : 0;
    const reports = Array.isArray(knowledgeData.reportsByDuration) ? knowledgeData.reportsByDuration.length : 0;
    return {
      text: content,
      sources,
      rowCount: requestedStageJobs || topJobs + reports
    };
  } catch (error) {
    if (isAbortError(error)) {
      throw llmTimeoutError(env.LLM_TIMEOUT_MS);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function callLocalOperationalAnalysisLlm(params: ChatbotAskParams): Promise<{
  text: string;
  sources: DbPromptSource[];
  rowCount: number;
}> {
  const env = getEnv();
  if (!env.LLM_BASE_URL) {
    throw new Error(
      "LLM no configurado. Define LLM_BASE_URL, por ejemplo http://127.0.0.1:1234/v1 para LM Studio."
    );
  }

  const { prompt, sources, analysisData } = buildOperationalAnalysisPrompt(params);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.LLM_TIMEOUT_MS);
  try {
    const configuredModel = env.LLM_CHAT_MODEL || env.LLM_MODEL;
    const model = await resolveLlmModel(env.LLM_BASE_URL, configuredModel, controller.signal);
    const response = await fetch(`${baseLlmUrl(env.LLM_BASE_URL)}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature: 0.1,
        max_tokens: ANALYSIS_LLM_MAX_TOKENS,
        messages: [
          {
            role: "system",
            content: "You are a senior COB operational analyst. Use only the provided operational data and knowledge context."
          },
          ...limitedHistory(params.history, 2, 300),
          {
            role: "user",
            content: limitPromptKeepQuestion(prompt, ANALYSIS_USER_PROMPT_CHARS)
          }
        ]
      })
    });
    const payload = await readJsonResponse<LlmChatPayload>(response);
    if (!response.ok) {
      throw new Error(
        payload.error?.message ??
          payload.rawText ??
          `LLM request failed with HTTP ${response.status}.`
      );
    }
    const content = payload.choices?.[0]?.message?.content?.trim();
    if (!content) {
      throw new Error("LLM response did not include message content.");
    }

    const topJobs = Array.isArray(analysisData.topJobsByDuration) ? analysisData.topJobsByDuration.length : 0;
    const reports = Array.isArray(analysisData.reportsByDuration) ? analysisData.reportsByDuration.length : 0;
    return {
      text: content,
      sources,
      rowCount: topJobs + reports
    };
  } catch (error) {
    if (isAbortError(error)) {
      throw llmTimeoutError(env.LLM_TIMEOUT_MS);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function buildText(rows: Record<string, unknown>[], columns: string[]): string {
  if (rows.length === 0) {
    return "No se encontraron filas para la pregunta.";
  }
  if (rows.length === 1 && columns.length === 1) {
    return String(rows[0][columns[0]] ?? "");
  }
  return `Se encontraron ${rows.length} filas.`;
}

function stagePrefixSql(filters: PostCobFilters, stagePrefix: string): string {
  const clauses = [`stage LIKE '${stagePrefix.replace(/'/g, "''")}%'`];
  if (filters.businessDate) {
    clauses.push(`business_date = '${filters.businessDate.replace(/'/g, "''")}'`);
  }
  if (filters.companyId) {
    clauses.push(`company_id = '${filters.companyId.replace(/'/g, "''")}'`);
  }
  if (filters.serviceName) {
    clauses.push(`service_name LIKE '%${filters.serviceName.replace(/'/g, "''")}%'`);
  }
  if (filters.jobName) {
    clauses.push(`job_name LIKE '%${filters.jobName.replace(/'/g, "''")}%'`);
  }
  return [
    "SELECT stage, service_name, job_name, status, start_time, end_time, elapsed_seconds, records_processed, lock_collisions",
    "FROM cob_job_runs",
    `WHERE ${clauses.join(" AND ")}`,
    "ORDER BY COALESCE(elapsed_seconds, runtime_ms / 1000, 0) ASC, service_name, job_name"
  ].join("\n");
}

function requestedSortDirection(questionText: string, fallback: "asc" | "desc"): "asc" | "desc" {
  const question = normalizeQuestion(questionText);
  if (/\bmenor\s+a\s+mayor\b|\bascendente\b|\bmenor\b/.test(question)) {
    return "asc";
  }
  if (/\bmayor\s+a\s+menor\b|\bdescendente\b|\btardaron?\s+mas\b|\bmas\s+lentos?\b/.test(question)) {
    return "desc";
  }
  return fallback;
}

function stageLabels(stagePrefixes: string[]): string {
  return stagePrefixes
    .map((prefix) => {
      const stage = COB_STAGE_SEQUENCE.find((item) => item.stagePrefix === prefix);
      return stage ? `${stage.name} (${prefix})` : `etapa ${prefix}`;
    })
    .join(", ");
}

function buildBatchStagePrefixResponse(params: ChatbotAskParams, conversationId: string): ChatbotAskResult {
  const stagePrefixes = requestedBatchStagePrefixes(params);
  if (stagePrefixes.length === 0) {
    throw new Error("No se pudo identificar la etapa COB solicitada.");
  }
  const stageLabel = stageLabels(stagePrefixes);
  const sortDirection = requestedSortDirection(params.question, "asc");
  const filters = {
    ...extractAnalysisFilters(params),
    sourceType: "job-time-csv"
  };
  const jobs = stagePrefixes
    .flatMap((stagePrefix) => listJobsByStagePrefix(filters, stagePrefix, 500))
    .sort((left, right) => {
      const diff = jobDurationSeconds(left) - jobDurationSeconds(right);
      return sortDirection === "asc" ? diff : -diff;
    });
  const durationFormat = requestedDurationFormat(params.question);
  const durationColumn =
    durationFormat === "hhmmss"
      ? "Duracion (hh:mm:ss)"
      : durationFormat === "mmss"
        ? "Duracion (mm:ss)"
        : "Duracion (s)";
  const rows = jobs.map((job) => {
    const seconds = jobDurationSeconds(job);
    const durationValue =
      durationFormat === "hhmmss"
        ? formatDurationHhMmSs(seconds)
        : durationFormat === "mmss"
          ? formatDurationMmSs(seconds)
          : Number(seconds.toFixed(3));
    return {
      Etapa: job.stage,
      Batch: job.serviceName,
      Job: job.jobName,
      Estado: job.status,
      Inicio: job.startTime,
      Fin: job.endTime,
      [durationColumn]: durationValue,
      Registros: job.recordsProcessed,
      Locks: job.lockCollisions
    };
  });
  const columns = [
    "Etapa",
    "Batch",
    "Job",
    "Estado",
    "Inicio",
    "Fin",
    durationColumn,
    "Registros",
    "Locks"
  ];
  return {
    mode: "sql",
    conversationId,
    sql: stagePrefixes.map((stagePrefix) => stagePrefixSql(filters, stagePrefix)).join("\nUNION ALL\n"),
    notes: `Consulta controlada para etapas ${stagePrefixes.join(", ")}.`,
    columns,
    rows,
    rowCount: rows.length,
    display: "table",
    text: rows.length > 0
      ? `Se encontraron ${rows.length} jobs de ${stageLabel}, ordenados de ${sortDirection === "asc" ? "menor a mayor" : "mayor a menor"} tiempo de ejecucion.`
      : `No se encontraron jobs de ${stageLabel} para los filtros seleccionados.`
  };
}

function buildTopJobsDurationResponse(params: ChatbotAskParams, conversationId: string): ChatbotAskResult {
  const stagePrefixes = requestedBatchStagePrefixes(params);
  const limit = requestedTopLimit(params, 5);
  const durationFormat = requestedDurationFormat(params.question);
  const filters = {
    ...extractAnalysisFilters(params),
    sourceType: "job-time-csv",
    limit: stagePrefixes.length > 0 ? 500 : limit
  };
  const jobs = (
    stagePrefixes.length > 0
      ? stagePrefixes.flatMap((stagePrefix) => listJobsByStagePrefix(filters, stagePrefix, 500))
      : listJobs(filters)
  )
    .sort((left, right) => jobDurationSeconds(right) - jobDurationSeconds(left))
    .slice(0, limit);
  const durationColumn =
    durationFormat === "hhmmss"
      ? "Duracion (hh:mm:ss)"
      : durationFormat === "mmss"
        ? "Duracion (mm:ss)"
        : "Duracion (s)";
  const rows = jobs.map((job, index) => {
    const seconds = jobDurationSeconds(job);
    const durationValue =
      durationFormat === "hhmmss"
        ? formatDurationHhMmSs(seconds)
        : durationFormat === "mmss"
          ? formatDurationMmSs(seconds)
          : Number(seconds.toFixed(3));
    return {
      "#": index + 1,
      Etapa: job.stage,
      Batch: job.serviceName,
      Job: job.jobName,
      Estado: job.status,
      [durationColumn]: durationValue,
      Inicio: job.startTime,
      Fin: job.endTime,
      Registros: job.recordsProcessed,
      Locks: job.lockCollisions
    };
  });
  const columns = [
    "#",
    "Etapa",
    "Batch",
    "Job",
    "Estado",
    durationColumn,
    "Inicio",
    "Fin",
    "Registros",
    "Locks"
  ];
  const scope = stagePrefixes.length > 0 ? ` de ${stageLabels(stagePrefixes)}` : "";
  const unitText =
    durationFormat === "hhmmss"
      ? " en horas:minutos:segundos"
      : durationFormat === "mmss"
        ? " en minutos:segundos"
        : " en segundos";
  return {
    mode: "sql",
    conversationId,
    sql: "",
    notes: `Top ${limit} jobs por duracion${scope}. Duracion mostrada${unitText}.`,
    columns,
    rows,
    rowCount: rows.length,
    display: "table",
    text: rows.length > 0
      ? `Estos son los ${rows.length} batch/jobs que mas tardaron${scope}, ordenados de mayor a menor duracion${unitText}.`
      : `No se encontraron batch/jobs para los filtros seleccionados.`
  };
}

function chatHistoryFromStorage(conversationId: string): ChatHistoryItem[] {
  return listChatMessages(conversationId, 10).map((message) => ({
    role: message.role,
    content: message.content
  }));
}

function resultForMessage(response: ChatbotAskResult): Record<string, unknown> {
  return {
    mode: response.mode,
    columns: response.columns,
    rows: response.rows,
    rowCount: response.rowCount
  };
}

function persistChatExchange(conversationId: string, question: string, response: ChatbotAskResult): void {
  insertChatMessage({
    sessionId: conversationId,
    role: "user",
    content: question
  });
  insertChatMessage({
    sessionId: conversationId,
    role: "assistant",
    content: response.text,
    result: resultForMessage(response)
  });
}

export async function askPostCobChatbot(params: ChatbotAskParams): Promise<ChatbotAskResult> {
  const conversation = resolveChatConversation({
    conversationId: params.conversationId,
    filters: params.filters
  });
  const scopedParams: ChatbotAskParams = {
    ...params,
    conversationId: conversation.id,
    history: params.history?.length ? params.history : chatHistoryFromStorage(conversation.id)
  };

  try {
    if (shouldUseTopJobsDurationDataMode(scopedParams)) {
      const response = buildTopJobsDurationResponse(scopedParams, conversation.id);
      insertChatAudit({
        conversationId: conversation.id,
        question: params.question,
        sql: response.sql,
        notes: response.notes,
        status: "ok",
        rowCount: response.rowCount,
        filters: params.filters
      });
      persistChatExchange(conversation.id, params.question, response);
      return response;
    }

    if (shouldUseBatchStagePrefixDataMode(scopedParams)) {
      const response = buildBatchStagePrefixResponse(scopedParams, conversation.id);
      insertChatAudit({
        conversationId: conversation.id,
        question: params.question,
        sql: response.sql,
        notes: response.notes,
        status: "ok",
        rowCount: response.rowCount,
        filters: params.filters
      });
      persistChatExchange(conversation.id, params.question, response);
      return response;
    }

    if (shouldUseOperationalAnalysisMode(scopedParams)) {
      const answer = await callLocalOperationalAnalysisLlm(scopedParams);
      const response: ChatbotAskResult = {
        mode: "analysis",
        conversationId: conversation.id,
        sql: "",
        notes: "Análisis operativo generado con SQLite JT/RT y db_prompts COB.",
        columns: [],
        rows: [],
        rowCount: answer.rowCount,
        display: "text",
        text: answer.text,
        sources: answer.sources
      };
      insertChatAudit({
        conversationId: conversation.id,
        question: params.question,
        notes: response.notes,
        status: "ok",
        rowCount: response.rowCount,
        filters: params.filters
      });
      persistChatExchange(conversation.id, params.question, response);
      return response;
    }

    if (shouldUseKnowledgeDataMode(scopedParams)) {
      const answer = await callLocalKnowledgeDataLlm(scopedParams);
      const response: ChatbotAskResult = {
        mode: "hybrid",
        conversationId: conversation.id,
        sql: "",
        notes: "Respuesta generada con db_prompts COB y evidencia SQLite JT/RT filtrada.",
        columns: [],
        rows: [],
        rowCount: answer.rowCount,
        display: "text",
        text: answer.text,
        sources: answer.sources
      };
      insertChatAudit({
        conversationId: conversation.id,
        question: params.question,
        notes: response.notes,
        status: "ok",
        rowCount: response.rowCount,
        filters: params.filters
      });
      persistChatExchange(conversation.id, params.question, response);
      return response;
    }

    if (shouldUseKnowledgeMode(scopedParams)) {
      const answer = await callLocalKnowledgeLlm(scopedParams);
      const response: ChatbotAskResult = {
        mode: "knowledge",
        conversationId: conversation.id,
        sql: "",
        notes: "Respuesta generada con db_prompts COB.",
        columns: [],
        rows: [],
        rowCount: 0,
        display: "text",
        text: answer.text,
        sources: answer.sources
      };
      insertChatAudit({
        conversationId: conversation.id,
        question: params.question,
        notes: response.notes,
        status: "ok",
        rowCount: 0,
        filters: params.filters
      });
      persistChatExchange(conversation.id, params.question, response);
      return response;
    }

    const plan = await callLocalLlm(scopedParams);
    const sql = validateAndFinalizeSql(plan.sql);
    const result = querySql(sql);
    const response: ChatbotAskResult = {
      mode: "sql",
      conversationId: conversation.id,
      sql,
      notes: plan.notes,
      columns: result.columns,
      rows: result.rows,
      rowCount: result.rows.length,
      display: result.rows.length > 1 || result.columns.length > 1 ? "table" : "text",
      text: buildText(result.rows, result.columns)
    };
    insertChatAudit({
      conversationId: conversation.id,
      question: params.question,
      sql,
      notes: plan.notes,
      status: "ok",
      rowCount: response.rowCount,
      filters: params.filters
    });
    persistChatExchange(conversation.id, params.question, response);
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Chatbot request failed.";
    insertChatMessage({
      sessionId: conversation.id,
      role: "user",
      content: params.question
    });
    insertChatMessage({
      sessionId: conversation.id,
      role: "assistant",
      content: `Error: ${message}`
    });
    insertChatAudit({
      conversationId: conversation.id,
      question: params.question,
      status: "error",
      errorMessage: message,
      filters: params.filters
    });
    throw error;
  }
}
