import { z } from "zod";

const PercentagePath = z.union([z.number(), z.string()]);

export const COB_PERCENTAGE_KEYS = [
  "percentage",
  "Percentage",
  "progressPercentage",
  "ProgressPercentage",
  "completionPercentage",
  "CompletionPercentage"
] as const;

function toNumber(value: unknown): number | null {
  const parsed = PercentagePath.safeParse(value);
  if (!parsed.success) {
    return null;
  }

  const raw = parsed.data;
  const num = typeof raw === "number" ? raw : Number(raw.trim());
  if (!Number.isFinite(num)) {
    return null;
  }
  return num;
}

function collectPercentages(node: unknown, collector: number[]): void {
  if (Array.isArray(node)) {
    for (const item of node) {
      collectPercentages(item, collector);
    }
    return;
  }

  if (!node || typeof node !== "object") {
    return;
  }

  const record = node as Record<string, unknown>;
  for (const key of COB_PERCENTAGE_KEYS) {
    const num = toNumber(record[key]);
    if (num !== null) {
      collector.push(num);
    }
  }

  for (const value of Object.values(record)) {
    collectPercentages(value, collector);
  }
}

export function extractCobPercentages(payload: unknown): number[] {
  const result: number[] = [];
  collectPercentages(payload, result);
  return result;
}

export function detectCobInProgress(...payloads: unknown[]): {
  inProgress: boolean;
  maxPercentage: number;
  percentages: number[];
} {
  const percentages = payloads.flatMap((payload) => extractCobPercentages(payload));
  const maxPercentage = percentages.length > 0 ? Math.max(...percentages) : 0;
  return {
    inProgress: maxPercentage > 0,
    maxPercentage,
    percentages
  };
}
