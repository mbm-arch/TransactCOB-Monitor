import { z } from "zod";

import { appendAuditEntry } from "@/lib/server/audit-store";
import { fail, fromCaught, ok } from "@/lib/server/http-response";
import { getWorkProfile, updateWorkProfileAgents } from "@/lib/server/transact-service";
import { traceStep } from "@/lib/server/trace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_ID_LENGTH = 160;
const MAX_ACTOR_LENGTH = 80;
const MAX_COMMENT_LENGTH = 500;
const MAX_AGENTS_REQUIRED = 20;

const getSchema = z.object({
  workProfileId: z.string().trim().min(1).max(MAX_ID_LENGTH)
});

const agentsRequiredSchema = z
  .union([z.string(), z.number()])
  .transform((value) => String(value).trim())
  .refine((value) => /^\d+$/.test(value), "TSA.WORKLOAD requires an integer value.")
  .refine((value) => Number(value) >= 1, "TSA.WORKLOAD requires an integer greater than or equal to 1.")
  .refine((value) => Number(value) <= MAX_AGENTS_REQUIRED, `TSA.WORKLOAD agentsRequired must be <= ${MAX_AGENTS_REQUIRED}.`);

const putSchema = z.object({
  workProfileId: z.string().trim().min(1).max(MAX_ID_LENGTH),
  agentsRequired: agentsRequiredSchema,
  actor: z.string().trim().min(1).max(MAX_ACTOR_LENGTH).default("operator"),
  comment: z.string().trim().min(3).max(MAX_COMMENT_LENGTH).default("Update TSA.WORKLOAD agents")
});

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const parsed = getSchema.safeParse({
      workProfileId: searchParams.get("workProfileId") ?? ""
    });
    if (!parsed.success) {
      return fail({ error: parsed.error.message }, 400);
    }

    const profile = await getWorkProfile(parsed.data.workProfileId);
    return ok({
      workProfileId: profile.workProfileId,
      profile: profile.response,
      updatedAt: profile.updatedAt,
      _trace: [
        traceStep({
          label: "TSA workload profile",
          service: "irf",
          method: "GET",
          path: profile.requestPath,
          responseBody: profile.response
        })
      ]
    });
  } catch (error) {
    return fromCaught(error);
  }
}

export async function PUT(request: Request) {
  try {
    const parsed = putSchema.safeParse(await request.json());
    if (!parsed.success) {
      return fail({ error: parsed.error.message }, 400);
    }

    const update = await updateWorkProfileAgents(parsed.data.workProfileId, parsed.data.agentsRequired);
    await appendAuditEntry({
      domain: "TSA",
      action: `PUT_TSA_WORK_PROFILE_AGENTS_${update.deploymentMode}`,
      actor: parsed.data.actor,
      comment: parsed.data.comment,
      target: update.workProfileId,
      status: 200,
      request: {
        agentsRequired: update.agentsRequired,
        deploymentMode: update.deploymentMode,
        endpointId: update.endpointId,
        upstreamRequestBody: update.requestBody
      },
      response: update.response
    });

    return ok({
      workProfileId: update.workProfileId,
      agentsRequired: update.agentsRequired,
      deploymentMode: update.deploymentMode,
      endpointId: update.endpointId,
      updateResponse: update.response,
      updateRequestBody: update.requestBody,
      updatedAt: update.updatedAt,
      _trace: [
        traceStep({
          label: "TSA workload agents update",
          service: "irf",
          method: "PUT",
          path: update.requestPath,
          requestBody: update.requestBody,
          responseBody: update.response
        })
      ]
    });
  } catch (error) {
    return fromCaught(error);
  }
}