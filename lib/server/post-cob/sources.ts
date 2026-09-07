import { getEnv } from "@/lib/server/env";
import { redactSensitive } from "@/lib/server/redaction";
import type { PostCobSourceMode, PostCobSourceType } from "@/lib/server/post-cob/normalizer";

export type CobSourceStatus = "enabled" | "disabled" | "future" | "error";

export type CobSource = {
  id: string;
  label: string;
  type: PostCobSourceType;
  mode: PostCobSourceMode;
  status: CobSourceStatus;
  lastIngestedAt: string | null;
  configSummary: Record<string, unknown>;
};

export function safeConfigSummary(input: Record<string, unknown>): Record<string, unknown> {
  return (redactSensitive(input) as Record<string, unknown>) ?? {};
}

export function getDefaultPostCobSources(): CobSource[] {
  const env = getEnv();
  const hasIngestDir = env.POST_COB_INGEST_DIR.trim().length > 0;

  return [
    {
      id: "job-time-csv-manual",
      label: "CSV tiempo de jobs",
      type: "job-time-csv",
      mode: "manual",
      status: "enabled",
      lastIngestedAt: null,
      configSummary: safeConfigSummary({
        parser: "post-cob-csv",
        kind: "JT job times",
        acceptedExtensions: [".csv"]
      })
    },
    {
      id: "report-csv-manual",
      label: "CSV reportes",
      type: "report-csv",
      mode: "manual",
      status: "enabled",
      lastIngestedAt: null,
      configSummary: safeConfigSummary({
        parser: "post-cob-csv",
        kind: "RT reports",
        acceptedExtensions: [".csv"]
      })
    },
    {
      id: "post-cob-raw-directory",
      label: "Raw upload directory",
      type: "directory",
      mode: "post-cob",
      status: "enabled",
      lastIngestedAt: null,
      configSummary: safeConfigSummary({
        path: env.POST_COB_RAW_DIR,
        purpose: "manual CSV uploads",
        acceptedExtensions: [".csv"]
      })
    },
    {
      id: "post-cob-ingest-directory",
      label: "Configured ingest directory",
      type: "directory",
      mode: "scheduled",
      status: hasIngestDir ? "enabled" : "disabled",
      lastIngestedAt: null,
      configSummary: safeConfigSummary({
        configured: hasIngestDir,
        path: hasIngestDir ? env.POST_COB_INGEST_DIR : "(not configured)",
        acceptedExtensions: [".csv"]
      })
    }
  ];
}

export function inferSourceTypeFromFileName(fileName: string): PostCobSourceType {
  const lower = fileName.toLowerCase();
  if (!lower.endsWith(".csv")) {
    throw new Error("Actualmente solo se aceptan archivos .csv para Post COB.");
  }
  if (lower.startsWith("rt.")) {
    return "report-csv";
  }
  return "job-time-csv";
}
