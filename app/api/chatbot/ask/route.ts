import { z } from "zod";

import { fail, fromCaught, ok } from "@/lib/server/http-response";
import { askPostCobChatbot } from "@/lib/server/post-cob/chat-sql";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  question: z.string().min(1),
  conversationId: z.string().min(1).optional(),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1)
      })
    )
    .optional(),
  filters: z.record(z.unknown()).optional()
});

export async function POST(request: Request) {
  try {
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) {
      return fail({ error: parsed.error.message }, 400);
    }
    return ok(await askPostCobChatbot(parsed.data));
  } catch (error) {
    return fromCaught(error);
  }
}
