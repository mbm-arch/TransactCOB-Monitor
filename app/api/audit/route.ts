import { z } from "zod";

import { readAuditEntries } from "@/lib/server/audit-store";
import { fail, fromCaught, ok } from "@/lib/server/http-response";
import type { AuditDomain } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  domain: z
    .enum(["COB", "ERRORS", "NAU", "TSA", "HEALTH"] as [AuditDomain, ...AuditDomain[]])
    .optional()
    .or(z.literal("ALL")),
  limit: z.coerce.number().int().min(1).max(500).optional().default(100),
  format: z.enum(["json", "timeline"]).optional().default("timeline")
});

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const parsed = schema.safeParse({
      domain: searchParams.get("domain") ?? "ALL",
      limit: searchParams.get("limit") ?? "100",
      format: searchParams.get("format") ?? "timeline"
    });
    if (!parsed.success) {
      return fail({ error: parsed.error.message }, 400);
    }

    const entries = await readAuditEntries();
    const filtered =
      parsed.data.domain && parsed.data.domain !== "ALL"
        ? entries.filter((entry) => entry.domain === parsed.data.domain)
        : entries;

    const limited = filtered.slice(0, parsed.data.limit);
    if (parsed.data.format === "json") {
      return ok({
        count: limited.length,
        exportedAt: new Date().toISOString(),
        entries: limited
      });
    }

    return ok({
      count: limited.length,
      entries: limited
    });
  } catch (error) {
    return fromCaught(error);
  }
}
