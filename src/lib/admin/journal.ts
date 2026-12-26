import { CircleCheck } from "lucide-react"

import { splitDetailsSections } from "@/lib/crm/details-sections"
import { tintedIcon } from "@/lib/tinted-icon"

export type JournalState = "written" | "to_write"

// « À écrire » n'a ni libellé ni glyphe : une liste laisse sa cellule vide.
export const JOURNAL_WRITTEN_BADGE = {
  label: "Rempli",
  icon: tintedIcon(CircleCheck, "success"),
} as const

// Tout texte hors des titres compte, même avant le premier ou sans titre ; le gabarit seul ou des sections vidées, non.
export function journalState(details: string | null): JournalState {
  const written = splitDetailsSections(details ?? "").some(
    ({ chunk, title }) =>
      (title === undefined ? chunk : chunk.split("\n").slice(1).join("\n")).trim() !== "",
  )
  return written ? "written" : "to_write"
}
