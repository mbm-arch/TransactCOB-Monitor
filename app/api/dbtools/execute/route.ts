import { z } from "zod";

import { appendAuditEntry } from "@/lib/server/audit-store";
import { fail, ok } from "@/lib/server/http-response";
import { HttpError } from "@/lib/server/http-client";
import {
  executeDbtoolsPresetCommand,
  getTafjeeDbtoolsDashboardPath,
  resolveDbtoolsPresetCommand
} from "@/lib/server/transact-service";
import { traceStep } from "@/lib/server/trace";
import type { UnknownRecord } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DBTOOLS_PRESETS = ["tsaStatus", "error", "batch", "tsaRunning", "elastic"] as const;
type DbtoolsPresetId = (typeof DBTOOLS_PRESETS)[number];

const bodySchema = z.object({
  actor: z.string().min(1),
  comment: z.string().min(3),
  preset: z.enum(DBTOOLS_PRESETS).optional().default("tsaStatus")
});

function actionMessage(error: unknown): string {
  if (error instanceof HttpError) {
    if (error.status === 401) {
      return "401 Unauthorized en DBTools. Verifica DBTOOLS_AUTH_MODE y DBTOOLS_USER/DBTOOLS_PASS.";
    }
    if (error.status === 403) {
      return "403 Forbidden en DBTools. El usuario no tiene permisos para este dashboard.";
    }
    if (error.status === 404) {
      return "404 en DBTools. Verifica la ruta /TAFJEE/xhtml/dbtools/dashboard.xhtml.";
    }
    if (error.status >= 500) {
      return "Error 5xx desde DBTools. Revisa estado del servicio y logs del contenedor.";
    }
  }
  return error instanceof Error ? error.message : "Failed executing DBTools command";
}

export async function POST(request: Request) {
  const dashboardPath = getTafjeeDbtoolsDashboardPath();
  let actor = "operator";
  let comment = "";
  let preset: DbtoolsPresetId = "tsaStatus";
  let targetCommand = resolveDbtoolsPresetCommand(preset);

  try {
    const parsed = bodySchema.safeParse(await request.json());
    if (!parsed.success) {
      return fail({ error: parsed.error.message }, 400);
    }
    actor = parsed.data.actor;
    comment = parsed.data.comment;
    preset = parsed.data.preset;
    targetCommand = resolveDbtoolsPresetCommand(preset);

    const execution = await executeDbtoolsPresetCommand(preset);
    const responseSummary: UnknownRecord = {
      command: execution.command,
      message: execution.message,
      updatedAt: execution.updatedAt
    };

    const hasInvalidCredentialsMessage = (execution.message ?? "")
      .toLowerCase()
      .includes("invalid user credentials/command");

    if (hasInvalidCredentialsMessage) {
      await appendAuditEntry({
        domain: "TSA",
        action: "POST_DBTOOLS_EXECUTE_COMMAND",
        actor,
        comment,
        target: targetCommand,
        status: 400,
        request: {
          endpoint: {
            method: "POST",
            path: execution.postPath
          },
          body: execution.requestPayload
        },
        response: {
          error: execution.message
        }
      });

      return fail(
        {
          error: execution.message ?? "Invalid User Credentials/Command",
          details: responseSummary
        },
        400
      );
    }

    await appendAuditEntry({
      domain: "TSA",
      action: "POST_DBTOOLS_EXECUTE_COMMAND",
      actor,
      comment,
      target: targetCommand,
      status: 200,
      request: {
        endpoint: {
          method: "POST",
          path: execution.postPath
        },
        body: execution.requestPayload
      },
      response: responseSummary
    });

    return ok({
      ...execution,
      _trace: [
        traceStep({
          label: "DBTools dashboard bootstrap",
          service: "tafj",
          method: "GET",
          path: dashboardPath
        }),
        traceStep({
          label: "DBTools execute command",
          service: "tafj",
          method: "POST",
          path: execution.postPath,
          requestBody: execution.requestPayload,
          responseBody: responseSummary
        })
      ]
    });
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    const details = error instanceof HttpError ? error.payload : undefined;
    const message = actionMessage(error);

    await appendAuditEntry({
      domain: "TSA",
      action: "POST_DBTOOLS_EXECUTE_COMMAND",
      actor,
      comment,
      target: targetCommand,
      status,
      request: {
        endpoint: {
          method: "POST",
          path: dashboardPath
        },
        body: {
          mode: "JQL",
          argument: targetCommand,
          preset
        }
      },
      response: {
        error: message,
        details
      }
    });

    return fail(
      {
        error: message,
        details
      },
      status
    );
  }
}
