const DASHED_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const COMPACT_DATE = /^(\d{4})(\d{2})(\d{2})$/;

function isRealDate(year: number, month: number, day: number): boolean {
  const candidate = new Date(Date.UTC(year, month - 1, day));
  return (
    candidate.getUTCFullYear() === year &&
    candidate.getUTCMonth() === month - 1 &&
    candidate.getUTCDate() === day
  );
}

function parseDateParts(input: string): { year: number; month: number; day: number } | null {
  const dashed = DASHED_DATE.exec(input);
  if (dashed) {
    const [, y, m, d] = dashed;
    const year = Number(y);
    const month = Number(m);
    const day = Number(d);
    return isRealDate(year, month, day) ? { year, month, day } : null;
  }

  const compact = COMPACT_DATE.exec(input);
  if (compact) {
    const [, y, m, d] = compact;
    const year = Number(y);
    const month = Number(m);
    const day = Number(d);
    return isRealDate(year, month, day) ? { year, month, day } : null;
  }

  return null;
}

function pad(value: number): string {
  return value.toString().padStart(2, "0");
}

export function normalizeDate(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  const parsed = parseDateParts(trimmed);
  if (!parsed) {
    return null;
  }
  return `${parsed.year}-${pad(parsed.month)}-${pad(parsed.day)}`;
}

export function normalizeDateCompact(value: unknown): string | null {
  const dashed = normalizeDate(value);
  if (!dashed) {
    return null;
  }
  return dashed.replace(/-/g, "");
}

export function todayCompactUTC(): string {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = pad(now.getUTCMonth() + 1);
  const day = pad(now.getUTCDate());
  return `${year}${month}${day}`;
}

export function safeDateForDisplay(value: unknown): string {
  const normalized = normalizeDate(value);
  return normalized ?? "N/A";
}
