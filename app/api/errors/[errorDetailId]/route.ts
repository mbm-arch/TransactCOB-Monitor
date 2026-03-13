import { z } from "zod";

import { appendAuditEntry } from "@/lib/server/audit-store";
import { getErrorDetail, resolveError } from "@/lib/server/transact-service";
import { fail, fromCaught, ok } from "@/lib/server/http-response";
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

export async function GET(_request: Request, context: Params) {
  try {
    const { errorDetailId } = await context.params;
    if (!errorDetailId) {
      return fail({ error: "errorDetailId is required" }, 400);
    }
    const payload = await getErrorDetail(errorDetailId);
    return ok({
      ...payload,
      _trace: [
        traceStep({
          label: "EB.EOD.ERROR detail",
          service: "irf",
          method: "GET",
          path: `/irf-provider-container/api/v2.2.0/system/companies/${encodeURIComponent(
            errorDetailId
          )}/errorMessages`,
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
          path: `/irf-provider-container/api/v2.2.0/system/companies/${encodeURIComponent(
            errorDetailId
          )}/errorMessages`,
          responseBody: result.detailPayload
        }),
        traceStep({
          label: "EB.EOD.ERROR resolve",
          service: "irf",
          method: "PUT",
          path: `/irf-provider-container/api/v2.2.0/system/companies/${encodeURIComponent(
            errorDetailId
          )}/errorMessages`,
          requestBody: result.requestBody,
          responseBody: result.response
        })
      ]
    });
  } catch (error) {
    return fromCaught(error);
  }
}
