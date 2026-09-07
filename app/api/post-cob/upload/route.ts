import { z } from "zod";

import { fail, fromCaught, ok } from "@/lib/server/http-response";
import { ingestFile, saveUploadedFile } from "@/lib/server/post-cob/ingest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const sourceTypes = [
  "job-time-csv",
  "report-csv"
] as const;

export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return fail({ error: "file is required." }, 400);
    }
    if (!file.name.toLowerCase().endsWith(".csv")) {
      return fail({ error: "Solo se aceptan archivos .csv para Post COB en esta version." }, 400);
    }

    const parsedSourceType = z.enum(sourceTypes).optional().safeParse(form.get("sourceType") || undefined);
    if (!parsedSourceType.success) {
      return fail({ error: parsedSourceType.error.message }, 400);
    }

    const saved = await saveUploadedFile(file);
    const result = await ingestFile({
      filePath: saved.filePath,
      sourceType: parsedSourceType.data
    });

    return ok({
      ...result,
      upload: saved
    });
  } catch (error) {
    return fromCaught(error);
  }
}
