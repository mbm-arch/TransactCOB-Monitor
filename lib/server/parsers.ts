import { normalizeDate } from "@/lib/date-utils";
import type {
  AgentStatusItem,
  CobServiceMetric,
  CobStageMetric,
  DatesResponse,
  EbEodErrorDetail,
  EbEodErrorItem,
  EbEodErrorsResponse,
  NauItem,
  NauResponse,
  TsaLiveStatus,
  UnknownRecord
} from "@/lib/types";

function asRecord(input: unknown): UnknownRecord {
  return input && typeof input === "object" ? (input as UnknownRecord) : {};
}

function asArray(input: unknown): unknown[] {
  return Array.isArray(input) ? input : [];
}

function toNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string") {
    const parsed = Number(value.trim());
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function truncateMax(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }
  return value.slice(0, maxLength);
}

const AGENT_STATUS_MAX_CURRENT_SERVICE = 45;
const AGENT_STATUS_MAX_LAST_MESSAGE = 180;
const AGENT_STATUS_MAX_LAST_CONTACT = 8;

function getString(record: UnknownRecord, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }
  return undefined;
}

export type OfsFunctionalError = {
  message: string;
  ofsResponse: string;
};

export function parseOfsFunctionalError(payload: unknown): OfsFunctionalError | null {
  const record = asRecord(payload);
  const ofsResponse = getString(record, ["ofsResponse"]) ?? "";
  const normalizedResponse = ofsResponse.trim();
  const errorMatch = normalizedResponse.match(/^[A-Z0-9._-]+\/\/-1(?:\/|,|$)/i);
  if (!errorMatch) {
    return null;
  }

  const message = normalizedResponse
    .slice(errorMatch[0].length)
    .replace(/^[\s,/]+/, "")
    .trim();

  return {
    message: message || "OFS returned functional error (-1).",
    ofsResponse: normalizedResponse
  };
}

export function isNoRecordsOfsResponse(value: string): boolean {
  return /\bno records? (?:were )?found\b/i.test(value) || /\bno hay registros\b/i.test(value);
}

function getBooleanLike(record: UnknownRecord, keys: string[]): string | boolean | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "boolean" || typeof value === "string") {
      return value;
    }
  }
  return undefined;
}

function findItems(payload: UnknownRecord): unknown[] {
  const candidateArrays = [
    payload.items,
    payload.errorMessages,
    payload.errors,
    payload.data,
    payload.records,
    payload.body
  ];
  for (const value of candidateArrays) {
    if (Array.isArray(value)) {
      return value;
    }
  }
  return [];
}

export function parseCobServiceMetrics(payload: unknown): CobServiceMetric[] {
  const record = asRecord(payload);
  const rows = asArray(record.body);
  return rows
    .map((row) => {
      const item = asRecord(row);
      const service = getString(item, ["service", "id", "name"]) ?? "UNKNOWN";
      const Complete = getString(item, ["Complete", "complete"]) ?? "0";
      const percentage = getString(item, ["percentage", "Percentage"]) ?? "0";
      const progress = getString(item, ["progress"]) ?? "0 0 0";
      const maximum = getString(item, ["maximum", "Maximum"]) ?? "0";
      const percentageNumber = toNumber(percentage) ?? 0;
      return {
        service,
        Complete,
        percentage,
        progress,
        maximum,
        percentageNumber,
        raw: item
      };
    })
    .filter((row) => row.service !== "UNKNOWN");
}

export function parseCobStageMetrics(payload: unknown): CobStageMetric[] {
  const record = asRecord(payload);
  const rows = asArray(record.body);
  return rows
    .map((row) => {
      const item = asRecord(row);
      const completionPercentage = getString(item, ["completionPercentage", "percentage"]) ?? "0";
      const closeOfBusinessStage =
        getString(item, ["closeOfBusinessStage", "stage", "stageName"]) ?? "UNKNOWN";
      const currentStatus = getString(item, ["currentStatus", "status"]) ?? "UNKNOWN";
      const completionPercentageNumber = toNumber(completionPercentage) ?? 0;
      return {
        completionPercentage,
        closeOfBusinessStage,
        currentStatus,
        completionPercentageNumber,
        raw: item
      };
    })
    .filter((row) => row.closeOfBusinessStage !== "UNKNOWN");
}

export function parseDates(companyId: string, payload: unknown): DatesResponse {
  const record = asRecord(payload);
  const bodyArray = asArray(record.body);
  const bodyObject = asRecord(record.body);
  const firstBody = asRecord(bodyArray[0]);
  const dataObject = asRecord(record.data);

  const searchRecords = [record, bodyObject, firstBody, dataObject];
  const lastKeys = ["lastWorkingDate", "lastworkingdate", "lastDate", "lastWorkingDay", "lastworkingday"];
  const currentKeys = [
    "currentWorkingDate",
    "currentworkingdate",
    "currentDate",
    "currentWorkingDay",
    "currentworkingday"
  ];

  let lastWorkingDate: string | null = null;
  for (const source of searchRecords) {
    for (const key of lastKeys) {
      const parsed = normalizeDate(source[key]);
      if (parsed) {
        lastWorkingDate = parsed;
        break;
      }
    }
    if (lastWorkingDate) {
      break;
    }
  }

  let currentWorkingDate: string | null = null;
  for (const source of searchRecords) {
    for (const key of currentKeys) {
      const parsed = normalizeDate(source[key]);
      if (parsed) {
        currentWorkingDate = parsed;
        break;
      }
    }
    if (currentWorkingDate) {
      break;
    }
  }

  return {
    companyId,
    lastWorkingDate,
    currentWorkingDate,
    updatedAt: new Date().toISOString(),
    raw: record
  };
}

export function parseErrorList(
  companyId: string,
  businessClosureDate: string,
  payload: unknown
): EbEodErrorsResponse {
  const record = asRecord(payload);
  const rows = findItems(record);
  const normalizedRequestedClosureDate = normalizeDate(businessClosureDate) ?? undefined;
  let previousErrorDetailId: string | undefined;
  let previousBusinessClosureDate: string | undefined = normalizedRequestedClosureDate;

  const items: EbEodErrorItem[] = rows.map((row, index) => {
    const item = asRecord(row);
    const parsedBusinessClosureDate =
      normalizeDate(getString(item, ["businessClosureDate", "closureDate"])) ??
      previousBusinessClosureDate ??
      normalizedRequestedClosureDate;
    if (parsedBusinessClosureDate) {
      previousBusinessClosureDate = parsedBusinessClosureDate;
    }

    const parsedErrorDetailId = getString(item, ["errorDetailId", "id", "recordId", "errorId"]);
    const compactBusinessClosureDate = parsedBusinessClosureDate?.replaceAll("-", "");
    const synthesizedRootErrorDetailId = compactBusinessClosureDate
      ? `${companyId}.${compactBusinessClosureDate}`
      : `UNKNOWN-${index}`;
    const rootErrorDetailId =
      parsedErrorDetailId ?? previousErrorDetailId ?? synthesizedRootErrorDetailId;
    const isPrimaryRow = Boolean(parsedErrorDetailId);
    if (!rootErrorDetailId.startsWith("UNKNOWN-")) {
      previousErrorDetailId = rootErrorDetailId;
    }

    return {
      errorDetailId: isPrimaryRow ? rootErrorDetailId : "",
      rootErrorDetailId,
      isPrimaryRow,
      applicationId: getString(item, ["applicationId", "application", "appId"]),
      errorMessage: getString(item, ["errorMessage", "message", "description"]),
      businessClosureDate: parsedBusinessClosureDate,
      dateResolved: getString(item, ["dateResolved", "resolvedDate", "date_resolved"]),
      isFixRequired: getBooleanLike(item, ["isFixRequired", "fixRequired"]),
      detailKey: getString(item, ["detailKey", "key", "detail"]),
      raw: item
    };
  });

  return {
    companyId,
    businessClosureDate,
    count: items.length,
    items,
    raw: record
  };
}

export function parseErrorDetail(errorDetailId: string, payload: unknown): EbEodErrorDetail {
  const record = asRecord(payload);
  const body = asRecord(record.body);
  const fatalError = asArray(body.fatalError);
  return {
    errorDetailId,
    fatalErrorCount: fatalError.length,
    raw: record
  };
}

function parseNauId(record: UnknownRecord, index: number): string {
  return (
    getString(record, [
      "arrangementActivity",
      "aaactId",
      "aaActivityId",
      "transactionId",
      "activityId",
      "id",
      "recordId"
    ]) ?? `NAU-${index}`
  );
}

export function parseNau(payload: unknown): NauResponse {
  const record = asRecord(payload);
  const header = asRecord(record.header);
  const options = [
    asArray(record.unapprovedAAActivites),
    asArray(record.unapprovedAAActivities),
    asArray(record.body),
    asArray(record.items),
    asArray(record.data),
    asArray(record.records)
  ];
  const materialRows = options.find((candidate) => candidate.length > 0) ?? [];

  const items: NauItem[] = materialRows.map((row, index) => {
    const entry = asRecord(row);
    return {
      id: parseNauId(entry, index),
      arrangementId: getString(entry, ["arrangementId", "arrId", "arrangement"]),
      inputter: getString(entry, ["inputter", "user", "maker"]),
      date: getString(entry, ["date", "transactionDate"]),
      arrangementActivity: getString(entry, [
        "arrangementActivity",
        "aaactId",
        "aaActivityId",
        "transactionId",
        "activityId"
      ]),
      activityName: getString(entry, ["activityName", "description", "activityDescription"]),
      status: getString(entry, ["status", "currentStatus"]),
      raw: entry
    };
  });

  return {
    count: items.length,
    totalSize: toNumber(header.total_size) ?? undefined,
    pageSize: toNumber(header.page_size) ?? undefined,
    pageStart: toNumber(header.page_start) ?? undefined,
    pageToken: getString(header, ["page_token"]),
    status: getString(header, ["status"]),
    items,
    raw: record
  };
}

function getHeaderIndex(headerKeys: string[], candidates: string[]): number {
  return headerKeys.findIndex((key) => candidates.includes(key));
}

function extractMasterActivityId(value: string | undefined): string | null {
  if (!value) {
    return null;
  }
  const match = value.trim().match(/(AAACT[A-Z0-9]+)$/i);
  return match?.[1]?.trim().toUpperCase() ?? null;
}

export function parseLocalUnauthRecords(payload: unknown): NauResponse {
  const record = asRecord(payload);
  const ofsError = parseOfsFunctionalError(record);
  if (ofsError) {
    throw new Error(ofsError.message);
  }

  const ofsResponse = getString(record, ["ofsResponse"]) ?? "";
  if (!ofsResponse.trim() || isNoRecordsOfsResponse(ofsResponse)) {
    return {
      count: 0,
      totalSize: 0,
      pageSize: 0,
      pageStart: 1,
      status: "success",
      items: [],
      raw: {
        ofsRequest: record.ofsRequest,
        source: "LOCAL.UNAUTH.RECORDS",
        message: "No hay registros para mostrar."
      }
    };
  }

  const trimmed = ofsResponse.trim();
  const firstRowByComma = trimmed.indexOf(",\"");
  const headerChunk = firstRowByComma >= 0 ? trimmed.slice(0, firstRowByComma) : trimmed;
  const rowsChunk = firstRowByComma >= 0 ? trimmed.slice(firstRowByComma + 1) : "";
  const headerKeys = headerChunk
    .replace(/^,+/, "")
    .split("/")
    .map((segment) => segment.split("::")[0]?.trim().toUpperCase() ?? "")
    .filter((segment) => segment.length > 0);

  const indexes = {
    arrangement: getHeaderIndex(headerKeys, ["ARRANGEMENT"]),
    inputter: getHeaderIndex(headerKeys, ["INPUTTER"]),
    date: getHeaderIndex(headerKeys, ["FECHA", "DATE"]),
    id: getHeaderIndex(headerKeys, ["@ID", "ID"]),
    activity: getHeaderIndex(headerKeys, ["ACTIVITY"]),
    status: getHeaderIndex(headerKeys, ["RECORD.STATUS", "STATUS"]),
    master: getHeaderIndex(headerKeys, ["F.MASTER", "MASTER"])
  };

  const items: NauItem[] = splitQuotedRows(rowsChunk)
    .map((row, index) => {
      const columns = parseQuotedColumns(row);
      const id = (columns[indexes.id] ?? "").trim();
      const masterValue = indexes.master >= 0 ? (columns[indexes.master] ?? "").trim() : "";
      const masterActivityId = extractMasterActivityId(masterValue);
      if (masterActivityId && id && masterActivityId !== id.toUpperCase()) {
        return null;
      }

      const raw: UnknownRecord = {
        arrangement: indexes.arrangement >= 0 ? (columns[indexes.arrangement] ?? "").trim() : undefined,
        inputter: indexes.inputter >= 0 ? (columns[indexes.inputter] ?? "").trim() : undefined,
        fecha: indexes.date >= 0 ? (columns[indexes.date] ?? "").trim() : undefined,
        id,
        activity: indexes.activity >= 0 ? (columns[indexes.activity] ?? "").trim() : undefined,
        recordStatus: indexes.status >= 0 ? (columns[indexes.status] ?? "").trim() : undefined
      };

      const item: NauItem = {
        id: id || `NAU-${index + 1}`,
        arrangementId: typeof raw.arrangement === "string" ? raw.arrangement : undefined,
        inputter: typeof raw.inputter === "string" ? raw.inputter : undefined,
        date: typeof raw.fecha === "string" ? raw.fecha : undefined,
        arrangementActivity: id || undefined,
        activityName: typeof raw.activity === "string" ? raw.activity : undefined,
        status: typeof raw.recordStatus === "string" ? raw.recordStatus : undefined,
        raw
      };
      return item;
    })
    .filter((item): item is NauItem => item !== null);

  return {
    count: items.length,
    totalSize: items.length,
    pageSize: items.length,
    pageStart: 1,
    status: "success",
    items,
    raw: {
      ofsRequest: record.ofsRequest,
      source: "LOCAL.UNAUTH.RECORDS"
    }
  };
}

function splitQuotedRows(rowsChunk: string): string[] {
  if (!rowsChunk.trim()) {
    return [];
  }

  const rows: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let index = 0; index < rowsChunk.length; index += 1) {
    const char = rowsChunk[index];
    if (char === "\"") {
      inQuotes = !inQuotes;
    }

    if (char === "," && !inQuotes && rowsChunk[index + 1] === "\"") {
      const normalized = current.trim();
      if (normalized.length > 0) {
        rows.push(normalized);
      }
      current = "";
      continue;
    }

    current += char;
  }

  const normalized = current.trim();
  if (normalized.length > 0) {
    rows.push(normalized);
  }

  return rows;
}

function parseQuotedColumns(row: string): string[] {
  const columns: string[] = [];
  const matches = row.matchAll(/"([^"]*)"/g);
  for (const match of matches) {
    columns.push((match[1] ?? "").trim());
  }
  if (columns.length > 0) {
    return columns;
  }

  return row
    .split("\t")
    .map((value) => value.trim().replace(/^"|"$/g, ""))
    .filter((value) => value.length > 0);
}

type LocalAgentStatusParseResult = {
  items: AgentStatusItem[];
  raw: UnknownRecord;
};

export function parseLocalAgentStatus(payload: unknown): LocalAgentStatusParseResult {
  const record = asRecord(payload);
  const ofsResponse = getString(record, ["ofsResponse"]) ?? "";
  if (!ofsResponse.trim() || isNoRecordsOfsResponse(ofsResponse)) {
    return {
      items: [],
      raw: {
        ofsRequest: record.ofsRequest,
        source: "LOCAL.AGENT.STATUS",
        message: "No hay registros para mostrar."
      }
    };
  }

  const trimmed = ofsResponse.trim();
  const firstRowByComma = trimmed.indexOf(",\"");
  const firstQuote = trimmed.indexOf("\"");
  let headerChunk = trimmed;
  let rowsChunk = "";

  if (firstRowByComma >= 0) {
    headerChunk = trimmed.slice(0, firstRowByComma);
    rowsChunk = trimmed.slice(firstRowByComma + 1);
  } else if (firstQuote > 0) {
    headerChunk = trimmed.slice(0, firstQuote);
    rowsChunk = trimmed.slice(firstQuote);
  }

  const headerKeys = headerChunk
    .replace(/^,+/, "")
    .split("/")
    .map((segment) => segment.split("::")[0]?.trim().toUpperCase() ?? "")
    .filter((segment) => segment.length > 0);

  const currentServiceIndex = headerKeys.indexOf("CURRENT.SERVICE");
  const lastMessageIndex = headerKeys.indexOf("LAST.MESSAGE");
  const lastContactIndex = headerKeys.indexOf("LAST.CONTACT");
  const fallbackIndexes = {
    currentService: 2,
    lastMessage: 3,
    lastContact: 5
  };

  const rows = splitQuotedRows(rowsChunk);
  const items = rows
    .map((row, index) => {
      const columns = parseQuotedColumns(row);
      const currentService =
        columns[currentServiceIndex >= 0 ? currentServiceIndex : fallbackIndexes.currentService] ?? "";
      const lastMessage =
        columns[lastMessageIndex >= 0 ? lastMessageIndex : fallbackIndexes.lastMessage] ?? "";
      const lastContact =
        columns[lastContactIndex >= 0 ? lastContactIndex : fallbackIndexes.lastContact] ?? "";

      if (!currentService && !lastMessage && !lastContact) {
        return null;
      }

      const item: AgentStatusItem = {
        id: `ROW-${index + 1}`,
        raw: {
          row,
          columns
        }
      };
      if (currentService) {
        item.currentService = truncateMax(currentService, AGENT_STATUS_MAX_CURRENT_SERVICE);
      }
      if (lastMessage) {
        item.lastMessage = truncateMax(lastMessage, AGENT_STATUS_MAX_LAST_MESSAGE);
      }
      if (lastContact) {
        item.lastContact = truncateMax(lastContact, AGENT_STATUS_MAX_LAST_CONTACT);
      }
      return item;
    })
    .filter((item): item is AgentStatusItem => Boolean(item));

  return {
    items,
    raw: record
  };
}

export function parseTsaLiveStatus(payload: unknown, fallbackServiceId: string): TsaLiveStatus {
  const record = asRecord(payload);
  const rows = asArray(record.body);
  const bodyRecord = asRecord(record.body);
  const candidate =
    rows.length > 0 ? asRecord(rows[0]) : Object.keys(bodyRecord).length > 0 ? bodyRecord : record;

  const serviceId =
    getString(candidate, ["serviceId", "SERVICE.ID", "service", "SERVICE", "id", "ID"]) ?? fallbackServiceId;
  const serviceControl = getString(candidate, [
    "instruction",
    "INSTRUCTION",
    "serviceControl",
    "SERVICE.CONTROL",
    "control",
    "CONTROL",
    "status",
    "STATUS"
  ]);
  const jobLastStartedAt = getString(candidate, [
    "jobLastStartedAt",
    "JOB.LAST.STARTED.AT",
    "lastStartedAt",
    "LAST.STARTED.AT",
    "startTime",
    "START.TIME"
  ]);
  const jobLastStoppedAt = getString(candidate, [
    "jobLastStoppedAt",
    "JOB.LAST.STOPPED.AT",
    "lastStoppedAt",
    "LAST.STOPPED.AT",
    "stopTime",
    "STOP.TIME",
    "endTime",
    "END.TIME"
  ]);

  const workloadProfileIds: string[] = [];
  const directWorkloadProfileId = getString(candidate, [
    "workloadProfileId",
    "WORKLOAD.PROFILE.ID",
    "workloadProfile",
    "WORKLOAD.PROFILE",
    "workProfileId",
    "WORK.PROFILE.ID",
    "workProfile",
    "WORK.PROFILE",
    "workloadProfileName",
    "WORKLOAD.PROFILE.NAME",
    "profileId",
    "PROFILE.ID",
    "profile",
    "PROFILE"
  ]);
  if (directWorkloadProfileId) {
    workloadProfileIds.push(directWorkloadProfileId);
  }

  const serverDetails = asArray(candidate.serverDetails).length > 0
    ? asArray(candidate.serverDetails)
    : asArray(candidate["SERVER.DETAILS"]);
  const jobDetails = asArray(candidate.jobs).length > 0 ? asArray(candidate.jobs) : asArray(candidate["JOBS"]);
  for (const entry of [...serverDetails, ...jobDetails]) {
    const profileId = getString(asRecord(entry), [
      "workloadProfileId",
      "WORKLOAD.PROFILE.ID",
      "workloadProfile",
      "WORKLOAD.PROFILE",
      "workProfileId",
      "WORK.PROFILE.ID",
      "workProfile",
      "WORK.PROFILE",
      "workloadProfileName",
      "WORKLOAD.PROFILE.NAME",
      "profileId",
      "PROFILE.ID",
      "profile",
      "PROFILE"
    ]);
    if (profileId && !workloadProfileIds.includes(profileId)) {
      workloadProfileIds.push(profileId);
    }
  }

  const hasPayloadRecord = rows.length > 0 || Object.keys(bodyRecord).length > 0;
  const hasOperationalData = Boolean(
    serviceControl || jobLastStartedAt || jobLastStoppedAt || workloadProfileIds.length > 0 || hasPayloadRecord
  );

  return {
    serviceId,
    serviceControl,
    jobLastStartedAt,
    jobLastStoppedAt,
    workloadProfileId: workloadProfileIds[0],
    workloadProfileIds,
    hasOperationalData
  };
}
