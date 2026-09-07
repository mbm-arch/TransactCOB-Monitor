import { detectCobInProgress } from "@/lib/cob-utils";
import {
  demoAgentStatus,
  demoCobState,
  demoDates,
  demoErrorDetail,
  demoErrors,
  demoHealth,
  demoNau
} from "@/lib/demo-data";
import { normalizeDateCompact } from "@/lib/date-utils";
import { readCatalogs } from "@/lib/server/catalog-store";
import { shouldUseDemoMode, getEnv } from "@/lib/server/env";
import { HttpError, externalRequest } from "@/lib/server/http-client";
import {
  IRF_ENDPOINT_DEFINITIONS,
  META_APIS_PATH,
  getIrfApiResolution,
  resolveIrfPath
} from "@/lib/server/irf-api-resolver";
import {
  parseLocalAgentStatus,
  parseLocalUnauthRecords,
  parseCobServiceMetrics,
  parseCobStageMetrics,
  parseDates,
  parseErrorDetail,
  parseErrorList,
  parseOfsFunctionalError
} from "@/lib/server/parsers";
import type {
  AgentStatusResponse,
  CobState,
  DatesResponse,
  EbEodErrorDetail,
  EbEodErrorsResponse,
  HealthResponse,
  NauResponse,
  TafjeeExecuteResponse,
  TsaOperation,
  UnknownRecord
} from "@/lib/types";

type DeploymentMode = "STANDALONE" | "CLOUD";

export const NAU_OFS_PATH = "/TAFJRestServices/resources/ofs";
const DEFAULT_TAFJEE_EXECUTE_DASHBOARD_PATH = "/TAFJEE/xhtml/execute/dashboard.xhtml";
const DEFAULT_TAFJEE_DBTOOLS_DASHBOARD_PATH = "/TAFJEE/xhtml/dbtools/dashboard.xhtml";
const DBTOOLS_MODE = "JQL";
export type DbtoolsPresetId = "tsaStatus" | "error" | "batch" | "tsaRunning" | "elastic";
const DBTOOLS_PRESET_COMMANDS: Record<DbtoolsPresetId, string> = {
  tsaStatus: "CLEAR-FILE F.TSA.STATUS",
  error: "CLEAR-FILE F.EB.EOD.ERROR",
  batch: "CLEAR-FILE F.BATCH.STATUS",
  tsaRunning: "CLEAR-FILE F.TSA.RUNNING.STATUS",
  elastic: "CLEAR-FILE F.EB.ELASTIC.CLEANUP"
};
const TAFJEE_EXECUTE_TIMEOUT_MS = 20000;
const MAX_WORKLOAD_AGENTS_REQUIRED = 20;

function normalizeAbsolutePath(value: string): string {
  if (/^https?:\/\//i.test(value)) {
    try {
      const parsed = new URL(value);
      return `${parsed.pathname}${parsed.search}`;
    } catch {
      return value;
    }
  }
  return value.startsWith("/") ? value : `/${value}`;
}

function resolveTafjeeExecuteDashboardPath(): string {
  const env = getEnv();
  const configured = env.TAFJEE_EXECUTE_DASHBOARD_PATH?.trim();
  if (!configured) {
    return DEFAULT_TAFJEE_EXECUTE_DASHBOARD_PATH;
  }
  return normalizeAbsolutePath(configured);
}

export function getTafjeeExecuteDashboardPath(): string {
  return resolveTafjeeExecuteDashboardPath();
}

function resolveTafjeeDbtoolsDashboardPath(): string {
  const env = getEnv();
  const configured = env.TAFJEE_DBTOOLS_DASHBOARD_PATH?.trim();
  if (!configured) {
    return DEFAULT_TAFJEE_DBTOOLS_DASHBOARD_PATH;
  }
  return normalizeAbsolutePath(configured);
}

export function getTafjeeDbtoolsDashboardPath(): string {
  return resolveTafjeeDbtoolsDashboardPath();
}

export function resolveDbtoolsPresetCommand(preset: DbtoolsPresetId): string {
  const command = DBTOOLS_PRESET_COMMANDS[preset];
  if (!command) {
    throw new Error(`Unsupported DBTools preset: ${preset}`);
  }
  return command;
}

function buildTafjUrl(path: string): string {
  const env = getEnv();
  if (!env.TAFJ_BASE_URL) {
    throw new Error("TAFJ_BASE_URL is missing");
  }
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${env.TAFJ_BASE_URL.replace(/\/$/, "")}${normalizedPath}`;
}

function buildTafjAuthHeaders(): Record<string, string> {
  const env = getEnv();
  if (env.AUTH_MODE === "basic") {
    if (!env.BASIC_USER || !env.BASIC_PASS) {
      throw new Error("AUTH_MODE=basic requires BASIC_USER and BASIC_PASS.");
    }
    const token = Buffer.from(`${env.BASIC_USER}:${env.BASIC_PASS}`).toString("base64");
    return {
      Authorization: `Basic ${token}`
    };
  }
  return {};
}

function resolveDbtoolsAuthMode(): "basic" | "none" {
  const env = getEnv();
  return env.DBTOOLS_AUTH_MODE ?? env.AUTH_MODE;
}

function buildDbtoolsAuthHeaders(): Record<string, string> {
  const env = getEnv();
  const mode = resolveDbtoolsAuthMode();
  if (mode === "basic") {
    const user = (env.DBTOOLS_USER ?? env.BASIC_USER ?? "").trim();
    const pass = (env.DBTOOLS_PASS ?? env.BASIC_PASS ?? "").trim();
    if (!user || !pass) {
      throw new Error("DBTOOLS_AUTH_MODE=basic requires DBTOOLS_USER and DBTOOLS_PASS.");
    }
    const token = Buffer.from(`${user}:${pass}`).toString("base64");
    return {
      Authorization: `Basic ${token}`
    };
  }
  return {};
}

async function fetchTextWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<{
  status: number;
  ok: boolean;
  headers: Headers;
  text: string;
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      ...init,
      signal: controller.signal,
      cache: "no-store"
    });
    const text = await response.text();
    return {
      status: response.status,
      ok: response.ok,
      headers: response.headers,
      text
    };
  } finally {
    clearTimeout(timer);
  }
}

function failHttp(status: number, payload: unknown): never {
  throw new HttpError(`External request failed: ${status}`, status, payload);
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

function stripHtml(input: string): string {
  const withoutScripts = decodeHtmlEntities(input).replace(/<script[\s\S]*?<\/script>/gi, " ");
  return withoutScripts
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractCdataByUpdateId(xml: string, updateId: string): string | null {
  const escapedId = updateId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = xml.match(
    new RegExp(`<update\\s+id="${escapedId}">\\s*<!\\[CDATA\\[(.*?)\\]\\]>\\s*<\\/update>`, "is")
  );
  return match?.[1] ?? null;
}

function parseLogEntries(panelHtml: string): string[] {
  const matches = panelHtml.matchAll(/<td\b[^>]*>(.*?)<\/td>/gis);
  const rows: string[] = [];
  for (const match of matches) {
    const value = stripHtml(match[1] ?? "");
    if (!value) {
      continue;
    }
    if (rows.includes(value)) {
      continue;
    }
    rows.push(value);
  }
  return rows.slice(0, 50);
}

function extractLogFileName(panelHtml: string): string | null {
  const match = panelHtml.match(/Log file:\s*([^<\n]+)/i);
  if (!match) {
    return null;
  }
  const value = stripHtml(match[1] ?? "");
  return value || null;
}

function extractMessage(messagesHtml: string | null): string | null {
  if (messagesHtml) {
    const normalized = stripHtml(messagesHtml);
    const messageMatch = normalized.match(/Message:\s*(.+)$/i);
    if (messageMatch?.[1]) {
      return `Message: ${messageMatch[1].trim()}`;
    }
    if (normalized) {
      return normalized;
    }
  }
  return null;
}

function maskDbtoolsMessage(message: string | null): string | null {
  if (!message) {
    return null;
  }

  let masked = message;
  masked = masked.replace(/(-u\s+)([^\s]+)/gi, "$1******");
  masked = masked.replace(/(-p\s+)([^\s]+)/gi, "$1******");

  const env = getEnv();
  const sensitiveTokens = [
    env.DBTOOLS_USER,
    env.DBTOOLS_PASS,
    env.BASIC_USER,
    env.BASIC_PASS,
    env.TAFJ_USER,
    env.TAFJ_PASS
  ]
    .map((value) => value?.trim() ?? "")
    .filter((value) => value.length > 0);

  for (const token of sensitiveTokens) {
    masked = masked.replace(new RegExp(escapeRegExp(token), "g"), "******");
  }

  return masked;
}

function parseSessionCookie(headers: Headers): string | undefined {
  const raw = headers.get("set-cookie");
  if (!raw) {
    return undefined;
  }
  const firstCookie = raw.split(",").map((entry) => entry.trim())[0];
  return firstCookie.split(";")[0];
}

function resolvePostUrl(dashboardPath: string, formAction: string): string {
  const normalizedAction = decodeHtmlEntities(formAction.trim());
  if (/^https?:\/\//i.test(normalizedAction)) {
    return normalizedAction;
  }
  if (!normalizedAction) {
    return buildTafjUrl(dashboardPath);
  }
  return buildTafjUrl(normalizedAction);
}

function extractFormValue(html: string, pattern: RegExp, fieldName: string): string {
  const match = html.match(pattern);
  const value = match?.[1]?.trim();
  if (!value) {
    throw new Error(`Could not parse ${fieldName} from TAFJEE execute dashboard.`);
  }
  return value;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function extractInputNameById(html: string, inputId: string): string | null {
  const escaped = escapeRegExp(inputId);
  const matchByIdFirst = html.match(new RegExp(`<[^>]+id="${escaped}"[^>]+name="([^"]+)"`, "i"));
  if (matchByIdFirst?.[1]) {
    return matchByIdFirst[1];
  }
  const matchByNameFirst = html.match(new RegExp(`<[^>]+name="([^"]+)"[^>]+id="${escaped}"`, "i"));
  if (matchByNameFirst?.[1]) {
    return matchByNameFirst[1];
  }
  return null;
}

function isNoRecordsSelectionError(error: unknown): error is HttpError {
  if (!(error instanceof HttpError) || error.status !== 404) {
    return false;
  }

  const payload = error.payload && typeof error.payload === "object" ? (error.payload as UnknownRecord) : {};
  const businessError = payload.error && typeof payload.error === "object" ? (payload.error as UnknownRecord) : {};
  const code = typeof businessError.code === "string" ? businessError.code : "";
  const message = typeof businessError.message === "string" ? businessError.message : "";
  return code === "TGVCP-007" || /no records were found/i.test(message);
}

export async function getCobState(): Promise<CobState> {
  if (shouldUseDemoMode()) {
    return demoCobState();
  }

  const [statusPath, stagesPath] = await Promise.all([
    resolveIrfPath("cobStatus"),
    resolveIrfPath("cobStages")
  ]);
  const [statusPayload, stagesPayload] = await Promise.all([
    externalRequest<UnknownRecord>({
      service: "irf",
      path: statusPath
    }),
    externalRequest<UnknownRecord>({
      service: "irf",
      path: stagesPath
    })
  ]);

  const statusMetrics = parseCobServiceMetrics(statusPayload);
  const stageMetrics = parseCobStageMetrics(stagesPayload);
  const detection = detectCobInProgress(statusPayload, stagesPayload);
  const maxFromRows = Math.max(
    ...statusMetrics.map((item) => item.percentageNumber),
    ...stageMetrics.map((item) => item.completionPercentageNumber),
    detection.maxPercentage,
    0
  );

  const stagesRecord = stagesPayload as UnknownRecord;
  const header = stagesRecord.header as UnknownRecord | undefined;
  const headerData = header?.data as UnknownRecord | undefined;
  const sourceDateTime = typeof headerData?.dateTime === "string" ? headerData.dateTime : undefined;

  return {
    inProgress: maxFromRows > 0 || detection.inProgress,
    globalPercentage: maxFromRows,
    statusPayload,
    stagesPayload,
    statusMetrics,
    stageMetrics,
    sourceDateTime,
    updatedAt: new Date().toISOString()
  };
}

export async function getDates(companyId: string): Promise<DatesResponse> {
  if (shouldUseDemoMode()) {
    return demoDates(companyId);
  }
  const payload = await externalRequest({
    service: "irf",
    path: await resolveIrfPath("dates", { companyId })
  });
  return parseDates(companyId, payload);
}

export async function getErrors(
  companyId: string,
  businessClosureDate: string
): Promise<EbEodErrorsResponse> {
  if (shouldUseDemoMode()) {
    return demoErrors(companyId, businessClosureDate);
  }
  let payload: unknown;
  try {
    payload = await externalRequest({
      service: "irf",
      path: await resolveIrfPath("eodErrorMessages", { companyId }, { businessClosureDate })
    });
  } catch (error) {
    if (!isNoRecordsSelectionError(error)) {
      throw error;
    }
    payload = error.payload;
  }
  return parseErrorList(companyId, businessClosureDate, payload);
}

export async function getErrorDetail(errorDetailId: string): Promise<EbEodErrorDetail> {
  if (shouldUseDemoMode()) {
    return demoErrorDetail(errorDetailId);
  }
  const payload = await externalRequest({
    service: "irf",
    path: await resolveIrfPath("eodErrorMessages", { companyId: errorDetailId })
  });
  return parseErrorDetail(errorDetailId, payload);
}

export function buildErrorResolveRequestBody(
  dateResolved: string,
  fatalErrorCount: number
): UnknownRecord {
  const compact = normalizeDateCompact(dateResolved);
  if (!compact) {
    throw new Error("Invalid dateResolved format. Expected YYYY-MM-DD or YYYYMMDD.");
  }

  const safeFatalErrorCount = Math.max(1, Math.floor(fatalErrorCount));
  return {
    body: {
      fatalError: Array.from({ length: safeFatalErrorCount }, () => ({
        dateResolved: compact
      }))
    }
  };
}

export async function resolveError(
  errorDetailId: string,
  dateResolved: string,
  fallbackFatalErrorCount?: number
): Promise<{
  errorDetailId: string;
  fatalErrorCount: number;
  detailPayload: UnknownRecord | null;
  requestBody: UnknownRecord;
  response: UnknownRecord;
}> {
  const normalizedFallbackFatalErrorCount =
    typeof fallbackFatalErrorCount === "number" && Number.isFinite(fallbackFatalErrorCount)
      ? Math.max(1, Math.floor(fallbackFatalErrorCount))
      : 0;

  let detailPayload: UnknownRecord | null = null;
  let fatalErrorCount = normalizedFallbackFatalErrorCount;

  if (fatalErrorCount <= 0) {
    const detail = await getErrorDetail(errorDetailId);
    detailPayload = detail.raw;
    fatalErrorCount = Math.max(detail.fatalErrorCount, 1);
  }

  const requestBody = buildErrorResolveRequestBody(dateResolved, fatalErrorCount);

  const response = shouldUseDemoMode()
    ? ({ ok: true, mode: "DEMO" } as UnknownRecord)
    : await externalRequest<UnknownRecord>({
        service: "irf",
        method: "PUT",
        path: await resolveIrfPath("eodErrorMessagesUpdate", { errorDetailId }),
        body: requestBody
      });

  return {
    errorDetailId,
    fatalErrorCount,
    detailPayload,
    requestBody,
    response
  };
}

export async function getNau(): Promise<NauResponse> {
  if (shouldUseDemoMode()) {
    return demoNau();
  }
  const env = getEnv();
  const enquiryName = env.UNAUTH_RECORDS_ENQUIRY || "LOCAL.UNAUTH.RECORDS";
  const ofsUser = env.TAFJ_USER;
  const ofsPass = env.TAFJ_PASS;
  if (!ofsUser || !ofsPass) {
    throw new Error(`TAFJ_USER / TAFJ_PASS are required for ${enquiryName} OFS query.`);
  }
  const ofsRequest = `ENQUIRY.SELECT,,${ofsUser}/${ofsPass},${enquiryName}`;
  const raw = await externalRequest<UnknownRecord>({
    service: "tafj",
    method: "POST",
    path: NAU_OFS_PATH,
    body: { ofsRequest }
  });
  return parseLocalUnauthRecords({
    ...raw,
    ofsRequest
  });
}

export async function processNau(aaActivityId: string): Promise<{
  requestBody: UnknownRecord;
  response: UnknownRecord;
}> {
  const ofsRequest = buildNauOfsRequest(aaActivityId);

  if (shouldUseDemoMode()) {
    return {
      requestBody: {
        ofsRequest
      },
      response: {
        ok: true,
        mode: "DEMO",
        aaActivityId
      }
    };
  }

  const body: UnknownRecord = {
    ofsRequest
  };

  const response = await externalRequest<UnknownRecord>({
    service: "tafj",
    method: "POST",
    path: NAU_OFS_PATH,
    body
  });

  return {
    requestBody: body,
    response
  };
}

function resolveAgentStatusEnquiryName(): string {
  const env = getEnv();
  return env.AGENT_STATUS_ENQUIRY?.trim() || "LOCAL.AGENT.STATUS";
}

export function buildAgentStatusOfsRequest(): { ofsRequest: string; enquiryName: string } {
  const enquiryName = resolveAgentStatusEnquiryName();
  if (shouldUseDemoMode()) {
    return {
      ofsRequest: `ENQUIRY.SELECT,,INPUTT/****,${enquiryName}`,
      enquiryName
    };
  }

  const env = getEnv();
  const ofsUser = env.AGENT_STATUS_OFS_USER ?? env.TAFJ_USER;
  const ofsPass = env.AGENT_STATUS_OFS_PASS ?? env.TAFJ_PASS;
  if (!ofsUser || !ofsPass) {
    throw new Error(
      `TAFJ_USER / TAFJ_PASS are required for ${enquiryName} OFS query (or AGENT_STATUS_OFS_USER / AGENT_STATUS_OFS_PASS).`
    );
  }
  return {
    ofsRequest: `ENQUIRY.SELECT,,${ofsUser}/${ofsPass},${enquiryName}`,
    enquiryName
  };
}

export async function getAgentStatus(): Promise<AgentStatusResponse> {
  const { ofsRequest, enquiryName } = buildAgentStatusOfsRequest();
  if (shouldUseDemoMode()) {
    return demoAgentStatus(enquiryName);
  }

  const raw = await externalRequest<UnknownRecord>({
    service: "tafj",
    method: "POST",
    path: NAU_OFS_PATH,
    body: { ofsRequest }
  });
  const ofsError = parseOfsFunctionalError(raw);
  if (ofsError) {
    throw new HttpError(ofsError.message, 502, {
      error: {
        message: ofsError.message
      },
      enquiryName,
      ofsResponse: ofsError.ofsResponse,
      raw
    });
  }
  const parsed = parseLocalAgentStatus(raw);

  return {
    count: parsed.items.length,
    items: parsed.items,
    ofsRequest,
    enquiryName,
    updatedAt: new Date().toISOString(),
    raw: parsed.raw
  };
}

export async function executeTafjeeCommand(command: string): Promise<TafjeeExecuteResponse> {
  const trimmedCommand = command.trim();
  if (!trimmedCommand) {
    throw new Error("Command is required.");
  }

  const dashboardPath = resolveTafjeeExecuteDashboardPath();
  if (shouldUseDemoMode()) {
    return {
      command: trimmedCommand,
      dashboardPath,
      postPath: dashboardPath,
      requestPayload: {
        "javax.faces.partial.ajax": "true",
        "javax.faces.source": "executeForm:execute",
        "javax.faces.partial.execute": "executeForm",
        "javax.faces.partial.render": "executeForm:msgs executeForm:trunLogs",
        "executeForm:execute": "executeForm:execute",
        executeForm: "executeForm",
        "executeForm:j_idt12": trimmedCommand,
        "javax.faces.ViewState": "DEMO_VIEW_STATE"
      },
      message: "DEMO: command submitted",
      logFileName: "demo/logs/trun.log",
      logEntries: [`DEMO ${trimmedCommand}`],
      partialResponse: "<partial-response />",
      updatedAt: new Date().toISOString()
    };
  }

  const authHeaders = buildTafjAuthHeaders();
  const dashboardUrl = buildTafjUrl(dashboardPath);
  const getResponse = await fetchTextWithTimeout(
    dashboardUrl,
    {
      method: "GET",
      headers: {
        ...authHeaders,
        Accept: "text/html,application/xhtml+xml"
      }
    },
    TAFJEE_EXECUTE_TIMEOUT_MS
  );

  if (!getResponse.ok) {
    failHttp(getResponse.status, { text: getResponse.text });
  }

  const viewState = extractFormValue(
    getResponse.text,
    /name="javax\.faces\.ViewState"[^>]*value="([^"]+)"/i,
    "javax.faces.ViewState"
  );
  const formAction = extractFormValue(
    getResponse.text,
    /<form[^>]+id="executeForm"[^>]+action="([^"]+)"/i,
    "execute form action"
  );
  const commandInputName = extractFormValue(
    getResponse.text,
    /<input[^>]+type="text"[^>]+name="([^"]+)"[^>]*>/i,
    "command input name"
  );
  const postUrl = resolvePostUrl(dashboardPath, formAction);
  const postPath = normalizeAbsolutePath(new URL(postUrl).pathname + new URL(postUrl).search);

  const requestPayload: Record<string, string> = {
    "javax.faces.partial.ajax": "true",
    "javax.faces.source": "executeForm:execute",
    "javax.faces.partial.execute": "executeForm",
    "javax.faces.partial.render": "executeForm:msgs executeForm:trunLogs",
    "executeForm:execute": "executeForm:execute",
    executeForm: "executeForm",
    [commandInputName]: trimmedCommand,
    "javax.faces.ViewState": viewState
  };

  const postBody = new URLSearchParams(requestPayload);
  const cookieHeader = parseSessionCookie(getResponse.headers);
  const postResponse = await fetchTextWithTimeout(
    postUrl,
    {
      method: "POST",
      headers: {
        ...authHeaders,
        ...(cookieHeader ? { Cookie: cookieHeader } : {}),
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
        "Faces-Request": "partial/ajax",
        "X-Requested-With": "XMLHttpRequest",
        Accept: "text/xml,application/xml,text/html"
      },
      body: postBody.toString()
    },
    TAFJEE_EXECUTE_TIMEOUT_MS
  );

  if (!postResponse.ok) {
    failHttp(postResponse.status, { text: postResponse.text });
  }

  const messagesHtml = extractCdataByUpdateId(postResponse.text, "executeForm:msgs");
  const trunLogsHtml = extractCdataByUpdateId(postResponse.text, "executeForm:trunLogs");
  const logFileHtml =
    extractCdataByUpdateId(postResponse.text, "executeForm:logFileName") ?? trunLogsHtml ?? "";
  const logEntriesSource = trunLogsHtml ?? "";

  return {
    command: trimmedCommand,
    dashboardPath,
    postPath,
    requestPayload,
    message: extractMessage(messagesHtml),
    logFileName: extractLogFileName(logFileHtml),
    logEntries: parseLogEntries(logEntriesSource),
    partialResponse: postResponse.text,
    updatedAt: new Date().toISOString()
  };
}

function resolveDbtoolsCredentials(): { user: string; password: string } {
  const env = getEnv();
  const user = (env.DBTOOLS_USER ?? env.BASIC_USER ?? env.TAFJ_USER ?? "").trim();
  const password = (env.DBTOOLS_PASS ?? env.BASIC_PASS ?? env.TAFJ_PASS ?? "").trim();
  if (!user || !password) {
    throw new Error("DBTools requires credentials. Set DBTOOLS_USER/DBTOOLS_PASS.");
  }
  return { user, password };
}

export async function executeDbtoolsPresetCommand(
  preset: DbtoolsPresetId
): Promise<TafjeeExecuteResponse> {
  const dashboardPath = resolveTafjeeDbtoolsDashboardPath();
  const command = resolveDbtoolsPresetCommand(preset);
  if (shouldUseDemoMode()) {
    return {
      command,
      dashboardPath,
      postPath: dashboardPath,
      requestPayload: {
        mode: DBTOOLS_MODE,
        argument: command,
        preset
      },
      message: `Message: DBTOOLS -servlet -enc ${DBTOOLS_MODE} ${command} sent to queue java:comp/env/jms/t24EXECQueue`,
      logFileName: null,
      logEntries: [],
      partialResponse: "<partial-response />",
      updatedAt: new Date().toISOString()
    };
  }

  const authHeaders = buildDbtoolsAuthHeaders();
  const dashboardUrl = buildTafjUrl(dashboardPath);
  const getResponse = await fetchTextWithTimeout(
    dashboardUrl,
    {
      method: "GET",
      headers: {
        ...authHeaders,
        Accept: "text/html,application/xhtml+xml"
      }
    },
    TAFJEE_EXECUTE_TIMEOUT_MS
  );
  if (!getResponse.ok) {
    failHttp(getResponse.status, { text: getResponse.text });
  }

  const formId = extractFormValue(getResponse.text, /<form[^>]+id="([^"]+)"/i, "dbtools form id");
  const formAction = extractFormValue(
    getResponse.text,
    /<form[^>]+id="[^"]+"[^>]+action="([^"]+)"/i,
    "dbtools form action"
  );
  const viewState = extractFormValue(
    getResponse.text,
    /name="javax\.faces\.ViewState"[^>]*value="([^"]+)"/i,
    "javax.faces.ViewState"
  );
  const postUrl = resolvePostUrl(dashboardPath, formAction);
  const postPath = normalizeAbsolutePath(new URL(postUrl).pathname + new URL(postUrl).search);
  let executeButtonId = `${formId}:executeCommand`;
  try {
    executeButtonId = extractFormValue(
      getResponse.text,
      /<button[^>]+id="([^"]*executeCommand[^"]*)"[^>]*>\s*(?:<span[^>]*>)?\s*Execute command/i,
      "dbtools execute button id"
    );
  } catch {
    // Fallback keeps default `${formId}:executeCommand`.
  }

  const userNameField = extractInputNameById(getResponse.text, `${formId}:UserName`) ?? `${formId}:UserName`;
  const passwordField = extractInputNameById(getResponse.text, `${formId}:Password`) ?? `${formId}:Password`;
  const modeField =
    extractInputNameById(getResponse.text, `${formId}:dbToolsMode_input`) ?? `${formId}:dbToolsMode_input`;
  const argumentField =
    extractInputNameById(getResponse.text, `${formId}:Argument`) ?? `${formId}:Argument`;
  const logFileNameField =
    extractInputNameById(getResponse.text, `${formId}:LogFileName`) ?? `${formId}:LogFileName`;
  const credentials = resolveDbtoolsCredentials();

  const postPayload: Record<string, string> = {
    "javax.faces.partial.ajax": "true",
    "javax.faces.source": executeButtonId,
    "javax.faces.partial.execute": formId,
    "javax.faces.partial.render": `${formId}:logsTable ${formId}:dbtools`,
    [executeButtonId]: executeButtonId,
    [formId]: formId,
    [userNameField]: credentials.user,
    [passwordField]: credentials.password,
    [modeField]: DBTOOLS_MODE,
    [argumentField]: command,
    [logFileNameField]: "",
    "javax.faces.ViewState": viewState
  };

  const postBody = new URLSearchParams(postPayload);
  const cookieHeader = parseSessionCookie(getResponse.headers);
  const postResponse = await fetchTextWithTimeout(
    postUrl,
    {
      method: "POST",
      headers: {
        ...authHeaders,
        ...(cookieHeader ? { Cookie: cookieHeader } : {}),
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
        "Faces-Request": "partial/ajax",
        "X-Requested-With": "XMLHttpRequest",
        Accept: "text/xml,application/xml,text/html"
      },
      body: postBody.toString()
    },
    TAFJEE_EXECUTE_TIMEOUT_MS
  );
  if (!postResponse.ok) {
    failHttp(postResponse.status, { text: postResponse.text });
  }

  const dbtoolsPanelHtml = extractCdataByUpdateId(postResponse.text, `${formId}:dbtools`);
  const logsTableHtml = extractCdataByUpdateId(postResponse.text, `${formId}:logsTable`);
  const message = maskDbtoolsMessage(extractMessage(dbtoolsPanelHtml) ?? extractMessage(logsTableHtml));
  const requestPayload = {
    mode: DBTOOLS_MODE,
    argument: command,
    preset
  };

  return {
    command,
    dashboardPath,
    postPath,
    requestPayload,
    message,
    logFileName: null,
    logEntries: [],
    partialResponse: postResponse.text,
    updatedAt: new Date().toISOString()
  };
}

export async function executeDbtoolsClearSeat(): Promise<TafjeeExecuteResponse> {
  return executeDbtoolsPresetCommand("tsaStatus");
}

export function buildNauOfsRequest(aaActivityId: string): string {
  if (shouldUseDemoMode()) {
    return `AA.ARRANGEMENT.ACTIVITY,AA/D/PROCESS//,INPUTT/****/,${aaActivityId},`;
  }

  const env = getEnv();
  if (!env.TAFJ_USER || !env.TAFJ_PASS) {
    throw new Error("TAFJ_USER / TAFJ_PASS are required for OFS requests.");
  }

  return `AA.ARRANGEMENT.ACTIVITY,AA/D/PROCESS//,${env.TAFJ_USER}/${env.TAFJ_PASS}/,${aaActivityId},`;
}

export async function operateTsa(
  serviceId: string,
  operation: TsaOperation
): Promise<{
  requestBody: UnknownRecord;
  response: UnknownRecord;
}> {
  if (shouldUseDemoMode()) {
    return {
      requestBody: {
        body: {
          jobOperation: operation,
          jobProfileId: ""
        }
      },
      response: {
        ok: true,
        mode: "DEMO",
        serviceId,
        operation
      }
    };
  }

  const requestBody: UnknownRecord = {
    body: {
      jobOperation: operation,
      jobProfileId: ""
    }
  };

  const response = await externalRequest<UnknownRecord>({
    service: "irf",
    method: "PUT",
    path: await resolveIrfPath("tsaOperate", { serviceId }),
    body: requestBody
  });

  return {
    requestBody,
    response
  };
}

export async function getTsaStatus(serviceId: string): Promise<UnknownRecord> {
  if (shouldUseDemoMode()) {
    return {
      header: {
        status: "success"
      },
      body: [
        {
          serviceId,
          serviceControl: "STOP",
          jobLastStartedAt: "02/06/2024 09:27:15",
          jobLastStoppedAt: "02/06/2024 09:40:41",
          serverDetails: [{ workloadProfileId: "MB.COB.AGENT" }]
        }
      ],
      mode: "DEMO"
    };
  }

  return externalRequest({
    service: "irf",
    path: await resolveIrfPath("tsaService", { serviceId })
  });
}

export async function getTsaInfo(serviceId: string): Promise<UnknownRecord> {
  if (shouldUseDemoMode()) {
    return {
      serviceId,
      description: "Demo service metadata"
    };
  }

  return externalRequest({
    service: "irf",
    path: await resolveIrfPath("tsaService", { serviceId })
  });
}

export function normalizeAgentsRequired(value: string | number): string {
  const text = String(value).trim();
  if (!/^\d+$/.test(text)) {
    throw new Error("TSA.WORKLOAD requires an integer agents value.");
  }
  const parsed = Number(text);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new Error("TSA.WORKLOAD requires an integer greater than or equal to 1.");
  }
  if (parsed > MAX_WORKLOAD_AGENTS_REQUIRED) {
    throw new Error(`TSA.WORKLOAD agentsRequired must be <= ${MAX_WORKLOAD_AGENTS_REQUIRED}.`);
  }
  return String(parsed);
}

export function buildWorkProfileAgentsRequestBody(
  agentsRequired: string | number,
  deploymentMode: DeploymentMode
): UnknownRecord {
  const agents = normalizeAgentsRequired(agentsRequired);
  if (deploymentMode === "CLOUD") {
    return {
      body: {
        agentsRequired: agents,
        elasticity: [
          {
            elasticTotal: agents,
            elasticMinimum: agents,
            elasticMaximum: agents
          }
        ]
      }
    };
  }

  return {
    body: {
      agentsRequired: agents
    }
  };
}

async function requireWorkProfileFromCatalog(
  workProfileId: string,
  catalogs: Awaited<ReturnType<typeof readCatalogs>>
): Promise<void> {
  if (catalogs.workProfileError) {
    throw new Error(catalogs.workProfileError);
  }
  if (!catalogs.workProfiles.includes(workProfileId)) {
    throw new Error(`El workProfileId ${workProfileId} no existe en el catalogo de perfiles de carga.`);
  }
}

export async function getWorkProfile(workProfileId: string): Promise<{
  workProfileId: string;
  requestPath: string;
  response: UnknownRecord;
  updatedAt: string;
}> {
  const normalizedWorkProfileId = workProfileId.trim();
  if (!normalizedWorkProfileId) {
    throw new Error("workProfileId is required.");
  }
  const catalogs = await readCatalogs();
  await requireWorkProfileFromCatalog(normalizedWorkProfileId, catalogs);

  const requestPath = shouldUseDemoMode()
    ? "/irf-provider-container/api/v{latest}/system/services/workProfiles/{workProfileId}"
    : await resolveIrfPath("workProfile", { workProfileId: normalizedWorkProfileId });
  const response = shouldUseDemoMode()
    ? ({
        workProfileId: normalizedWorkProfileId,
        body: {
          agentsRequired: "1"
        },
        mode: "DEMO"
      } as UnknownRecord)
    : await externalRequest<UnknownRecord>({
        service: "irf",
        path: requestPath
      });

  return {
    workProfileId: normalizedWorkProfileId,
    requestPath,
    response,
    updatedAt: new Date().toISOString()
  };
}

export async function updateWorkProfileAgents(
  workProfileId: string,
  agentsRequired: string | number
): Promise<{
  workProfileId: string;
  agentsRequired: string;
  deploymentMode: DeploymentMode;
  endpointId: "workProfileUpdate" | "workProfileElasticityUpdate";
  requestPath: string;
  requestBody: UnknownRecord;
  response: UnknownRecord;
  updatedAt: string;
}> {
  const normalizedWorkProfileId = workProfileId.trim();
  if (!normalizedWorkProfileId) {
    throw new Error("workProfileId is required.");
  }

  const agents = normalizeAgentsRequired(agentsRequired);
  const catalogs = await readCatalogs();
  await requireWorkProfileFromCatalog(normalizedWorkProfileId, catalogs);
  const deploymentMode: DeploymentMode = shouldUseDemoMode() ? "STANDALONE" : catalogs.deploymentMode;
  const endpointId = deploymentMode === "CLOUD" ? "workProfileElasticityUpdate" : "workProfileUpdate";
  const requestBody = buildWorkProfileAgentsRequestBody(agents, deploymentMode);
  const requestPath = shouldUseDemoMode()
    ? endpointId === "workProfileElasticityUpdate"
      ? "/irf-provider-container/api/v{latest}/system/services/workProfiles/{workProfileId}/elasticity"
      : "/irf-provider-container/api/v{latest}/system/services/workProfiles/{workProfileId}"
    : await resolveIrfPath(endpointId, { workProfileId: normalizedWorkProfileId });
  const response = shouldUseDemoMode()
    ? ({
        ok: true,
        mode: "DEMO",
        workProfileId: normalizedWorkProfileId,
        agentsRequired: agents,
        deploymentMode
      } as UnknownRecord)
    : await externalRequest<UnknownRecord>({
        service: "irf",
        method: "PUT",
        path: requestPath,
        body: requestBody
      });

  return {
    workProfileId: normalizedWorkProfileId,
    agentsRequired: agents,
    deploymentMode,
    endpointId,
    requestPath,
    requestBody,
    response,
    updatedAt: new Date().toISOString()
  };
}

export async function getHealth(): Promise<HealthResponse> {
  if (shouldUseDemoMode()) {
    return demoHealth();
  }

  const env = getEnv();
  const started = Date.now();

  try {
    const resolution = await getIrfApiResolution({ forceRefresh: true });
    const latencyMs = Date.now() - started;

    return {
      checkedAt: resolution.checkedAt,
      authMode: env.AUTH_MODE,
      endpoints: resolution.endpoints.map((endpoint) => ({
        name: endpoint.definition.name,
        ok: endpoint.ok,
        latencyMs,
        status: endpoint.ok ? 200 : 404,
        message: endpoint.message,
        optional: endpoint.definition.optional
      }))
    };
  } catch (error) {
    const latencyMs = Date.now() - started;
    const status =
      typeof error === "object" && error !== null && "status" in error
        ? Number((error as { status?: number }).status ?? 500)
        : 500;
    const reason = error instanceof Error ? error.message : "Failed";
    const failureMessage = `FAILED: ${META_APIS_PATH} -> ${reason}`;
    const endpoints: HealthResponse["endpoints"] = IRF_ENDPOINT_DEFINITIONS.map((definition) => ({
      name: definition.name,
      ok: false,
      latencyMs,
      status,
      message: failureMessage,
      optional: definition.optional
    }));

    return {
      checkedAt: new Date().toISOString(),
      authMode: env.AUTH_MODE,
      endpoints
    };
  }
}
