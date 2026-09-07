import { z } from "zod";

import { fail, fromCaught, ok } from "@/lib/server/http-response";
import { getPostCobSummary } from "@/lib/server/post-cob/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  businessDate: z.string().min(1).optional(),
  companyId: z.string().min(1).optional(),
  serviceName: z.string().min(1).optional(),
  jobName: z.string().min(1).optional(),
  reportName: z.string().min(1).optional(),
  sourceType: z.string().min(1).optional()
});

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const parsed = schema.safeParse({
      businessDate: searchParams.get("businessDate") || undefined,
      companyId: searchParams.get("companyId") || undefined,
      serviceName: searchParams.get("serviceName") || undefined,
      jobName: searchParams.get("jobName") || undefined,
      reportName: searchParams.get("reportName") || undefined,
      sourceType: searchParams.get("sourceType") || undefined
    });
    if (!parsed.success) {
      return fail({ error: parsed.error.message }, 400);
    }
    return ok(getPostCobSummary(parsed.data));
  } catch (error) {
    return fromCaught(error);
  }
}
