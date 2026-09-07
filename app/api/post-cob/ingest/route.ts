import { z } from "zod";

import { fail, fromCaught, ok } from "@/lib/server/http-response";
import { ingestConfiguredDirectories, ingestContent, ingestFile } from "@/lib/server/post-cob/ingest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const sourceTypes = [
  "job-time-csv",
  "report-csv"
] as const;

const schema = z
  .object({
    sourceId: z.string().min(1).optional(),
    sourceType: z.enum(sourceTypes).optional(),
    sourceFile: z.string().min(1).optional(),
    filePath: z.string().min(1).optional(),
    payload: z.unknown().optional(),
    text: z.string().optional()
  })
  .optional();

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => undefined);
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return fail({ error: parsed.error.message }, 400);
    }

    const data = parsed.data;
    if (!data || (!data.filePath && data.payload === undefined && data.text === undefined)) {
      return ok(await ingestConfiguredDirectories());
    }

    if (data.filePath) {
      return ok(
        await ingestFile({
          filePath: data.filePath,
          sourceType: data.sourceType,
          sourceId: data.sourceId
        })
      );
    }

    const content = data.text ?? JSON.stringify(data.payload);
    return ok(
      ingestContent({
        content,
      sourceType: data.sourceType,
        sourceId: data.sourceId,
        sourceFile: data.sourceFile ?? "manual-payload"
      })
    );
  } catch (error) {
    return fromCaught(error);
  }
}
