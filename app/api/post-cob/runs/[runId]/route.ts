import { fail, fromCaught, ok } from "@/lib/server/http-response";
import { getRunDetails } from "@/lib/server/post-cob/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = {
  params: {
    runId: string;
  };
};

export async function GET(_request: Request, context: Params) {
  try {
    const run = getRunDetails(decodeURIComponent(context.params.runId));
    if (!run) {
      return fail({ error: "Run not found." }, 404);
    }
    return ok(run);
  } catch (error) {
    return fromCaught(error);
  }
}
