import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { getEnv } from "@/lib/server/env";
import { resolveWorkspacePath } from "@/lib/server/post-cob/db";
import {
  contentHash,
  type ParsedPostCobPayload,
  type PostCobSourceType
} from "@/lib/server/post-cob/normalizer";
import {
  detectPostCobCsvSourceType,
  parsePostCobCsvPayload
} from "@/lib/server/post-cob/parsers/post-cob-csv";
import {
  finishIngestRun,
  hasRawPayloadHash,
  insertRawPayload,
  persistParsedPayload,
  startIngestRun
} from "@/lib/server/post-cob/repository";

export type IngestResult = {
  ingestRunId: string;
  status: "completed" | "failed" | "skipped";
  filesProcessed: number;
  recordsProcessed: number;
  errorsCount: number;
  message: string;
  metadata: Record<string, unknown>;
};

const SOURCE_ID_BY_TYPE: Partial<Record<PostCobSourceType, string>> = {
  "job-time-csv": "job-time-csv-manual",
  "report-csv": "report-csv-manual",
  "generic-json": "generic-json-manual",
  "jt-file": "jt-file-manual",
  "tafj-log": "tafj-log-manual",
  directory: "post-cob-raw-directory",
  webhook: "post-cob-webhook",
  "irf-live": "irf-live-monitor"
};

function sourceIdForType(type: PostCobSourceType, fallback?: string | null): string | null {
  return fallback ?? SOURCE_ID_BY_TYPE[type] ?? null;
}

export function parsePostCobContent(params: {
  content: string;
  sourceType?: PostCobSourceType;
  sourceFile?: string | null;
}): ParsedPostCobPayload {
  const context = {
    sourceFile: params.sourceFile ?? null
  };

  if (!params.sourceType || params.sourceType === "job-time-csv" || params.sourceType === "report-csv") {
    return parsePostCobCsvPayload(params.content, context);
  }

  throw new Error("Actualmente Post COB solo acepta archivos CSV JT/RT de jobs y reportes.");
}

export function ingestContent(params: {
  content: string;
  sourceType?: PostCobSourceType;
  sourceId?: string | null;
  sourceFile?: string | null;
}): IngestResult {
  const effectiveSourceType = params.sourceType ?? detectPostCobCsvSourceType(params.content);
  const ingestRunId = startIngestRun(sourceIdForType(effectiveSourceType, params.sourceId), effectiveSourceType);
  const hash = contentHash(params.content);

  try {
    if (hasRawPayloadHash(hash)) {
      const result: IngestResult = {
        ingestRunId,
        status: "skipped",
        filesProcessed: 0,
        recordsProcessed: 0,
        errorsCount: 0,
        message: "Payload already ingested.",
        metadata: {
          contentHash: hash,
          sourceFile: params.sourceFile ?? null
        }
      };
      finishIngestRun(ingestRunId, result);
      return result;
    }

    const parsed = parsePostCobContent(params);
    insertRawPayload({
      ingestRunId,
      sourceId: sourceIdForType(effectiveSourceType, params.sourceId),
      sourceType: effectiveSourceType,
      sourceFile: params.sourceFile ?? null,
      contentHash: hash,
      payloadText: params.content
    });
    const recordsProcessed = persistParsedPayload(parsed);
    const result: IngestResult = {
      ingestRunId,
      status: "completed",
      filesProcessed: params.sourceFile ? 1 : 0,
      recordsProcessed,
      errorsCount: 0,
      message: `Ingested ${recordsProcessed} normalized records.`,
      metadata: {
        ...parsed.metadata,
        contentHash: hash,
        sourceFile: params.sourceFile ?? null
      }
    };
    finishIngestRun(ingestRunId, result);
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Ingest failed";
    const result: IngestResult = {
      ingestRunId,
      status: "failed",
      filesProcessed: params.sourceFile ? 1 : 0,
      recordsProcessed: 0,
      errorsCount: 1,
      message,
      metadata: {
        contentHash: hash,
        sourceFile: params.sourceFile ?? null
      }
    };
    finishIngestRun(ingestRunId, result);
    return result;
  }
}

function isPathInside(child: string, parent: string): boolean {
  const relative = path.relative(parent, child);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

export function getAllowedIngestDirectories(): string[] {
  const env = getEnv();
  const rawDir = resolveWorkspacePath(env.POST_COB_RAW_DIR);
  const directories = [rawDir];
  const configured = env.POST_COB_INGEST_DIR.trim();
  if (configured) {
    directories.push(resolveWorkspacePath(configured));
  }
  return Array.from(new Set(directories));
}

export function resolveAllowedInputFile(filePath: string): string {
  const resolved = resolveWorkspacePath(filePath);
  const allowed = getAllowedIngestDirectories();
  if (!allowed.some((directory) => isPathInside(resolved, directory))) {
    throw new Error("filePath must be inside POST_COB_RAW_DIR or POST_COB_INGEST_DIR.");
  }
  return resolved;
}

export async function ingestFile(params: {
  filePath: string;
  sourceType?: PostCobSourceType;
  sourceId?: string | null;
}): Promise<IngestResult> {
  const resolved = resolveAllowedInputFile(params.filePath);
  const content = await readFile(resolved, "utf8");
  return ingestContent({
    content,
    sourceType: params.sourceType,
    sourceId: params.sourceId,
    sourceFile: resolved
  });
}

async function listCandidateFiles(directory: string): Promise<string[]> {
  try {
    const entries = await readdir(directory, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isFile())
      .map((entry) => path.join(directory, entry.name))
      .filter((filePath) => /\.csv$/i.test(filePath));
  } catch {
    return [];
  }
}

export async function ingestConfiguredDirectories(): Promise<IngestResult> {
  const directories = getAllowedIngestDirectories();
  for (const directory of directories) {
    await mkdir(directory, { recursive: true });
  }
  const files = (
    await Promise.all(directories.map((directory) => listCandidateFiles(directory)))
  ).flat();

  if (files.length === 0) {
    const ingestRunId = startIngestRun("post-cob-ingest-directory", "directory");
    const result: IngestResult = {
      ingestRunId,
      status: "skipped",
      filesProcessed: 0,
      recordsProcessed: 0,
      errorsCount: 0,
      message: "No candidate files found in configured directories.",
      metadata: {
        directories
      }
    };
    finishIngestRun(ingestRunId, result);
    return result;
  }

  const combinedFiles: string[] = [];
  const combined: IngestResult = {
    ingestRunId: "",
    status: "completed",
    filesProcessed: 0,
    recordsProcessed: 0,
    errorsCount: 0,
    message: "",
    metadata: {
      files: combinedFiles
    }
  };

  for (const file of files) {
    const result = await ingestFile({ filePath: file });
    combined.ingestRunId = result.ingestRunId;
    combined.filesProcessed += result.filesProcessed;
    combined.recordsProcessed += result.recordsProcessed;
    combined.errorsCount += result.errorsCount;
    combinedFiles.push(file);
    if (result.status === "failed") {
      combined.status = "failed";
    }
  }
  combined.message = `Processed ${files.length} candidate files.`;
  return combined;
}

export async function saveUploadedFile(file: File): Promise<{
  filePath: string;
  size: number;
}> {
  const env = getEnv();
  const maxBytes = env.POST_COB_MAX_UPLOAD_MB * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error(`File exceeds POST_COB_MAX_UPLOAD_MB (${env.POST_COB_MAX_UPLOAD_MB} MB).`);
  }

  const rawDir = resolveWorkspacePath(env.POST_COB_RAW_DIR);
  await mkdir(rawDir, { recursive: true });
  const safeName = file.name.replace(/[^A-Za-z0-9_.-]/g, "_");
  const target = path.join(rawDir, `${Date.now()}-${safeName || "upload.dat"}`);
  const buffer = Buffer.from(await file.arrayBuffer());
  await writeFile(target, buffer);
  return {
    filePath: target,
    size: buffer.byteLength
  };
}
