import { z } from "zod";

import { fail, fromCaught, ok } from "@/lib/server/http-response";
import { createChatConversation, listChatConversations } from "@/lib/server/post-cob/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createSchema = z.object({
  filters: z.record(z.unknown()).optional()
});

export async function GET() {
  try {
    return ok({
      conversations: listChatConversations()
    });
  } catch (error) {
    return fromCaught(error);
  }
}

export async function POST(request: Request) {
  try {
    const parsed = createSchema.safeParse(await request.json());
    if (!parsed.success) {
      return fail({ error: parsed.error.message }, 400);
    }
    return ok({
      conversation: createChatConversation(parsed.data.filters ?? {})
    }, 201);
  } catch (error) {
    return fromCaught(error);
  }
}
