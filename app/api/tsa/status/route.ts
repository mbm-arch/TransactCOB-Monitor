import { z } from "zod";

import { getTsaStatus } from "@/lib/server/transact-service";
import { fail, fromCaught, ok } from "@/lib/server/http-response";
import { resolveIrfPath } from "@/lib/server/irf-api-resolver";
import { parseTsaLiveStatus } from "@/lib/server/parsers";
import { traceStep } from "@/lib/server/trace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  serviceId: z.string().min(1)
});

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const parsed = schema.safeParse({
      serviceId: searchParams.get("serviceId") ?? ""
    });
    if (!parsed.success) {
      return fail({ error: parsed.error.message }, 400);
    }

    const servicePath = await resolveIrfPath("tsaService", { serviceId: parsed.data.serviceId });
    const servicePayload = (await getTsaStatus(parsed.data.serviceId)) as Record<string, unknown>;
    const liveStatus = parseTsaLiveStatus(servicePayload, parsed.data.serviceId);
    const existsInTransact = liveStatus.hasOperationalData;
    const message = existsInTransact
      ? undefined
      : "No existe el registro en Transact, favor de validar.";

    return ok({
      serviceId: parsed.data.serviceId,
      serviceControl: liveStatus.serviceControl,
      jobLastStartedAt: liveStatus.jobLastStartedAt,
      jobLastStoppedAt: liveStatus.jobLastStoppedAt,
      workloadProfileId: liveStatus.workloadProfileId,
      workloadProfileIds: liveStatus.workloadProfileIds,
      existsInTransact,
      message,
      source: "detail" as const,
      statusPayload: servicePayload,
      detailPayload: null,
      updatedAt: new Date().toISOString(),
      _trace: [
        traceStep({
          label: "TSA service status",
          service: "irf",
          method: "GET",
          path: servicePath,
          responseBody: servicePayload
        })
      ]
    });
  } catch (error) {
    return fromCaught(error);
  }
}
