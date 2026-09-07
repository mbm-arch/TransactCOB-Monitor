import { z } from "zod";

import { appendAuditEntry } from "@/lib/server/audit-store";
import { readCatalogs } from "@/lib/server/catalog-store";
import { fail, ok } from "@/lib/server/http-response";
import { HttpError } from "@/lib/server/http-client";
import {
  executeTafjeeCommand,
  getTafjeeExecuteDashboardPath
} from "@/lib/server/transact-service";
import { traceStep } from "@/lib/server/trace";
import type { UnknownRecord } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  actor: z.string().min(1),
  comment: z.string().min(3)
});

const FIXED_TSM_COMMAND = "START.TSM";

function actionMessage(error: unknown): string {
  if (error instanceof HttpError) {
    if (error.status === 401) {
      return "401 Unauthorized en TAFJEE Execute. Verifica AUTH_MODE=basic y BASIC_USER/BASIC_PASS.";
    }
    if (error.status === 403) {
      return "403 Forbidden en TAFJEE Execute. El usuario no tiene permisos para este dashboard.";
    }
    if (error.status === 404) {
      return "404 en TAFJEE Execute. Verifica la ruta /TAFJEE/xhtml/execute/dashboard.xhtml.";
    }
    if (error.status >= 500) {
      return "Error 5xx desde TAFJEE Execute. Revisa estado del servicio y logs del contenedor.";
    }
  }
  return error instanceof Error ? error.message : "Failed executing TAFJEE command";
}

export async function POST(request: Request) {
  const dashboardPath = getTafjeeExecuteDashboardPath();
  let actor = "operator";
  let comment = "";
  const command = FIXED_TSM_COMMAND;

  try {
    const parsed = bodySchema.safeParse(await request.json());
    if (!parsed.success) {
      return fail({ error: parsed.error.message }, 400);
    }

    actor = parsed.data.actor;
    comment = parsed.data.comment;
    const catalogs = await readCatalogs();
    if (!catalogs.startTsmEnabled) {
      return fail({ error: "CLOUD MODE: START.TSM disabled." }, 400);
    }

    const execution = await executeTafjeeCommand(command);
    const responseSummary: UnknownRecord = {
      message: execution.message,
      logFileName: execution.logFileName,
      logEntries: execution.logEntries,
      updatedAt: execution.updatedAt
    };

    await appendAuditEntry({
      domain: "TSA",
      action: "POST_TAFJEE_EXECUTE_COMMAND",
      actor,
      comment,
      target: command,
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
          label: "TAFJEE execute dashboard bootstrap",
          service: "tafj",
          method: "GET",
          path: dashboardPath
        }),
        traceStep({
          label: "TAFJEE execute command",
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
      action: "POST_TAFJEE_EXECUTE_COMMAND",
      actor,
      comment,
      target: command || "(empty)",
      status,
      request: {
        endpoint: {
          method: "POST",
          path: dashboardPath
        },
        body: {
          command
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
