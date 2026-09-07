import { getNau, NAU_OFS_PATH } from "@/lib/server/transact-service";
import { fromCaught, ok } from "@/lib/server/http-response";
import { traceStep } from "@/lib/server/trace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const payload = await getNau();
    return ok({
      ...payload,
      updatedAt: new Date().toISOString(),
      _trace: [
        traceStep({
          label: "NAU list OFS",
          service: "tafj",
          method: "POST",
          path: NAU_OFS_PATH,
          responseBody: payload.raw
        })
      ]
    });
  } catch (error) {
    return fromCaught(error);
  }
}
