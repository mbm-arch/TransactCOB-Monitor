import { getCobState } from "@/lib/server/transact-service";
import { fromCaught, ok } from "@/lib/server/http-response";
import { traceStep } from "@/lib/server/trace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const payload = await getCobState();
    return ok({
      ...payload,
      _trace: [
        traceStep({
          label: "COB status",
          service: "irf",
          method: "GET",
          path: "/irf-provider-container/api/v2.2.0/system/metrics/closeOfBusiness/status",
          responseBody: payload.statusPayload
        }),
        traceStep({
          label: "COB stages status",
          service: "irf",
          method: "GET",
          path: "/irf-provider-container/api/v2.2.0/system/metrics/closeOfBusiness/stages/status",
          responseBody: payload.stagesPayload
        })
      ]
    });
  } catch (error) {
    return fromCaught(error);
  }
}
