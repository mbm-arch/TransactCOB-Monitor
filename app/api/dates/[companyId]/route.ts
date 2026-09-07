import { getDates } from "@/lib/server/transact-service";
import { fail, fromCaught, ok } from "@/lib/server/http-response";
import { resolveIrfPath } from "@/lib/server/irf-api-resolver";
import { traceStep } from "@/lib/server/trace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = {
  params: Promise<{
    companyId: string;
  }>;
};

export async function GET(_request: Request, context: Params) {
  try {
    const { companyId } = await context.params;
    if (!companyId) {
      return fail({ error: "companyId is required" }, 400);
    }
    if (companyId.length !== 9) {
      return fail({ error: "companyId must have exactly 9 characters." }, 400);
    }
    const payload = await getDates(companyId);
    if (!payload.lastWorkingDate || !payload.currentWorkingDate) {
      return fail(
        {
          error:
            "No se pudieron extraer lastWorkingDate/currentWorkingDate del response DATES. Revisa companyId y payload del endpoint upstream.",
          details: {
            companyId,
            extracted: {
              lastWorkingDate: payload.lastWorkingDate,
              currentWorkingDate: payload.currentWorkingDate
            },
            upstreamPayload: payload.raw
          }
        },
        502
      );
    }
    const path = await resolveIrfPath("dates", { companyId });
    return ok({
      ...payload,
      _trace: [
        traceStep({
          label: "DATES by company",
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
