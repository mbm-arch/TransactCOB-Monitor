import { z } from "zod";

import { appendAuditEntry } from "@/lib/server/audit-store";
import { HttpError } from "@/lib/server/http-client";
import { fromCaught, ok, fail } from "@/lib/server/http-response";
import { getEnv } from "@/lib/server/env";
import { buildNauOfsRequest, NAU_OFS_PATH, processNau } from "@/lib/server/transact-service";
import { traceStep } from "@/lib/server/trace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  activityIds: z.array(z.string().min(1)).min(1),
  actor: z.string().min(1),
  comment: z.string().min(3)
});

function actionMessage(error: unknown): string {
  if (error instanceof HttpError) {
    if (error.status === 401) {
      return "401 Unauthorized al invocar OFS. Verifica AUTH_MODE/basic y credenciales BASIC_USER/BASIC_PASS.";
    }
    if (error.status === 403) {
      return "403 Forbidden en OFS. El usuario no tiene permisos para AA.ARRANGEMENT.ACTIVITY.";
    }
    if (error.status >= 500) {
      return "Error 5xx desde TAFJ/OFS. Revisa estado del servicio y logs del contenedor.";
    }
  }

  return error instanceof Error ? error.message : "Failed processing NAU";
}

export async function POST(request: Request) {
  try {
    const parsed = bodySchema.safeParse(await request.json());
    if (!parsed.success) {
      return fail({ error: parsed.error.message }, 400);
    }

    const results = [];
    const env = getEnv();
    const tafjBaseUrl = env.TAFJ_BASE_URL?.replace(/\/$/, "") ?? "";
    const endpointUrl = `${tafjBaseUrl}${NAU_OFS_PATH}`;

    for (const activityId of parsed.data.activityIds) {
      const requestBody = {
        ofsRequest: buildNauOfsRequest(activityId)
      };

      try {
        const execution = await processNau(activityId);
        await appendAuditEntry({
          domain: "NAU",
          action: "POST_OFS_PROCESS_NAU",
          actor: parsed.data.actor,
          comment: parsed.data.comment,
          target: activityId,
          status: 200,
          request: {
            endpoint: {
              method: "POST",
              path: NAU_OFS_PATH,
              url: endpointUrl
            },
            body: requestBody
          },
          response: execution.response
        });
        results.push({
          activityId,
          ok: true,
          status: 200,
          response: execution.response,
          trace: [
            traceStep({
              label: "OFS process NAU",
              service: "tafj",
              method: "POST",
              path: NAU_OFS_PATH,
              requestBody: execution.requestBody,
              responseBody: execution.response
            })
          ]
        });
      } catch (error) {
        const message = actionMessage(error);
        const status = error instanceof HttpError ? error.status : 500;
        const externalPayload = error instanceof HttpError ? error.payload : { error: message };
        await appendAuditEntry({
          domain: "NAU",
          action: "POST_OFS_PROCESS_NAU",
          actor: parsed.data.actor,
          comment: parsed.data.comment,
          target: activityId,
          status,
          request: {
            endpoint: {
              method: "POST",
              path: NAU_OFS_PATH,
              url: endpointUrl
            },
            body: requestBody
          },
          response: {
            error: message,
            externalPayload
          }
        });
        results.push({
          activityId,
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
          ...traceStep({
            label: "OFS process NAU",
            service: "tafj",
            method: "POST",
            path: NAU_OFS_PATH
          }),
          note: "Request varies by activityId"
        }
      ]
    });
  } catch (error) {
    return fromCaught(error);
  }
}
