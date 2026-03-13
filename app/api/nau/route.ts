import { getNau } from "@/lib/server/transact-service";
import { fromCaught, ok } from "@/lib/server/http-response";
import { traceStep } from "@/lib/server/trace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const payload = await getNau();
    const tracePath =
      payload.pageSize && payload.pageSize > 99
        ? `/irf-provider-container/api/v1.0.0/holdings/accounts/unapprovedAAActivites?page_start=1&page_size=${payload.pageSize}`
        : "/irf-provider-container/api/v1.0.0/holdings/accounts/unapprovedAAActivites";
    return ok({
      ...payload,
      updatedAt: new Date().toISOString(),
      _trace: [
        traceStep({
          label: "NAU list",
          service: "irf",
          method: "GET",
          path: tracePath,
          responseBody: payload.raw
        })
      ]
    });
  } catch (error) {
    return fromCaught(error);
  }
}
