"use client"

import { MessageSquare, MessagesSquare, Trash2 } from "lucide-react"

import { useAssistant } from "@/components/features/admin/agents/AgentPanelProvider"
import { CONVERSATION_COLUMN_WIDTHS } from "@/components/features/admin/assistant/conversation-table-widths"
import { ConfirmDeleteDialog } from "@/components/features/admin/form/ConfirmDeleteDialog"
import { DataTable, type Column } from "@/components/features/admin/table/DataTable"
import { RowActionButton } from "@/components/features/admin/table/RowActionButton"
import { TitleCell } from "@/components/features/admin/table/TitleCell"
import { actionsColumn, truncatedCell } from "@/components/features/admin/table/table-cells"
import { formatShortDateTime } from "@/lib/date-time"
import { deleteAssistantConversation } from "@/server/actions/assistant"
import type { ConversationRow } from "@/server/queries/conversations"

const SHORT_TITLE_MAX_LENGTH = 60

// Le titre est le premier message, parfois long : la modale et les libellés accessibles n'en gardent que le début
// (maquette `conversationDeleteName`).
function shortTitleOf(title: string): string {
  return title.length > SHORT_TITLE_MAX_LENGTH
    ? `${title.slice(0, SHORT_TITLE_MAX_LENGTH - 1)}…`
    : title
}

function ResumeConversationButton({ conversation }: { conversation: ConversationRow }) {
  const { resume } = useAssistant()

  return (
    <RowActionButton
      aria-label={`Reprendre ${shortTitleOf(conversation.title)}`}
      onClick={() => {
        resume(conversation.id)
      }}
    >
      <MessageSquare className="size-4" />
    </RowActionButton>
  )
}

function DeleteConversationDialog({ conversation }: { conversation: ConversationRow }) {
  const { conversation: open, startNew } = useAssistant()

  return (
    <ConfirmDeleteDialog
      trigger={
        <RowActionButton aria-label={`Supprimer ${shortTitleOf(conversation.title)}`}>
          <Trash2 className="size-4" />
        </RowActionButton>
      }
      name={shortTitleOf(conversation.title)}
      description="Ses messages disparaissent de l'historique et elle ne se reprend plus."
      successMessage="Conversation supprimée"
      onDelete={async () => {
        const outcome = await deleteAssistantConversation(conversation.id)
        if (outcome.status === "deleted" && open?.id === conversation.id) startNew()
        return outcome
      }}
    />
  )
}

const columns: readonly Column<ConversationRow>[] = [
  {
    key: "title",
    header: "Conversation",
    width: CONVERSATION_COLUMN_WIDTHS.title,
    sortValue: (conversation) => conversation.title,
    searchValue: (conversation) => `${conversation.title} ${conversation.excerpt}`,
    cell: (conversation) => (
      <TitleCell title={conversation.title} subtitle={conversation.excerpt} />
    ),
  },
  {
    key: "startPage",
    header: "Page de départ",
    width: CONVERSATION_COLUMN_WIDTHS.startPage,
    cell: (conversation) => truncatedCell(conversation.startPage),
  },
  {
    key: "messageCount",
    header: "Messages",
    width: CONVERSATION_COLUMN_WIDTHS.messageCount,
    align: "right",
    className: "tabular-nums text-muted-foreground",
    sortValue: (conversation) => conversation.messageCount,
    cell: (conversation) => conversation.messageCount,
  },
  {
    key: "lastMessageAt",
    header: "Dernier message",
    width: CONVERSATION_COLUMN_WIDTHS.lastMessageAt,
    className: "tabular-nums",
    sortValue: (conversation) => conversation.lastMessageAt.getTime(),
    cell: (conversation) => formatShortDateTime(conversation.lastMessageAt),
  },
  actionsColumn<ConversationRow>((conversation) => (
    <>
      <ResumeConversationButton conversation={conversation} />
      <DeleteConversationDialog conversation={conversation} />
    </>
  )),
]

interface Props {
  conversations: readonly ConversationRow[]
}

export function ConversationsTable({ conversations }: Props) {
  const { resume } = useAssistant()

  return (
    <DataTable
      rows={conversations}
      columns={columns}
      getRowId={(conversation) => conversation.id}
      onRowClick={(conversation) => {
        resume(conversation.id)
      }}
      rowLabel={(conversation) => shortTitleOf(conversation.title)}
      searchPlaceholder="Rechercher une conversation"
      noun="conversation"
      empty={{
        icon: MessagesSquare,
        title: "Aucune conversation",
        description: "Ouvrez l'assistant depuis l'en-tête.",
      }}
    />
  )
}
