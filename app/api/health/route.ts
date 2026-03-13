import { getHealth } from "@/lib/server/transact-service";
import { fromCaught, ok } from "@/lib/server/http-response";
import { traceStep } from "@/lib/server/trace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const payload = await getHealth();
    const traces = [
      traceStep({
        label: "Health: Meta APIs",
        service: "irf",
        method: "GET",
        path: "/irf-provider-container/api/v1.0.0/meta/apis"
      })
    ];

    return ok({
      ...payload,
      _trace: traces
    });
  } catch (error) {
    return fromCaught(error);
  }
}
