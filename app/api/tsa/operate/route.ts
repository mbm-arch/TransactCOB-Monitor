import { z } from "zod";

import { appendAuditEntry } from "@/lib/server/audit-store";
import { fromCaught, ok, fail } from "@/lib/server/http-response";
import { resolveIrfPath } from "@/lib/server/irf-api-resolver";
import { getCobState, getTsaStatus, operateTsa } from "@/lib/server/transact-service";
import { traceStep } from "@/lib/server/trace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_ID_LENGTH = 160;
const MAX_ACTOR_LENGTH = 80;
const MAX_COMMENT_LENGTH = 500;

const bodySchema = z.object({
  serviceId: z.string().trim().min(1).max(MAX_ID_LENGTH),
  operation: z.enum(["START", "STOP", "AUTO"]),
  actor: z.string().trim().min(1).max(MAX_ACTOR_LENGTH),
  comment: z.string().trim().min(3).max(MAX_COMMENT_LENGTH)
});

export async function POST(request: Request) {
  try {
    const parsed = bodySchema.safeParse(await request.json());
    if (!parsed.success) {
      return fail({ error: parsed.error.message }, 400);
    }

    const operation = await operateTsa(parsed.data.serviceId, parsed.data.operation);
    const status = await getTsaStatus(parsed.data.serviceId);
    const statusPath = await resolveIrfPath("tsaService", { serviceId: parsed.data.serviceId });
    const cob = await getCobState();
    const [servicePath, cobStatusPath, cobStagesPath] = await Promise.all([
      resolveIrfPath("tsaOperate", { serviceId: parsed.data.serviceId }),
      resolveIrfPath("cobStatus"),
      resolveIrfPath("cobStages")
    ]);

    await appendAuditEntry({
      domain: "TSA",
      action: `PUT_TSA_${parsed.data.operation}`,
      actor: parsed.data.actor,
      comment: parsed.data.comment,
      target: parsed.data.serviceId,
      status: 200,
      request: {
        operation: parsed.data.operation,
        upstreamRequestBody: operation.requestBody
      },
      response: {
        operationResponse: operation.response,
        status
      }
    });

    return ok({
      serviceId: parsed.data.serviceId,
      operation: parsed.data.operation,
      operationResponse: operation.response,
      operationRequestBody: operation.requestBody,
      status,
      cob,
      _trace: [
        traceStep({
          label: "TSA operate",
          service: "irf",
          method: "PUT",
          path: servicePath,
          requestBody: operation.requestBody,
          responseBody: operation.response
        }),
        traceStep({
          label: "TSA status after operation",
          service: "irf",
          method: "GET",
          path: statusPath,
          responseBody: status
        }),
        traceStep({
          label: "COB status refresh",
          service: "irf",
          method: "GET",
          path: cobStatusPath,
          responseBody: cob.statusPayload
        }),
        traceStep({
          label: "COB stages refresh",
          service: "irf",
          method: "GET",
          path: cobStagesPath,
          responseBody: cob.stagesPayload
        })
      ]
    });
  } catch (error) {
    return fromCaught(error);
  }
}