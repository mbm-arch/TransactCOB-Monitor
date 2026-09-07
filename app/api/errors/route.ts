import { z } from "zod";

import { getErrors } from "@/lib/server/transact-service";
import { fail, fromCaught, ok } from "@/lib/server/http-response";
import { resolveIrfPath } from "@/lib/server/irf-api-resolver";
import { traceStep } from "@/lib/server/trace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const searchSchema = z.object({
  companyId: z.string().length(9, "companyId must have exactly 9 characters."),
  businessClosureDate: z.string().min(8)
});

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const parsed = searchSchema.safeParse({
      companyId: searchParams.get("companyId") ?? "",
      businessClosureDate: searchParams.get("businessClosureDate") ?? ""
    });

    if (!parsed.success) {
      return fail({ error: parsed.error.message }, 400);
    }

    const payload = await getErrors(parsed.data.companyId, parsed.data.businessClosureDate);
    const path = await resolveIrfPath(
      "eodErrorMessages",
      { companyId: parsed.data.companyId },
      { businessClosureDate: parsed.data.businessClosureDate }
    );
    return ok({
      ...payload,
      _trace: [
        traceStep({
          label: "EB.EOD.ERROR list",
          service: "irf",
          method: "GET",
          path,
          responseBody: payload.raw
        })
      ]
    });
  } catch (error) {
    return fromCaught(error);
  }
}
