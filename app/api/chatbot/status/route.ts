import { fromCaught, ok } from "@/lib/server/http-response";
import { getEnv } from "@/lib/server/env";
import { getDbPromptStatus } from "@/lib/server/post-cob/db-prompts";
import { listLocalChatModels, resolveLlmModel } from "@/lib/server/post-cob/chat-sql";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const env = getEnv();
    let availableChatModels: string[] = [];
    let effectiveSqlModel = env.LLM_SQL_MODEL;

    if (env.LLM_BASE_URL) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), Math.min(env.LLM_TIMEOUT_MS, 3000));
      try {
        availableChatModels = await listLocalChatModels(env.LLM_BASE_URL, controller.signal);
        effectiveSqlModel = await resolveLlmModel(
          env.LLM_BASE_URL,
          env.LLM_SQL_MODEL || env.LLM_MODEL,
          controller.signal
        );
      } finally {
        clearTimeout(timeout);
      }
    }

    return ok({
      configured: Boolean(env.LLM_BASE_URL),
      status: env.LLM_BASE_URL ? "configured" : "LLM no configurado",
      provider: env.LLM_PROVIDER,
      sqlModel: env.LLM_SQL_MODEL,
      effectiveSqlModel,
      chatModel: env.LLM_CHAT_MODEL,
      availableChatModels,
      dbPrompts: getDbPromptStatus(),
      timeoutMs: env.LLM_TIMEOUT_MS
    });
  } catch (error) {
    return fromCaught(error);
  }
}
