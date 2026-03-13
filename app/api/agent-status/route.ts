import { fromCaught, ok } from "@/lib/server/http-response";
import { traceStep } from "@/lib/server/trace";
import { getAgentStatus, NAU_OFS_PATH } from "@/lib/server/transact-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const payload = await getAgentStatus();
    return ok({
      ...payload,
      _trace: [
        traceStep({
          label: `OFS enquiry ${payload.enquiryName}`,
          service: "tafj",
          method: "POST",
          path: NAU_OFS_PATH,
          requestBody: {
            ofsRequest: payload.ofsRequest
          },
          responseBody: payload.raw
        })
      ]
    });
  } catch (error) {
    return fromCaught(error);
  }
}
