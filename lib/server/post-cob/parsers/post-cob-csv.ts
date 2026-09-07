import path from "node:path";

import {
  normalizeCanonicalRecord,
  normalizeDateLike,
  toNumberOrNull,
  toStringOrNull,
  type CanonicalReportRow,
  type ParseContext,
  type ParsedPostCobPayload
} from "@/lib/server/post-cob/normalizer";

type CsvKind = "job-time" | "report";

type CsvParseResult = {
  headers: string[];
  rows: Record<string, string>[];
};

function splitCsvLine(line: string): string[] {
  const values: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    const next = line[index + 1];
    if (char === "\"" && next === "\"") {
      current += "\"";
      index += 1;
      continue;
    }
    if (char === "\"") {
      inQuotes = !inQuotes;
      continue;
    }
    if (char === "," && !inQuotes) {
      values.push(current.trim());
      current = "";
      continue;
    }
    current += char;
  }
  values.push(current.trim());
  return values;
}

function normalizeHeader(header: string, index: number): string {
  const normalized = header.trim();
  return normalized.length > 0 ? normalized : `COLUMN_${index + 1}`;
}

function parseCsv(text: string): CsvParseResult {
  const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0);
  const headers = splitCsvLine(lines[0] ?? "").map(normalizeHeader);
  const rows = lines.slice(1).map((line) => {
    const values = splitCsvLine(line);
    const row: Record<string, string> = {};
    headers.forEach((header, index) => {
      row[header] = values[index] ?? "";
    });
    return row;
  });
  return { headers, rows };
}

function detectKind(headers: string[]): CsvKind {
  const normalized = new Set(headers.map((header) => header.trim().toUpperCase()));
  if (normalized.has("JOB.NAME") && normalized.has("ELAPSED.TIME")) {
    return "job-time";
  }
  if (normalized.has("REPORT.NAME") && normalized.has("COMPANY")) {
    return "report";
  }
  throw new Error("CSV no reconocido. Solo se aceptan CSV JT de tiempos de jobs o RT de reportes.");
}

function parseDateFromFile(sourceFile: string | null | undefined): string | null {
  if (!sourceFile) {
    return null;
  }
  const fileName = path.basename(sourceFile);
  const match = fileName.match(/\b(\d{8})\b/);
  return match ? normalizeDateLike(match[1]) : null;
}

function parseCompanyFromFile(sourceFile: string | null | undefined): string | null {
  if (!sourceFile) {
    return null;
  }
  const fileName = path.basename(sourceFile);
  const match = fileName.match(/\b\d{8}\.([A-Za-z0-9]+)\.csv$/i);
  return match?.[1] ?? null;
}

function elapsedToSeconds(value: string | undefined): number | null {
  if (!value) {
    return null;
  }
  const parts = value.trim().split(":").map((part) => Number(part));
  if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) {
    return toNumberOrNull(value);
  }
  return parts[0] * 3600 + parts[1] * 60 + parts[2];
}

function dateTimeFromParts(dateValue: string | null, timeValue: string | undefined): string | null {
  const date = normalizeDateLike(dateValue);
  const time = toStringOrNull(timeValue);
  if (!date || !time) {
    return null;
  }
  const parsed = new Date(`${date}T${time}`);
  return Number.isNaN(parsed.getTime()) ? `${date}T${time}` : parsed.toISOString();
}

function runId(prefix: "JT" | "RT", businessDate: string | null, companyId: string | null): string {
  return `${prefix}-${businessDate ?? "unknown-date"}-${companyId ?? "unknown-company"}`;
}

function parseJobTimeRows(
  csv: CsvParseResult,
  context: ParseContext,
  businessDateFromFile: string | null,
  companyFromFile: string | null
): ParsedPostCobPayload {
  const records = csv.rows.map((row, index) => {
    const businessDate = normalizeDateLike(row["BATCH.DATE"]) ?? businessDateFromFile;
    const utcDate = normalizeDateLike(row["UTC.DATE"]);
    const elapsedSeconds = elapsedToSeconds(row["ELAPSED.TIME"]);
    return normalizeCanonicalRecord(
      {
        runId: runId("JT", businessDate, companyFromFile),
        businessDate,
        batchDate: businessDate,
        companyId: companyFromFile,
        serviceName: row.BATCH,
        jobName: row["JOB.NAME"],
        stage: row["BATCH.STAGE"],
        status: "COMPLETED",
        startTime: dateTimeFromParts(utcDate ?? businessDate, row["START.TIME"]),
        endTime: dateTimeFromParts(utcDate ?? businessDate, row["END.TIME"]),
        elapsedSeconds,
        runtimeMs: elapsedSeconds === null ? null : elapsedSeconds * 1000,
        throughput: row.THROUGHPUT,
        recordsProcessed: row["PROCESSED RECS"],
        totalCommits: row["TOTAL COMMIT"],
        lockCollisions: row["LOCK.COLLISION"],
        rawRef: `row:${index + 1}`,
        ...row
      },
      {
        ...context,
        sourceType: "job-time-csv"
      },
      index
    );
  });

  return {
    records,
    reports: [],
    logs: [],
    metadata: {
      parser: "post-cob-csv",
      kind: "job-time",
      rows: csv.rows.length
    }
  };
}

function parseReportRows(
  csv: CsvParseResult,
  context: ParseContext,
  businessDateFromFile: string | null,
  companyFromFile: string | null
): ParsedPostCobPayload {
  const reports: CanonicalReportRow[] = csv.rows.map((row, index) => {
    const companyId = toStringOrNull(row.COMPANY) ?? companyFromFile;
    const businessDate = businessDateFromFile;
    const utcDate = normalizeDateLike(row["UTC.DATE"]);
    const elapsedSeconds = elapsedToSeconds(row["ELAPSED.TIME"]);
    return {
      runId: runId("RT", businessDate, companyId),
      businessDate,
      batchDate: businessDate,
      companyId,
      batch: toStringOrNull(row.BATCH),
      reportType: toStringOrNull(row.TYPE),
      reportName: toStringOrNull(row["REPORT.NAME"]),
      enqUser: toStringOrNull(row["ENQ.USER"]),
      reportPrinter: toStringOrNull(row["REPORT.PRINTER"]),
      startTime: dateTimeFromParts(utcDate ?? businessDate, row["START.TIME"]),
      endTime: dateTimeFromParts(utcDate ?? businessDate, row["END.TIME"]),
      elapsedSeconds,
      utcDate,
      correlationId: toStringOrNull(row["CORRELATION.ID"]),
      sourceType: "report-csv",
      sourceFile: context.sourceFile ?? null,
      rawRef: `row:${index + 1}`,
      raw: row
    };
  });

  return {
    records: [],
    reports,
    logs: [],
    metadata: {
      parser: "post-cob-csv",
      kind: "report",
      rows: csv.rows.length
    }
  };
}

export function parsePostCobCsvPayload(text: string, context: Omit<ParseContext, "sourceType">): ParsedPostCobPayload {
  const csv = parseCsv(text);
  const kind = detectKind(csv.headers);
  const businessDateFromFile = parseDateFromFile(context.sourceFile);
  const companyFromFile = parseCompanyFromFile(context.sourceFile);
  if (kind === "job-time") {
    return parseJobTimeRows(
      csv,
      {
        ...context,
        sourceType: "job-time-csv"
      },
      businessDateFromFile,
      companyFromFile
    );
  }
  return parseReportRows(
    csv,
    {
      ...context,
      sourceType: "report-csv"
    },
    businessDateFromFile,
    companyFromFile
  );
}

export function detectPostCobCsvSourceType(text: string): "job-time-csv" | "report-csv" {
  const csv = parseCsv(text);
  return detectKind(csv.headers) === "job-time" ? "job-time-csv" : "report-csv";
}
