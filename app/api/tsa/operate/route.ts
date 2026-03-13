import { z } from "zod";

import { appendAuditEntry } from "@/lib/server/audit-store";
import { fromCaught, ok, fail } from "@/lib/server/http-response";
import { getCobState, getTsaStatus, operateTsa } from "@/lib/server/transact-service";
import { traceStep } from "@/lib/server/trace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  serviceId: z.string().min(1),
  operation: z.enum(["START", "STOP", "AUTO"]),
  actor: z.string().min(1),
  comment: z.string().min(3)
});

export async function POST(request: Request) {
  try {
    const parsed = bodySchema.safeParse(await request.json());
    if (!parsed.success) {
      return fail({ error: parsed.error.message }, 400);
    }

    const operation = await operateTsa(parsed.data.serviceId, parsed.data.operation);
    const status = await getTsaStatus(parsed.data.serviceId);
    const statusPath = `/irf-provider-container/api/v2.0.0/system/services/${encodeURIComponent(
      parsed.data.serviceId
    )}`;
    const cob = await getCobState();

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

    const servicePath = `/irf-provider-container/api/v1.0.0/system/tsaservice/${encodeURIComponent(
      parsed.data.serviceId
    )}/jobs`;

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
          path: "/irf-provider-container/api/v2.2.0/system/metrics/closeOfBusiness/status",
          responseBody: cob.statusPayload
        }),
        traceStep({
          label: "COB stages refresh",
          service: "irf",
          method: "GET",
          path: "/irf-provider-container/api/v2.2.0/system/metrics/closeOfBusiness/stages/status",
          responseBody: cob.stagesPayload
        })
      ]
    });
  } catch (error) {
    return fromCaught(error);
  }
}
