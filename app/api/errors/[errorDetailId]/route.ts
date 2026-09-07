import { z } from "zod";

import { appendAuditEntry } from "@/lib/server/audit-store";
import { getErrorDetail, getErrors, resolveError } from "@/lib/server/transact-service";
import { fail, fromCaught, ok } from "@/lib/server/http-response";
import { resolveIrfPath } from "@/lib/server/irf-api-resolver";
import { traceStep } from "@/lib/server/trace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = {
  params: Promise<{
    errorDetailId: string;
  }>;
};

const resolveBodySchema = z.object({
  dateResolved: z.string().min(8),
  actor: z.string().min(1),
  comment: z.string().min(3)
});

function parseCompanyDateErrorId(errorDetailId: string): { companyId: string; businessClosureDate: string } | null {
  const match = errorDetailId.match(/^([A-Z0-9]{9})\.(\d{8})$/i);
  if (!match) {
    return null;
  }
  const compactDate = match[2];
  return {
    companyId: match[1].toUpperCase(),
    businessClosureDate: `${compactDate.slice(0, 4)}-${compactDate.slice(4, 6)}-${compactDate.slice(6, 8)}`
  };
}

export async function GET(_request: Request, context: Params) {
  try {
    const { errorDetailId } = await context.params;
    if (!errorDetailId) {
      return fail({ error: "errorDetailId is required" }, 400);
    }
    const groupedId = parseCompanyDateErrorId(errorDetailId);
    if (groupedId) {
      const payload = await getErrors(groupedId.companyId, groupedId.businessClosureDate);
      const path = await resolveIrfPath(
        "eodErrorMessages",
        { companyId: groupedId.companyId },
        { businessClosureDate: groupedId.businessClosureDate }
      );
      return ok({
        errorDetailId,
        fatalErrorCount: payload.items.length,
        raw: payload.raw,
        listPayload: payload,
        _trace: [
          traceStep({
            label: "EB.EOD.ERROR grouped detail",
            service: "irf",
            method: "GET",
            path,
            responseBody: payload.raw
          })
        ]
      });
    }
    const payload = await getErrorDetail(errorDetailId);
    const detailPath = await resolveIrfPath("eodErrorMessages", { companyId: errorDetailId });
    return ok({
      ...payload,
      _trace: [
        traceStep({
          label: "EB.EOD.ERROR detail",
          service: "irf",
          method: "GET",
          path: detailPath,
          responseBody: payload.raw
        })
      ]
    });
  } catch (error) {
    return fromCaught(error);
  }
}

export async function PUT(request: Request, context: Params) {
  try {
    const { errorDetailId } = await context.params;
    if (!errorDetailId) {
      return fail({ error: "errorDetailId is required" }, 400);
    }

    const body = await request.json();
    const parsed = resolveBodySchema.safeParse(body);
    if (!parsed.success) {
      return fail({ error: parsed.error.message }, 400);
    }

    const result = await resolveError(errorDetailId, parsed.data.dateResolved);
    const [detailPath, resolvePath] = await Promise.all([
      resolveIrfPath("eodErrorMessages", { companyId: errorDetailId }),
      resolveIrfPath("eodErrorMessagesUpdate", { errorDetailId })
    ]);
    await appendAuditEntry({
      domain: "ERRORS",
      action: "PUT_ERROR_DATE_RESOLVED",
      actor: parsed.data.actor,
      comment: parsed.data.comment,
      target: errorDetailId,
      status: 200,
      request: result.requestBody,
      response: result.response
    });

    return ok({
      ...result,
      _trace: [
        traceStep({
          label: "EB.EOD.ERROR detail before PUT",
          service: "irf",
          method: "GET",
          path: detailPath,
          responseBody: result.detailPayload
        }),
        traceStep({
          label: "EB.EOD.ERROR resolve",
          service: "irf",
          method: "PUT",
          path: resolvePath,
          requestBody: result.requestBody,
          responseBody: result.response
        })
      ]
    });
  } catch (error) {
    return fromCaught(error);
  }
}
