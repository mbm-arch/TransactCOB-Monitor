import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { randomUUID } from "node:crypto";

import type { AuditDomain, AuditEntry, UnknownRecord } from "@/lib/types";
import { redactSensitive } from "@/lib/server/redaction";

const dataDir = path.join(process.cwd(), "data");
const auditFilePath = path.join(dataDir, "audit-log.json");

type AddAuditParams = {
  domain: AuditDomain;
  action: string;
  actor: string;
  comment: string;
  target: string;
  status: number;
  request?: UnknownRecord;
  response?: UnknownRecord;
};

async function ensureFile(): Promise<void> {
  await mkdir(dataDir, { recursive: true });
  try {
    await readFile(auditFilePath, "utf8");
  } catch {
    await writeFile(auditFilePath, "[]", "utf8");
  }
}

export async function readAuditEntries(): Promise<AuditEntry[]> {
  await ensureFile();
  try {
    const content = await readFile(auditFilePath, "utf8");
    const parsed = JSON.parse(content) as AuditEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function appendAuditEntry(params: AddAuditParams): Promise<AuditEntry> {
  const entries = await readAuditEntries();

  const entry: AuditEntry = {
    id: randomUUID(),
    domain: params.domain,
    action: params.action,
    actor: params.actor,
    comment: params.comment,
    target: params.target,
    status: params.status,
    request: (redactSensitive(params.request ?? {}) as UnknownRecord) ?? {},
    response: (redactSensitive(params.response ?? {}) as UnknownRecord) ?? {},
    createdAt: new Date().toISOString()
  };

  const next = [entry, ...entries].slice(0, 1500);
  await writeFile(auditFilePath, JSON.stringify(next, null, 2), "utf8");
  return entry;
}
