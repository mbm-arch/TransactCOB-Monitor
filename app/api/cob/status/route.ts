import { getCobState } from "@/lib/server/transact-service";
import { fromCaught, ok } from "@/lib/server/http-response";
import { resolveIrfPath } from "@/lib/server/irf-api-resolver";
import { traceStep } from "@/lib/server/trace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const payload = await getCobState();
    const [statusPath, stagesPath] = await Promise.all([
      resolveIrfPath("cobStatus"),
      resolveIrfPath("cobStages")
    ]);
    return ok({
      ...payload,
      _trace: [
        traceStep({
          label: "COB status",
          service: "irf",
          method: "GET",
          path: statusPath,
          responseBody: payload.statusPayload
        }),
        traceStep({
          label: "COB stages status",
          service: "irf",
          method: "GET",
          path: stagesPath,
          responseBody: payload.stagesPayload
        })
      ]
    });
  } catch (error) {
    return fromCaught(error);
  }
}
