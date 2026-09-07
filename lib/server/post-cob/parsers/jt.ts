import {
  hasCanonicalSignal,
  normalizeCanonicalRecord,
  type ParseContext,
  type ParsedPostCobPayload
} from "@/lib/server/post-cob/normalizer";

function splitDelimited(line: string): string[] {
  if (line.includes("|")) {
    return line.split("|").map((value) => value.trim());
  }
  if (line.includes("\t")) {
    return line.split("\t").map((value) => value.trim());
  }
  return line.split(",").map((value) => value.trim());
}

function parseKeyValueLine(line: string): Record<string, unknown> | null {
  const matches = line.matchAll(/([A-Za-z0-9_.-]+)=("[^"]*"|'[^']*'|[^\s,|]+)/g);
  const record: Record<string, unknown> = {};
  for (const match of matches) {
    const key = match[1];
    const value = (match[2] ?? "").replace(/^['"]|['"]$/g, "");
    record[key] = value;
  }
  return Object.keys(record).length > 0 ? record : null;
}

export function parseJtPayload(text: string, context: Omit<ParseContext, "sourceType">): ParsedPostCobPayload {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const rows: Record<string, unknown>[] = [];
  const first = lines[0] ?? "";
  const headers = splitDelimited(first);
  const hasHeader = headers.some((header) => /job|stage|status|runtime|business/i.test(header));

  lines.forEach((line, index) => {
    const keyValue = parseKeyValueLine(line);
    if (keyValue) {
      rows.push({
        ...keyValue,
        rawRef: `line:${index + 1}`
      });
      return;
    }

    if (!hasHeader || index === 0) {
      return;
    }
    const values = splitDelimited(line);
    const record: Record<string, unknown> = { rawRef: `line:${index + 1}` };
    headers.forEach((header, headerIndex) => {
      record[header] = values[headerIndex] ?? "";
    });
    rows.push(record);
  });

  const parseContext: ParseContext = {
    ...context,
    sourceType: "jt-file"
  };
  const records = rows
    .filter((row) => hasCanonicalSignal(row))
    .map((row, index) => normalizeCanonicalRecord(row, parseContext, index));

  return {
    records,
    reports: [],
    logs: [],
    metadata: {
      parser: "jt",
      lines: lines.length,
      rows: rows.length
    }
  };
}
