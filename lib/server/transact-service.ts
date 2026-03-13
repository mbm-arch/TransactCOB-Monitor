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
import { shouldUseDemoMode, getEnv } from "@/lib/server/env";
import { HttpError, externalRequest } from "@/lib/server/http-client";
import {
  parseLocalAgentStatus,
  parseCobServiceMetrics,
  parseCobStageMetrics,
  parseDates,
  parseErrorDetail,
  parseErrorList,
  parseNau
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

const NAU_BASE_PATH = "/irf-provider-container/api/v1.0.0/holdings/accounts/unapprovedAAActivites";
const NAU_DEFAULT_PAGE_SIZE = 99;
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

function buildNauPath(pageSize?: number): string {
  if (!pageSize || pageSize <= 0) {
    return NAU_BASE_PATH;
  }
  return `${NAU_BASE_PATH}?page_start=1&page_size=${pageSize}`;
}

function roundPageSizeToHundreds(totalSize: number): number {
  if (totalSize <= NAU_DEFAULT_PAGE_SIZE) {
    return NAU_DEFAULT_PAGE_SIZE;
  }
  return Math.ceil(totalSize / 100) * 100;
}

export async function getCobState(): Promise<CobState> {
  if (shouldUseDemoMode()) {
    return demoCobState();
  }

  const [statusPayload, stagesPayload] = await Promise.all([
    externalRequest<UnknownRecord>({
      service: "irf",
      path: "/irf-provider-container/api/v2.2.0/system/metrics/closeOfBusiness/status"
    }),
    externalRequest<UnknownRecord>({
      service: "irf",
      path: "/irf-provider-container/api/v2.2.0/system/metrics/closeOfBusiness/stages/status"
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
    path: `/irf-provider-container/api/v1.0.0/reference/dates/${encodeURIComponent(companyId)}`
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
  const payload = await externalRequest({
    service: "irf",
    path: `/irf-provider-container/api/v2.2.0/system/companies/${encodeURIComponent(
      companyId
    )}/errorMessages?businessClosureDate=${encodeURIComponent(businessClosureDate)}`
  });
  return parseErrorList(companyId, businessClosureDate, payload);
}

export async function getErrorDetail(errorDetailId: string): Promise<EbEodErrorDetail> {
  if (shouldUseDemoMode()) {
    return demoErrorDetail(errorDetailId);
  }
  const payload = await externalRequest({
    service: "irf",
    path: `/irf-provider-container/api/v2.2.0/system/companies/${encodeURIComponent(
      errorDetailId
    )}/errorMessages`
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
        path: `/irf-provider-container/api/v2.2.0/system/companies/${encodeURIComponent(
          errorDetailId
        )}/errorMessages`,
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
  const initialPayload = await externalRequest<UnknownRecord>({
    service: "irf",
    path: buildNauPath()
  });
  const initialParsed = parseNau(initialPayload);
  const totalSize = initialParsed.totalSize ?? initialParsed.count;
  const currentPageSize = initialParsed.pageSize ?? NAU_DEFAULT_PAGE_SIZE;

  if (totalSize > NAU_DEFAULT_PAGE_SIZE) {
    const roundedPageSize = roundPageSizeToHundreds(totalSize);
    const hasPartialPage = initialParsed.count < totalSize || currentPageSize < roundedPageSize;
    if (hasPartialPage) {
      const expandedPayload = await externalRequest<UnknownRecord>({
        service: "irf",
        path: buildNauPath(roundedPageSize)
      });
      return parseNau(expandedPayload);
    }
  }

  return initialParsed;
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
      logFileName: "C:\\Temenos\\Temenos\\R24\\Env\\Slot01\\Products\\TAFJ\\Default\\log\\trun.log",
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
          jobOperation: operation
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
      jobOperation: operation
    }
  };

  const response = await externalRequest<UnknownRecord>({
    service: "irf",
    method: "PUT",
    path: `/irf-provider-container/api/v1.0.0/system/tsaservice/${encodeURIComponent(serviceId)}/jobs`,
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
    path: `/irf-provider-container/api/v2.0.0/system/services/${encodeURIComponent(serviceId)}`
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
    path: `/irf-provider-container/api/v2.0.0/system/services/${encodeURIComponent(serviceId)}`
  });
}

const META_APIS_PATH = "/irf-provider-container/api/v1.0.0/meta/apis";

type HealthDefinition = {
  name: string;
  method: "GET" | "PUT";
  path: string;
};

const HEALTH_ENDPOINT_DEFINITIONS: HealthDefinition[] = [
  {
    name: "GET /irf-provider-container/api/v{version}/system/metrics/closeOfBusiness/status",
    method: "GET",
    path: "/irf-provider-container/api/v{version}/system/metrics/closeOfBusiness/status"
  },
  {
    name: "GET /irf-provider-container/api/v{version}/system/metrics/closeOfBusiness/stages/status",
    method: "GET",
    path: "/irf-provider-container/api/v{version}/system/metrics/closeOfBusiness/stages/status"
  },
  {
    name: "GET /irf-provider-container/api/v{version}/reference/dates/{companyId} (DATES)",
    method: "GET",
    path: "/irf-provider-container/api/v{version}/reference/dates/{companyId}"
  },
  {
    name: "GET /irf-provider-container/api/v{version}/system/companies/{companyId}/errorMessages",
    method: "GET",
    path: "/irf-provider-container/api/v{version}/system/companies/{companyId}/errorMessages"
  },
  {
    name: "PUT /irf-provider-container/api/v{version}/system/companies/{errorDetailId}/errorMessages",
    method: "PUT",
    path: "/irf-provider-container/api/v{version}/system/companies/{errorDetailId}/errorMessages"
  },
  {
    name: "GET /irf-provider-container/api/v{version}/holdings/accounts/unapprovedAAActivites",
    method: "GET",
    path: "/irf-provider-container/api/v{version}/holdings/accounts/unapprovedAAActivites"
  },
  {
    name: "GET /irf-provider-container/api/v{version}/system/services/{serviceId}",
    method: "GET",
    path: "/irf-provider-container/api/v{version}/system/services/{serviceId}"
  },
  {
    name: "PUT /irf-provider-container/api/v{version}/system/tsaservice/{serviceId}/jobs",
    method: "PUT",
    path: "/irf-provider-container/api/v{version}/system/tsaservice/{serviceId}/jobs"
  }
];

const KNOWN_HTTP_METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]);

type MetaApiCandidate = {
  method?: string;
  path: string;
};

function normalizeMethod(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const normalized = value.trim().toUpperCase();
  return KNOWN_HTTP_METHODS.has(normalized) ? normalized : undefined;
}

function normalizeCandidatePath(value: string): string | null {
  let normalized = value.trim();
  if (!normalized) {
    return null;
  }

  const methodPathMatch = normalized.match(/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+(.+)$/i);
  if (methodPathMatch) {
    normalized = methodPathMatch[2].trim();
  }

  if (/^https?:\/\//i.test(normalized)) {
    try {
      const parsed = new URL(normalized);
      normalized = `${parsed.pathname}${parsed.search}`;
    } catch {
      return null;
    }
  }

  try {
    normalized = decodeURIComponent(normalized);
  } catch {
    // Ignore decode errors and keep raw path.
  }

  const lower = normalized.toLowerCase();
  const hasIrfPrefix = lower.includes("/irf-provider-container/api/");
  const hasVersionedUri = /\/v\d+\.\d+\.\d+\//i.test(normalized);
  return hasIrfPrefix || hasVersionedUri ? normalized : null;
}

function stripIrfApiPrefix(path: string): string {
  const marker = "/irf-provider-container/api";
  const lower = path.toLowerCase();
  const markerIndex = lower.indexOf(marker);
  if (markerIndex < 0) {
    return path.startsWith("/") ? path : `/${path}`;
  }
  const stripped = path.slice(markerIndex + marker.length);
  return stripped.startsWith("/") ? stripped : `/${stripped}`;
}

function normalizePathForMatch(path: string): string {
  let normalized = normalizeCandidatePath(path) ?? path.trim();
  normalized = stripIrfApiPrefix(normalized);
  const queryIndex = normalized.indexOf("?");
  if (queryIndex >= 0) {
    normalized = normalized.slice(0, queryIndex);
  }
  normalized = normalized.replace(/\/+$/, "");
  normalized = normalized
    .replace(/v%7B[^/]+%7D/gi, ":param")
    .replace(/v\{[^/]+\}/g, ":param")
    .replace(/%7B[^/]+%7D/gi, ":param")
    .replace(/\{[^/]+\}/g, ":param")
    .replace(/:[^/]+/g, ":param");
  return normalized.toLowerCase();
}

function matchPathSegments(leftPath: string, rightPath: string): boolean {
  const leftSegments = leftPath.split("/").filter(Boolean);
  const rightSegments = rightPath.split("/").filter(Boolean);
  if (leftSegments.length !== rightSegments.length) {
    return false;
  }

  for (let index = 0; index < leftSegments.length; index += 1) {
    const left = leftSegments[index];
    const right = rightSegments[index];
    if (left === right || left === ":param" || right === ":param") {
      continue;
    }
    return false;
  }

  return true;
}

function isMetaMatch(definition: HealthDefinition, candidate: MetaApiCandidate): boolean {
  if (candidate.method && candidate.method !== definition.method) {
    return false;
  }
  return matchPathSegments(normalizePathForMatch(definition.path), normalizePathForMatch(candidate.path));
}

type ParsedApiVersion = {
  major: number;
  minor: number;
  patch: number;
  label: string;
};

function parseApiVersion(path: string): ParsedApiVersion | null {
  const normalizedPath = normalizeCandidatePath(path) ?? path;
  const match = normalizedPath.match(/\/v(\d+)\.(\d+)\.(\d+)(?=\/|$)/i);
  if (!match) {
    return null;
  }

  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  if (![major, minor, patch].every((value) => Number.isFinite(value) && value >= 0)) {
    return null;
  }

  return {
    major,
    minor,
    patch,
    label: `v${major}.${minor}.${patch}`
  };
}

function compareApiVersion(left: ParsedApiVersion | null, right: ParsedApiVersion | null): number {
  if (!left && !right) {
    return 0;
  }
  if (!left || !right) {
    return left ? 1 : -1;
  }

  const leftVersion = left;
  const rightVersion = right;

  if (leftVersion.major !== rightVersion.major) {
    return leftVersion.major - rightVersion.major;
  }
  if (leftVersion.minor !== rightVersion.minor) {
    return leftVersion.minor - rightVersion.minor;
  }
  return leftVersion.patch - rightVersion.patch;
}

function pickBestMetaMatch(
  definition: HealthDefinition,
  candidates: MetaApiCandidate[]
): {
  candidate: MetaApiCandidate;
  version: ParsedApiVersion | null;
} | null {
  const matching = candidates.filter((candidate) => isMetaMatch(definition, candidate));
  if (matching.length === 0) {
    return null;
  }

  let bestCandidate = matching[0];
  let bestVersion = parseApiVersion(bestCandidate.path);

  for (let index = 1; index < matching.length; index += 1) {
    const currentCandidate = matching[index];
    const currentVersion = parseApiVersion(currentCandidate.path);
    if (compareApiVersion(currentVersion, bestVersion) > 0) {
      bestCandidate = currentCandidate;
      bestVersion = currentVersion;
    }
  }

  return {
    candidate: bestCandidate,
    version: bestVersion
  };
}

function extractMetaApiCandidates(payload: unknown): MetaApiCandidate[] {
  const candidates: MetaApiCandidate[] = [];
  const seen = new Set<string>();

  const pushCandidate = (method: unknown, path: string): void => {
    const normalizedPath = normalizeCandidatePath(path);
    if (!normalizedPath) {
      return;
    }
    const normalizedMethod = normalizeMethod(method);
    const key = `${normalizedMethod ?? "*"} ${normalizedPath}`;
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    candidates.push({
      method: normalizedMethod,
      path: normalizedPath
    });
  };

  const visit = (value: unknown): void => {
    if (typeof value === "string") {
      const methodPathMatch = value.match(/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+(.+)$/i);
      if (methodPathMatch) {
        pushCandidate(methodPathMatch[1], methodPathMatch[2]);
      } else {
        pushCandidate(undefined, value);
      }
      return;
    }

    if (Array.isArray(value)) {
      for (const item of value) {
        visit(item);
      }
      return;
    }

    if (!value || typeof value !== "object") {
      return;
    }

    const record = value as Record<string, unknown>;
    const method = normalizeMethod(record.method ?? record.httpMethod ?? record.verb ?? record.operation);
    const directPathFields = [
      record.path,
      record.endpoint,
      record.uri,
      record.url,
      record.resourcePath,
      record.apiPath,
      record.resource,
      record.name
    ];

    for (const fieldValue of directPathFields) {
      if (typeof fieldValue === "string") {
        pushCandidate(method, fieldValue);
      }
    }

    for (const nestedValue of Object.values(record)) {
      visit(nestedValue);
    }
  };

  visit(payload);
  return candidates;
}

export async function getHealth(): Promise<HealthResponse> {
  if (shouldUseDemoMode()) {
    return demoHealth();
  }

  const env = getEnv();
  const started = Date.now();

  try {
    const metaPayload = await externalRequest<UnknownRecord>({
      service: "irf",
      path: META_APIS_PATH
    });
    const latencyMs = Date.now() - started;
    const candidates = extractMetaApiCandidates(metaPayload);

    const endpoints: HealthResponse["endpoints"] = HEALTH_ENDPOINT_DEFINITIONS.map((definition) => {
      const matched = pickBestMetaMatch(definition, candidates);
      const found = Boolean(matched);
      const versionSuffix = matched?.version ? ` (${matched.version.label})` : "";
      return {
        name: definition.name,
        ok: found,
        latencyMs,
        status: found ? 200 : 404,
        message: found ? `OK${versionSuffix}` : "NOT FOUND IN /meta/apis"
      };
    });

    return {
      checkedAt: new Date().toISOString(),
      authMode: env.AUTH_MODE,
      endpoints
    };
  } catch (error) {
    const latencyMs = Date.now() - started;
    const status =
      typeof error === "object" && error !== null && "status" in error
        ? Number((error as { status?: number }).status ?? 500)
        : 500;
    const reason = error instanceof Error ? error.message : "Failed";
    const failureMessage = `FAILED: ${META_APIS_PATH} -> ${reason}`;
    const endpoints: HealthResponse["endpoints"] = HEALTH_ENDPOINT_DEFINITIONS.map((definition) => ({
      name: definition.name,
      ok: false,
      latencyMs,
      status,
      message: failureMessage
    }));

    return {
      checkedAt: new Date().toISOString(),
      authMode: env.AUTH_MODE,
      endpoints
    };
  }

}
