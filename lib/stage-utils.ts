type StageRow = {
  id: string;
  name: string;
  percentage: number;
  raw: Record<string, unknown>;
};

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

function readName(record: Record<string, unknown>): string | null {
  const keys = ["name", "stage", "stageName", "id"];
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) {
      return value;
    }
  }
  return null;
}

function readPercentage(record: Record<string, unknown>): number | null {
  const keys = ["percentage", "Percentage", "progressPercentage", "ProgressPercentage"];
  for (const key of keys) {
    const parsed = toNumber(record[key]);
    if (parsed !== null) {
      return parsed;
    }
  }
  return null;
}

function findArrayCandidates(payload: unknown): unknown[][] {
  if (!payload || typeof payload !== "object") {
    return [];
  }
  const record = payload as Record<string, unknown>;
  const candidates: unknown[][] = [];
  for (const value of Object.values(record)) {
    if (Array.isArray(value)) {
      candidates.push(value);
    }
  }
  return candidates;
}

export function parseStageRows(payload: unknown): StageRow[] {
  const arrays = findArrayCandidates(payload);
  const rows: StageRow[] = [];

  for (const arr of arrays) {
    for (const item of arr) {
      if (!item || typeof item !== "object") {
        continue;
      }
      const row = item as Record<string, unknown>;
      const name = readName(row);
      const percentage = readPercentage(row);
      if (!name || percentage === null) {
        continue;
      }
      rows.push({
        id: `${name}-${rows.length + 1}`,
        name,
        percentage,
        raw: row
      });
    }
  }

  return rows;
}
