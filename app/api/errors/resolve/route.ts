import { z } from "zod";

import { appendAuditEntry } from "@/lib/server/audit-store";
import { HttpError } from "@/lib/server/http-client";
import { buildErrorResolveRequestBody, resolveError } from "@/lib/server/transact-service";
import { fail, fromCaught, ok } from "@/lib/server/http-response";
import { resolveIrfPath } from "@/lib/server/irf-api-resolver";
import { traceStep } from "@/lib/server/trace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BULK_ITEMS = 25;
const MAX_ID_LENGTH = 160;
const MAX_ACTOR_LENGTH = 80;
const MAX_COMMENT_LENGTH = 500;

const bodySchema = z.object({
  errorDetailIds: z.array(z.string().trim().min(1).max(MAX_ID_LENGTH)).min(1).max(MAX_BULK_ITEMS),
  errorDetailCounts: z.record(z.coerce.number().int().min(1).max(100)).optional(),
  dateResolved: z.string().trim().regex(/^(\d{4}-\d{2}-\d{2}|\d{8})$/, "dateResolved must be YYYY-MM-DD or YYYYMMDD."),
  actor: z.string().trim().min(1).max(MAX_ACTOR_LENGTH),
  comment: z.string().trim().min(3).max(MAX_COMMENT_LENGTH)
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return fail({ error: parsed.error.message }, 400);
    }

    const results = [];
    for (const errorDetailId of parsed.data.errorDetailIds) {
      const requestedFatalErrorCount = parsed.data.errorDetailCounts?.[errorDetailId];
      let requestBodyForAudit = {};
      try {
        requestBodyForAudit = buildErrorResolveRequestBody(
          parsed.data.dateResolved,
          requestedFatalErrorCount ?? 1
        );
        const result = await resolveError(
          errorDetailId,
          parsed.data.dateResolved,
          requestedFatalErrorCount
        );
        const [detailPath, resolvePath] = await Promise.all([
          resolveIrfPath("eodErrorMessages", { companyId: errorDetailId }),
          resolveIrfPath("eodErrorMessagesUpdate", { errorDetailId })
        ]);
        await appendAuditEntry({
          domain: "ERRORS",
          action: "BULK_PUT_ERROR_DATE_RESOLVED",
          actor: parsed.data.actor,
          comment: parsed.data.comment,
          target: errorDetailId,
          status: 200,
          request: result.requestBody,
          response: result.response
        });
        const traceSteps = [];
        if (result.detailPayload) {
          traceSteps.push(
            traceStep({
              label: "EB.EOD.ERROR detail before PUT",
              service: "irf",
              method: "GET",
              path: detailPath,
              responseBody: result.detailPayload
            })
          );
        }
        traceSteps.push(
          traceStep({
            label: "EB.EOD.ERROR resolve",
            service: "irf",
            method: "PUT",
            path: resolvePath,
            requestBody: result.requestBody,
            responseBody: result.response
          })
        );
        results.push({
          errorDetailId,
          ok: true,
          status: 200,
          result,
          trace: traceSteps
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Failed";
        const status = error instanceof HttpError ? error.status : 500;
        await appendAuditEntry({
          domain: "ERRORS",
          action: "BULK_PUT_ERROR_DATE_RESOLVED",
          actor: parsed.data.actor,
          comment: parsed.data.comment,
          target: errorDetailId,
          status,
          request: requestBodyForAudit,
          response: {
            error: message,
            details: error instanceof HttpError ? error.payload : undefined
          }
        });
        results.push({
          errorDetailId,
          ok: false,
          status,
          error: message
        });
      }
    }

    return ok({
      total: results.length,
      success: results.filter((item) => item.ok).length,
      failed: results.filter((item) => !item.ok).length,
      results,
      _trace: [
        {
          label: "Bulk resolve aggregator",
          service: "irf",
          method: "PUT",
          path: (await resolveIrfPath("eodErrorMessagesUpdate", { errorDetailId: "{errorDetailId}" })).replace(
            "%7BerrorDetailId%7D",
            "{errorDetailId}"
          ),
          url: "{dynamic-per-errorDetailId}"
        }
      ]
    });
  } catch (error) {
    return fromCaught(error);
  }
}