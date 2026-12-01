// Sans "use client" : la page serveur en tire son squelette, la table ses largeurs (lib/admin/table-widths).

import { ACTIONS_COLUMN_WIDTH } from "@/lib/admin/table-widths"

export const CONVERSATION_COLUMN_WIDTHS = {
  title: 320,
  startPage: 120,
  messageCount: 104,
  lastMessageAt: 144,
  actions: ACTIONS_COLUMN_WIDTH,
} as const

export const CONVERSATION_SKELETON_WIDTHS: readonly number[] = Object.values(
  CONVERSATION_COLUMN_WIDTHS,
)
