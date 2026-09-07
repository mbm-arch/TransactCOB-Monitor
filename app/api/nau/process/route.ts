import { z } from "zod";

import { appendAuditEntry } from "@/lib/server/audit-store";
import { HttpError } from "@/lib/server/http-client";
import { fromCaught, ok, fail } from "@/lib/server/http-response";
import { getEnv } from "@/lib/server/env";
import { buildNauOfsRequest, NAU_OFS_PATH, processNau } from "@/lib/server/transact-service";
import { traceStep } from "@/lib/server/trace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BULK_ITEMS = 25;
const MAX_ID_LENGTH = 160;
const MAX_ACTOR_LENGTH = 80;
const MAX_COMMENT_LENGTH = 500;

const bodySchema = z.object({
  activityIds: z.array(z.string().trim().min(1).max(MAX_ID_LENGTH)).min(1).max(MAX_BULK_ITEMS),
  actor: z.string().trim().min(1).max(MAX_ACTOR_LENGTH),
  comment: z.string().trim().min(3).max(MAX_COMMENT_LENGTH)
});

function actionMessage(error: unknown): string {
  if (error instanceof HttpError) {
    if (error.status === 401) {
      return "401 Unauthorized while invoking OFS. Check AUTH_MODE/basic and BASIC_USER/BASIC_PASS.";
    }
    if (error.status === 403) {
      return "403 Forbidden in OFS. The user does not have permission for AA.ARRANGEMENT.ACTIVITY.";
    }
    if (error.status >= 500) {
      return "5xx error from TAFJ/OFS. Check service status and container logs.";
    }
  }

  return error instanceof Error ? error.message : "Failed processing NAU";
}

function readOfsResponse(payload: unknown): string {
  if (!payload || typeof payload !== "object") {
    return "";
  }
  const value = (payload as Record<string, unknown>).ofsResponse;
  return typeof value === "string" ? value : "";
}

function stripXmlTags(value: string): string {
  return value.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function extractNauProcessFunctionalError(payload: unknown): string | null {
  const ofsResponse = readOfsResponse(payload);
  if (!ofsResponse.trim()) {
    return null;
  }

  const requestMatches = Array.from(ofsResponse.matchAll(/<request>([\s\S]*?)<\/request>/gi));
  const responseParts = requestMatches.length > 0 ? requestMatches.map((match) => match[1] ?? "") : [ofsResponse];
  const failedParts = responseParts.filter((part) => /\/\/-1(?:[\/,]|$)/.test(part));
  if (failedParts.length === 0) {
    return null;
  }

  const messages = failedParts.map((part) => {
    const compact = stripXmlTags(part);
    const failureIndex = compact.indexOf("//-1");
    const detail = failureIndex >= 0 ? compact.slice(failureIndex + 4) : compact;
    return detail.replace(/^[/,\s]+/, "").slice(0, 260);
  });

  return messages.filter(Boolean).join(" | ") || "OFS returned //-1 while processing UNAUTH AAA.";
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
        const functionalError = extractNauProcessFunctionalError(execution.response);
        const executionStatus = functionalError ? 422 : 200;
        await appendAuditEntry({
          domain: "NAU",
          action: "POST_OFS_PROCESS_NAU",
          actor: parsed.data.actor,
          comment: parsed.data.comment,
          target: activityId,
          status: executionStatus,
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
          ok: !functionalError,
          status: executionStatus,
          error: functionalError ?? undefined,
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