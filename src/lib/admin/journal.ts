import { CircleCheck } from "lucide-react"

import { splitDetailsSections } from "@/lib/crm/details-sections"
import { tintedIcon } from "@/lib/tinted-icon"

export type JournalState = "written" | "to_write"

// « À écrire » n'a ni libellé ni glyphe : une liste le rend par sa cellule vide, seul « Rempli » se montre en badge.
export const JOURNAL_WRITTEN_BADGE = {
  label: "Rempli",
  icon: tintedIcon(CircleCheck, "success"),
} as const

// Tout texte hors des lignes de titre compte, celui d'avant le premier titre et celui d'un bilan sans titre compris ; le gabarit seul ou des sections vidées restent « à écrire ».
export function journalState(details: string | null): JournalState {
  const written = splitDetailsSections(details ?? "").some(
    ({ chunk, title }) =>
      (title === undefined ? chunk : chunk.split("\n").slice(1).join("\n")).trim() !== "",
  )
  return written ? "written" : "to_write"
}
