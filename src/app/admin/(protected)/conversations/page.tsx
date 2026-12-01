import { ConversationsTable } from "@/components/features/admin/assistant/ConversationsTable"
import { CONVERSATION_SKELETON_WIDTHS } from "@/components/features/admin/assistant/conversation-table-widths"
import { AdminListPage } from "@/components/layout/admin/AdminListPage"
import { getCurrentUser } from "@/lib/get-current-user"
import { findConversations } from "@/server/queries/conversations"

async function ConversationsList() {
  const conversations = await findConversations(new Date())
  return <ConversationsTable conversations={conversations} />
}

export default async function AdminConversationsPage() {
  // Next rend la page en parallèle de son layout : sans cette garde, son payload RSC de la page part
  // au client même quand celle du layout lève unauthorized()
  await getCurrentUser()

  return (
    <AdminListPage
      title="Conversations"
      subtitle="Les conversations avec l'assistant. Une conversation se reprend dans la fenêtre de l'assistant."
      skeletonWidths={CONVERSATION_SKELETON_WIDTHS}
    >
      <ConversationsList />
    </AdminListPage>
  )
}
