import { fail, fromCaught, ok } from "@/lib/server/http-response";
import { deleteChatConversation, getChatConversation, listChatMessages } from "@/lib/server/post-cob/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: { conversationId: string } }
) {
  try {
    const conversation = getChatConversation(params.conversationId);
    if (!conversation) {
      return fail({ error: "Conversation not found." }, 404);
    }
    return ok({
      conversation,
      messages: listChatMessages(conversation.id, 100)
    });
  } catch (error) {
    return fromCaught(error);
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: { conversationId: string } }
) {
  try {
    const deleted = deleteChatConversation(params.conversationId);
    if (!deleted) {
      return fail({ error: "Conversation not found." }, 404);
    }
    return ok({ deleted: true });
  } catch (error) {
    return fromCaught(error);
  }
}
