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
      return value;
    }
  }
  return undefined;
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
  if (!ofsResponse.trim()) {
    return {
      items: [],
      raw: record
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

      const normalizedCurrentService = currentService.trim();
      const normalizedLastMessage = lastMessage.trim();
      const normalizedLastContact = lastContact.trim();
      if (!normalizedCurrentService && !normalizedLastMessage && !normalizedLastContact) {
        return null;
      }

      const item: AgentStatusItem = {
        id: `ROW-${index + 1}`,
        raw: {
          row,
          columns
        }
      };
      if (normalizedCurrentService) {
        item.currentService = truncateMax(normalizedCurrentService, AGENT_STATUS_MAX_CURRENT_SERVICE);
      }
      if (normalizedLastMessage) {
        item.lastMessage = truncateMax(normalizedLastMessage, AGENT_STATUS_MAX_LAST_MESSAGE);
      }
      if (normalizedLastContact) {
        item.lastContact = truncateMax(normalizedLastContact, AGENT_STATUS_MAX_LAST_CONTACT);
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
  const bodyRows = asArray(record.body);
  const candidate = bodyRows.length > 0 ? asRecord(bodyRows[0]) : record;

  const serviceId =
    getString(candidate, ["serviceId", "service", "id"]) ??
    getString(record, ["serviceId", "service", "id"]) ??
    fallbackServiceId;
  const serviceControl = getString(candidate, ["serviceControl", "control", "status"]);
  const jobLastStartedAt = getString(candidate, ["jobLastStartedAt", "lastStartedAt"]);
  const jobLastStoppedAt = getString(candidate, ["jobLastStoppedAt", "lastStoppedAt"]);

  const workloadProfileIds: string[] = [];
  const directWorkloadProfileId = getString(candidate, ["workloadProfileId"]);
  if (directWorkloadProfileId) {
    workloadProfileIds.push(directWorkloadProfileId);
  }

  const serverDetails = asArray(candidate.serverDetails);
  for (const entry of serverDetails) {
    const profileId = getString(asRecord(entry), ["workloadProfileId"]);
    if (profileId && !workloadProfileIds.includes(profileId)) {
      workloadProfileIds.push(profileId);
    }
  }

  const hasOperationalData = Boolean(
    serviceControl || jobLastStartedAt || jobLastStoppedAt || workloadProfileIds.length > 0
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
